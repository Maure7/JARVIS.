// EFEITOS DA LED: o que a fita sabe fazer sozinha (efeitos de fábrica) e o que o Jarvis faz por software
// (pulso e gradientes com QUALQUER cor). Quem anima é o celular: recebe a receita e manda ~25 quadros/s.
//
// Fita BJ_LED (MohuanLED), protocolo em docs/protocolo-led.md:
//   69 96 LL CC ...   LL = tamanho do que vem depois, CC = comando
//   02 01 xx          liga (01) / desliga (00)
//   05 02 R G B M     cor (canais 0x00-0x8C, M = maior canal)
//   03 03 ID VV       efeito de fábrica ID (0x00-0x15), velocidade VV (01 rápido ... 0A lento)
// A fita é de UMA cor por vez (não endereçável): "gradiente" aqui é a cor mudando suavemente no tempo.

export const NATIVOS = [
  ["ciclo de cores", 0x00], ["vermelho suave", 0x01], ["verde suave", 0x02], ["azul suave", 0x03], ["amarelo suave", 0x04],
  ["ciano suave", 0x05], ["magenta suave", 0x06], ["branco suave", 0x07], ["vermelho e verde", 0x08], ["vermelho e azul", 0x09],
  ["verde e azul", 0x0a], ["arco-íris suave", 0x0b], ["estrobo colorido", 0x0c], ["estrobo vermelho", 0x0d], ["estrobo verde", 0x0e],
  ["estrobo azul", 0x0f], ["estrobo amarelo", 0x10], ["estrobo ciano", 0x11], ["estrobo magenta", 0x12], ["estrobo branco", 0x13],
  ["saltos de cor", 0x14], ["saltos RGB", 0x15],
].map(([nome, id]) => ({ nome, id }));

// Gradientes do Jarvis (podem ser trocados ou ampliados em "led.gradientes" no config)
export const GRADIENTES = {
  "por do sol": [[255, 60, 0], [255, 0, 70], [120, 0, 160]],
  oceano: [[0, 40, 255], [0, 200, 220], [0, 255, 140]],
  aurora: [[0, 255, 120], [0, 160, 255], [170, 0, 255]],
  fogo: [[255, 0, 0], [255, 70, 0], [255, 140, 0]],
  floresta: [[0, 255, 40], [80, 255, 0], [0, 140, 60]],
  cyber: [[0, 230, 255], [255, 0, 200]],
  colorado: [[255, 0, 0], [255, 255, 255]],
  "arco iris": [[255, 0, 0], [255, 140, 0], [255, 255, 0], [0, 255, 0], [0, 140, 255], [140, 0, 255]],
};

// Sinal de atenção (Claude usando o computador ou pedindo permissão): #FF0700 pulsando
export const SINAL_ATENCAO = { tipo: "pulso", cor: [0xff, 0x07, 0x00], periodo: 1600, minimo: 8 };
export const SINAL_LIMITE_MS = 10 * 60_000; // sem "fim" em 10 min, a luz volta ao normal sozinha

const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const num = (v, min, max, padrao) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : padrao; };
const corOk = c => Array.isArray(c) && c.length === 3 ? c.map(v => num(v, 0, 255, 0)) : null;
export const gradientesDo = cfg => ({ ...GRADIENTES, ...Object.fromEntries(Object.entries(cfg?.led?.gradientes ?? {}).map(([k, v]) => [norm(k), v])) });

// Receita vinda do painel/voz -> receita segura (limites para a fita e para o Bluetooth)
export function validarEfeito(e) {
  if (!e || typeof e !== "object") return null;
  if (e.tipo === "pulso") {
    const cor = corOk(e.cor);
    return cor && { tipo: "pulso", cor, periodo: num(e.periodo, 400, 10_000, 1600), minimo: num(e.minimo, 0, 90, 8) };
  }
  if (e.tipo === "gradiente") {
    const cores = (Array.isArray(e.cores) ? e.cores : []).slice(0, 8).map(corOk).filter(Boolean);
    if (cores.length < 2) return null;
    return { tipo: "gradiente", cores, transicao: num(e.transicao, 300, 30_000, 3000), pausa: num(e.pausa, 0, 30_000, 0), vaivem: e.vaivem === true };
  }
  if (e.tipo === "nativo") {
    const id = num(e.id, 0, 0x15, -1);
    return id < 0 || !Number.isFinite(Number(e.id)) ? null : { tipo: "nativo", id, velocidade: num(e.velocidade, 1, 10, 4) };
  }
  return null;
}

const VELOCIDADE = t => /\b(bem devagar|lenta|lento|devagar|calm\w*|suave)\b/.test(t) ? "lento" : /\b(rapid\w*|ligeir\w*|depressa|festa|balada)\b/.test(t) ? "rapido" : "normal";

// "deixa a luz pulsando em azul", "gradiente pôr do sol", "modo arco-íris", "luz piscando vermelho"
// Cores citadas, na ordem em que aparecem ("do vermelho para o azul" -> vermelho, azul). Sem repetir.
export function coresNaOrdem(texto, corDoTexto) {
  const achar = partes => {
    const achadas = [];
    for (const p of partes) { const c = corDoTexto(p); if (c && !achadas.some(x => x.nome === c.nome)) achadas.push(c); }
    return achadas;
  };
  // por pedaços ("verde limão" fica inteiro) e palavra por palavra ("vermelho cru azul", "vermelho, roxo e azul"):
  // vale a leitura que achou mais cores; no empate, a por pedaços
  const porPedaco = achar(norm(texto).split(/ (?:para|pra|pro|ate|e|com|ao|depois|entao|ou) /));
  const porPalavra = achar(norm(texto).split(" "));
  return porPalavra.length > porPedaco.length ? porPalavra : porPedaco;
}
const listaFalada = nomes => nomes.length === 2 ? `de ${nomes[0]} para ${nomes[1]}` : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;

export function efeitoDoTexto(texto, corDoTexto, cfg) {
  const t = norm(texto), vel = VELOCIDADE(t);
  if (/\b(para|parar|pare|tira|tirar|chega de|sem)\b.*\b(efeito|pisca\w*|pulsa\w*|gradiente|degrade|arco ?iris|estrob\w*|respira\w*)\b/.test(t)) return { tipo: "parar" };
  const grads = gradientesDo(cfg);
  const nomeGrad = Object.keys(grads).sort((a, b) => b.length - a.length).find(n => t.includes(n) || t.includes(n.replace(/ /g, "")));
  // "gradiente do vermelho para o azul", "degradê azul e verde": gradiente com as cores citadas
  if (!nomeGrad && /\b(gradiente|degrade|transic\w*|mistura\w*)\b/.test(t)) {
    const cores = coresNaOrdem(texto, corDoTexto).slice(0, 6);
    if (cores.length >= 2) {
      const transicao = vel === "lento" ? 6000 : vel === "rapido" ? 1200 : 3000;
      return { tipo: "gradiente", nome: listaFalada(cores.map(c => c.nome)), cores: cores.map(c => c.rgb), transicao, pausa: 0, vaivem: cores.length === 2 };
    }
  }
  if (/\b(arco ?iris|festa|balada)\b/.test(t) && !/\b(gradiente|degrade)\b/.test(t)) return { tipo: "nativo", id: 0x00, velocidade: vel === "rapido" ? 2 : vel === "lento" ? 8 : 4 };
  if (nomeGrad && /\b(gradiente|degrade|efeito|modo|transic\w*)\b/.test(t)) {
    const transicao = vel === "lento" ? 6000 : vel === "rapido" ? 1200 : 3000;
    return { tipo: "gradiente", nome: nomeGrad, cores: grads[nomeGrad], transicao, pausa: 0, vaivem: false };
  }
  if (/\b(pulsa\w*|pulsar|respira\w*|batendo|pulso)\b/.test(t)) {
    const cor = corDoTexto(texto);
    return { tipo: "pulso", cor: cor?.rgb ?? [255, 255, 255], nomeCor: cor?.nome, periodo: vel === "lento" ? 3200 : vel === "rapido" ? 800 : 1600, minimo: 8 };
  }
  if (/\b(pisca\w*|estrob\w*|flash)\b/.test(t)) {
    const nomeCor = corDoTexto(texto)?.nome;
    const ids = { vermelho: 0x0d, verde: 0x0e, azul: 0x0f, amarelo: 0x10, ciano: 0x11, magenta: 0x12, rosa: 0x12, branco: 0x13 };
    return { tipo: "nativo", id: ids[nomeCor] ?? 0x0c, velocidade: vel === "lento" ? 7 : vel === "rapido" ? 1 : 3 };
  }
  return null;
}
