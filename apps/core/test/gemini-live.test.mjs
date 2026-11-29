import { test } from "node:test";
import assert from "node:assert/strict";
process.env.GEMINI_API_KEY = "chave-de-teste-com-mais-de-vinte-caracteres";
const { montarSetup, criarSessao, executarFerramenta, luzPelaFerramenta, instrucoes, _zerarContagem } = await import("../src/gemini-live.mjs");
const { ativarZero, liberarZero } = await import("../src/protocolo-zero.mjs");
const { ouvir } = await import("../src/auditoria.mjs");
const cfg = { assistenteAtivo: "jarvis", ia: { gemini: { vozes: { jarvis: "Charon", megabrain: "Puck" } } }, agenda: [] };

test("setup: modelo, voz da persona, ferramentas, busca do Google e transcrições", () => {
  const s = montarSetup("megabrain", { cfg });
  assert.equal(s.model, "models/gemini-3.8-live");
  assert.equal(s.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, "Puck");
  assert.deepEqual(s.generationConfig.responseModalities, ["AUDIO"]);
  assert.ok(!("thinkingConfig" in s.generationConfig));           // o 3.8 Live não aceita thinkingLevel
  const nomes = s.tools[0].functionDeclarations.map(f => f.name);
  for (const n of ["controlar_luz", "trabalhos_da_faculdade", "anotar", "buscar_notas", "clima", "protocolo_zero"]) assert.ok(nomes.includes(n), n);
  assert.deepEqual(s.tools[1], { googleSearch: {} });
  assert.equal(s.realtimeInputConfig.activityHandling, "START_OF_ACTIVITY_INTERRUPTS");
  assert.deepEqual(s.inputAudioTranscription, {});
});
test("instruções: português, sem sotaque no celular por padrão, Inter só se ele falar", () => {
  const t = instrucoes("megabrain", { cfg });
  assert.match(t, /português do Brasil/); assert.match(t, /só esses dois, sem outras gírias regionais/); assert.match(t, /Inter/);
  assert.match(t, /Maure ou Mauri/);
  assert.doesNotMatch(instrucoes("jarvis", { cfg }), /tchê/);
});

test("sessão: pede o token com a configuração trancada e devolve só o token (a chave fica no PC)", async () => {
  _zerarContagem();
  let pedido;
  const fetchFn = async (url, op) => { pedido = { url, op, corpo: JSON.parse(op.body) }; return { ok: true, status: 200, json: async () => ({ name: "auth_tokens/abc123" }) }; };
  const r = await criarSessao({ cfg, fetchFn });
  assert.equal(r.ok, true); assert.equal(r.token, "auth_tokens/abc123");
  assert.match(pedido.url, /v1beta\/auth_tokens$/);
  assert.equal(pedido.op.headers["x-goog-api-key"], process.env.GEMINI_API_KEY);
  assert.equal(pedido.corpo.uses, 1);
  assert.ok(pedido.corpo.bidiGenerateContentSetup.tools);
  assert.ok(!JSON.stringify(r).includes(process.env.GEMINI_API_KEY));
});
test("sessão: cota esgotada (429) e Google fora do ar viram erro claro (o celular usa o plano B)", async () => {
  _zerarContagem();
  assert.equal((await criarSessao({ cfg, fetchFn: async () => ({ ok: false, status: 429 }) })).status, 429);
  assert.equal((await criarSessao({ cfg, fetchFn: async () => { throw new Error("offline"); } })).status, 503);
});
test("Protocolo Zero: nenhuma sessão nem ferramenta", async () => {
  ativarZero();
  try {
    assert.equal((await criarSessao({ cfg, fetchFn: async () => assert.fail("não devia chamar o Google") })).status, 423);
    assert.match((await executarFerramenta("controlar_luz", { acao: "ligar" }, {})).erro, /Protocolo Zero/);
  } finally { liberarZero(); }
});
test("limite diário de conversas", async () => {
  _zerarContagem();
  const c2 = { ...cfg, ia: { gemini: { limiteSessoesDia: 1 } } };
  const fetchFn = async () => ({ ok: true, status: 200, json: async () => ({ name: "auth_tokens/x" }) });
  assert.equal((await criarSessao({ cfg: c2, fetchFn })).ok, true);
  assert.equal((await criarSessao({ cfg: c2, fetchFn })).status, 429);
});

test("ferramenta de luz: cor por nome ou hex, efeito e erro claro", () => {
  const chamadas = [];
  const ledManual = p => (chamadas.push(p), { ok: true });
  const corDoTexto = t => /azul/.test(t) ? { nome: "azul", rgb: [0, 0, 255] } : null;
  const efeitoDoTexto = t => /pulsando/.test(t) ? { tipo: "pulso", cor: [255, 0, 0], periodo: 1600, minimo: 8 } : null;
  const d = { ledManual, corDoTexto, efeitoDoTexto, cfg };
  assert.deepEqual(luzPelaFerramenta({ acao: "cor", cor: "azul" }, d), { ok: true });
  assert.deepEqual(chamadas.at(-1), { acao: "cor", r: 0, g: 0, b: 255 });
  luzPelaFerramenta({ acao: "cor", cor: "#FF0700" }, d);
  assert.deepEqual(chamadas.at(-1), { acao: "cor", r: 255, g: 7, b: 0 });
  luzPelaFerramenta({ acao: "efeito", efeito: "pulsando", cor: "vermelho" }, d);
  assert.equal(chamadas.at(-1).acao, "efeito");
  assert.match(luzPelaFerramenta({ acao: "cor", cor: "furta-cor" }, d).erro, /não conheço/);
});
test("ferramentas despacham e ficam no log; desconhecida não executa nada", async () => {
  const ev = []; const parar = ouvir(e => ev.push(e));
  const deps = { anotar: t => ({ texto: t, tarefa: false }), buscarNotas: async () => [], tarefas: async () => [{ texto: "x" }] };
  assert.equal((await executarFerramenta("anotar", { texto: "comprar pão" }, deps)).anotado, "comprar pão");
  assert.equal((await executarFerramenta("buscar_notas", { busca: "tcc" }, deps)).aviso, "nada encontrado nas notas");
  assert.deepEqual((await executarFerramenta("tarefas_abertas", {}, deps)).tarefas, ["x"]);
  assert.match((await executarFerramenta("rm_rf", {}, deps)).erro, /desconhecida/);
  parar();
  assert.ok(ev.some(e => e.tipo === "gemini_ferramenta"));
});
