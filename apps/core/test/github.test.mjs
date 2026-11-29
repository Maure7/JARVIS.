import { test } from "node:test";
import assert from "node:assert/strict";
const { lerCalendario, resumirCalendario, contribuicoesGithub, ultimosMeses } = await import("../src/github.mjs");

// pedaço no formato da página de contribuições do GitHub
const HTML = `<table><tbody><tr>
<td tabindex="0" data-ix="0" aria-selected="false" aria-describedby="contribution-graph-legend-level-0" style="width: 10px" data-date="2026-11-20" id="contribution-day-component-5-50" data-level="0" role="gridcell" data-view-component="true" class="ContributionCalendar-day"></td>
<tool-tip id="tooltip-1" for="contribution-day-component-5-50" popover="manual" data-direction="n" data-type="label" data-view-component="true" class="sr-only position-absolute">No contributions on November 20th.</tool-tip>
<td data-date="2026-11-21" id="contribution-day-component-6-50" data-level="2" class="ContributionCalendar-day"></td>
<tool-tip for="contribution-day-component-6-50" class="sr-only">4 contributions on November 21st.</tool-tip>
<td data-date="2026-11-22" id="contribution-day-component-0-51" data-level="1"></td>
<tool-tip for="contribution-day-component-0-51">1 contribution on November 22nd.</tool-tip>
<td data-date="2026-11-23" id="contribution-day-component-1-51" data-level="4"></td>
<tool-tip for="contribution-day-component-1-51">1,203 contributions on November 23rd.</tool-tip>
<td data-date="2026-11-24" id="contribution-day-component-2-51" data-level="0"></td>
<tool-tip for="contribution-day-component-2-51">No contributions on November 24th.</tool-tip>
</tr></tbody></table>`;

test("lê o calendário do GitHub (dia, nível e número exato)", () => {
  const d = lerCalendario(HTML);
  assert.deepEqual(d.map(x => [x.dia, x.n, x.nivel]), [["2026-11-20", 0, 0], ["2026-11-21", 4, 2], ["2026-11-22", 1, 1], ["2026-11-23", 1203, 4], ["2026-11-24", 0, 0]]);
  const r = resumirCalendario(d, "2026-11-24");
  assert.equal(r.total, 1208); assert.equal(r.semana, 1208);
  assert.equal(r.sequencia, 3);           // hoje zerado: conta até ontem
  assert.equal(r.maiorSequencia, 3); assert.equal(r.melhorDia.dia, "2026-11-23"); assert.equal(r.diasAtivos, 3);
});
test("busca só a página pública do usuário configurado e guarda em cache", async () => {
  const urls = [];
  const fetchFn = async u => (urls.push(u), { ok: true, text: async () => HTML });
  const cfg = { github: { usuario: "Maure7" } };
  const a = await contribuicoesGithub({ cfg, fetchFn, forcar: true });
  const b = await contribuicoesGithub({ cfg, fetchFn });
  assert.equal(a.total, 1208); assert.equal(b, a); assert.deepEqual(urls, ["https://github.com/users/Maure7/contributions"]);
  assert.equal((await contribuicoesGithub({ cfg: { github: { usuario: "../x" } }, fetchFn })).configurado, false);
});
test("card mostra só os últimos 6 meses, começando num domingo", () => {
  const dias = [];
  for (let d = new Date("2025-11-20T12:00:00Z"); d <= new Date("2026-11-26T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1))
    dias.push({ dia: d.toISOString().slice(0, 10), n: 1, nivel: 1 });
  const seis = ultimosMeses(dias, 6, "2026-11-26");
  assert.equal(seis[0].dia, "2026-05-24");                       // 26/05 recua até o domingo 24/05
  assert.equal(new Date(`${seis[0].dia}T12:00:00Z`).getUTCDay(), 0);
  assert.equal(seis.at(-1).dia, "2026-11-26");
  assert.equal(ultimosMeses(dias, 12, "2026-11-26")[0].dia, "2025-11-23");
});
