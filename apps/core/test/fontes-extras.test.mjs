import { test } from "node:test";
import assert from "node:assert/strict";
const F = await import("../src/fontes-rapidas.mjs");
const J = { nome: "Jarvis" }, M = { nome: "Mega Brain" };
const agora = Date.parse("2026-11-25T19:00:00-03:00");

const FERIADOS = { 2026: [{ date: "2026-11-20", name: "Dia da consciência negra" }, { date: "2026-12-25", name: "Natal" }],
  2027: [{ date: "2027-01-01", name: "Confraternização mundial" }] };
const RSS = `<?xml version="1.0"?><rss><channel><title>GZH</title>
<item><title>Chuva forte atinge a Fronteira Oeste - GZH</title><link>https://news.google.com/a</link><pubDate>Wed, 25 Nov 2026 20:00:00 GMT</pubDate><source url="https://gauchazh.clicrbs.com.br">GZH</source></item>
<item><title><![CDATA[Inter confirma escalação &amp; treino - GZH]]></title><link>https://news.google.com/b</link><pubDate>Wed, 25 Nov 2026 21:00:00 GMT</pubDate><source url="x">GZH</source></item>
</channel></rss>`;
const PLATEIA = [{ date: "2026-11-25T17:52:20", link: "https://www.aplateia.com.br/a", title: { rendered: "Festival Binacional de Bandas come&#231;a no Parque Internacional" } },
  { date: "2026-11-25T17:07:18", link: "https://www.aplateia.com.br/b", title: { rendered: "Senador Fulano no Instagram" } },
  { date: "2026-11-25T16:51:43", link: "https://www.aplateia.com.br/c", title: { rendered: "Skatepark tem entrega prevista para 10 de dezembro" } }];
const fetchFn = async url => {
  if (url.includes("feriados/v1/")) { const ano = url.match(/v1\/(\d+)/)[1]; return { ok: true, json: async () => FERIADOS[ano] ?? [] }; }
  if (url.includes("taxas/v1")) return { ok: true, json: async () => [{ nome: "Selic", valor: 13.75 }, { nome: "CDI", valor: 13.65 }, { nome: "IPCA", valor: 4.63 }] };
  if (url.includes("news.google.com")) return { ok: true, text: async () => RSS };
  if (url.includes("aplateia.com.br/wp-json")) return { ok: true, json: async () => PLATEIA };
  throw new Error("url inesperada " + url);
};
const deps = { fetchFn };

test("detecção: feriado, taxas e notícias (sem confundir com clima)", () => {
  assert.ok(F.pareceFeriado("quando é o próximo feriado?"));
  assert.ok(F.pareceTaxa("quanto está a Selic?")); assert.ok(F.pareceTaxa("qual a inflação, o IPCA"));
  assert.ok(F.pareceNoticia("quais as notícias de hoje")); assert.ok(F.pareceNoticia("o que tem na Zero Hora"));
  assert.ok(!F.pareceNoticia("vai chover amanhã"));
});
test("feriados: próximo, amanhã e virada de ano", async () => {
  F._limparCache();
  assert.match(await F.responderFeriado("qual o próximo feriado", J, { deps, agora }), /Natal.*sexta-feira, 25 de dezembro.*30 dias.*Confraternização/);
  assert.match(await F.responderFeriado("amanhã é feriado?", M, { deps, agora }), /^Amanhã não é feriado nacional\.$/);
  assert.match(await F.responderFeriado("amanhã é feriado?", J, { deps, agora: Date.parse("2026-12-24T10:00:00-03:00") }), /Sim, amanhã é feriado: Natal, senhor/);
});
test("taxas: só as pedidas, em português falado", async () => {
  F._limparCache();
  assert.equal(await F.responderTaxa("quanto tá a selic", M, { deps }), "A Selic está em 13,75 por cento.");
  assert.match(await F.responderTaxa("selic e ipca", J, { deps }), /Selic.*13,75.*IPCA.*4,63 por cento, senhor\.$/);
});
test("RSS: lê título, link e data; limpa CDATA, entidades e o nome do jornal", () => {
  const itens = F.lerRss(RSS);
  assert.equal(itens.length, 2);
  assert.equal(itens[1].titulo, "Inter confirma escalação & treino - GZH");
  assert.ok(itens[0].data > 0);
});
test("notícias: GZH (mais recentes primeiro) + A Plateia (sem posts de Instagram)", async () => {
  F._limparCache();
  const r = await F.responderNoticias("quais as notícias de hoje?", J, { deps });
  assert.match(r, /^Na GZH: Inter confirma escalação & treino; Chuva forte atinge a Fronteira Oeste\. N'A Plateia: Festival Binacional de Bandas começa/);
  assert.doesNotMatch(r, /Instagram|- GZH/);
  const local = await F.responderNoticias("notícias de Livramento", M, { deps });
  assert.match(local, /^N'A Plateia: .*Skatepark/); assert.doesNotMatch(local, /GZH/);
  assert.match(await F.responderNoticias("o que tem na zero hora", J, { deps }), /^Na GZH/);
});
test("fonte fora do ar: devolve null (o pedido segue para a IA)", async () => {
  F._limparCache();
  const quebrado = { fetchFn: async () => { throw new Error("offline"); } };
  assert.equal(await F.responderNoticias("notícias", J, { deps: quebrado }), null);
  assert.equal(await F.responderFeriado("próximo feriado", J, { deps: quebrado }), null);
});
