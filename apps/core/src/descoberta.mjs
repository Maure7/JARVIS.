// DESCOBERTA NA REDE DE CASA (UDP 7778)
// O app do celular manda "JARVIS?" para a rede; o cérebro responde com a porta.
// Só responde a endereços privados (rede de casa) e nunca envia o token.
import { createSocket } from "node:dgram";
import { registrar } from "./auditoria.mjs";

const PRIVADO = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/;

export function iniciarDescoberta({ porta = 7777, portaUdp = 7778 } = {}) {
  const sock = createSocket({ type: "udp4", reuseAddr: true });
  sock.on("message", (msg, rinfo) => {
    if (msg.toString("utf8").trim() !== "JARVIS?" || !PRIVADO.test(rinfo.address)) return;
    const resposta = Buffer.from(JSON.stringify({ jarvis: true, porta }));
    sock.send(resposta, rinfo.port, rinfo.address);
    registrar("descoberta", { de: rinfo.address });
  });
  sock.on("error", e => registrar("erro_servidor", { erro: `descoberta: ${e.message}` }));
  sock.bind(portaUdp);
  return sock;
}
