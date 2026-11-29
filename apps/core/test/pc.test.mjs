import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
process.env.JARVIS_DESLIGAR_FAKE = "1";
const pc = await import("../src/pc.mjs");
beforeEach(() => pc._zerar());
test("sem confirmação não desliga", async () => {
  assert.equal((await pc.desligarPc({})).ok, false);
  assert.equal((await pc.desligarPc({ confirmado: "true" })).ok, false);
});
test("confirmado desliga em 60 s, e o limite de 1 por minuto vale", async () => {
  const t = 1_000_000;
  assert.deepEqual(await pc.desligarPc({ confirmado: true, agora: t }), { ok: true, emSegundos: 60 });
  assert.equal(pc.desligamentoAgendado(t + 10_000), 50);
  assert.equal((await pc.desligarPc({ confirmado: true, agora: t + 30_000 })).ok, false);
  assert.equal((await pc.desligarPc({ confirmado: true, agora: t + 61_000 })).ok, true);
});
test("cancelar zera o agendamento", async () => {
  await pc.desligarPc({ confirmado: true });
  await pc.cancelarDesligamento();
  assert.equal(pc.desligamentoAgendado(), 0);
});
test("MAC tem formato válido ou é nulo", () => {
  const m = pc.macDoPc();
  assert.ok(m === null || /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(m));
});
