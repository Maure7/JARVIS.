import { test } from "node:test";
import assert from "node:assert/strict";
const { responderFato, lembrar, recordar } = await import("../src/conhecimento.mjs");
const { nomeDaMateria, prazoFalado, falaDosTrabalhos } = await import("../src/moodle-fala.mjs");
const J = { nome: "Jarvis" };

test("fatos: capitais, estados, moedas, continentes, Copas e história", () => {
  const casos = {
    "qual a capital da russia?": /Moscou, senhor/, "capital do rio grande do sul": /Porto Alegre/,
    "montevidéu é capital de que país": /Uruguai/, "qual a moeda do japão": /iene/,
    "em que continente fica o egito": /O Egito fica na África/, "quem ganhou a copa de 1970": /O Brasil ganhou/,
    "quantas copas o brasil tem": /5 Copas/, "quando foi a independência do brasil": /1822/, "capital dos eua": /Washington/,
  };
  for (const [q, re] of Object.entries(casos)) assert.match(responderFato(q, J) ?? "", re, q);
  for (const q of ["qual a capital do amor", "me conta uma piada", "quem ganhou a copa de 2026"]) assert.equal(responderFato(q, J), null, q);
});
test("memória de respostas guarda e devolve", () => {
  lembrar("teste|x", "resposta"); assert.equal(recordar("teste|x"), "resposta"); assert.equal(recordar("teste|nada"), null);
});
test("matéria: nunca lê códigos e datas crus", () => {
  assert.equal(nomeDaMateria("PW", "Programação Web - TADS 2026/2"), "Programação Web");
  assert.equal(nomeDaMateria("ES", "ADS123 - Engenharia de Software - 29/12/2026"), "Engenharia de Software");
  assert.equal(nomeDaMateria("BD2", "BANCO DE DADOS II (T1)"), "Banco de Dados II");
  assert.equal(nomeDaMateria("TADS - 29-12-2026", "TADS - 29-12-2026"), "");
});
test("prazo falado e fala dos trabalhos", () => {
  const agora = Date.parse("2026-11-24T18:00:00-03:00");
  assert.equal(prazoFalado(Date.parse("2026-11-25T23:59:00-03:00"), agora), "amanhã");
  assert.equal(prazoFalado(Date.parse("2026-11-29T23:59:00-03:00"), agora), "em 5 dias");
  assert.equal(prazoFalado(Date.parse("2026-11-24T23:00:00-03:00"), agora), "hoje, até as 23 horas");
  const fala = falaDosTrabalhos([
    { id: "a", tipo: "assign", curso: "TADS - 29-12-2026", prazo: Date.parse("2026-11-29T23:59:00-03:00") },
    { id: "b", tipo: "assign", cursoNome: "Banco de Dados", prazo: Date.parse("2026-11-25T23:00:00-03:00"), resumo: "Modelar o diagrama da loja" },
  ], { persona: J, agora });
  assert.equal(fala, "O senhor tem 2 entregas. A mais próxima: Banco de Dados: modelar o diagrama da loja, para entregar amanhã. Depois, uma tarefa para entregar em 5 dias.");
});
