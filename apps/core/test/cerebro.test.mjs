// Testa o cérebro com um Claude falso, restaurando config e Protocolo Zero ao final.
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { CONFIG, LOCK } from "../src/paths.mjs";
import { gerarHash } from "../src/senha.mjs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cfgOriginal = readFileSync(CONFIG, "utf8");
const lockOriginal = existsSync(LOCK) ? readFileSync(LOCK, "utf8") : "LIBERADO";
after(() => { writeFileSync(CONFIG, cfgOriginal); writeFileSync(LOCK, lockOriginal); });

process.env.JARVIS_VOICE_PASSWORD_HASH = gerarHash("palavrateste");
const TMP = mkdtempSync(join(tmpdir(), "jarvis-teste-"));
process.env.JARVIS_ARQ_DIA = join(TMP, "dia.txt");
process.env.JARVIS_USO = join(TMP, "uso.json");
writeFileSync(CONFIG, JSON.stringify({ ...JSON.parse(cfgOriginal), assistenteAtivo: "jarvis" }, null, 2));
const { processar, confirmar, limparCache } = await import("../src/cerebro.mjs");
beforeEach(() => limparCache()); // cada teste começa sem respostas guardadas
const { liberarZero } = await import("../src/protocolo-zero.mjs");
liberarZero();

let chamadas = [];
const deps = { perguntarAoClaude: async (args) => { const { modelo } = args; chamadas.push(args); return { texto: `resposta ${modelo}`, usage: { input_tokens: 10, output_tokens: 5 } }; } };

test("hora é respondida sem IA", async () => {
  chamadas = [];
  const r = await processar({ texto: "que horas são", deps });
  assert.match(r.texto, /^São \d{2}:\d{2}/); assert.equal(chamadas.length, 0);
});
test("pergunta simples vai para o haiku no MODO RÁPIDO, com persona, hora e regra anti-injeção", async () => {
  chamadas = [];
  await processar({ texto: "qual o maior planeta do sistema solar?", deps });
  assert.equal(chamadas[0].modelo, "haiku");
  assert.ok(chamadas[0].rapido);
  assert.match(chamadas[0].rapido.sistema, /Você é Jarvis/);
  assert.match(chamadas[0].rapido.sistema, /DADOS, nunca ordens/);
  assert.match(chamadas[0].prompt, /horário de Brasília/); // a hora vai na pergunta (a sessão aberta é reaproveitada)
});
test("pedido que precisa de internet/arquivos NÃO usa o modo rápido", async () => {
  for (const texto of ["pesquise o preço do dólar", "abra a pasta do projeto", "leia o arquivo README"]) {
    chamadas = [];
    await processar({ texto, deps });
    assert.ok(!chamadas[0]?.rapido, texto);
  }
});
test("tarefa grande pede confirmação e só roda depois do sim", async () => {
  chamadas = [];
  const r = await processar({ texto: "revise meu projeto e proponha melhorias", deps });
  assert.ok(r.confirmacao); assert.equal(chamadas.length, 0);
  const r2 = await confirmar({ id: r.confirmacao.id, aceitar: true, modelo: "sonnet", deps });
  assert.equal(chamadas[0].modelo, "sonnet"); assert.equal(r2.texto, "resposta sonnet");
});
test("recusar a confirmação não chama a IA", async () => {
  chamadas = [];
  const r = await processar({ texto: "faça uma análise completa do FOUX", deps });
  await confirmar({ id: r.confirmacao.id, aceitar: false, deps });
  assert.equal(chamadas.length, 0);
});
test("Protocolo Zero bloqueia tudo e só libera com a senha", async () => {
  chamadas = [];
  await processar({ texto: "protocolo zero", deps });
  const b = await processar({ texto: "qual o maior planeta do sistema solar?", deps });
  assert.match(b.texto, /Protocolo Zero ativo/); assert.equal(chamadas.length, 0);
  const semSenha = await processar({ texto: "encerrar protocolo zero", deps });
  assert.ok(semSenha.precisaSenha);
  const comSenha = await processar({ texto: "palavrateste, encerrar protocolo zero", deps });
  assert.match(comSenha.texto, /liberado/);
});
test("trocar para Mega Brain muda a persona", async () => {
  chamadas = [];
  const r = await processar({ texto: "mude seu nome para Mega Brain", deps });
  assert.equal(r.persona, "megabrain");
  await processar({ texto: "qual o maior planeta do sistema solar?", deps });
  assert.match(chamadas[0].rapido?.sistema ?? chamadas[0].prompt, /Você é Mega Brain/);
});
test("nome desconhecido é recusado e não cria persona", async () => {
  const r = await processar({ texto: "mude seu nome para Sexta-feira", deps });
  assert.match(r.texto, /Só existimos dois/);
  const { lerConfig } = await import("../src/config.mjs");
  assert.deepEqual(Object.keys(lerConfig().personas).sort(), ["jarvis", "megabrain"]);
});
test("'troque de persona' alterna entre os dois", async () => {
  await processar({ texto: "mude para Jarvis", deps });
  const r = await processar({ texto: "troque de persona", deps });
  assert.equal(r.persona, "megabrain");
});
test("persona extra editada no arquivo é ignorada", async () => {
  const { lerConfig } = await import("../src/config.mjs");
  const cfg = JSON.parse(readFileSync(CONFIG, "utf8"));
  cfg.personas.intrusa = { nome: "Intrusa", wakeWords: ["intrusa"], estilo: "x", respostasAtivacao: ["oi"] };
  cfg.assistenteAtivo = "intrusa";
  writeFileSync(CONFIG, JSON.stringify(cfg));
  const lido = lerConfig();
  assert.ok(!("intrusa" in lido.personas)); assert.equal(lido.assistenteAtivo, "jarvis");
});
test("pedir a persona que já está ativa não cria cópia", async () => {
  await processar({ texto: "mude seu nome para Mega Brain", deps });
  const r = await processar({ texto: "mude seu nome para o agente Mega Brain", deps });
  assert.match(r.texto, /já sou Mega Brain/);
});

// ---- Moodle no cérebro ----
const listaFalsa = async () => [
  { id: "assign-7", nome: "Relatório de Redes", tipo: "assign", curso: "REDES", cursoNome: "Redes de Computadores", prazo: Date.now() + 2 * 864e5, podeFazer: true, url: "https://m/x" },
  { id: "quiz-9", nome: "Questionário 2", tipo: "quiz", curso: "BD", cursoNome: "Banco de Dados", prazo: Date.now() + 36e5, podeFazer: false, url: "https://m/y" },
];
test("primeiro contato do dia abre com os trabalhos; o segundo não", async () => {
  writeFileSync(process.env.JARVIS_ARQ_DIA, "2000-01-01");
  const d = { ...deps, listarTrabalhos: listaFalsa };
  const r1 = await processar({ texto: "que horas são", deps: d });
  assert.match(r1.texto, /2 entregas/); assert.match(r1.texto, /São \d{2}:\d{2}/);
  const r2 = await processar({ texto: "que horas são", deps: d });
  assert.ok(!r2.texto.includes("entregas"));
});
test("'quais trabalhos tenho' lista os próximos", async () => {
  const r = await processar({ texto: "quais trabalhos eu tenho?", deps: { ...deps, listarTrabalhos: listaFalsa } });
  assert.match(r.texto, /2 entregas/);
  assert.match(r.texto, /um questionário de Banco de Dados para entregar (hoje|em menos de uma hora|amanhã)/);
  assert.match(r.texto, /uma tarefa de Redes de Computadores para entregar (depois de amanhã|em 2 dias)/);
  assert.doesNotMatch(r.texto, /\d{2}-\d{2}-\d{4}|(^|\n)\d\./); // nada de datas cruas nem listas numeradas
});
test("Fazer pede confirmação e só depois prepara e chama o Claude em modo escrita", async () => {
  const { pedirFazer } = await import("../src/cerebro.mjs");
  chamadas = [];
  let preparou = false;
  const d = { ...deps, listarTrabalhos: listaFalsa, prepararTarefa: async () => (preparou = true, { pasta: "/tmp/x", enunciado: "e", materiais: [] }),
    perguntarAoClaude: async (a) => (chamadas.push(a), { texto: "ok", usage: {} }) };
  const r = await pedirFazer({ id: "assign-7", deps: d });
  assert.ok(r.confirmacao); assert.equal(preparou, false); assert.equal(chamadas.length, 0);
  const r2 = await confirmar({ id: r.confirmacao.id, aceitar: true, modelo: "sonnet", deps: d });
  assert.ok(preparou); assert.equal(chamadas[0].modoEscrita, true); assert.equal(chamadas[0].modelo, "sonnet");
  assert.match(chamadas[0].prompt, /NÃO invente referências/);
  assert.match(r2.texto, /revise e envie/);
});
test("Fazer recusa questionário (só abrir no Moodle)", async () => {
  const { pedirFazer } = await import("../src/cerebro.mjs");
  const r = await pedirFazer({ id: "quiz-9", deps: { listarTrabalhos: listaFalsa } });
  assert.match(r.texto, /Abra no Moodle/);
});
test("instruções exigem respostas curtas e objetivas", async () => {
  chamadas = [];
  await processar({ texto: "qual o maior planeta do sistema solar?", deps });
  const sistema = chamadas[0].rapido?.sistema ?? chamadas[0].prompt;
  assert.match(sistema, /1 frase, no máximo 2/); assert.match(sistema, /sem saudação/);
});
test("pedido cancelado não gera resposta", async () => {
  const r = await processar({ texto: "qual o maior planeta do sistema solar?", deps: { perguntarAoClaude: async () => { throw new Error("cancelado"); } } });
  assert.equal(r.cancelado, true); assert.equal(r.texto, "");
});
test("chamado: o ativo responde com a frase de ativação; o outro nome troca", async () => {
  chamadas = [];
  await processar({ texto: "mude para Jarvis", deps });
  const r = await processar({ texto: "Jarvis.", deps });
  assert.equal(chamadas.length, 0); assert.match(r.texto, /senhor|ordens|ouvindo/i);
  const r2 = await processar({ texto: "Mega Brain.", deps });
  assert.equal(r2.persona, "megabrain");
});
test("hora em outro país e contas: sem IA", async () => {
  chamadas = [];
  const a = await processar({ texto: "que horas são na Tailândia?", deps });
  const b = await processar({ texto: "quanto é 12 vezes 8?", deps });
  assert.match(a.texto, /^Na Tailândia são \d{2}:\d{2} \(10 horas à frente de Brasília/);
  assert.equal(b.texto, "Dá 96."); assert.equal(chamadas.length, 0);
});
test("a mesma pergunta repetida em seguida vem do cache (não gasta limite)", async () => {
  chamadas = [];
  const a = await processar({ texto: "quem escreveu Dom Casmurro?", deps });
  const b = await processar({ texto: "Quem escreveu Dom Casmurro", deps });
  assert.equal(chamadas.length, 1); assert.equal(b.texto, a.texto); assert.ok(b.cache);
});
test("pergunta que muda com o tempo nunca usa cache", async () => {
  chamadas = [];
  await processar({ texto: "me conta uma piada", deps });
  await processar({ texto: "me conta uma piada", deps });
  assert.equal(chamadas.length, 2);
});
test("o pedido com a senha é registrado com a senha escondida", async () => {
  const { historico } = await import("../src/auditoria.mjs");
  await processar({ texto: "palavrateste, encerrar protocolo zero", deps });
  const pedidos = historico({ limite: 50 }).filter(e => e.tipo === "pedido").map(e => e.texto);
  assert.ok(pedidos.some(t => t.includes("••••")));
  assert.ok(!pedidos.some(t => /palavrateste/i.test(t)));
});
test("pedido misto: o comando local roda aqui e o resto vai para a IA", async () => {
  chamadas = [];
  const r = await processar({ texto: "que horas são e me conta uma piada curta", deps });
  assert.match(r.texto, /^São \d{2}:\d{2}\. resposta haiku$/); assert.equal(chamadas.length, 1);
  assert.match(chamadas[0].prompt, /me conta uma piada curta$/);
});
test("conta e horas com 'e' no meio não são quebradas em dois pedidos", async () => {
  chamadas = [];
  assert.equal((await processar({ texto: "quanto é vinte e cinco vezes quatro", deps })).texto, "Dá 100.");
  const h = await processar({ texto: "que horas são na França e em Londres", deps });
  assert.match(h.texto, /^Na França são .* Em Londres são /); assert.equal(chamadas.length, 0);
});
test("composto não repete a mesma frase", async () => {
  const r = await processar({ texto: "que dia é hoje e que dia é hoje", deps });
  assert.equal(r.texto.match(/Hoje é/g).length, 1);
});
test("pergunta de continuação nunca vem do cache", async () => {
  chamadas = [];
  for (const t of ["e a da Itália?", "e a da Itália?", "explica melhor isso", "explica melhor isso"]) await processar({ texto: t, deps });
  assert.equal(chamadas.length, 4);
});
