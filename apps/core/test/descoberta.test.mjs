import { test } from "node:test";
import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { iniciarDescoberta } from "../src/descoberta.mjs";

test("responde 'JARVIS?' com a porta e sem token", async () => {
  const srv = iniciarDescoberta({ porta: 7777, portaUdp: 47778 });
  await new Promise(r => srv.once("listening", r));
  const cli = createSocket("udp4");
  const resposta = await new Promise(res => { cli.on("message", m => res(JSON.parse(m))); cli.send("JARVIS?", 47778, "127.0.0.1"); });
  assert.deepEqual(resposta, { jarvis: true, porta: 7777 });
  cli.close(); srv.close();
});
test("ignora mensagens diferentes", async () => {
  const srv = iniciarDescoberta({ porta: 7777, portaUdp: 47779 });
  await new Promise(r => srv.once("listening", r));
  const cli = createSocket("udp4");
  const veio = await new Promise(res => { cli.on("message", () => res(true)); cli.send("oi", 47779, "127.0.0.1"); setTimeout(() => res(false), 300); });
  assert.equal(veio, false);
  cli.close(); srv.close();
});
