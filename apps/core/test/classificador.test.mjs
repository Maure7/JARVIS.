import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const TMP = mkdtempSync(join(tmpdir(), "jarvis-classif-"));
process.env.JARVIS_ARQ_DIA = join(TMP, "dia.txt"); process.env.JARVIS_USO = join(TMP, "uso.json");
const { decidir, classificar, prepararClassificador, _zerar, EXEMPLOS, _testes } = await import("../src/classificador.mjs");
const { processar } = await import("../src/cerebro.mjs");
const { ouvir } = await import("../src/auditoria.mjs");

// "Modelo" de mentira: saco de palavras com raízes (5 letras), suficiente para testar a lógica sem o Ollama
const DIM = 256;
const hash = w => [...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % DIM;
const falso = async textos => textos.map(t => {
  const v = new Array(DIM).fill(0);
  for (const w of t.split(" ")) if (w.length > 2) v[hash(w.slice(0, 5))] += 1;
  const n = Math.hypot(...v) || 1; return v.map(x => x / n);
});

test("decidir: vence a ação clara; empate ou 'conversa' devolve null", () => {
  const sims = a => a.map(([acao, s]) => ({ acao, s }));
  assert.equal(decidir(sims([["led_ligar", .9], ["led_ligar", .85], ["led_ligar", .8], ["hora", .5]])).acao, "led_ligar");
  assert.equal(decidir(sims([["hora", .85], ["data", .845]])).acao, null);                                  // dúvida entre famílias
  assert.equal(decidir(sims([["led_ligar", .85], ["led_desligar", .84], ["hora", .5]])).acao, "led_ligar"); // mesma família: as palavras decidem depois
  assert.equal(decidir(sims([["conversa", .95], ["hora", .5]])).acao, null);                               // é conversa
  assert.equal(decidir(sims([["hora", .6], ["data", .3]])).acao, null);                                    // abaixo do limiar
});
test("dentro da família LED as palavras escolhem: 'desligar' não vira 'ligar'", () => {
  const { escolherNaFamilia } = _testes;
  const d = { acao: "led_ligar", ranking: [["led_ligar", .9], ["led_desligar", .89], ["led_cor", .8]] };
  assert.equal(escolherNaFamilia(d, "pode desligar as luzes").acao, "led_desligar");
  assert.equal(escolherNaFamilia(d, "o quarto ta um breu").acao, "led_ligar");
  assert.equal(escolherNaFamilia({ acao: "clima", ranking: [] }, "o tempo voa ne").acao, null);
});

test("classifica comandos ditos de outro jeito e guarda os vetores em arquivo", async () => {
  _zerar();
  const arquivo = join(TMP, "emb.json");
  await prepararClassificador({ embed: falso, arquivo });
  assert.ok(existsSync(arquivo));
  const ajustes = { limiar: 0.5, margem: 0.02, vizinhos: 1, maxPalavras: 12 };
  assert.equal((await classificar("acende as luzes do quarto", { embed: falso, ajustes })).acao, "led_ligar");
  assert.equal((await classificar("que horas são agora", { embed: falso, ajustes })).acao, "hora");
  assert.equal((await classificar("vai chover amanhã de tarde", { embed: falso, ajustes })).acao, "clima");
});

test("guardas: 'que horas são em Tóquio' não vira a hora daqui; texto longo não é classificado", async () => {
  const ajustes = { limiar: 0.3, margem: 0, vizinhos: 1, maxPalavras: 12 };
  assert.equal((await classificar("que horas são em tóquio", { embed: falso, ajustes }))?.acao ?? null, null);
  assert.equal(await classificar("me conta uma história bem longa sobre dragões e cavaleiros que viveram num reino muito distante", { embed: falso }), null);
});

test("erro do Ollama (modelo não baixado): devolve null, sem quebrar", async () => {
  _zerar();
  const quebrado = async () => { throw new Error("model not found"); };
  assert.equal(await classificar("liga a luz", { embed: quebrado }), null);
});

test("todas as ações com exemplos suficientes", () => {
  for (const [acao, frases] of Object.entries(EXEMPLOS)) assert.ok(frases.length >= 6, acao);
});

test("no cérebro: classificador executa o comando sem chamar a IA", async () => {
  let ia = 0;
  const ev = []; const parar = ouvir(e => e.tipo === "led" && ev.push(e));
  const r = await processar({ texto: "o quarto tá um breu, faz alguma coisa", deps: {
    pontesConectadas: () => 1, classificar: async () => ({ acao: "led_ligar", nota: .9, ms: 5 }),
    entender: async () => { ia++; return null; } } });
  parar();
  assert.equal(ia, 0); assert.equal(ev.at(-1)?.acao, "ligar"); assert.match(r.texto, /acesa/);
});
test("no cérebro: 'led_cor' sem cor no pedido não executa; segue para a IA", async () => {
  let ia = 0;
  await processar({ texto: "muda esse clima aí", deps: { pontesConectadas: () => 1,
    classificar: async () => ({ acao: "led_cor", nota: .8, ms: 5 }), entender: async () => { ia++; return { acao: "responder", resposta: "Qual cor, senhor?" }; } } });
  assert.equal(ia, 1);
});
