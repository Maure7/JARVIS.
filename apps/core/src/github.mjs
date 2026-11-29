// GITHUB: o calendário PÚBLICO de contribuições (os quadradinhos do perfil), sem token e sem conta.
// Lê a mesma página que o github.com mostra no perfil. Só o nome de usuário vai na requisição.
// Conta commits, PRs, issues e revisões; contribuições em repositórios privados só aparecem se você
// ligou "Private contributions" no seu perfil do GitHub.
import { lerConfig } from "./config.mjs";
import { registrar } from "./auditoria.mjs";

const VALIDADE_MS = 30 * 60_000;
let cache = null; // { usuario, em, dados }

export function lerCalendario(html) {
  // dias: <td ... data-date="2026-11-24" id="contribution-day-component-0-12" data-level="2" ...>
  const dias = new Map();
  for (const m of html.matchAll(/<td\b[^>]*>/g)) {
    const tag = m[0];
    const data = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
    if (!data) continue;
    const nivel = Number(tag.match(/data-level="(\d)"/)?.[1] ?? 0);
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    dias.set(data, { dia: data, nivel, n: nivel ? null : 0, id });
  }
  // número exato: <tool-tip for="contribution-day-component-0-12">3 contributions on November 24th.</tool-tip>
  const porId = new Map([...dias.values()].filter(d => d.id).map(d => [d.id, d]));
  for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const d = porId.get(m[1]); if (!d) continue;
    const texto = m[2].trim();
    d.n = /^no contributions/i.test(texto) ? 0 : Number(texto.match(/^([\d,]+)\s+contribution/i)?.[1]?.replace(/,/g, "") ?? d.n);
  }
  const lista = [...dias.values()].sort((a, b) => a.dia.localeCompare(b.dia)).map(({ dia, nivel, n }) => ({ dia, nivel, n: n ?? nivel }));
  return lista;
}

export function resumirCalendario(dias, hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })) {
  const ate = dias.filter(d => d.dia <= hoje);
  const total = ate.reduce((s, d) => s + d.n, 0);
  const semana = ate.slice(-7).reduce((s, d) => s + d.n, 0);
  // sequência: dias seguidos com contribuição, terminando hoje (ou ontem, se hoje ainda está zerado)
  let seq = 0, i = ate.length - 1;
  if (i >= 0 && ate[i].n === 0) i--;
  for (; i >= 0 && ate[i].n > 0; i--) seq++;
  let maior = 0, corrida = 0;
  for (const d of ate) { corrida = d.n > 0 ? corrida + 1 : 0; maior = Math.max(maior, corrida); }
  const melhor = ate.reduce((m, d) => (d.n > m.n ? d : m), { dia: "", n: 0 });
  return { total, semana, sequencia: seq, maiorSequencia: maior, melhorDia: melhor, diasAtivos: ate.filter(d => d.n > 0).length };
}

// Só os últimos N meses (padrão 6), começando num domingo para a grade do card ficar alinhada.
export function ultimosMeses(dias, meses = 6, hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })) {
  const corte = new Date(`${hoje}T12:00:00Z`);
  corte.setUTCMonth(corte.getUTCMonth() - meses);
  corte.setUTCDate(corte.getUTCDate() - corte.getUTCDay());
  const desde = corte.toISOString().slice(0, 10);
  return dias.filter(d => d.dia >= desde);
}

export async function contribuicoesGithub({ cfg = lerConfig(), fetchFn = fetch, forcar = false } = {}) {
  const usuario = String(cfg.github?.usuario || "").trim();
  if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(usuario)) return { configurado: false };
  if (!forcar && cache?.usuario === usuario && Date.now() - cache.em < VALIDADE_MS) return cache.dados;
  const inicio = Date.now();
  try {
    const r = await fetchFn(`https://github.com/users/${encodeURIComponent(usuario)}/contributions`, {
      headers: { "user-agent": "jarvis-pessoal", accept: "text/html" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
    const todos = lerCalendario(await r.text());
    if (!todos.length) throw new Error("calendário vazio ou formato novo");
    const meses = Math.min(12, Math.max(1, Number(cfg.github?.meses) || 6));
    const dias = ultimosMeses(todos, meses);
    const dados = { configurado: true, usuario, perfil: `https://github.com/${usuario}`, meses, dias, ...resumirCalendario(dias), atualizado: Date.now() };
    cache = { usuario, em: Date.now(), dados };
    registrar("github_sincronizado", { dias: dias.length, ms: Date.now() - inicio });
    return dados;
  } catch (e) {
    registrar("github_erro", { erro: String(e.message).slice(0, 160) });
    if (cache?.usuario === usuario) return { ...cache.dados, desatualizado: true };
    return { configurado: true, usuario, erro: e.message };
  }
}
