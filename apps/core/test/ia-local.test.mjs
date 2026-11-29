// IA local (Ollama) com um Ollama FALSO: o cérebro entende o pedido e só chama o Claude quando precisa.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONFIG } from "../src/paths.mjs";

const cfgOriginal = readFileSync(CONFIG, "utf8");
after(() => writeFileSync(CONFIG, cfgOriginal));
const TMP = mkdtempSync(join(tmpdir(), "jarvis-ia-"));
process.env.JARVIS_ARQ_DIA = join(TMP, "dia.txt");
writeFileSync(process.env.JARVIS_ARQ_DIA, new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }));
writeFileSync(CONFIG, JSON.stringify({ ...JSON.parse(cfgOriginal), assistenteAtivo: "jarvis" }, null, 2));
const { processar, limparCache } = await import("../src/cerebro.mjs");
const { entender, sistemaDa } = await import("../src/ia-local.mjs");
beforeEach(() => limparCache());

let claude = [];
const perguntarAoClaude = async a => (claude.push(a), { texto: "resposta do claude", usage: {} });
const comIa = resposta => ({ perguntarAoClaude, pontesConectadas: () => 1, entender: async () => resposta });

test("fato estável responde na hora, sem IA nenhuma", async () => {
  claude = [];
  let ia = 0;
  const r = await processar({ texto: "qual a capital da Rússia?", deps: { perguntarAoClaude, entender: async () => (ia++, null) } });
  assert.match(r.texto, /Moscou/); assert.equal(ia, 0); assert.equal(claude.length, 0);
});
test("frase livre vira comando da LED (sem palavra-chave pronta)", async () => {
  claude = [];
  const r = await processar({ texto: "deixa o clima do quarto num tom de mar", deps: comIa({ acao: "led_cor", cor: "azul", resposta: "" }) });
  assert.match(r.texto, /azul/); assert.equal(r.intent, "led_cor"); assert.equal(claude.length, 0);
});
test("conversa curta: a IA local responde e a resposta fica guardada", async () => {
  claude = [];
  let ia = 0;
  const deps = { perguntarAoClaude, entender: async () => (ia++, { acao: "responder", resposta: "Netuno é o planeta mais distante, senhor." }) };
  const a = await processar({ texto: "qual o planeta mais distante do sol", deps });
  const b = await processar({ texto: "Qual o planeta mais distante do Sol?", deps });
  assert.equal(a.modelo, "local"); assert.equal(b.texto, a.texto); assert.ok(b.cache); assert.equal(ia, 1); assert.equal(claude.length, 0);
});
test("dado ao vivo vai para o Claude COM pesquisa na web", async () => {
  claude = [];
  await processar({ texto: "quanto ficou o jogo do Inter ontem", deps: comIa({ acao: "pesquisar", resposta: "Um momento, senhor." }) });
  assert.equal(claude.length, 1); assert.equal(claude[0].web, true);
});
test("tarefa complexa vai para o Sonnet", async () => {
  claude = [];
  await processar({ texto: "me ajuda a montar um e-mail para o professor pedindo prorrogação", deps: comIa({ acao: "tarefa_complexa", resposta: "Já preparo." }) });
  assert.equal(claude[0].modelo, "sonnet");
});
test("IA local fora do ar: tudo continua pelo Claude", async () => {
  claude = [];
  const r = await processar({ texto: "me conta uma curiosidade sobre polvos", deps: comIa(null) });
  assert.equal(r.texto, "resposta do claude"); assert.equal(claude.length, 1);
});
test("IA não cria persona nova: alvo desconhecido alterna entre os dois", async () => {
  const r = await processar({ texto: "quero conversar com aquele outro cara", deps: comIa({ acao: "trocar_persona", alvo: "sexta-feira", resposta: "" }) });
  assert.equal(r.persona, "megabrain");
  await processar({ texto: "troca para o Jarvis", deps: comIa(null) });
});
test("Protocolo Zero continua sem passar pela IA", async () => {
  let ia = 0;
  const r = await processar({ texto: "Jarvis protocolo zero", deps: { perguntarAoClaude, entender: async () => (ia++, null) } });
  assert.match(r.texto, /Protocolo Zero ativado/); assert.equal(ia, 0);
  const { liberarZero } = await import("../src/protocolo-zero.mjs"); liberarZero();
});
test("entender(): chama só o Ollama local, sem 'thinking', com o texto fixo primeiro", async () => {
  let pedido;
  const fetchFn = async (url, op) => (pedido = { url, corpo: JSON.parse(op.body) },
    { ok: true, json: async () => ({ message: { content: '{"acao":"responder","resposta":"**Oi**, senhor 😀"}' }, eval_count: 9 }) });
  const r = await entender({ texto: "oi", persona: { nome: "Jarvis" }, cfg: {}, fetchFn });
  assert.equal(r.resposta, "Oi , senhor");
  assert.match(pedido.url, /^http:\/\/127\.0\.0\.1:11434\/api\/chat$/);
  assert.equal(pedido.corpo.think, false); assert.equal(pedido.corpo.stream, false);
  assert.equal(pedido.corpo.messages[0].content, sistemaDa({ nome: "Jarvis" }));
  assert.match(pedido.corpo.messages.at(-1).content, /\] oi$/);
});
test("entender(): resposta quebrada ou modelo ':cloud' = null (cai no Claude)", async () => {
  const quebrado = async () => ({ ok: true, json: async () => ({ message: { content: "não é json" } }) });
  assert.equal(await entender({ texto: "oi", persona: {}, cfg: {}, fetchFn: quebrado }), null);
  let chamou = false;
  assert.equal(await entender({ texto: "oi", persona: {}, cfg: { ia: { modeloLocal: "gpt-oss:120b-cloud" } }, fetchFn: async () => (chamou = true) }), null);
  assert.equal(chamou, false);
});
test("personas: Jarvis sem palavrão; Mega Brain gaúcho; os dois colorados", () => {
  const j = sistemaDa({ nome: "Jarvis" }), m = sistemaDa({ nome: "Mega Brain" });
  assert.match(j, /NUNCA fala palavrão/); assert.match(m, /bah, tchê/); assert.match(m, /porra/);
  for (const s of [j, m]) assert.match(s, /Internacional/);
});
test("celular: sem gírias gaúchas (texto e frases prontas)", async () => {
  const { tirarSotaque } = await import("../src/ia-local.mjs");
  assert.equal(tirarSotaque("Bah, essa é fácil: a capital da Espanha é Madri."), "Essa é fácil: a capital da Espanha é Madri.");
  assert.equal(tirarSotaque("Luz em azul, tchê."), "Luz em azul.");
  assert.equal(tirarSotaque("Bah, tu tens 2 entregas, tri apertado."), "Você tem 2 entregas, muito apertado.");
  assert.equal(tirarSotaque("Porra, essa é fácil: oito."), "Porra, essa é fácil: oito."); // palavrão no celular pode
  let pedido;
  writeFileSync(CONFIG, JSON.stringify({ ...JSON.parse(cfgOriginal), assistenteAtivo: "megabrain" }, null, 2));
  const r = await processar({ texto: "me fala algo legal", origem: "voz-celular",
    deps: { perguntarAoClaude, entender: async a => (pedido = a, { acao: "responder", resposta: "Bah, tu é tri parceiro, tchê." }) } });
  assert.equal(pedido.semSotaque, true); assert.equal(r.texto, "Você é muito parceiro.");
  writeFileSync(CONFIG, JSON.stringify({ ...JSON.parse(cfgOriginal), assistenteAtivo: "jarvis" }, null, 2));
});
test("colorado com opinião: nunca 'teu time'; Inter só quando o assunto é futebol", async () => {
  const s = sistemaDa({ nome: "Jarvis" });
  assert.match(s, /colorado apaixonado/); assert.match(s, /nunca "teu time"/); assert.match(s, /parcial, seja/); assert.match(s, /Corinthians/);
  const { semInterForaDeHora } = await import("../src/ia-local.mjs");
  assert.equal(semInterForaDeHora("O Grêmio é um time bom, mas o Inter é o nosso.", "o que tu acha do grêmio"), "O Grêmio é um time bom.");
  assert.equal(semInterForaDeHora("O nosso Inter perdeu.", "quanto foi o jogo do inter"), "O nosso Inter perdeu."); assert.doesNotMatch(s, /provoca o Grêmio/);
});
test("cor descrita ou no diminutivo funciona mesmo se a IA não mandar a cor", async () => {
  for (const [frase, cor] of [["quero um clima de floresta aqui", "verde"], ["deixa roxinho", "roxo"], ["bota uma luz de pôr do sol", "laranja"]]) {
    const r = await processar({ texto: frase, deps: comIa({ acao: "led_cor", resposta: "" }) });
    assert.equal(r.texto, `Luz em ${cor}, senhor.`, frase);
  }
});
test("clima e cotação: fonte aberta direto, sem IA e sem Claude", async () => {
  claude = [];
  const pedidos = [];
  const fetchFn = async url => (pedidos.push(url), { ok: true, json: async () => url.includes("open-meteo")
    ? { current: { temperature_2m: 21.4 }, daily: { time: [new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }), "x", "y"],
        weather_code: [1, 63, 0], temperature_2m_max: [27, 22.6, 25], temperature_2m_min: [15, 14.2, 12], precipitation_probability_max: [5, 85, 0], precipitation_sum: [0, 8.4, 0] } }
    : { USDBRL: { bid: "5.4321" } } });
  const { responderAoVivo, _limparCache } = await import("../src/fontes-rapidas.mjs");
  _limparCache();
  const fontesRapidas = (t, p, o = {}) => responderAoVivo(t, p, { ...o, deps: { fetchFn } });
  let ia = 0;
  const deps = { perguntarAoClaude, fontesRapidas, entender: async () => (ia++, null) };
  const a = await processar({ texto: "Vai chover amanhã?", deps });
  assert.equal(a.texto, "Sim, deve chover amanhã: 85% de chance, cerca de 8 milímetros, entre 14 e 23 graus, senhor.");
  const b = await processar({ texto: "qual a cotação do dólar hoje", deps });
  assert.equal(b.texto, "O dólar está 5 reais e 43 centavos, senhor.");
  assert.equal(ia, 0); assert.equal(claude.length, 0);
  assert.ok(pedidos.every(u => /latitude=-30\.89|awesomeapi/.test(u))); // só coordenadas fixas e o par de moedas saem
  // frase livre que a IA classifica como clima
  const c = await processar({ texto: "preciso levar casaco amanhã?", deps: { ...deps, entender: async () => ({ acao: "clima", dia: "amanha", resposta: "" }) } });
  assert.match(c.texto, /^Amanhã: chuva, entre 14 e 23 graus, 85% de chance de chuva/);
});
