// BUSCA PELO SENTIDO NAS NOTAS DO OBSIDIAN ("o que eu decidi sobre o TCC?", "quanto eu gasto com mercado?").
// A busca antiga acha PALAVRAS (SQLite FTS5). Esta acha IDEIAS: cada pedaço das notas vira um vetor no
// nomic-embed-text (o mesmo modelo do classificador, local no Ollama) e a pergunta é comparada com todos.
// - Notas privadas (pasta Privado ou #privado) nunca entram.
// - Os vetores ficam em .jarvis/sentido-<modelo>.json: só as notas que mudaram são calculadas de novo.
// - Ollama fora do ar? a busca por palavras continua respondendo sozinha (buscarHibrido).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DADOS } from "./paths.mjs";
import { lerConfig } from "./config.mjs";
import { registrar } from "./auditoria.mjs";
import { modeloEmbed } from "./classificador.mjs";
import { notasIndexadas, buscarNotas } from "./obsidian.mjs";

const URL_OLLAMA = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
const DOC = "search_document: ", PERGUNTA = "search_query: "; // prefixos de tarefa do nomic-embed-text
export const AJUSTES_SENTIDO = { minimo: 0.5, folgaDoMelhor: 0.12, tamanho: 700 };

const unitario = v => { const n = Math.hypot(...v) || 1; return v.map(x => x / n); };
const cosseno = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const hash = s => createHash("sha1").update(s).digest("hex").slice(0, 12);

/** Divide a nota em pedaços de até ~700 caracteres, respeitando títulos e parágrafos. Cada pedaço leva o título da nota. */
export function pedacos(titulo, texto, tamanho = AJUSTES_SENTIDO.tamanho) {
  const corpo = String(texto ?? "").replace(/^---[\s\S]*?\n---\s*/, "")       // sem o cabeçalho YAML
    .replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, " ");
  const blocos = corpo.split(/\n(?=#{1,6} )|\n\s*\n/).map(b => b.trim()).filter(b => b.length > 2);
  const saida = []; let atual = "";
  for (const b of blocos) {
    if ((atual + "\n" + b).length > tamanho && atual) { saida.push(atual); atual = ""; }
    if (b.length > tamanho) { for (let i = 0; i < b.length; i += tamanho) saida.push(b.slice(i, i + tamanho)); continue; }
    atual = atual ? `${atual}\n${b}` : b;
  }
  if (atual) saida.push(atual);
  return (saida.length ? saida : [titulo]).map(t => `${titulo}\n${t}`);
}

async function embedOllama(textos, cfg, ms = 60_000) {
  const r = await fetch(`${URL_OLLAMA}/api/embed`, {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(ms),
    body: JSON.stringify({ model: modeloEmbed(cfg), input: textos, keep_alive: String(cfg?.ia?.manterModelo ?? "10m") }),
  });
  if (!r.ok) throw new Error(`Ollama respondeu ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j.embeddings) || j.embeddings.length !== textos.length) throw new Error("resposta sem embeddings");
  return j.embeddings.map(unitario);
}

let indice = null; // { modelo, notas: { rel: { mtime, titulo, partes: [{ texto, v }] } } }
let preparando = null;
const arquivo = modelo => join(DADOS, `sentido-${String(modelo).replace(/[^a-z0-9.-]/gi, "_")}.json`);

/** Atualiza os vetores das notas que mudaram. embed(textos) -> vetores (injetável nos testes). */
export async function atualizarSentido({ cfg = lerConfig(), embed, notas, salvar = true } = {}) {
  if (preparando) return preparando;
  preparando = (async () => {
    const modelo = modeloEmbed(cfg) ?? "teste";
    if (!indice || indice.modelo !== modelo) {
      indice = { modelo, notas: {} };
      try { const g = JSON.parse(readFileSync(arquivo(modelo), "utf8")); if (g.modelo === modelo) indice = g; } catch {}
    }
    const lista = (notas ?? await notasIndexadas({ cfg })).filter(n => !n.privada);
    const vivos = new Set(lista.map(n => n.rel));
    let mudou = false;
    for (const rel of Object.keys(indice.notas)) if (!vivos.has(rel)) { delete indice.notas[rel]; mudou = true; }
    const pendentes = lista.filter(n => indice.notas[n.rel]?.chave !== hash(n.texto));
    const fazer = embed ?? (t => embedOllama(t, cfg));
    const t0 = Date.now();
    for (const n of pendentes) {
      const partes = pedacos(n.titulo, n.texto);
      const vetores = [];
      for (let i = 0; i < partes.length; i += 24) vetores.push(...await fazer(partes.slice(i, i + 24).map(p => DOC + p)));
      indice.notas[n.rel] = { chave: hash(n.texto), titulo: n.titulo, partes: partes.map((texto, i) => ({ texto, v: vetores[i].map(x => Math.round(x * 1e4) / 1e4) })) };
      mudou = true;
    }
    if (mudou && salvar) { try { writeFileSync(arquivo(modelo), JSON.stringify(indice)); } catch {} }
    if (pendentes.length) registrar("sentido_indexado", { notas: pendentes.length, ms: Date.now() - t0 });
    return indice;
  })().finally(() => { preparando = null; });
  return preparando;
}

/** As notas mais parecidas com a pergunta (pelo sentido), com o trecho que mais combina. */
export async function buscarPorSentido(consulta, { cfg = lerConfig(), limite = 3, embed, notas, ajustes = AJUSTES_SENTIDO } = {}) {
  const pergunta = String(consulta ?? "").trim();
  if (!pergunta || !modeloEmbed(cfg)) return [];
  const idx = await atualizarSentido({ cfg, embed, notas, salvar: !embed });
  const [q] = await (embed ?? (t => embedOllama(t, cfg, 8000)))([PERGUNTA + pergunta]);
  const porNota = Object.entries(idx.notas).map(([rel, n]) => {
    let melhor = { s: -1, texto: "" };
    for (const p of n.partes) { const s = cosseno(q, p.v); if (s > melhor.s) melhor = { s, texto: p.texto }; }
    return { caminho: rel, titulo: n.titulo, nota: melhor.s, trecho: melhor.texto.split("\n").slice(1).join(" | ").slice(0, 400) };
  }).sort((a, b) => b.nota - a.nota);
  const topo = porNota[0]?.nota ?? 0;
  return porNota.filter(x => x.nota >= ajustes.minimo && x.nota >= topo - ajustes.folgaDoMelhor).slice(0, limite)
    .map(x => ({ ...x, nota: Math.round(x.nota * 100) / 100, por: "sentido" }));
}

/** Palavras + sentido: o que as duas acham sobe; o resto entra intercalado. Sem Ollama, só palavras. */
export async function buscarHibrido(consulta, { cfg = lerConfig(), limite = 3, incluirPrivadas = false, embed, notas } = {}) {
  const [porPalavra, porSentido] = await Promise.all([
    buscarNotas(consulta, { cfg, limite: limite + 2, incluirPrivadas }).catch(() => []),
    buscarPorSentido(consulta, { cfg, limite: limite + 2, embed, notas }).catch(e => { registrar("sentido_erro", { erro: String(e.message).slice(0, 120) }); return []; }),
  ]);
  const vistos = new Map();
  const ambos = porSentido.filter(s => porPalavra.some(p => p.caminho === s.caminho));
  for (const x of [...ambos, ...intercalar(porSentido, porPalavra)]) if (!vistos.has(x.caminho)) vistos.set(x.caminho, x);
  return [...vistos.values()].slice(0, limite).map(({ titulo, caminho, trecho, privada }) => ({ titulo, caminho, trecho, ...(privada ? { privada } : {}) }));
}
const intercalar = (a, b) => { const r = []; for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) r.push(a[i]); if (b[i]) r.push(b[i]); } return r; };
export const _zerarSentido = () => { indice = null; };
