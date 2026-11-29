// DESLIGAR O PC PELO CELULAR (com margem para desistir).
// Regras: confirmação explícita (o celular só manda depois de você segurar o botão 2 s),
// 1 pedido por minuto, bloqueado no Protocolo Zero, tudo no log de auditoria.
// O desligamento real é "shutdown /s /t 60": 60 s para cancelar ("shutdown /a").
import { execFile } from "node:child_process";
import { networkInterfaces } from "node:os";
import { registrar } from "./auditoria.mjs";
import { zeroAtivo } from "./protocolo-zero.mjs";

export const ESPERA_S = 60;
const INTERVALO_MS = 60_000;
let ultimo = 0;
let agendadoAte = 0;

// Em testes (JARVIS_DESLIGAR_FAKE=1) nada é executado de verdade.
const executar = (args) => new Promise((ok) => {
  if (process.env.JARVIS_DESLIGAR_FAKE === "1" || process.platform !== "win32") { registrar("pc_shutdown_simulado", { args }); return ok(true); }
  execFile("shutdown", args, { windowsHide: true }, (e) => ok(!e));
});

export function _zerar() { ultimo = 0; agendadoAte = 0; }

export async function desligarPc({ confirmado, origem = "rede", agora = Date.now() } = {}) {
  if (confirmado !== true) return { ok: false, motivo: "falta confirmação" };
  if (zeroAtivo()) { registrar("pc_desligar_negado", { origem, motivo: "protocolo zero" }); return { ok: false, motivo: "Protocolo Zero ativo" }; }
  if (agora - ultimo < INTERVALO_MS) return { ok: false, motivo: "aguarde um minuto entre pedidos" };
  ultimo = agora;
  const ok = await executar(["/s", "/t", String(ESPERA_S), "/c", "JARVIS: desligando em 60 segundos. Peça para cancelar no celular."]);
  if (ok) agendadoAte = agora + ESPERA_S * 1000;
  registrar("pc_desligar", { origem, ok });
  return ok ? { ok: true, emSegundos: ESPERA_S } : { ok: false, motivo: "o Windows recusou o desligamento" };
}

export async function cancelarDesligamento({ origem = "rede" } = {}) {
  const ok = await executar(["/a"]);
  agendadoAte = 0;
  registrar("pc_desligar_cancelado", { origem, ok });
  return { ok };
}

export const desligamentoAgendado = (agora = Date.now()) => agendadoAte > agora ? Math.ceil((agendadoAte - agora) / 1000) : 0;

/** MAC da placa com cabo (para o Wake-on-LAN do celular). Ignora placas virtuais. */
export function macDoPc() {
  if (process.env.JARVIS_RESERVA === "1") return null; // no celular: o MAC não é o do PC (o Wake-on-LAN usa o do PC)
  const virtual = /virtual|vmware|vbox|hyper-v|vethernet|loopback|wsl|bluetooth|tailscale|zerotier/i;
  for (const [nome, lista] of Object.entries(networkInterfaces())) {
    if (virtual.test(nome)) continue;
    const v4 = (lista ?? []).find((i) => i.family === "IPv4" && !i.internal && i.mac && i.mac !== "00:00:00:00:00:00");
    if (v4) return v4.mac.toUpperCase();
  }
  return null;
}
