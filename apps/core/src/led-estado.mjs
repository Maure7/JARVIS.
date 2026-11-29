// ESTADO DA LED: o que a fita DEVERIA estar mostrando agora.
// Problema que resolve: o celular perde a conexão com o PC por alguns segundos (Wi-Fi, troca de rede, app reiniciado)
// e as ordens que chegaram nesse meio-tempo sumiam: a cor não ia, ou o pulso do Claude ficava para sempre.
// Agora cada ordem da LED ganha um número (seq). O celular diz qual foi o último que recebeu ao reconectar
// (/eventos?seq=N) e, se perdeu alguma coisa, recebe de volta o estado certo: cor ou efeito de base + sinal, se houver.
import { ouvir } from "./auditoria.mjs";

const ESTADO = ["cor", "ligar", "desligar", "efeito", "parar", "restaurar", "brilho"];
const VALIDADE_SEM_SEQ_MS = 15 * 60_000; // celular que acabou de abrir o app: só repõe se a última ordem for recente

let seq = 0, quando = 0, base = null, brilho = null, sinal = null;

export function anotarLed(ev) {
  if (ev?.tipo !== "led" || ev.entregue === false || !ESTADO.includes(ev.acao)) return;
  if (ev.aoVivo) { base = { acao: "cor", r: ev.r, g: ev.g, b: ev.b, brilho: ev.brilho }; return; } // arrastando a roda: sem número
  ev.seq = ++seq; quando = Date.now();
  const { quando: _q, tipo: _t, seq: _s, origem: _o, ...ordem } = ev;
  if (ev.acao === "brilho") { brilho = ev.valor; return; }
  if (ev.acao === "efeito" && ev.temporario) { sinal = ordem; return; }
  if (ev.acao === "restaurar") { sinal = null; return; }
  sinal = null; // qualquer ordem nova manda mais que o sinal (no celular, cor() também encerra o pulso)
  base = ordem;
}

/** Ordens para um celular que (re)conectou dizendo que recebeu até `seqDaPonte` (null = não sabe). */
export function estadoParaPonte(seqDaPonte, agora = Date.now()) {
  if (!seq || seqDaPonte === seq) return [];
  if (seqDaPonte == null && agora - quando > VALIDADE_SEM_SEQ_MS) return [];
  if (seqDaPonte != null && seqDaPonte > seq) { /* o PC reiniciou e o contador zerou: repõe tudo */ }
  const lista = [];
  if (base) lista.push({ tipo: "led", ...base, ...(brilho != null && base.acao !== "desligar" ? { brilho } : {}) });
  else if (!sinal) lista.push({ tipo: "led", acao: "restaurar" });
  if (brilho != null && base?.acao !== "cor" && base?.acao !== "efeito" && base?.acao !== "desligar") lista.push({ tipo: "led", acao: "brilho", valor: brilho });
  if (sinal) lista.push({ tipo: "led", ...sinal });
  return lista.map(o => ({ ...o, seq, replay: true }));
}

export const _zerar = () => { seq = 0; quando = 0; base = brilho = sinal = null; };
export const seqLed = () => seq;

ouvir(anotarLed); // registrado antes de qualquer conexão: o número já sai junto no evento para o celular
