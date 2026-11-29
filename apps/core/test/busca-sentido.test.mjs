import { test } from "node:test";
import assert from "node:assert/strict";
const { pedacos, buscarPorSentido, atualizarSentido, _zerarSentido } = await import("../src/busca-sentido.mjs");

// "modelo" de mentira: vetor por tema (tcc, dinheiro, música), só para testar a mecânica
const TEMAS = [/tcc|artigo|foux|orientador/i, /gast|mercado|dinheiro|conta/i, /musica|spotify|playlist/i];
const embed = async textos => textos.map(t => { const v = TEMAS.map(re => (re.test(t) ? 1 : 0)); return v.some(Boolean) ? v : [0.1, 0.1, 0.1]; });
const cfg = { ia: { modeloEmbed: "nomic-embed-text" } };
const NOTAS = [
  { rel: "Faculdade/TCC.md", titulo: "TCC", texto: "---\ntags: x\n---\n# TCC\nCombinei com o orientador que o artigo do FOUX sai em dezembro.", privada: false },
  { rel: "Financeiro/Gastos.md", titulo: "Gastos", texto: "Mercado: 600 por mês. Conta de luz 120.", privada: false },
  { rel: "Privado/Diario secreto.md", titulo: "Diario secreto", texto: "o TCC me preocupa", privada: true },
];

test("divide a nota em pedaços com o título e sem o cabeçalho YAML", () => {
  const p = pedacos("TCC", NOTAS[0].texto);
  assert.equal(p.length, 1); assert.match(p[0], /^TCC\n# TCC/); assert.doesNotMatch(p[0], /tags: x/);
  assert.ok(pedacos("Longa", "a".repeat(2000), 700).length >= 3);
});
test("acha pela ideia, não pela palavra, e nunca devolve nota privada", async () => {
  _zerarSentido();
  const r = await buscarPorSentido("o que eu decidi sobre o artigo?", { cfg, embed, notas: NOTAS });
  assert.equal(r[0].titulo, "TCC"); assert.match(r[0].trecho, /orientador/);
  assert.ok(!r.some(x => x.caminho.startsWith("Privado")));
  const g = await buscarPorSentido("quanto gasto no mercado", { cfg, embed, notas: NOTAS });
  assert.equal(g[0].titulo, "Gastos");
  assert.deepEqual(await buscarPorSentido("toca uma playlist", { cfg, embed, notas: NOTAS }), []); // nada parecido: nada
});
test("só recalcula as notas que mudaram", async () => {
  _zerarSentido();
  let chamadas = 0; const contar = async t => (chamadas += t.length, embed(t));
  await atualizarSentido({ cfg, embed: contar, notas: NOTAS, salvar: false });
  const antes = chamadas;
  await atualizarSentido({ cfg, embed: contar, notas: NOTAS, salvar: false });
  assert.equal(chamadas, antes);
  await atualizarSentido({ cfg, embed: contar, notas: [{ ...NOTAS[1], texto: NOTAS[1].texto + " Internet 100." }, NOTAS[0]], salvar: false });
  assert.equal(chamadas, antes + 1);
});
test("perguntas sobre decisões e candidaturas vão para as notas", async () => {
  const { pedidoSobreNotas } = await import("../src/obsidian.mjs");
  for (const f of ["o que eu decidi sobre o artigo do TCC?", "quais vagas eu salvei no linkedin?", "como estão minhas candidaturas?", "o que eu combinei com o orientador?"])
    assert.equal(pedidoSobreNotas(f)?.tipo, "busca", f);
  assert.equal(pedidoSobreNotas("decidi comer pizza hoje"), null);
});
