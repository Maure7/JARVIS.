import { test } from "node:test";
import assert from "node:assert/strict";
import { rotear } from "../src/roteador.mjs";

const casos = [
  ["Jarvis, que horas são?", "local", "hora"],
  ["desliga a led", "local", "led_desligar"],
  ["acende a luz do quarto", "local", "led_ligar"],
  ["Jarvis, protocolo zero", "local", "protocolo_zero"],
  ["encerrar protocolo zero palavrateste", "local", "liberar"],
  ["mude seu nome para Mega Brain", "local", "trocar_persona"],
  ["ativar modo foco", "local", "modo"],
  ["quanto eu gastei hoje?", "local", "uso"],
  ["qual a capital do Uruguai?", "haiku"],
  ["corrija esse bug no meu código", "sonnet"],
  ["escreva um e-mail para o recrutador", "sonnet"],
  ["revise meu projeto e proponha melhorias", "perguntar"],
  ["faça uma análise completa do FOUX", "perguntar"],
];
for (const [frase, destino, intent] of casos) {
  test(`"${frase}" -> ${destino}${intent ? "/" + intent : ""}`, () => {
    const r = rotear(frase);
    assert.equal(r.destino, destino);
    if (intent) assert.equal(r.intent, intent);
  });
}
test("'desliga' não é confundido com 'liga'", () => assert.equal(rotear("Jarvis, desliga a luz").intent, "led_desligar"));
test("'desbloquear protocolo zero' libera", () => assert.equal(rotear("palavrateste, desbloquear protocolo zero").intent, "liberar"));
test("'volte para Jarvis' troca persona", () => assert.equal(rotear("volte para Jarvis").intent, "trocar_persona"));
test("'seja o Mega Brain' troca persona", () => assert.equal(rotear("seja o Mega Brain").intent, "trocar_persona"));
test("pânico funciona mesmo com o nome junto e sem vírgula", () => {
  assert.equal(rotear("Jarvis protocolo zero").intent, "protocolo_zero");
  assert.equal(rotear("Mega Brain protocolo zero").intent, "protocolo_zero");
});
test("nome + comando local é o comando, não troca de assistente", () => {
  assert.equal(rotear("Jarvis liga a luz azul").intent, "led_cor");
  assert.equal(rotear("liga a luz, Mega Brain").intent, "led_ligar");
  assert.equal(rotear("Mega Brain tema neon").intent, "tema");
  assert.equal(rotear("muda para o Mega Brain").intent, "trocar_persona");
});
test("'que horas' só é a hora de agora quando pergunta a hora", () => {
  for (const t of ["que horas?", "qual o horário agora", "me diz as horas", "Jarvis que horas são"]) assert.equal(rotear(t).intent, "hora", t);
  for (const t of ["a que horas abre o mercado", "que horas começa o jogo do Grêmio"]) assert.equal(rotear(t).destino, "haiku", t);
});
test("frase que só descreve uma cor não muda a LED nem o tema", () => {
  for (const t of ["minha tela ficou azul de erro", "o sistema solar tem planetas vermelhos", "luz vermelha no painel do carro", "a luz do quarto está verde"])
    assert.notEqual(rotear(t).destino, "local", t);
  for (const [t, i] of [["LED azul", "led_cor"], ["deixa a luz roxa", "led_cor"], ["tema neon", "tema"], ["deixa o painel roxo", "tema"], ["modo claro", "tema"]])
    assert.equal(rotear(t).intent, i, t);
});
test("frases no passado e perguntas sobre luz não mexem na fita", () => {
  for (const t of ["desliguei a luz ontem", "como ligar a luz do painel do carro", "quais tarefas de casa devo fazer"]) assert.notEqual(rotear(t).destino, "local", t);
  for (const t of ["desliga a luz", "apaga as luzes do quarto", "liga a luz"]) assert.equal(rotear(t).destino, "local", t);
});

test("liberar o Protocolo Zero aceita artigos e variações", async () => {
  const { rotear } = await import("../src/roteador.mjs");
  for (const f of ["Mega Brain, palavra, encerrar o protocolo zero", "jarvis desativa o protocolo zero", "sair do protocolo zero", "desligar protocolo zero", "libera o sistema"])
    assert.equal(rotear(f).intent, "liberar", f);
  assert.equal(rotear("Jarvis protocolo zero").intent, "protocolo_zero");
  assert.equal(rotear("ativar protocolo zero").intent, "protocolo_zero");
});
