// OBSIDIAN: o cofre é só uma pasta de arquivos .md. O Jarvis LÊ as notas (busca local) e só ACRESCENTA
// linhas na nota do dia. Nunca apaga nem reescreve uma nota. Funciona com o Obsidian aberto ou fechado.
// Privacidade: notas da pasta "Privado" (ou com #privado) não entram nas buscas, a não ser que o pedido
// fale em "privado", e NUNCA vão para o Claude.
import { readdirSync, statSync, readFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { lerConfig } from "./config.mjs";
import { registrar } from "./auditoria.mjs";

const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const TZ = "America/Sao_Paulo";
export function opcoesObsidian(cfg = lerConfig()) {
  const o = cfg.obsidian ?? {};
  return { cofre: process.env.JARVIS_OBSIDIAN_COFRE || o.cofre || "", pastaDiario: o.pastaDiario || "Diario",
    privadas: (o.pastasPrivadas ?? ["Privado"]).map(norm), nomeCofre: o.nomeCofre || "" };
}
// Nos testes automáticos, só com um cofre de teste explícito (o seu cofre real nunca é tocado)
export const obsidianConfigurado = (cfg = lerConfig()) => {
  if (process.env.NODE_TEST_CONTEXT && !process.env.JARVIS_OBSIDIAN_COFRE) return false;
  const { cofre } = opcoesObsidian(cfg); return !!cofre && existsSync(cofre);
};

// ---------- índice (em memória; o cofre é pequeno e reler é rápido) ----------
let db = null, notas = new Map(), ultimaVarredura = 0, cofreIndexado = "";
async function abrirBanco() {
  if (db !== null) return db;
  try {
    const avisar = process.emitWarning;
    process.emitWarning = (w, ...r) => (String(w?.message ?? w).includes("SQLite") ? undefined : avisar.call(process, w, ...r));
    const { DatabaseSync } = await import("node:sqlite");
    process.emitWarning = avisar;
    db = new DatabaseSync(":memory:");
    db.exec(`CREATE VIRTUAL TABLE busca USING fts5(caminho UNINDEXED, titulo, texto, tokenize="unicode61 remove_diacritics 2")`);
  } catch { db = false; } // sem SQLite: busca simples em JavaScript
  return db;
}
function listarMd(raiz) {
  const saida = [];
  const andar = pasta => {
    for (const nome of readdirSync(pasta)) {
      if (nome.startsWith(".")) continue;                // .obsidian, .trash
      const p = join(pasta, nome);
      const st = statSync(p);
      if (st.isDirectory()) andar(p);
      else if (nome.toLowerCase().endsWith(".md") && st.size < 2_000_000) saida.push({ p, mtime: st.mtimeMs });
    }
  };
  andar(raiz);
  return saida;
}
const ehPrivada = (rel, texto, op) => op.privadas.includes(norm(rel.split(/[\\/]/)[0])) || /(^|\s)#privad[oa]\b/i.test(texto);

export async function atualizarIndice({ cfg = lerConfig(), forcar = false } = {}) {
  const op = opcoesObsidian(cfg);
  if (!obsidianConfigurado(cfg)) return 0;
  if (!forcar && cofreIndexado === op.cofre && Date.now() - ultimaVarredura < 15_000) return notas.size;
  await abrirBanco();
  const arquivos = listarMd(op.cofre);
  const vistos = new Set();
  let mudou = cofreIndexado !== op.cofre;
  if (mudou) notas = new Map();
  for (const { p, mtime } of arquivos) {
    const rel = relative(op.cofre, p).split(sep).join("/");
    vistos.add(rel);
    if (notas.get(rel)?.mtime === mtime) continue;
    const texto = readFileSync(p, "utf8");
    notas.set(rel, { rel, titulo: rel.split("/").pop().replace(/\.md$/i, ""), texto, mtime, privada: ehPrivada(rel, texto, op) });
    mudou = true;
  }
  for (const rel of [...notas.keys()]) if (!vistos.has(rel)) { notas.delete(rel); mudou = true; }
  if (mudou && db) {
    db.exec("DELETE FROM busca");
    const ins = db.prepare("INSERT INTO busca (caminho, titulo, texto) VALUES (?, ?, ?)");
    for (const n of notas.values()) ins.run(n.rel, n.titulo, n.texto);
  }
  cofreIndexado = op.cofre; ultimaVarredura = Date.now();
  return notas.size;
}

/** As notas indexadas (para a busca por sentido). Atualiza o índice antes. */
export async function notasIndexadas({ cfg = lerConfig() } = {}) {
  if (!obsidianConfigurado(cfg)) return [];
  await atualizarIndice({ cfg });
  return [...notas.values()];
}

const PARADAS = new Set("a o as os um uma de da do das dos e em no na nos nas que eu me meu minha minhas meus sobre pra para por com sem tem ter isso essa esse aquilo qual quais quando onde como foi era sao ser anotei anotado anotacao anotacoes escrevi notas nota obsidian diario jarvis mega brain tenho tinha alguma algo coisa coisas privado privada privadas".split(" "));
export const palavrasDaBusca = consulta => [...new Set(norm(consulta).replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
  .filter(w => w.length >= 3 && !PARADAS.has(w)))].slice(0, 8);

// Linhas da nota que têm as palavras (o trecho que interessa, sem cabeçalhos de código)
function trechoDe(texto, palavras) {
  const linhas = texto.split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^```/.test(l));
  const boas = linhas.filter(l => palavras.some(w => norm(l).includes(w)));
  return (boas.length ? boas : linhas).slice(0, 4).join(" | ").slice(0, 400);
}

export async function buscarNotas(consulta, { cfg = lerConfig(), limite = 3, incluirPrivadas = false } = {}) {
  if (!obsidianConfigurado(cfg)) return [];
  await atualizarIndice({ cfg });
  const palavras = palavrasDaBusca(consulta);
  if (!palavras.length) return [];
  let achadas;
  if (db) {
    const q = palavras.map(w => `"${w}"*`).join(" OR ");
    achadas = db.prepare("SELECT caminho FROM busca WHERE busca MATCH ? ORDER BY bm25(busca, 0, 5, 1) LIMIT 20").all(q).map(r => notas.get(r.caminho));
  } else {
    achadas = [...notas.values()].map(n => ({ n, pts: palavras.filter(w => norm(n.titulo + " " + n.texto).includes(w)).length }))
      .filter(x => x.pts).sort((a, b) => b.pts - a.pts).map(x => x.n);
  }
  return achadas.filter(n => n && (incluirPrivadas || !n.privada)).slice(0, limite)
    .map(n => ({ titulo: n.titulo, caminho: n.rel, trecho: trechoDe(n.texto, palavras), privada: n.privada }));
}

// ---------- escrever: só acrescenta na nota do dia ----------
const dataSP = (agora = Date.now()) => new Date(agora).toLocaleDateString("sv-SE", { timeZone: TZ });
export function anotarNoDiario(texto, { cfg = lerConfig(), agora = Date.now() } = {}) {
  const op = opcoesObsidian(cfg);
  if (!obsidianConfigurado(cfg)) throw new Error("cofre do Obsidian não configurado");
  // uma linha só, sem virar título nem bloco de código; tamanho limitado
  const limpo = String(texto ?? "").replace(/[\r\n]+/g, " ").replace(/^[#>\s-]+/, "").replace(/```/g, "").trim().slice(0, 500);
  if (!limpo) throw new Error("nada para anotar");
  const pasta = join(op.cofre, op.pastaDiario);
  mkdirSync(pasta, { recursive: true });
  const arquivo = join(pasta, `${dataSP(agora)}.md`);
  const hora = new Date(agora).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const tarefa = /^(tarefa|fazer|preciso|tenho que|lembrar de)\b/i.test(limpo);
  const inicio = existsSync(arquivo) && readFileSync(arquivo, "utf8").length && !readFileSync(arquivo, "utf8").endsWith("\n") ? "\n" : "";
  appendFileSync(arquivo, `${inicio}- ${tarefa ? "[ ] " : ""}${hora} ${limpo}\n`, "utf8");
  ultimaVarredura = 0; // a próxima busca já enxerga a anotação
  const rel = `${op.pastaDiario}/${dataSP(agora)}.md`;
  registrar("obsidian_anotado", { nota: rel, tamanho: limpo.length, tarefa });
  // no modo reserva (celular), a anotação também fica guardada para voltar ao cofre do PC
  if (process.env.JARVIS_RESERVA === "1") import("./reserva.mjs").then(m => m.guardarParaDevolver(limpo, agora)).catch(() => {});
  return { nota: rel, texto: limpo, tarefa };
}

// ---------- painel: tarefas abertas e notas recentes ----------
export async function tarefasAbertas({ cfg = lerConfig(), limite = 15 } = {}) {
  if (!obsidianConfigurado(cfg)) return [];
  await atualizarIndice({ cfg });
  const saida = [];
  for (const n of [...notas.values()].filter(n => !n.privada).sort((a, b) => b.mtime - a.mtime)) {
    for (const l of n.texto.split(/\r?\n/)) {
      const m = l.match(/^\s*[-*+] \[ \] (.+)$/);
      if (m) saida.push({ texto: m[1].trim().replace(/^\d{2}:\d{2}\s+/, ""), nota: n.titulo, caminho: n.rel }); // sem a hora do diário
    }
  }
  return saida.slice(0, limite);
}
export async function notasRecentes({ cfg = lerConfig(), limite = 6 } = {}) {
  if (!obsidianConfigurado(cfg)) return [];
  await atualizarIndice({ cfg });
  return [...notas.values()].filter(n => !n.privada).sort((a, b) => b.mtime - a.mtime).slice(0, limite)
    .map(n => ({ titulo: n.titulo, caminho: n.rel, quando: n.mtime }));
}
export function linkObsidian(caminho, cfg = lerConfig()) {
  const op = opcoesObsidian(cfg);
  const cofre = op.nomeCofre || op.cofre.split(/[\\/]/).filter(Boolean).pop();
  return `obsidian://open?vault=${encodeURIComponent(cofre)}&file=${encodeURIComponent(caminho.replace(/\.md$/i, ""))}`;
}
export async function resumoObsidian({ cfg = lerConfig() } = {}) {
  if (!obsidianConfigurado(cfg)) return { configurado: false, tarefas: [], recentes: [], projetos: [] };
  const [tarefas, recentes] = await Promise.all([tarefasAbertas({ cfg }), notasRecentes({ cfg })]);
  const comLink = x => ({ ...x, link: linkObsidian(x.caminho, cfg) });
  return { configurado: true, tarefas: tarefas.map(comLink), recentes: recentes.map(comLink), projetos: await projetosObsidian({ cfg }) };
}

// ---------- entender os pedidos sobre notas ----------
const VERBO_ANOTA = /^\s*(?:(?:ei|oi)\s+)?(?:jarvis|mega ?brain)?[\s,]*(?:por favor[\s,]*)?(?:anota|anote|anotar|a nota(?!\s+d[aeo]s?\b)|registra|registre|escreve no (?:meu )?(?:diario|obsidian)|salva nas (?:minhas )?notas|guarda nas (?:minhas )?notas|coloca nas (?:minhas )?notas)\b(?:\s+(?:ai|aí|ae|isso|isto|pra mim|para mim|no (?:meu )?diario|no (?:meu )?diário|no obsidian|nas (?:minhas )?notas))*\s*(?:que\s+|:\s*|,\s*|-\s*)?/i;
export function pedidoDeAnotacao(texto) {
  const m = String(texto).match(VERBO_ANOTA);
  if (!m) return null;
  const resto = String(texto).slice(m[0].length).trim().replace(/^["“]|["”]$/g, "");
  return resto.length >= 2 ? resto : null;
}
// também perguntas sobre a vida dele que só as notas sabem ("o que eu decidi sobre o TCC?", "minhas candidaturas")
const PERGUNTA_NOTAS = /\b(o que|que|onde|quando|qual|quais|como) (eu )?(anotei|escrevi|tenho anotado|deixei anotado|salvei|decidi|combinei|planejei|defini|resolvi|marquei|fiquei de)\b|\b(minhas|das minhas) (candidaturas|vagas salvas|metas|ideias)\b|\bvagas (que )?(eu )?salvei\b|\b(nas|nas minhas|minhas|das minhas) notas\b|\bno (meu )?(obsidian|diario)\b|\b(procura|busca|pesquisa|ve|olha) (nas|no) (minhas notas|notas|obsidian|diario)\b/;
const PERGUNTA_TAREFAS = /\b(pendencias|afazeres|to ?do|lista de tarefas|tarefas (abertas|pendentes|anotadas))\b.*\b(notas|obsidian|anotad\w*|diario)?|\b(tarefas|pendencias) (das|nas|do) (minhas )?(notas|obsidian|diario)\b/;
export function pedidoSobreNotas(texto) {
  const t = norm(texto);
  if (/\b(tarefas?|pendencias?)\b/.test(t) && /\b(notas|obsidian|diario|anotad\w*)\b/.test(t) && !/\b(sobre|de) [a-z]{4,}/.test(t.replace(/\b(minhas|das|nas) notas\b/, "")))
    return { tipo: "tarefas" };
  if (PERGUNTA_TAREFAS.test(t) && /\b(notas|obsidian|anotad\w*|lista de tarefas|afazeres|to ?do)\b/.test(t)) return { tipo: "tarefas" };
  if (PERGUNTA_NOTAS.test(t)) return { tipo: "busca", privadas: /\bprivad/.test(t) };
  return null;
}

// ---------- dados da tela do Obsidian (galáxia, números, atividade) e dos projetos ----------
const RE_LINK = /\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const RE_TAG = /(?:^|\s)#([\p{L}\d_][\p{L}\d_/-]*)/gu;
const contarTarefas = texto => ({
  abertas: (texto.match(/^\s*[-*+] \[ \] /gm) ?? []).length,
  feitas: (texto.match(/^\s*[-*+] \[[xX]\] /gm) ?? []).length,
});
const pastaDe = rel => rel.includes("/") ? rel.split("/")[0] : "(raiz)";
const palavras = texto => (texto.replace(/```[\s\S]*?```/g, " ").match(/[\p{L}\d]+/gu) ?? []).length;

export async function grafoObsidian({ cfg = lerConfig(), agora = Date.now() } = {}) {
  if (!obsidianConfigurado(cfg)) return { configurado: false };
  await atualizarIndice({ cfg });
  const visiveis = [...notas.values()].filter(n => !n.privada);           // Privado nunca aparece
  const porTitulo = new Map(visiveis.map(n => [norm(n.titulo), n.rel]));
  const porCaminho = new Map(visiveis.map(n => [norm(n.rel.replace(/\.md$/i, "")), n.rel]));
  const nos = [], arestas = [], fantasmas = new Map(), tags = new Map(), grau = new Map();
  for (const n of visiveis) {
    const t = contarTarefas(n.texto);
    const tagsDaNota = [...new Set([...n.texto.matchAll(RE_TAG)].map(m => m[1].toLowerCase()))];
    tagsDaNota.forEach(tg => tags.set(tg, (tags.get(tg) ?? 0) + 1));
    nos.push({ id: n.rel, titulo: n.titulo, pasta: pastaDe(n.rel), tags: tagsDaNota, palavras: palavras(n.texto),
      tarefasAbertas: t.abertas, tarefasFeitas: t.feitas, mtime: n.mtime, link: linkObsidian(n.rel, cfg) });
    for (const m of n.texto.matchAll(RE_LINK)) {
      const alvoNome = m[1].trim();
      let alvo = porTitulo.get(norm(alvoNome)) ?? porCaminho.get(norm(alvoNome));
      // link para uma nota privada ou inexistente vira "nota fantasma" (como no Obsidian), sem revelar nada
      if (!alvo) {
        const privada = [...notas.values()].some(x => x.privada && norm(x.titulo) === norm(alvoNome));
        if (privada) continue;
        alvo = `fantasma:${norm(alvoNome)}`;
        if (!fantasmas.has(alvo)) fantasmas.set(alvo, { id: alvo, titulo: alvoNome, pasta: "(não criada)", fantasma: true, tags: [], palavras: 0, tarefasAbertas: 0, tarefasFeitas: 0 });
      }
      if (alvo === n.rel) continue;
      arestas.push({ de: n.rel, para: alvo });
      grau.set(n.rel, (grau.get(n.rel) ?? 0) + 1); grau.set(alvo, (grau.get(alvo) ?? 0) + 1);
    }
  }
  const todos = [...nos, ...fantasmas.values()].map(n => ({ ...n, conexoes: grau.get(n.id) ?? 0 }));
  // atividade: notas mexidas por dia (últimos 28 dias)
  const dia = t => new Date(t).toLocaleDateString("sv-SE", { timeZone: TZ });
  const atividade = Array.from({ length: 28 }, (_, i) => ({ dia: dia(agora - (27 - i) * 864e5), n: 0 }));
  const indice = new Map(atividade.map((a, i) => [a.dia, i]));
  for (const n of nos) { const i = indice.get(dia(n.mtime)); if (i !== undefined) atividade[i].n++; }
  const porPasta = {};
  for (const n of nos) porPasta[n.pasta] = (porPasta[n.pasta] ?? 0) + 1;
  return {
    configurado: true, nos: todos, arestas,
    numeros: { notas: nos.length, palavras: nos.reduce((s, n) => s + n.palavras, 0), conexoes: arestas.length,
      tarefasAbertas: nos.reduce((s, n) => s + n.tarefasAbertas, 0), tarefasFeitas: nos.reduce((s, n) => s + n.tarefasFeitas, 0) },
    porPasta, tags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tag, n]) => ({ tag, n })), atividade,
  };
}

// Projetos = notas da pasta "Projetos": progresso pelas caixinhas marcadas
export async function projetosObsidian({ cfg = lerConfig() } = {}) {
  if (!obsidianConfigurado(cfg)) return [];
  await atualizarIndice({ cfg });
  const pasta = norm(cfg.obsidian?.pastaProjetos || "Projetos");
  return [...notas.values()].filter(n => !n.privada && norm(n.rel.split("/")[0]) === pasta && n.rel.includes("/"))
    .sort((a, b) => b.mtime - a.mtime).slice(0, 6).map(n => {
      const t = contarTarefas(n.texto), total = t.abertas + t.feitas;
      const proxima = n.texto.match(/^\s*[-*+] \[ \] (.+)$/m)?.[1]?.replace(/^\d{2}:\d{2}\s+/, "");
      return { titulo: n.titulo, feitas: t.feitas, total, progresso: total ? Math.round(t.feitas / total * 100) : 0,
        status: proxima ? `Próximo: ${proxima}` : total ? "Tudo feito" : "Sem tarefas ainda", link: linkObsidian(n.rel, cfg) };
    });
}

// ---------- perfil: a nota "Sobre mim" vai junto no começo de cada conversa (o assistente sabe quem ele é) ----------
// Só o texto da nota (sem propriedades nem [[ ]]), até ~3.500 caracteres. Nota privada (#privado) nunca é usada.
export function perfilObsidian({ cfg = lerConfig(), limite = 3500 } = {}) {
  if (!obsidianConfigurado(cfg)) return "";
  const op = opcoesObsidian(cfg);
  const arquivo = join(op.cofre, cfg.obsidian?.perfil || "Sobre mim.md");
  if (!existsSync(arquivo)) return "";
  const bruto = readFileSync(arquivo, "utf8");
  if (/(^|\s)#privad[oa]\b/i.test(bruto)) return "";
  const limpo = bruto.replace(/^---[\s\S]*?\n---\s*/, "").replace(/\[\[([^\]|]+)(\|([^\]]+))?\]\]/g, (m, a, b, c) => c || a)
    .replace(/^>\s?.*$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  return limpo.length > limite ? limpo.slice(0, limite).replace(/\n[^\n]*$/, "") + "\n(…)" : limpo;
}

// ---------- o dia: anotações de hoje e tarefas abertas (memória "do dia", ao lado da durável "Sobre mim") ----------
export async function contextoDoDia({ cfg = lerConfig(), agora = Date.now() } = {}) {
  if (!obsidianConfigurado(cfg)) return "";
  const op = opcoesObsidian(cfg);
  const partes = [];
  const arquivo = join(op.cofre, op.pastaDiario, `${dataSP(agora)}.md`);
  if (existsSync(arquivo)) {
    const linhas = readFileSync(arquivo, "utf8").split(/\r?\n/).map(l => l.replace(/^\s*[-*+]\s*(\[.\]\s*)?/, "").trim()).filter(Boolean);
    if (linhas.length && !/(^|\s)#privad[oa]\b/i.test(linhas.join(" "))) partes.push(`Anotado hoje no diário: ${linhas.slice(-8).join(" | ").slice(0, 700)}`);
  }
  const tarefas = await tarefasAbertas({ cfg, limite: 8 });
  if (tarefas.length) partes.push(`Tarefas abertas nas notas: ${tarefas.map(t => `${t.texto} (${t.nota})`).join("; ").slice(0, 800)}`);
  return partes.join("\n");
}

