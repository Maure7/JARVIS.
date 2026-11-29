// CORRETOR DE TRANSCRIÇÃO
// O reconhecimento de voz erra de jeitos previsíveis (vistos nos logs reais). Aqui corrigimos
// esses erros ANTES de interpretar o pedido: grátis, instantâneo e sem IA.
// Regras só mexem em contextos seguros (ex.: "leite" vira LED só junto de liga/desliga/luz).

const REGRAS = [
  // ---- nomes no começo da frase (chamado) ----
  [/^(\s*(ei|oi|ola|olá|e aí|fala)[,\s]+)?(jardim|jardins|jarbas|jarves|jervis|garvis|djarvis|jar vis|já vis|jarvi|járvis|charvis|chaves|jav[ií]s)\b(?!\s+(bot[aâ]nico|zool[oó]gico|municipal|p[uú]blico|infantil|suspenso|de inverno|d[eoa]s?\b|é bonito|está|esta|tá|ta\b))/i, (m, p1 = "") => `${p1}Jarvis`],
  [/\b(mega ?br[ae]i?[nm]|mega ?bren|mega ?brem|mega ?bran|mega ?brian|mega ?brein|megabr[ae]in|mega ?brain|me ?gabrain|mega ?bring?)\b/gi, "Mega Brain"],
  // ---- LED ----
  [/\bliquid ?edg?e?\b/gi, "liga a LED"],
  [/\b(liga|ligar|ligue|desliga|desligar|desligue|apaga|apague|acende|acenda)\s+(o|a|os|as)?\s*(leite|leites|lede|ledi|léd|lead|let|lady)\b/gi, (m, v, art) => `${v} a LED`],
  [/\b(leite|lede|ledi|lead)\s+(do quarto|azul|verde|vermelh\w*|branc\w*|rosa|roxa?)\b/gi, (m, l, resto) => `LED ${resto}`],
  [/\bdesligar?-?nos do quarto\b/gi, "desligar os LEDs do quarto"],
  [/\bliga-?nos do quarto\b/gi, "ligar os LEDs do quarto"],
  // ---- "anota" ouvido como "a nota" (só no começo do pedido e quando não é "a nota DA prova") ----
  [/^(\s*(?:(?:jarvis|mega brain)[,\s]+)?)(?:a nota|há nota|à nota|e nota|anotá)\b(?!\s+d[aeo]s?\b)/i, (m, p1 = "") => `${p1}anota`],
  // ---- outros vistos nos logs ----
  [/\bmudo\b(?=.*\b(tema|cor|luz|led)\b)/gi, "mude"],
  // "mude" ouvido como "Moodle" (o Whisper puxa para o nome do Moodle): só quando a frase é sobre cor/luz/tema
  [/\bmoodle\s+acord\w*\b/gi, "mude a cor"],
  [/\b(m[uú]dle|moodle)\b(?=.*\b(cor|luz|luzes|led|leds|tema|vermelh\w*|azul|verde|amarel\w*|roxa?|roxo|rosa|branc\w*|laranja|lilas|ciano)\b)(?!.*\b(trabalho|tarefa|prazo|entrega|prova|atividade)s?\b)/gi, "mude"],
  [/\bacord\b(?=\s+(para|pra|de)\b)/gi, "a cor"],
  [/\bm[uú]dulo\b|\bmoodo\b|\bmudo\b(?= de trabalho)/gi, "Moodle"],
];

export function corrigirTranscricao(texto) {
  let t = String(texto ?? "");
  for (const [re, troca] of REGRAS) t = t.replace(re, troca);
  return t.replace(/\s+/g, " ").trim();
}
