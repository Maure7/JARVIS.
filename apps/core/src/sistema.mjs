// SISTEMA: saúde do Jarvis em números reais, para o card "Sistema" do painel.
// RAM do PC, quanto cada parte do Jarvis ocupa (Node, voz em Python, Ollama), IA local, voz, celular.
// Tudo local, sem internet. Guardado por 10 s para não pesar.
import { totalmem, freemem, platform } from "node:os";
import { execFile } from "node:child_process";
import { lerConfig } from "./config.mjs";
import { modeloLocal, iaLocalLigada } from "./ia-local.mjs";
import { listarPontes } from "./pontes.mjs";

const OLLAMA = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
const VOZ = "http://127.0.0.1:7779/ping";
const local = u => /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(u);

// "node.exe","1234","Console","1","85.432 K"  ->  { nome, kb }
export function lerTasklist(csv) {
  const linhas = [];
  for (const l of String(csv ?? "").split(/\r?\n/)) {
    const c = l.match(/"([^"]*)"/g)?.map(s => s.slice(1, -1));
    if (!c || c.length < 5) continue;
    const kb = Number(c[4].replace(/\D/g, ""));
    if (Number.isFinite(kb)) linhas.push({ nome: c[0].toLowerCase(), kb });
  }
  return linhas;
}
// Agrupa os processos que são do Jarvis (ou que ele usa)
export function somarPartes(processos) {
  const grupo = { node: 0, python: 0, ollama: 0 };
  for (const p of processos) {
    if (p.nome === "node.exe") grupo.node += p.kb;
    else if (/^pythonw?\.exe$/.test(p.nome)) grupo.python += p.kb;
    else if (p.nome.startsWith("ollama")) grupo.ollama += p.kb;
  }
  return Object.fromEntries(Object.entries(grupo).map(([k, kb]) => [k, Math.round(kb / 1024)])); // MB
}

const tasklist = () => new Promise(ok => {
  if (platform() !== "win32") return ok([]);
  execFile("tasklist", ["/FO", "CSV", "/NH"], { windowsHide: true, timeout: 4000 }, (e, out) => ok(e ? [] : lerTasklist(out)));
});
const getJson = async (url, fetchFn, ms = 1200) => {
  try { const r = await fetchFn(url, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; }
};

let cache = null;
export async function estadoDoSistema({ cfg = lerConfig(), fetchFn = fetch, processos, forcar = false } = {}) {
  if (!forcar && cache && Date.now() - cache.em < 10_000) return cache.dados;
  const [lista, ps, voz] = await Promise.all([
    processos ? Promise.resolve(processos) : tasklist(),
    local(OLLAMA) ? getJson(`${OLLAMA}/api/ps`, fetchFn) : null,
    getJson(VOZ, fetchFn, 800),
  ]);
  const total = totalmem(), livre = freemem();
  const partes = somarPartes(lista);
  const carregados = (ps?.models ?? []).map(m => ({ nome: m.name, mb: Math.round((m.size ?? 0) / 1048576) }));
  const dados = {
    em: Date.now(),
    ram: { totalMb: Math.round(total / 1048576), usadaMb: Math.round((total - livre) / 1048576) },
    jarvis: { cerebroMb: Math.round(process.memoryUsage().rss / 1048576), ...partes },
    ia: { ligada: iaLocalLigada(cfg), online: ps !== null, modelo: modeloLocal(cfg) ?? null, carregados },
    voz: { online: voz?.ok === true },
    celular: { conectados: listarPontes().length },
    ativoDesde: Date.now() - Math.round(process.uptime() * 1000),
  };
  cache = { em: Date.now(), dados };
  return dados;
}
export const _limparCache = () => { cache = null; };
