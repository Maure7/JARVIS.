// Registro de tudo que o Jarvis faz: um arquivo JSONL por dia.
// Também avisa quem estiver ouvindo (o painel "ao vivo" do dashboard).
import { appendFileSync, readdirSync, rmSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { DADOS } from "./paths.mjs";

const PASTA = join(DADOS, "auditoria");
const ouvintes = new Set();
export const ouvir = fn => { ouvintes.add(fn); return () => ouvintes.delete(fn); };

export function registrar(tipo, dados = {}) {
  const evento = { quando: new Date().toISOString(), tipo, ...dados };
  const dia = evento.quando.slice(0, 10);
  try { appendFileSync(join(PASTA, `${dia}.jsonl`), JSON.stringify(evento) + "\n"); } catch {}
  for (const fn of ouvintes) { try { fn(evento); } catch {} }
  return evento;
}

// Avisa quem está ouvindo (celular, painel) SEM gravar no arquivo de log.
// Para comandos que se repetem muito, como arrastar a roda de cores.
export function emitir(tipo, dados = {}) {
  const evento = { quando: new Date().toISOString(), tipo, ...dados };
  for (const fn of ouvintes) { try { fn(evento); } catch {} }
  return evento;
}

// Histórico de 7 dias: apaga arquivos mais antigos
export function limparAntigos(dias = 7) {
  const limite = Date.now() - dias * 864e5;
  for (const f of readdirSync(PASTA)) {
    const t = Date.parse(f.slice(0, 10));
    if (t && t < limite) { try { rmSync(join(PASTA, f)); } catch {} }
  }
}

// Histórico para a janela de logs: eventos dos últimos dias, mais novos primeiro.
export function historico({ dias = 7, limite = 1000 } = {}) {
  const arquivos = readdirSync(PASTA).filter(f => f.endsWith(".jsonl")).sort().reverse().slice(0, dias);
  const eventos = [];
  for (const f of arquivos) {
    const linhas = readFileSync(join(PASTA, f), "utf8").trim().split("\n").reverse();
    for (const l of linhas) {
      if (!l) continue;
      try { eventos.push(JSON.parse(l)); } catch {}
      if (eventos.length >= limite) return eventos;
    }
  }
  return eventos;
}
