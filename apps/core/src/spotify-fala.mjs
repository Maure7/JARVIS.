// SPOTIFY PELO CHAT E PELA VOZ DO PC (o celular usa a ferramenta "spotify" do Gemini).
// "toca música" sem dizer onde nem o quê -> pergunta "Tocar no PC ou no celular? Alguma música ou playlist específica?"
// e a PRÓXIMA fala (até 60 s) completa o pedido. Controles: pausa, continua, próxima, anterior, volume.
import { spotifyFerramenta, spotifyConfigurado } from "./spotify.mjs";

const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const PEDE = /\bspotify\b|\b(toca|tocar|toque|coloca|colocar|coloque|bota|botar|poe|liga|ligar|quero ouvir|bota pra tocar)\b.{0,50}\b(musica|musicas|som|playlist|album|banda|artista|cancao)\b|\b(toca|toque|tocar|quero ouvir) (o|a|os|as|um|uma|alguma)? ?\w+/;
const CONTROLES = [
  [/\b(pausa|pause|pausar|para|parar|pare)\b.{0,12}\b(musica|spotify|som|de tocar)\b|\bpausa o spotify\b/, "pausar"],
  [/\b(continua|continuar|retoma|volta a tocar|despausa|solta)\b.{0,12}\b(musica|spotify|som)?\b/, "continuar"],
  [/\b(proxima|pula|pular|passa|avanca)\b.{0,8}\b(musica|faixa)\b|\bproxima musica\b/, "proxima"],
  [/\b(musica anterior|volta (uma|a) musica|faixa anterior)\b/, "anterior"],
  [/\bvolume\b.{0,25}\b(\d{1,3})\b/, "volume"],
  [/\b(que musica (e essa|ta tocando|esta tocando)|o que (ta|esta) tocando)\b/, "o_que_toca"],
];
const ONDE = t => /\b(pc|computador|desktop|notebook)\b/.test(t) ? "pc" : /\b(celular|telefone|a15|galaxy)\b/.test(t) ? "celular" : null;
const TANTO_FAZ = /\b(tanto faz|qualquer|nenhuma|nada especifico|o que (tava|estava) tocando|continua|aleatori\w*)\b/;
const TIPO = t => /\bplaylist\b/.test(t) ? "playlist" : /\b(album|disco)\b/.test(t) ? "album" : /\b(artista|banda|cantor\w*)\b/.test(t) ? "artista" : "qualquer";

/** O que tocar, sem as palavras do pedido: "coloca a playlist treino no pc" -> "treino" */
export function oQueTocar(texto) {
  return norm(texto)
    .replace(/^(jarvis|mega ?brain)\b/, "")
    .replace(/\b(toca|tocar|toque|coloca|colocar|coloque|bota|botar|poe|liga|ligar|quero ouvir|pra tocar|pra mim|por favor|ai)\b/g, " ")
    .replace(/\b(no|na|pelo|pela|em|do|da|o|a|os|as|um|uma|alguma|algum|ai)? ?(spotify|pc|computador|desktop|celular|telefone|a15|galaxy)\b/g, " ")
    .replace(/\b(a |o )?(playlist|musica|musicas|som|album|disco|artista|banda|cancao)( do| da| de)?\b/g, " ")
    .replace(/^\s*(de|do|da|o|a|os|as|uma|um)\s+/, "")
    .replace(/\s+/g, " ").trim();
}

let pendente = null; // { onde, busca, tipo, ate }

export async function spotifyNaFala(texto, persona, { ferramenta = spotifyFerramenta, agora = Date.now() } = {}) {
  if (!spotifyConfigurado()) return null;
  const t = norm(texto);
  const fim = persona?.nome === "Mega Brain" ? "." : ", senhor.";
  // resposta à pergunta anterior ("no pc", "a playlist treino", "tanto faz")
  if (pendente && pendente.ate > agora) {
    const antes = pendente; pendente = null;
    if (/^(nada|deixa|esquece|cancela|deixa pra la)\b/.test(t)) return { texto: "Tudo bem, fica sem música." };
    const pedido = { onde: ONDE(t) ?? antes.onde, busca: antes.busca ?? (TANTO_FAZ.test(t) ? "" : oQueTocar(texto)), tipo: antes.tipo !== "qualquer" ? antes.tipo : TIPO(t) };
    return tocarOuPerguntar(pedido, fim, ferramenta, agora);
  }
  pendente = null;
  for (const [re, acao] of CONTROLES) {
    if (!re.test(t)) continue;
    const r = await ferramenta(acao === "volume" ? { acao, volume: Number(re.exec(t)[1]) } : { acao });
    if (r.erro) return { texto: `Não consegui: ${r.erro}${fim}` };
    if (acao === "o_que_toca") return { texto: r.tocando ? `Tocando ${r.musica}, de ${r.artista}${r.aparelho ? `, no ${r.aparelho}` : ""}.` : `Nada tocando agora${fim}` };
    return { texto: { pausar: "Música pausada.", continuar: "Voltando a tocar.", proxima: "Próxima.", anterior: "Voltei uma.", volume: `Volume em ${Math.min(100, r.volume ?? Number(re.exec(t)[1]))}.` }[acao] ?? "Feito." };
  }
  if (!PEDE.test(t) || !/\b(spotify|musica|musicas|som|playlist|album|banda|artista|cancao|ouvir)\b/.test(t)) return null;
  const busca = oQueTocar(texto);
  return tocarOuPerguntar({ onde: ONDE(t), busca: busca || null, tipo: TIPO(t) }, fim, ferramenta, agora);
}

async function tocarOuPerguntar(p, fim, ferramenta, agora) {
  p = { ...p, onde: "pc" };   // por enquanto, só no PC
  if (!p.onde || p.busca == null) {
    pendente = { ...p, ate: agora + 60_000 };
    const pergunta = !p.onde && p.busca == null ? "Tocar no PC ou no celular? Alguma música ou playlist específica?"
      : !p.onde ? "Tocar no PC ou no celular?" : "Alguma música ou playlist específica, ou continuo o que estava tocando?";
    return { texto: pergunta, continuar: true };
  }
  const r = await ferramenta({ acao: "tocar", onde: p.onde, busca: p.busca || undefined, tipo: p.tipo });
  if (r.perguntar) { pendente = { ...p, onde: null, ate: agora + 60_000 }; return { texto: `${r.perguntar} Estão abertos: ${(r.dispositivos ?? []).join(", ")}.`, continuar: true }; }
  if (r.erro) return { texto: `Não consegui tocar: ${r.erro}${fim}` };
  return { texto: `Tocando ${r.tocando} no PC${fim}` };
}
export const _zerarFala = () => { pendente = null; };
