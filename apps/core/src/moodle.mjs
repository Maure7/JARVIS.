// INTEGRAÇÃO COM O MOODLE (IFSul) — SOMENTE LEITURA.
// Usa a API oficial (a mesma do app Moodle). Nenhuma função de envio/entrega é chamada aqui.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { DADOS, RAIZ } from "./paths.mjs";
import { registrar } from "./auditoria.mjs";

// Lista fechada do que pode ser chamado: tudo leitura.
const PERMITIDAS = new Set([
  "core_webservice_get_site_info",
  "core_calendar_get_action_events_by_timesort",
  "mod_assign_get_assignments",
]);
const CACHE = process.env.JARVIS_MOODLE_CACHE || join(DADOS, "moodle-cache.json");
const VALIDADE_MS = 15 * 60_000;
export const PASTA_TRABALHOS = process.env.JARVIS_TRABALHOS_DIR || join(RAIZ, "trabalhos");

const cfg = () => ({ url: (process.env.MOODLE_URL || "").replace(/\/+$/, ""), token: process.env.MOODLE_TOKEN || "" });
export const moodleConfigurado = () => !!(cfg().url && cfg().token);

// Converte { courseids: [1,2] } no formato do Moodle: courseids[0]=1&courseids[1]=2
function achatar(obj, prefixo = "", saida = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const chave = prefixo ? `${prefixo}[${k}]` : k;
    if (v !== null && typeof v === "object") achatar(v, chave, saida);
    else saida.append(chave, String(v));
  }
  return saida;
}

export async function chamar(funcao, params = {}, { fetchFn = fetch } = {}) {
  if (!PERMITIDAS.has(funcao)) throw new Error(`função do Moodle não permitida: ${funcao}`);
  const { url, token } = cfg();
  if (!url || !token) throw new Error("Moodle não configurado (rode: npm run moodle-token -- https://apnp.ifsul.edu.br)");
  const corpo = achatar({ ...params, wstoken: token, wsfunction: funcao, moodlewsrestformat: "json" });
  const r = await fetchFn(`${url}/webservice/rest/server.php`, { method: "POST", body: corpo });
  const j = await r.json();
  if (j && j.exception) throw new Error(`Moodle: ${j.message || j.errorcode}`);
  return j;
}

// Converte códigos HTML (&#39; &amp; &quot; &#x27; &ccedil;...) de volta em caracteres normais
const NOMEADAS = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ccedil: "ç", atilde: "ã", otilde: "õ", aacute: "á", eacute: "é",
  iacute: "í", oacute: "ó", uacute: "ú", acirc: "â", ecirc: "ê", ocirc: "ô", agrave: "à", ordm: "º", ordf: "ª", ndash: "–", mdash: "—", hellip: "…" };
export const decodificar = s => String(s ?? "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => NOMEADAS[n.toLowerCase()] ?? m);

// Textos que o Moodle acrescenta ao nome do evento no calendário
const SUFIXOS = / (está|esta) (marcado\(a\)|marcada|marcado) para esta data$| (está|esta) para (vencer|terminar|fechar)$| (vence|deve ser entregue|fecha|abre)$| is due$| (opens|closes)$/i;
export const limparNome = s => decodificar(s).replace(SUFIXOS, "").trim();

const limparHtml = s => decodificar(String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<[^>]+>/g, ""))
  .replace(/\n{3,}/g, "\n\n").trim();

// Lista os trabalhos pendentes (o próprio Moodle só devolve o que ainda exige ação sua).
export async function listarTrabalhos({ forcar = false, fetchFn } = {}) {
  if (!forcar && existsSync(CACHE)) {
    const c = JSON.parse(readFileSync(CACHE, "utf8"));
    // limpa de novo ao ler o cache (corrige nomes salvos antes desta versão)
    if (Date.now() - c.quando < VALIDADE_MS) return c.trabalhos.map(t => ({ ...t, nome: limparNome(t.nome), curso: decodificar(t.curso), cursoNome: decodificar(t.cursoNome) }));
  }
  const agora = Math.floor(Date.now() / 1000);
  const { events = [] } = await chamar("core_calendar_get_action_events_by_timesort",
    { timesortfrom: agora - 7 * 86400, limitnum: 50 }, { fetchFn });
  const trabalhos = events.map(e => ({
    id: `${e.modulename}-${e.instance}`,
    tipo: e.modulename,                 // assign, quiz, forum...
    instancia: e.instance,
    cursoId: e.course?.id,
    curso: decodificar(e.course?.shortname || e.course?.fullname || "Disciplina"),
    cursoNome: decodificar(e.course?.fullname || ""),
    nome: limparNome(e.name) || "Tarefa",
    prazo: (e.timesort || 0) * 1000,
    url: e.url || e.action?.url || "",
    podeFazer: e.modulename === "assign",
  })).sort((a, b) => a.prazo - b.prazo);
  writeFileSync(CACHE, JSON.stringify({ quando: Date.now(), trabalhos }));
  registrar("moodle_sincronizado", { quantidade: trabalhos.length });
  return trabalhos;
}

const seguro = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "item";

// Prepara a pasta da tarefa: enunciado + materiais anexados. Devolve o caminho.
export async function prepararTarefa(trabalho, { fetchFn = fetch } = {}) {
  const { courses = [] } = await chamar("mod_assign_get_assignments", { courseids: [trabalho.cursoId] }, { fetchFn });
  const tarefa = courses.flatMap(c => c.assignments || []).find(a => a.id === trabalho.instancia);
  if (!tarefa) throw new Error("não encontrei essa tarefa no Moodle");

  const pasta = join(PASTA_TRABALHOS, seguro(trabalho.curso), seguro(trabalho.nome));
  mkdirSync(join(pasta, "materiais"), { recursive: true });
  mkdirSync(join(pasta, "entrega"), { recursive: true });

  const anexos = [...(tarefa.introattachments || []), ...(tarefa.introfiles || [])];
  const baixados = [];
  for (const f of anexos.slice(0, 20)) {
    if (!f.fileurl || (f.filesize ?? 0) > 50 * 1024 * 1024) continue;
    const u = new URL(f.fileurl);
    // o token só vai para o próprio Moodle (nunca para um link de outro site)
    if (u.protocol !== "https:" || u.origin !== new URL(cfg().url).origin) continue;
    u.searchParams.set("token", cfg().token);
    const r = await fetchFn(u.toString());
    if (!r.ok) continue;
    // extensão só com letras/números: um nome como "a.x/../../x" não sai da pasta materiais
    const ext = String(f.filename).match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? "";
    const nome = seguro(String(f.filename).slice(0, String(f.filename).length - ext.length)) + ext;
    writeFileSync(join(pasta, "materiais", nome), Buffer.from(await r.arrayBuffer()));
    baixados.push(nome);
  }

  const prazo = new Date(trabalho.prazo).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  writeFileSync(join(pasta, "ENUNCIADO.md"), [
    `# ${decodificar(tarefa.name)}`, ``, `- Disciplina: ${trabalho.cursoNome || trabalho.curso}`, `- Prazo: ${prazo}`, `- Link: ${trabalho.url}`, ``,
    `## Enunciado`, ``, limparHtml(tarefa.intro) || "(sem texto no Moodle; veja os materiais)", ``,
    `## Materiais baixados`, ``, baixados.length ? baixados.map(b => `- materiais/${b}`).join("\n") : "(nenhum anexo)", ``,
  ].join("\n"));
  registrar("moodle_tarefa_preparada", { tarefa: tarefa.name, materiais: baixados.length });
  return { pasta, enunciado: limparHtml(tarefa.intro), materiais: baixados, nome: tarefa.name };
}

// Texto para o primeiro contato do dia
export function resumoDoDia(trabalhos, agora = Date.now()) {
  const pendentes = trabalhos.filter(t => t.prazo > agora).sort((a, b) => a.prazo - b.prazo);
  if (!pendentes.length) return "Nenhum trabalho pendente no Moodle.";
  const t = pendentes[0], horas = Math.round((t.prazo - agora) / 36e5);
  const quando = horas < 24 ? `em ${horas} h` : `em ${Math.round(horas / 24)} dias`;
  const n = pendentes.length;
  return `${n} trabalho${n > 1 ? "s" : ""} pendente${n > 1 ? "s" : ""} no Moodle. O mais urgente é "${t.nome}" (${t.curso}), que vence ${quando}.`;
}
