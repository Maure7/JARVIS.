// AGENDA: datas que o sistema já conhece (as mesmas do painel), respondidas na hora e sem IA.
// "quantos dias faltam pro TCC?" -> "Faltam 14 dias para a apresentação do TCC, no dia 8 de dezembro, às 9 e 20 da noite."
import { lerConfig } from "./config.mjs";

const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const eventos = cfg => (cfg?.agenda ?? []).filter(e => e?.nome && e?.quando && Array.isArray(e.palavras));
const dia = t => Date.parse(new Date(t).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }));

export function horaFalada(t) {
  const [h, m] = new Date(t).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).split(":").map(Number);
  if (h === 12 && !m) return "";   // 12:00 = data sem hora marcada
  const periodo = h < 5 ? "da madrugada" : h < 12 ? "da manhã" : h < 18 ? "da tarde" : "da noite";
  const h12 = h % 12 || 12;
  return `${h12 === 1 ? "à 1" : `às ${h12}`}${m ? ` e ${m}` : ""} ${periodo}`;
}
const dataFalada = t => new Date(t).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "numeric", month: "long" });

export function agendaParaTexto(cfg = lerConfig()) {
  const ev = eventos(cfg);
  if (!ev.length) return "";
  return "Agenda do Maurício (o sistema calcula os dias; não invente datas): " +
    ev.map(e => `${e.nome}, ${dataFalada(e.quando)}`).join("; ") + ".";
}

const PERGUNTA = /\b(quantos dias|quanto tempo|quanto falta|quando|que dia|qual (a|e a) data|falta(m)?|ja passou|e hoje|e amanha|data d)/;
export function responderAgenda(texto, persona, { cfg = lerConfig(), agora = Date.now() } = {}) {
  const t = norm(texto);
  if (!PERGUNTA.test(t)) return null;
  const e = eventos(cfg).find(ev => ev.palavras.some(p => new RegExp(`(^| )${norm(p)}( |$)`).test(t)));
  if (!e) return null;
  const quando = Date.parse(e.quando);
  const dias = Math.round((dia(quando) - dia(agora)) / 864e5);
  const hora = q => { const h = horaFalada(q); return h ? `, ${h}` : ""; };
  const fim = persona?.nome === "Mega Brain" ? "" : ", senhor";
  const sobre = `${e.nome.replace(/\s*\(.*\)$/, "")}`;
  if (quando < agora) return `${sobre[0].toUpperCase()}${sobre.slice(1)} já passou: foi em ${dataFalada(quando)}${fim}.`;
  if (dias === 0) return `${sobre[0].toUpperCase()}${sobre.slice(1)} é hoje${hora(quando)}${fim}.`;
  if (dias === 1) return `${sobre[0].toUpperCase()}${sobre.slice(1)} é amanhã${hora(quando)}${fim}.`;
  return `Faltam ${dias} dias para ${sobre}, no dia ${dataFalada(quando)}${hora(quando)}${fim}.`;
}
