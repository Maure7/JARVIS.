// Contador de consumo do Pro: tokens por dia e por modelo.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { DADOS } from "./paths.mjs";

const ARQ = process.env.JARVIS_USO || join(DADOS, "uso.json");
const ler = () => (existsSync(ARQ) ? JSON.parse(readFileSync(ARQ, "utf8")) : {});

export function somarUso(modelo, usage = {}) {
  const u = ler();
  const dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const d = (u[dia] ??= { chamadas: 0, entrada: 0, saida: 0, cache: 0, porModelo: {} });
  const ent = usage.input_tokens ?? 0, sai = usage.output_tokens ?? 0;
  const cache = (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
  d.chamadas++; d.entrada += ent; d.saida += sai; d.cache += cache;
  d.porModelo[modelo] = (d.porModelo[modelo] ?? 0) + ent + sai;
  writeFileSync(ARQ, JSON.stringify(u, null, 2));
  registrarEvento(ent + sai);
  return d;
}
export const usoDoDia = () => {
  const dia = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return ler()[dia] ?? { chamadas: 0, entrada: 0, saida: 0, cache: 0, porModelo: {} };
};

// ===================== TELA DE CONSUMO (celular) =====================
// Claude Pro: o limite não é por dia, é por JANELA de ~5 h que começa na primeira mensagem.
// O JARVIS estima a janela com o que ele vê: as chamadas dele mesmo (uso-eventos.jsonl) e as
// sessões do Claude Code neste PC (~/.claude/projects). O claude.ai no navegador não aparece aqui.
import { appendFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";

const EVENTOS = process.env.JARVIS_USO_EVENTOS || join(DADOS, "uso-eventos.jsonl");
export const JANELA_MS = 5 * 3600_000;

export function registrarEvento(tokens, agora = Date.now()) {
  try { appendFileSync(EVENTOS, JSON.stringify({ t: agora, tokens }) + "\n"); } catch {}
}
function eventosJarvis(desde) {
  if (!existsSync(EVENTOS)) return [];
  return readFileSync(EVENTOS, "utf8").split("\n").filter(Boolean)
    .map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(e => e && e.t >= desde);
}
// Claude Code: cada linha "assistant" do .jsonl tem timestamp e usage
const cacheCC = new Map(); // arquivo -> { mtime, eventos }
function eventosClaudeCode(desde, pasta = process.env.JARVIS_CLAUDE_PROJETOS || join(homedir(), ".claude", "projects")) {
  const saida = [];
  if (!existsSync(pasta)) return saida;
  for (const proj of readdirSync(pasta)) {
    const dir = join(pasta, proj);
    let nomes; try { if (!statSync(dir).isDirectory()) continue; nomes = readdirSync(dir); } catch { continue; }
    for (const n of nomes) {
      if (!n.endsWith(".jsonl")) continue;
      const f = join(dir, n);
      let st; try { st = statSync(f); } catch { continue; }
      if (st.mtimeMs < desde) continue;
      let c = cacheCC.get(f);
      if (!c || c.mtime !== st.mtimeMs) {
        const ev = [];
        for (const l of readFileSync(f, "utf8").split("\n")) {
          if (!l.includes('"usage"')) continue;
          try {
            const j = JSON.parse(l);
            const u = j.message?.usage, t = Date.parse(j.timestamp);
            if (j.type === "assistant" && u && t) ev.push({ t, tokens: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) });
          } catch {}
        }
        c = { mtime: st.mtimeMs, eventos: ev }; cacheCC.set(f, c);
      }
      for (const e of c.eventos) if (e.t >= desde) saida.push(e);
    }
  }
  return saida;
}
/** Janela atual: começa no primeiro evento depois do fim da anterior e dura 5 h. */
export function janelaClaude(eventos, agora = Date.now()) {
  const ev = [...eventos].sort((a, b) => a.t - b.t);
  let inicio = null, tokens = 0, mensagens = 0;
  for (const e of ev) {
    if (inicio === null || e.t >= inicio + JANELA_MS) { inicio = e.t; tokens = 0; mensagens = 0; }
    tokens += e.tokens; mensagens++;
  }
  if (inicio === null || agora >= inicio + JANELA_MS) return { ativa: false, inicio: null, fim: inicio !== null ? inicio + JANELA_MS : null, tokens: 0, mensagens: 0 };
  return { ativa: true, inicio, fim: inicio + JANELA_MS, tokens, mensagens };
}

export function somarGemini(tipo, agora = Date.now()) {
  const u = ler();
  const dia = new Date(agora).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const d = (u[dia] ??= { chamadas: 0, entrada: 0, saida: 0, cache: 0, porModelo: {} });
  const g = (d.gemini ??= { sessoes: 0, falas: 0 });
  if (tipo === "sessao") g.sessoes++; else g.falas++;
  writeFileSync(ARQ, JSON.stringify(u, null, 2));
}

/** O que a tela de consumo do celular mostra. */
export function resumoUso({ cfg = {}, agora = Date.now() } = {}) {
  const desde = agora - 2 * JANELA_MS;
  const janela = janelaClaude([...eventosJarvis(desde), ...eventosClaudeCode(desde)], agora);
  const hoje = usoDoDia();
  const limJanela = cfg.limites?.tokensJanela ?? 200_000;
  const limGemini = cfg.ia?.gemini?.limiteSessoesDia ?? 50;
  const g = hoje.gemini ?? { sessoes: 0, falas: 0 };
  return {
    agora,
    claude: { janela, limiteJanela: limJanela, fracao: Math.min(1, janela.tokens / limJanela),
      hoje: { tokens: hoje.entrada + hoje.saida, chamadas: hoje.chamadas } },
    gemini: { ...g, limiteSessoes: limGemini, fracao: Math.min(1, g.sessoes / limGemini) },
  };
}
