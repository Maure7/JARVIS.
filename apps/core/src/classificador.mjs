// CLASSIFICADOR POR EMBEDDINGS: entende COMANDOS ditos de qualquer jeito em ~0,1–0,3 s, sem esperar o qwen3:4b (2–4 s).
// Como funciona: cada ação tem frases de exemplo. O modelo nomic-embed-text (Ollama, neste PC) transforma
// cada frase num vetor de números que representa o SIGNIFICADO. O pedido vira um vetor também, e a gente
// procura os exemplos mais parecidos (similaridade de cosseno). Se a ação vencedora for clara, executa;
// se houver dúvida (ou for conversa), devolve null e o pedido segue para a IA local, como antes.
// Os vetores dos exemplos são calculados uma vez e guardados em .jarvis/ (só refaz se os exemplos mudarem).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DADOS } from "./paths.mjs";
import { registrar } from "./auditoria.mjs";

const URL_OLLAMA = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
const urlLocal = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(URL_OLLAMA);
export const modeloEmbed = cfg => { const m = String(cfg?.ia?.modeloEmbed || "nomic-embed-text"); return /cloud/i.test(m) ? null : m; };
export const classificadorLigado = cfg => urlLocal && cfg?.ia?.classificador !== false && !!modeloEmbed(cfg);
const PREFIXO = "classification: "; // o nomic-embed-text pede um prefixo de tarefa

// "conversa" não é ação: são exemplos do que NÃO é comando (puxam a dúvida para a IA responder)
export const EXEMPLOS = {
  led_ligar: ["liga a luz", "acende a luz do quarto", "pode acender a fita", "quero luz aqui", "tá escuro, acende aí", "bota luz no quarto",
    "ilumina o quarto", "liga os leds", "acende as luzes por favor", "liga a lâmpada", "volta a luz"],
  led_desligar: ["apaga a luz", "desliga a fita", "pode apagar a luz", "vou dormir, apaga a luz", "desliga os leds", "chega de luz",
    "deixa o quarto escuro", "apaga as luzes", "corta a luz do quarto", "desliga a lâmpada", "apaga tudo aí"],
  led_cor: ["deixa a luz azul", "muda a cor pra vermelho", "coloca a luz verde", "bota um roxo na fita", "luz rosa", "quero a fita amarela",
    "troca a cor para laranja", "deixa a luz branca", "pinta o quarto de ciano", "cor lilás na luz", "deixa vermelhinho"],
  led_brilho: ["diminui a luz", "aumenta o brilho", "deixa a luz mais fraquinha", "luz no máximo", "brilho em trinta por cento",
    "essa luz tá muito forte", "abaixa um pouco a luz", "clareia mais o quarto", "deixa a luz bem baixinha", "sobe o brilho da fita"],
  led_efeito: ["deixa a luz pulsando", "coloca um gradiente na fita", "modo arco-íris", "faz a luz piscar", "efeito de festa na luz",
    "luz respirando em azul", "gradiente pôr do sol", "liga um efeito bonito na fita", "deixa a fita mudando de cor", "modo balada"],
  hora: ["que horas são", "me diz as horas", "hora certa", "que horas tem aí", "sabe que horas são", "qual o horário agora", "me fala a hora"],
  data: ["que dia é hoje", "qual a data de hoje", "hoje é dia quanto", "em que dia estamos", "que dia da semana é hoje", "me diz a data"],
  clima: ["vai chover amanhã", "como tá o tempo", "qual a temperatura agora", "previsão do tempo", "tá frio lá fora", "preciso de guarda-chuva hoje",
    "vai fazer sol no fim de semana", "quantos graus tá fazendo"],
  trabalhos: ["tenho trabalho pra entregar", "quais as tarefas do moodle", "o que tem pra fazer da faculdade", "prazos do moodle",
    "lista meus trabalhos", "tem alguma atividade pendente", "o que falta entregar no ifsul"],
  conversa: ["me conta uma piada", "quem foi Getúlio Vargas", "o que você acha do Inter", "como você está", "explica o que é uma API",
    "qual a capital da França", "me ajuda a escrever um e-mail", "obrigado", "bom dia", "o que é luz", "a luz do sol faz bem",
    "minha tela ficou azul", "como funciona um LED", "quanto é dois mais dois", "quem ganhou a copa de 2002", "qual é a cor do céu",
    "por que o céu é azul", "me recomenda um filme", "tô cansado hoje", "o que é um gradiente em CSS", "como deixar o código mais rápido"],
};
// Regras de segurança por ação: o classificador sugere, estas confirmam (evitam executar o comando errado).
// Dentro da família LED os vetores ficam muito parecidos ("liga" x "desliga"): aqui as palavras decidem.
const APAGAR = /\b(deslig\w*|apag\w*|escur\w*|fora|off|dormir|deitar|corta|chega de luz|sem luz)\b/;
const BRILHO = /\b(brilho|diminu\w*|aument\w*|frac\w*|forte|clar\w*|baix\w*|talo|maximo|minimo|intensidade|\d+ ?%|por cento)\b/;
const EFEITO = /\b(pulsa\w*|respira\w*|festa|balada|degrade|gradiente|efeito|arco ?iris|pisca\w*|mudando de cor|estrob\w*)\b/;
const LUZ = /\b(luz|luzes|leds?|fita|lampada|quarto|breu|escuro|acend\w*|apag\w*|ilumin\w*|enxergar)\b/;
const GUARDAS = {
  led_ligar: t => LUZ.test(t) && !APAGAR.test(t) && !BRILHO.test(t) && !EFEITO.test(t) || /\bbreu\b|\bta escuro\b/.test(t),
  led_desligar: t => APAGAR.test(t) && !EFEITO.test(t),
  led_brilho: t => BRILHO.test(t) && !APAGAR.test(t.replace(/\bescur\w*/g, "")),
  led_efeito: t => EFEITO.test(t),
  led_cor: t => /\b(vermelh\w*|verde\w*|azul\w*|amarel\w*|laranja\w*|rox\w*|rosa\w*|branc\w*|ciano|lilas|violeta|dourad\w*|turquesa|magenta|quente|fria|cor)\b/.test(t) && !EFEITO.test(t),
  hora: t => /\bhora/.test(t) && !/\b(em|no|na|nos|nas)\s+[a-z]{3,}/.test(t.replace(/\b(agora|aqui|ai)\b/g, "")) && !/\bfuso\b/.test(t),
  data: t => /\b(dia|data|hoje)\b/.test(t) && !/\b(natal|pascoa|carnaval|feriado|aniversario|tcc|prova|copa|eleic\w*)\b/.test(t),
  clima: t => /\b(chuv\w*|chove\w*|temperatura|graus|frio|calor|sol|previs\w*|casaco|guarda.?chuva|umid\w*|vento|nublad\w*|tempo (vai|amanha|hoje|agora|la fora|ta|esta|de amanha))\b/.test(t),
  trabalhos: t => /\b(trabalho\w*|tarefa\w*|moodle|faculdade|ifsul|entreg\w*|atividade\w*|prova\w*|prazo\w*)\b/.test(t),
};
const familia = acao => acao.startsWith("led_") ? "led" : acao;
// Calibrado em 25/11 com o nomic-embed-text de verdade (npm run testar-classificador): 30/34 certos, 0 comandos errados, ~30 ms
export const AJUSTES = { limiar: 0.78, margem: 0.01, vizinhos: 3, maxPalavras: 12 };

const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const unitario = v => { const n = Math.hypot(...v) || 1; return v.map(x => x / n); };
const cosseno = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

async function embedOllama(textos, { cfg, fetchFn = fetch, ms = 4000 } = {}) {
  const r = await fetchFn(`${URL_OLLAMA}/api/embed`, {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(ms),
    body: JSON.stringify({ model: modeloEmbed(cfg), input: textos.map(t => PREFIXO + t), keep_alive: String(cfg?.ia?.manterModelo ?? "10m") }),
  });
  if (!r.ok) throw new Error(`Ollama respondeu ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j.embeddings) || j.embeddings.length !== textos.length) throw new Error("resposta sem embeddings");
  return j.embeddings.map(unitario);
}

let base = null;          // { chave, itens: [{ acao, frase, v }] }
let preparando = null;
const chaveDos = (modelo, exemplos) => createHash("sha256").update(modelo + JSON.stringify(exemplos)).digest("hex").slice(0, 16);

export async function prepararClassificador({ cfg, embed, exemplos = EXEMPLOS, arquivo } = {}) {
  const modelo = modeloEmbed(cfg) ?? "teste";
  const chave = chaveDos(modelo, exemplos);
  if (base?.chave === chave) return base;
  if (preparando) return preparando;
  const arq = arquivo ?? join(DADOS, `embeddings-${modelo.replace(/[^a-z0-9.-]/gi, "_")}.json`);
  preparando = (async () => {
    try {
      if (existsSync(arq)) { const g = JSON.parse(readFileSync(arq, "utf8")); if (g.chave === chave) return (base = g); }
    } catch { /* arquivo velho ou corrompido: refaz */ }
    const pares = Object.entries(exemplos).flatMap(([acao, frases]) => frases.map(frase => ({ acao, frase })));
    const t0 = Date.now();
    const vetores = await (embed ?? (t => embedOllama(t, { cfg, ms: 60_000 })))(pares.map(p => norm(p.frase)));
    base = { chave, modelo, itens: pares.map((p, i) => ({ ...p, v: vetores[i].map(x => Math.round(x * 1e5) / 1e5) })) };
    try { writeFileSync(arq, JSON.stringify(base)); } catch {}
    registrar("classificador_pronto", { exemplos: pares.length, ms: Date.now() - t0 });
    return base;
  })().finally(() => { preparando = null; });
  return preparando;
}

// Decide a partir das similaridades: vence a ação com a maior média dos K exemplos mais próximos.
// A folga é contra a melhor ação de OUTRA família (liga x desliga não contam como dúvida: as guardas decidem).
export function decidir(similaridades, { limiar, margem, vizinhos } = AJUSTES) {
  const porAcao = new Map();
  for (const { acao, s } of similaridades) { if (!porAcao.has(acao)) porAcao.set(acao, []); porAcao.get(acao).push(s); }
  const notas = [...porAcao].map(([acao, ss]) => {
    const top = ss.sort((a, b) => b - a).slice(0, vizinhos);
    return { acao, nota: top.reduce((x, y) => x + y, 0) / top.length, melhor: top[0] };
  }).sort((a, b) => b.nota - a.nota);
  const [primeiro] = notas;
  if (!primeiro) return null;
  const outra = notas.find(n => familia(n.acao) !== familia(primeiro.acao));
  const folga = primeiro.nota - (outra?.nota ?? 0);
  const ok = primeiro.acao !== "conversa" && primeiro.melhor >= limiar && folga >= margem;
  return { acao: ok ? primeiro.acao : null, nota: +primeiro.nota.toFixed(3), melhor: +primeiro.melhor.toFixed(3), folga: +folga.toFixed(3),
    candidata: primeiro.acao, ranking: notas.slice(0, 6).map(n => [n.acao, +n.nota.toFixed(3)]) };
}

// Dentro da família LED, as palavras escolhem a ação certa entre as candidatas mais bem colocadas
function escolherNaFamilia(d, t) {
  if (!d?.acao) return d;
  if (familia(d.acao) !== "led") return GUARDAS[d.acao] && !GUARDAS[d.acao](t) ? { ...d, acao: null } : d;
  const candidatas = d.ranking.map(([a]) => a).filter(a => a.startsWith("led_"));
  const certa = candidatas.find(a => GUARDAS[a]?.(t));
  return { ...d, acao: certa ?? null };
}

/** Classifica um pedido curto. Devolve { acao, ... } quando tem certeza, ou null (segue para a IA). Nunca lança erro. */
let foraDoArAte = 0; // modelo não baixado ou Ollama fechado: tenta de novo só depois de 5 min (sem atrasar cada pedido)
export async function classificar(texto, { cfg, embed, ajustes = AJUSTES } = {}) {
  const t = norm(texto);
  if (!t || t.split(" ").length > ajustes.maxPalavras || (!embed && Date.now() < foraDoArAte)) return null;
  try {
    const t0 = Date.now();
    const b = await prepararClassificador({ cfg, embed });
    const [q] = await (embed ?? (x => embedOllama(x, { cfg, ms: 2500 })))([t]);
    const sims = b.itens.map(it => ({ acao: it.acao, s: cosseno(q, it.v) }));
    const d = escolherNaFamilia(decidir(sims, ajustes), t);
    if (!d) return null;
    return { ...d, ms: Date.now() - t0, ...(ajustes.brutas ? { sims } : {}) };
  } catch (e) {
    if (!embed && /fetch|ollama|abort|timeout|ECONN|not found/i.test(String(e.message))) foraDoArAte = Date.now() + 5 * 60_000;
    registrar("classificador_erro", { erro: String(e.message).slice(0, 120) });
    return null;
  }
}
export const _testes = { escolherNaFamilia, GUARDAS };
export const _zerar = () => { base = null; foraDoArAte = 0; };
