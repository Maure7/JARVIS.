// A troca de assistente precisa entender o pedido de vários jeitos — e não trocar quando não é pedido.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rotear } from "../src/roteador.mjs";

const PARA_JARVIS = [
  "mude para jarvis", "volta pro Jarvis", "quero falar com o Jarvis", "chama o Jarvis", "troca pro jarvis",
  "ativa o Jarvis", "modo Jarvis", "Jarvis, assume", "vira o Jarvis", "o Jarvis", "Jarvis por favor",
  "Mega Brain, chama o Jarvis", "pode voltar a ser o Jarvis?", "coloca o Jarvis", "traz o Jarvis de volta",
  "quero o Jarvis agora", "passa pro Jarvis", "Jarvis, apareça",
];
const PARA_MEGA = [
  "quero o mega brain", "bota o megabrain", "chama o Mega Brain", "modo mega brain", "volta pro mega brein",
  "Jarvis, troca pro Mega Brain", "vamos de Mega Brain", "fala com o mega brain", "seja o Mega Brain",
  "megabrain", "mega brain assume",
];
const NAO_TROCA = [
  "Jarvis, que horas são?", "Mega Brain, qual a capital do Uruguai?", "Jarvis, liga a led", "Jarvis, ativa o modo foco",
  "quero uma mega promoção", "Jarvis, me conta uma piada", "Que hora só na Tailândia.", "oi Jarvis, tudo bem?",
];

// "chamado" (só o nome) também troca quando é o outro assistente
const TROCA = ["trocar_persona", "chamado"];
for (const f of PARA_JARVIS) test(`"${f}" -> Jarvis`, () => { const r = rotear(f); assert.ok(TROCA.includes(r.intent), r.intent); assert.equal(r.alvo, "jarvis"); });
for (const f of PARA_MEGA) test(`"${f}" -> Mega Brain`, () => { const r = rotear(f); assert.ok(TROCA.includes(r.intent), r.intent); assert.equal(r.alvo, "megabrain"); });
for (const f of NAO_TROCA) test(`"${f}" NÃO troca`, () => assert.notEqual(rotear(f).intent, "trocar_persona"));
test("'troca de assistente' alterna", () => assert.equal(rotear("troca de assistente").alvo, "outro"));
test("'troque de persona' (com q) alterna", () => assert.equal(rotear("troque de persona").alvo, "outro"));
test("'troque pro Jarvis' (com q) troca", () => assert.equal(rotear("troque pro Jarvis").alvo, "jarvis"));
test("nome que não existe é recusado", () => assert.equal(rotear("mude seu nome para Sexta-feira").alvo, "desconhecido"));
test("só o nome é um chamado (responde na hora, sem IA)", () => {
  for (const f of ["Jarvis.", "Mega Brain.", "Jarvis!", "mega brain"]) assert.equal(rotear(f).intent, "chamado", f);
  assert.equal(rotear("Mega Brain.").alvo, "megabrain");
});
test("config estragada à mão: o cérebro segue com a última versão boa", async () => {
  const { lerConfig } = await import("../src/config.mjs");
  const { CONFIG } = await import("../src/paths.mjs");
  const { readFileSync, writeFileSync } = await import("node:fs");
  const original = readFileSync(CONFIG, "utf8");
  lerConfig();
  writeFileSync(CONFIG, "{ quebrado");
  try { assert.ok(lerConfig().personas.jarvis); }
  finally { writeFileSync(CONFIG, original); }
});
