// Tela de consumo: janela de 5 h do Claude (estimada) e contagem do Gemini.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const tmp = mkdtempSync(join(tmpdir(), "uso-"));
process.env.JARVIS_USO = join(tmp, "uso.json");
process.env.JARVIS_USO_EVENTOS = join(tmp, "ev.jsonl");
process.env.JARVIS_CLAUDE_PROJETOS = join(tmp, "projects");
const { janelaClaude, JANELA_MS, resumoUso, somarUso, somarGemini } = await import("../src/uso.mjs");
const H = 3600_000, T0 = Date.parse("2026-11-29T12:00:00Z");

test("janela começa na 1ª mensagem e dura 5 h", () => {
  const j = janelaClaude([{ t: T0, tokens: 100 }, { t: T0 + H, tokens: 50 }], T0 + 2 * H);
  assert.equal(j.ativa, true); assert.equal(j.inicio, T0); assert.equal(j.fim, T0 + JANELA_MS); assert.equal(j.tokens, 150);
});
test("depois de 5 h sem nada, a janela fechou (liberado)", () => {
  const j = janelaClaude([{ t: T0, tokens: 100 }], T0 + 6 * H);
  assert.equal(j.ativa, false); assert.equal(j.fim, T0 + JANELA_MS);
});
test("mensagem depois do fim abre uma janela nova", () => {
  const j = janelaClaude([{ t: T0, tokens: 100 }, { t: T0 + 5.5 * H, tokens: 7 }], T0 + 6 * H);
  assert.equal(j.inicio, T0 + 5.5 * H); assert.equal(j.tokens, 7);
});
test("resumo junta JARVIS + Claude Code e conta o Gemini", () => {
  const agora = Date.now();
  mkdirSync(join(tmp, "projects", "p1"), { recursive: true });
  writeFileSync(join(tmp, "projects", "p1", "s.jsonl"),
    JSON.stringify({ type: "assistant", timestamp: new Date(agora - H).toISOString(), message: { usage: { input_tokens: 1000, output_tokens: 500 } } }) + "\n");
  somarUso("haiku", { input_tokens: 10, output_tokens: 20 });
  somarGemini("sessao"); somarGemini("fala"); somarGemini("fala");
  const r = resumoUso({ cfg: { limites: { tokensJanela: 3060 } }, agora });
  assert.equal(r.claude.janela.ativa, true);
  assert.equal(r.claude.janela.tokens, 1530);
  assert.equal(r.claude.fracao, 0.5);
  assert.deepEqual([r.gemini.sessoes, r.gemini.falas], [1, 2]);
});
