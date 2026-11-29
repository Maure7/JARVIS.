import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rotear } from "../src/roteador.mjs";
const TMP = mkdtempSync(join(tmpdir(), "jarvis-led-"));
process.env.JARVIS_ARQ_DIA = join(TMP, "dia.txt"); process.env.JARVIS_USO = join(TMP, "uso.json");
const { processar, brilhoDoTexto } = await import("../src/cerebro.mjs");
const { ouvir } = await import("../src/auditoria.mjs");

for (const [f, i] of [["desliga a luz", "led_desligar"], ["apaga a led", "led_desligar"], ["Jarvis, liga a fita", "led_ligar"], ["acende a luz do quarto", "led_ligar"],
  ["diminui a luz", "led_brilho"], ["brilho 30%", "led_brilho"], ["luz no máximo", "led_brilho"], ["deixa a luz mais fraca", "led_brilho"]])
  test(`"${f}" -> ${i}`, () => assert.equal(rotear(f).intent, i));

test("brilho entende número, máximo, mínimo e relativo", () => {
  assert.equal(brilhoDoTexto("brilho 30%"), 30);
  assert.equal(brilhoDoTexto("luz no máximo"), 100);
  assert.equal(brilhoDoTexto("luz no mínimo"), 5);
  assert.equal(brilhoDoTexto("diminui a luz", 60), 35);
});
test("sem celular conectado: avisa e não finge", async () => {
  const r = await processar({ texto: "desliga a luz", deps: { pontesConectadas: () => 0 } });
  assert.match(r.texto, /desconectado/);
});
test("com celular conectado: emite o evento 'led' para a ponte", async () => {
  const eventos = []; const parar = ouvir(e => e.tipo === "led" && eventos.push(e));
  const r = await processar({ texto: "desliga a luz", deps: { pontesConectadas: () => 1 } });
  parar();
  assert.match(r.texto, /apagada|Apaguei/); assert.equal(eventos.at(-1).acao, "desligar");
});
for (const [f, i] of [["Jarvis, desligar-nos do quarto.", "led_desligar"], ["Jarvis, colocar o brilho em 30%.", "led_brilho"], ["desliga as luzes", "led_desligar"], ["Jarvis, ligar a luz LED do quarto.", "led_ligar"]])
  test(`(frase real) "${f}" -> ${i}`, () => assert.equal(rotear(f).intent, i));

// ---- cor ----
const { corDoTexto } = await import("../src/cerebro.mjs");
for (const [f, nome] of [["deixa a luz vermelha", "vermelho"], ["muda a cor da led para azul", "azul"], ["luz roxa", "roxo"],
  ["coloca a fita em verde", "verde"], ["cor azul claro na luz", "azul claro"], ["luz branca", "branco"]]) {
  test(`"${f}" -> led_cor / ${nome}`, () => { assert.equal(rotear(f).intent, "led_cor"); assert.equal(corDoTexto(f).nome, nome); });
}
test("cor envia RGB e brilho para a ponte", async () => {
  const eventos = []; const parar = ouvir(e => e.tipo === "led" && eventos.push(e));
  await processar({ texto: "deixa a luz vermelha", deps: { pontesConectadas: () => 1 } });
  parar();
  assert.deepEqual([eventos.at(-1).acao, eventos.at(-1).r, eventos.at(-1).g, eventos.at(-1).b], ["cor", 255, 0, 0]);
});
test("comando composto: troca de persona E liga a LED", async () => {
  const eventos = []; const parar = ouvir(e => e.tipo === "led" && eventos.push(e));
  const r = await processar({ texto: "Jarvis, troque para Mega Brain e ligue a LED", deps: { pontesConectadas: () => 1 } });
  parar();
  assert.ok(r.composto); assert.equal(eventos.at(-1).acao, "ligar"); assert.match(r.texto, /Mega Brain/);
});
test("comandos de LED são silenciosos (só executam)", async () => {
  for (const t of ["desliga a luz", "brilho 40%", "deixa a luz azul"]) {
    const r = await processar({ texto: t, deps: { pontesConectadas: () => 1 } });
    assert.equal(r.silencioso, true, t);
  }
});
test("composto: fala só a parte que não é silenciosa", async () => {
  const r = await processar({ texto: "troque para Jarvis e desligue a luz", deps: { pontesConectadas: () => 1 } });
  assert.match(r.falar, /Jarvis/); assert.ok(!/apagada/.test(r.falar));
});

// ---- tema da interface x cor da LED (frases reais de 24/11) ----
for (const [f, i] of [
  ["mude a cor do sistema para dourado", "tema"], ["mude o tema do sistema para CYBER", "tema"],
  ["mude a cor desse sistema, a interface dele, troque para a cor dourada", "tema"], ["modo claro", "tema"],
  ["deixa o painel roxo", "tema"], ["mude a led para azul piscina", "led_cor"], ["deixe a led cor rosa choque", "led_cor"],
  ["abre a roda de cores", "roda_cores"], ["quero escolher a cor da luz", "roda_cores"], ["paleta de cores", "roda_cores"],
]) test(`"${f}" -> ${i}`, () => assert.equal(rotear(f).intent, i));

test("tema: identifica tema e modo e é silencioso", async () => {
  const r = await processar({ texto: "mude o tema do sistema para CYBER", deps: {} });
  assert.equal(r.tema, "cyber"); assert.equal(r.silencioso, true);
  const r2 = await processar({ texto: "interface dourada no modo claro", deps: {} });
  assert.equal(r2.tema, "dourado"); assert.equal(r2.modo, "light");
});
test("cores novas: rosa choque e azul piscina", () => {
  assert.equal(corDoTexto("deixe a led rosa choque").nome, "rosa choque");
  assert.equal(corDoTexto("led azul piscina").nome, "azul piscina");
});
test("LED pelo painel: valida valores e exige o celular", async () => {
  const { ledManual } = await import("../src/cerebro.mjs");
  assert.equal(ledManual({ acao: "cor", r: 255, g: 0, b: 0 }, { pontesConectadas: () => 0 }).ok, false);
  const eventos = []; const parar = ouvir(e => e.tipo === "led" && eventos.push(e));
  ledManual({ acao: "cor", r: 999, g: -5, b: "x" }, { pontesConectadas: () => 1 });
  parar();
  assert.deepEqual([eventos[0].r, eventos[0].g, eventos[0].b], [255, 0, 0]);
  assert.equal(ledManual({ acao: "apagar-tudo" }, { pontesConectadas: () => 1 }).ok, false);
});
test("LED ao vivo (arrastar a roda) chega ao celular mas não entra no log", async () => {
  const { ledManual } = await import("../src/cerebro.mjs");
  const { historico } = await import("../src/auditoria.mjs");
  const eventos = []; const parar = ouvir(e => e.tipo === "led" && eventos.push(e));
  const antes = historico({ limite: 5000 }).filter(e => e.tipo === "led").length;
  for (let i = 0; i < 20; i++) ledManual({ acao: "cor", r: i, g: 0, b: 0, aoVivo: true }, { pontesConectadas: () => 1 });
  const depoisAoVivo = historico({ limite: 5000 }).filter(e => e.tipo === "led").length;
  ledManual({ acao: "cor", r: 1, g: 2, b: 3 }, { pontesConectadas: () => 1 }); // cor final
  const depoisFinal = historico({ limite: 5000 }).filter(e => e.tipo === "led").length;
  parar();
  assert.equal(eventos.length, 21);            // o celular recebeu todas
  assert.equal(depoisAoVivo, antes);           // nenhuma foi pro log
  assert.equal(depoisFinal, antes + 1);        // só a final
});
test("Protocolo Zero também bloqueia a LED pelo painel", async () => {
  const { ledManual } = await import("../src/cerebro.mjs");
  const { ativarZero, liberarZero } = await import("../src/protocolo-zero.mjs");
  ativarZero();
  try { assert.equal(ledManual({ acao: "ligar" }, { pontesConectadas: () => 1 }).ok, false); }
  finally { liberarZero(); }
  assert.equal(ledManual({ acao: "ligar" }, { pontesConectadas: () => 1 }).ok, true);
});
