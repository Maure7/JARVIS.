// FONTES RÁPIDAS: dados ao vivo direto de serviços abertos e gratuitos, SEM IA (≈0,3–1 s em vez de 20–30 s no Claude).
//   clima   -> Open-Meteo (sem conta e sem chave; só as coordenadas da cidade saem do PC, como no app do celular)
//   moedas  -> AwesomeAPI (sem conta e sem chave; só o par de moedas sai do PC)
//   feriados e taxas (Selic, CDI, IPCA) -> BrasilAPI (aberta, sem chave)
//   notícias -> GZH (Google Notícias em RSS, filtrado pelo site da GZH) e A Plateia (API aberta do WordPress do jornal)
// Se o serviço falhar, devolve null e o pedido segue para o Claude como antes.
import { registrar } from "./auditoria.mjs";

const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const TZ = "America/Sao_Paulo";
const CASA = { cidade: "Sant'Ana do Livramento", lat: -30.8908, lon: -55.5328 };

async function buscarJson(url, { fetchFn = fetch, timeoutMs = 4000 } = {}) {
  const r = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": "jarvis-pessoal" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const cache = new Map(); // url -> { em, dados } (30 min: a previsão não muda a cada minuto)
async function buscarTexto(url, { fetchFn = fetch, timeoutMs = 5000 } = {}) {
  const r = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": "Mozilla/5.0 (jarvis-pessoal)" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
async function comCache(url, deps, ms = 30 * 60_000, texto = false) {
  const c = cache.get(url);
  if (c && Date.now() - c.em < ms) return c.dados;
  const dados = await (texto ? buscarTexto : buscarJson)(url, deps);
  cache.set(url, { em: Date.now(), dados });
  return dados;
}
export const _limparCache = () => cache.clear();

// ---------------- CLIMA ----------------
const PERGUNTA_CLIMA = /\b(chov\w*|chuv\w*|previsao|clima (hoje|amanha|de hoje|de amanha|la fora|agora|em|no|na|pra|para|do fim)|como (esta|ta|vai estar|fica|vai ficar) o (tempo|clima)|tempo (hoje|amanha|la fora|agora|vai)|temperatura|quantos graus|ta (fazendo )?(frio|calor)|vai (fazer|esfriar|esquentar)|faz (frio|calor)|frio (hoje|amanha|la fora)|calor (hoje|amanha)|guarda chuva|nublad\w*|garoa|tempestade|temporal|sol (hoje|amanha))\b/;
const SEM_CLIMA = /\b(com (frio|calor)|chuva de (ideia|meteoro)\w*|clima (do|da) (time|empresa|trabalho|relacao|casa))\b/;
export const pareceClima = texto => { const t = norm(texto); return PERGUNTA_CLIMA.test(t) && !SEM_CLIMA.test(t); };

const DIAS_SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const hojeSP = (agora = Date.now()) => new Date(agora).toLocaleDateString("sv-SE", { timeZone: TZ });
// índice do dia pedido na previsão (0 = hoje); também aceita o campo "dia" vindo da IA
export function diaPedido(texto, agora = Date.now()) {
  const t = norm(texto);
  if (/depois de amanha/.test(t)) return { i: 2, nome: "depois de amanhã" };
  if (/\bamanha\b/.test(t)) return { i: 1, nome: "amanhã" };
  if (/fim de semana|final de semana/.test(t)) {
    const hoje = new Date(hojeSP(agora) + "T12:00:00").getDay();
    const ate = (6 - hoje + 7) % 7;
    return { i: ate, fimDeSemana: true, nome: ate === 0 ? "neste fim de semana" : "no fim de semana" };
  }
  const d = DIAS_SEMANA.findIndex(n => new RegExp(`\\b${n}( feira)?\\b`).test(t));
  if (d >= 0) {
    const hoje = new Date(hojeSP(agora) + "T12:00:00").getDay();
    const i = (d - hoje + 7) % 7;
    const nomes = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
    return { i, nome: i === 0 ? "hoje" : i === 1 ? "amanhã" : `${d === 0 || d === 6 ? "no" : "na"} ${nomes[d]}` };
  }
  return { i: 0, nome: "hoje" };
}
const CIDADE_CASA = /\b(livramento|santana|sant ana|aqui|casa)\b/;
export function cidadePedida(texto) {
  const m = String(texto).match(/\b(?:em|no|na|pra|para)\s+((?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç'-]*|d[aeo]s?)(?:\s+(?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç'-]*|d[aeo]s?))*)/);
  if (!m) return null;
  const nome = m[1].replace(/\s+d[aeo]s?$/, "").trim();
  if (CIDADE_CASA.test(norm(nome)) || /^(Jarvis|Mega|Brain|Moodle)$/i.test(nome)) return null;
  return nome;
}

const CODIGOS = [[0, "céu limpo"], [1, "poucas nuvens"], [2, "parcialmente nublado"], [3, "nublado"], [48, "neblina"], [55, "garoa"],
  [57, "garoa gelada"], [61, "chuva fraca"], [63, "chuva"], [65, "chuva forte"], [67, "chuva gelada"], [77, "neve"],
  [80, "pancadas de chuva"], [82, "pancadas fortes de chuva"], [86, "neve"], [99, "trovoadas"]];
const descrever = c => (CODIGOS.find(([max]) => c <= max) ?? [0, "tempo instável"])[1];
const graus = n => `${Math.round(n)} graus`;

async function coordenadas(cidade, deps) {
  if (!cidade) return CASA;
  const g = await comCache(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cidade)}&count=1&language=pt&format=json`, deps, 7 * 864e5);
  const r = g.results?.[0];
  return r ? { cidade: r.name, lat: r.latitude, lon: r.longitude } : null;
}

export async function responderClima(texto, persona, { deps = {}, dia, cidade, agora = Date.now() } = {}) {
  const inicio = Date.now();
  try {
    const quando = dia ? diaPedido(dia, agora) : diaPedido(texto, agora);
    const lugar = await coordenadas(cidade ?? cidadePedida(texto), deps);
    if (!lugar) return null;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lugar.lat}&longitude=${lugar.lon}&timezone=${encodeURIComponent(TZ)}` +
      "&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum&forecast_days=7";
    const p = await comCache(url, deps);
    const d = p.daily;
    if (!d?.time?.length) return null;
    const i0 = Math.max(0, d.time.indexOf(hojeSP(agora)));
    const dias = quando.fimDeSemana ? [quando.i, quando.i + 1] : [quando.i];
    const idx = dias.map(i => i0 + i).filter(i => i < d.time.length);
    if (!idx.length) return null;
    const onde = lugar === CASA ? "" : ` em ${lugar.cidade}`;
    const chance = Math.max(...idx.map(i => d.precipitation_probability_max[i] ?? 0));
    const mm = Math.max(...idx.map(i => d.precipitation_sum[i] ?? 0));
    const min = Math.min(...idx.map(i => d.temperature_2m_min[i])), max = Math.max(...idx.map(i => d.temperature_2m_max[i]));
    const ceu = descrever(Math.max(...idx.map(i => d.weather_code[i])));
    const quandoTxt = quando.nome[0].toUpperCase() + quando.nome.slice(1);
    const sobreChuva = /\b(chov|chuv|guarda chuva|temporal|tempestade|garoa)/.test(norm(texto));
    let fala;
    if (sobreChuva) {
      const vai = chance >= 60 || mm >= 2 ? "Sim, deve chover" : chance >= 30 ? "Pode chover" : "Não deve chover";
      fala = `${vai}${onde} ${quando.nome}: ${chance}% de chance${mm >= 1 ? `, cerca de ${Math.round(mm)} milímetro${Math.round(mm) === 1 ? "" : "s"}` : ""}, entre ${Math.round(min)} e ${graus(max)}`;
    } else {
      const agoraTxt = quando.i === 0 && !quando.fimDeSemana && p.current ? `Agora faz ${graus(p.current.temperature_2m)}. ` : "";
      fala = `${agoraTxt}${quandoTxt}${onde}: ${ceu}, entre ${Math.round(min)} e ${graus(max)}${chance >= 20 ? `, ${chance}% de chance de chuva` : ""}`;
    }
    registrar("fonte_rapida", { fonte: "open-meteo", ms: Date.now() - inicio, cidade: lugar.cidade });
    return `${fala}${persona?.nome === "Mega Brain" ? "." : ", senhor."}`;
  } catch (e) {
    registrar("fonte_rapida_erro", { fonte: "open-meteo", erro: String(e.message).slice(0, 120) });
    return null;
  }
}

// ---------------- MOEDAS ----------------
const MOEDAS = [[/\bdolar(es)?\b/, "USD", "O dólar"], [/\beuros?\b/, "EUR", "O euro"], [/\bpesos? argentinos?\b/, "ARS", "O peso argentino"],
  [/\bpesos? uruguaios?\b|\bpeso\b(?!.* argentin)/, "UYU", "O peso uruguaio"], [/\blibras?\b/, "GBP", "A libra"], [/\bbitcoin\b/, "BTC", "O bitcoin"]];
export const pareceCotacao = texto => /\b(cotacao|quanto (ta|esta|custa|vale)|preco|valor|a quanto)\b/.test(norm(texto)) && MOEDAS.some(([re]) => re.test(norm(texto)))
  || /\b(dolar|euro|bitcoin)\b.*\b(hoje|agora)\b/.test(norm(texto));
const reais = v => {
  if (v >= 1000) return `${Math.round(v).toLocaleString("pt-BR")} reais`;
  const r = Math.floor(v), c = Math.round((v - r) * 100);
  if (r === 0) return `${c} centavos`;
  return `${r} rea${r === 1 ? "l" : "is"}${c ? ` e ${c} centavos` : ""}`;
};
export async function responderCotacao(texto, persona, { deps = {} } = {}) {
  const t = norm(texto);
  const achadas = MOEDAS.filter(([re]) => re.test(t));
  if (!achadas.length) return null;
  const inicio = Date.now();
  try {
    const pares = achadas.map(([, c]) => `${c}-BRL`).join(",");
    const j = await comCache(`https://economia.awesomeapi.com.br/json/last/${pares}`, deps, 5 * 60_000);
    const partes = achadas.map(([, c, nome]) => {
      const v = Number(j[`${c}BRL`]?.bid);
      if (!Number.isFinite(v)) return null;
      // moeda que vale centavos de real (peso argentino): fala o valor de mil unidades
      if (v < 0.1) return `mil ${{ ARS: "pesos argentinos", UYU: "pesos uruguaios" }[c] ?? c} valem ${reais(v * 1000)}`;
      return `${nome} está ${reais(v)}`;
    }).filter(Boolean);
    if (!partes.length) return null;
    registrar("fonte_rapida", { fonte: "awesomeapi", ms: Date.now() - inicio });
    const frase = partes.map((p, i) => i ? p.replace(/^(O|A) /, m => m.toLowerCase()) : p.replace(/^m/, "M")).join(" e ");
    return `${frase}${persona?.nome === "Mega Brain" ? "." : ", senhor."}`;
  } catch (e) {
    registrar("fonte_rapida_erro", { fonte: "awesomeapi", erro: String(e.message).slice(0, 120) });
    return null;
  }
}

// ---------------- FERIADOS (BrasilAPI) ----------------
export const pareceFeriado = texto => /\bferiado\w*\b/.test(norm(texto));
const dataFalada = iso => new Date(`${iso}T12:00:00-03:00`).toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
export async function proximosFeriados({ deps = {}, agora = Date.now(), quantos = 3 } = {}) {
  const hoje = hojeSP(agora), ano = Number(hoje.slice(0, 4));
  const lista = [];
  for (const a of [ano, ano + 1]) lista.push(...await comCache(`https://brasilapi.com.br/api/feriados/v1/${a}`, deps, 7 * 864e5));
  return lista.filter(f => f.date >= hoje).sort((a, b) => a.date.localeCompare(b.date)).slice(0, quantos);
}
export async function responderFeriado(texto, persona, { deps = {}, agora = Date.now() } = {}) {
  const t = norm(texto), inicio = Date.now(), fim = persona?.nome === "Mega Brain" ? "." : ", senhor.";
  try {
    const prox = await proximosFeriados({ deps, agora, quantos: 3 });
    if (!prox.length) return null;
    registrar("fonte_rapida", { fonte: "brasilapi-feriados", ms: Date.now() - inicio });
    const hoje = hojeSP(agora), amanha = hojeSP(agora + 864e5);
    if (/\bamanha\b/.test(t)) { const f = prox.find(x => x.date === amanha); return f ? `Sim, amanhã é feriado: ${f.name}${fim}` : `Amanhã não é feriado nacional${fim}`; }
    if (/\bhoje\b/.test(t)) { const f = prox.find(x => x.date === hoje); return f ? `Sim, hoje é feriado: ${f.name}${fim}` : `Hoje não é feriado nacional${fim}`; }
    const [f, g] = prox;
    const dias = Math.round((Date.parse(f.date) - Date.parse(hoje)) / 864e5);
    const quando = dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `${dataFalada(f.date)}, daqui a ${dias} dias`;
    return `O próximo feriado é ${f.name}, ${quando}${g ? `. Depois, ${g.name}, ${dataFalada(g.date)}` : ""}${fim}`;
  } catch (e) {
    registrar("fonte_rapida_erro", { fonte: "brasilapi-feriados", erro: String(e.message).slice(0, 120) });
    return null;
  }
}

// ---------------- TAXAS: Selic, CDI, IPCA (BrasilAPI) ----------------
export const pareceTaxa = texto => /\b(selic|cdi|ipca|inflacao|taxa de juros|juros basicos)\b/.test(norm(texto));
const pct = v => `${String(Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 }))} por cento`;
export async function responderTaxa(texto, persona, { deps = {} } = {}) {
  const t = norm(texto), inicio = Date.now(), fim = persona?.nome === "Mega Brain" ? "." : ", senhor.";
  try {
    const taxas = await comCache("https://brasilapi.com.br/api/taxas/v1", deps, 6 * 36e5);
    const valor = n => taxas.find(x => norm(x.nome) === n)?.valor;
    const pedidas = [["selic", "A Selic está em", /\b(selic|taxa de juros|juros basicos)\b/], ["cdi", "O CDI está em", /\bcdi\b/],
      ["ipca", "O IPCA, a inflação em 12 meses, está em", /\b(ipca|inflacao)\b/]].filter(([, , re]) => re.test(t));
    const partes = pedidas.map(([n, frase]) => Number.isFinite(valor(n)) ? `${frase} ${pct(valor(n))}` : null).filter(Boolean);
    if (!partes.length) return null;
    registrar("fonte_rapida", { fonte: "brasilapi-taxas", ms: Date.now() - inicio });
    return `${partes.join(". ")}${fim}`;
  } catch (e) {
    registrar("fonte_rapida_erro", { fonte: "brasilapi-taxas", erro: String(e.message).slice(0, 120) });
    return null;
  }
}

// ---------------- NOTÍCIAS: GZH e A Plateia ----------------
const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const limparTexto = s => String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "")
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (m, n) => ENTIDADES[n]).replace(/\s+/g, " ").trim();
// RSS sem dependências: título, link e data de cada <item>
export function lerRss(xml) {
  return [...String(xml ?? "").matchAll(/<item\b[\s\S]*?<\/item>/g)].map(([item]) => {
    const campo = n => limparTexto(item.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)<\\/${n}>`))?.[1]);
    return { titulo: campo("title"), link: campo("link"), data: Date.parse(campo("pubDate")) || 0, fonte: campo("source") };
  }).filter(n => n.titulo);
}
const tirarFonte = (titulo, fonte) => titulo.replace(new RegExp(`\\s+[-–|]\\s+(${(fonte || "GZH").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}|GZH|GaúchaZH|Gaúcha ZH)\\s*$`, "i"), "").trim();
const SO_REDE_SOCIAL = /\bno (instagram|facebook|twitter|x|tiktok)\b/i;

export async function noticiasGzh({ deps = {}, quantas = 5 } = {}) {
  const url = "https://news.google.com/rss/search?q=site:gauchazh.clicrbs.com.br+when:1d&hl=pt-BR&gl=BR&ceid=BR:pt-419";
  const itens = lerRss(await comCache(url, deps, 20 * 60_000, true));
  return itens.sort((a, b) => b.data - a.data).slice(0, quantas).map(n => ({ titulo: tirarFonte(n.titulo, n.fonte), link: n.link, data: n.data, jornal: "GZH" }));
}
export async function noticiasPlateia({ deps = {}, quantas = 5 } = {}) {
  const url = "https://www.aplateia.com.br/wp-json/wp/v2/posts?per_page=12&_fields=title,link,date";
  const posts = await comCache(url, deps, 20 * 60_000);
  return (Array.isArray(posts) ? posts : []).map(p => ({ titulo: limparTexto(p.title?.rendered), link: p.link, data: Date.parse(`${p.date}-03:00`) || 0, jornal: "A Plateia" }))
    .filter(n => n.titulo && !SO_REDE_SOCIAL.test(n.titulo)).slice(0, quantas);
}
export const pareceNoticia = texto => /\b(noticia\w*|manchete\w*|o que (ta|esta) acontecendo|novidades d[aeo]|aconteceu (hoje|em livramento|na cidade))\b/.test(norm(texto))
  || /\b(zero hora|gzh|gaucha zh|a plateia|plateia)\b/.test(norm(texto));
export async function responderNoticias(texto, persona, { deps = {} } = {}) {
  const t = norm(texto), inicio = Date.now(), fim = persona?.nome === "Mega Brain" ? "" : ", senhor";
  const soPlateia = /\b(plateia|livramento|da cidade|daqui|local\w*|fronteira)\b/.test(t);
  const soGzh = /\b(zero hora|gzh|gaucha|rio grande do sul|do estado|do rs)\b/.test(t) && !soPlateia;
  const [gzh, plateia] = await Promise.all([
    soPlateia ? [] : noticiasGzh({ deps, quantas: soGzh ? 3 : 2 }).catch(e => (registrar("fonte_rapida_erro", { fonte: "gzh", erro: String(e.message).slice(0, 120) }), [])),
    soGzh ? [] : noticiasPlateia({ deps, quantas: soPlateia ? 3 : 2 }).catch(e => (registrar("fonte_rapida_erro", { fonte: "aplateia", erro: String(e.message).slice(0, 120) }), [])),
  ]);
  if (!gzh.length && !plateia.length) return null;
  registrar("fonte_rapida", { fonte: "noticias", ms: Date.now() - inicio, gzh: gzh.length, plateia: plateia.length });
  const bloco = (nome, l) => l.length ? `${nome}: ${l.map(n => n.titulo.replace(/[.!]+$/, "")).join("; ")}.` : "";
  return [bloco("Na GZH", gzh), bloco("N'A Plateia", plateia)].filter(Boolean).join(" ") + (fim ? ` Quer que eu detalhe alguma${fim}?` : " Quer que eu fale de alguma?");
}

// Tenta as fontes rápidas para um pedido (texto livre). null = nenhuma serve.
export async function responderAoVivo(texto, persona, opcoes = {}) {
  if (pareceClima(texto) || opcoes.forcarClima) return responderClima(texto, persona, opcoes);
  if (pareceCotacao(texto)) return responderCotacao(texto, persona, opcoes);
  if (pareceTaxa(texto)) return responderTaxa(texto, persona, opcoes);
  if (pareceFeriado(texto)) return responderFeriado(texto, persona, opcoes);
  if (pareceNoticia(texto)) return responderNoticias(texto, persona, opcoes);
  return null;
}
