import { test } from "node:test";
import assert from "node:assert/strict";
import { corrigirTranscricao as c } from "../src/transcricao.mjs";
import { rotear } from "../src/roteador.mjs";

// Erros REAIS vistos nos logs + variações prováveis
const CASOS = [
  ["Mega Brain, Liquid Edge.", "Mega Brain, liga a LED.", "led_ligar"],
  ["jardim, que horas são?", "Jarvis, que horas são?", "hora"],
  ["Jarbas, desliga a luz", "Jarvis, desliga a luz", "led_desligar"],
  ["liga o leite", "liga a LED", "led_ligar"],
  ["desliga o leite do quarto", "desliga a LED do quarto", "led_desligar"],
  ["Jarvis, desligar-nos do quarto.", "Jarvis, desligar os LEDs do quarto.", "led_desligar"],
  ["mega brein", "Mega Brain", "chamado"],
  ["megabrem, que horas são", "Mega Brain, que horas são", "hora"],
  ["leite azul", "LED azul", "led_cor"],
];
for (const [de, para, intent] of CASOS) test(`"${de}" -> "${para}" (${intent})`, () => {
  assert.equal(c(de), para);
  assert.equal(rotear(c(de)).intent, intent);
});
test("não estraga frases normais", () => {
  for (const f of ["me compra leite amanhã", "qual a capital do Uruguai?", "o jardim da casa está bonito", "Jarvis, abre o Moodle"])
    assert.equal(c(f), f);
});
test("'jardim' de verdade não vira Jarvis", () => {
  assert.equal(c("jardim botânico abre que horas"), "jardim botânico abre que horas");
  assert.equal(c("jardim do vizinho"), "jardim do vizinho");
  assert.equal(c("jardim, que horas são"), "Jarvis, que horas são");
});
