import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const TMP = mkdtempSync(join(tmpdir(), "jarvis-efeitos-"));
process.env.JARVIS_ARQ_DIA = join(TMP, "dia.txt"); process.env.JARVIS_USO = join(TMP, "uso.json");
const { rotear } = await import("../src/roteador.mjs");
const { efeitoDoTexto, validarEfeito, SINAL_ATENCAO } = await import("../src/led-efeitos.mjs");
const { processar, ledManual, corDoTexto } = await import("../src/cerebro.mjs");
const { ouvir } = await import("../src/auditoria.mjs");
const com = { pontesConectadas: () => 1 };

for (const f of ["deixa a luz pulsando em azul", "coloca a led em gradiente pôr do sol", "modo arco-íris na luz", "luz piscando vermelho", "deixa a fita no efeito oceano"])
  test(`"${f}" -> led_efeito`, () => assert.equal(rotear(f).intent, "led_efeito"));
test("perguntas sobre efeito não viram ordem", () => {
  assert.notEqual(rotear("como faço a luz do carro piscar?").intent, "led_efeito");
});

test("pulso com cor e velocidade", () => {
  const e = efeitoDoTexto("deixa a luz pulsando em azul bem devagar", corDoTexto);
  assert.equal(e.tipo, "pulso"); assert.deepEqual(e.cor, [0, 0, 255]); assert.equal(e.periodo, 3200);
});
test("gradiente pelo nome (com e sem acento)", () => {
  const e = efeitoDoTexto("gradiente pôr do sol na luz", corDoTexto);
  assert.equal(e.tipo, "gradiente"); assert.equal(e.nome, "por do sol"); assert.ok(e.cores.length >= 2);
});
test("arco-íris usa o efeito de fábrica; piscar vermelho = estrobo vermelho", () => {
  assert.deepEqual(efeitoDoTexto("modo arco-íris", corDoTexto), { tipo: "nativo", id: 0, velocidade: 4 });
  assert.equal(efeitoDoTexto("luz piscando vermelho", corDoTexto).id, 0x0d);
});
test("parar efeito", () => assert.equal(efeitoDoTexto("para de piscar a luz", corDoTexto).tipo, "parar"));
test("gradientes do config entram na lista", () => {
  const e = efeitoDoTexto("efeito meu tema na luz", corDoTexto, { led: { gradientes: { "Meu Tema": [[1, 2, 3], [4, 5, 6]] } } });
  assert.equal(e.nome, "meu tema");
});

test("validação limita valores e recusa receitas ruins", () => {
  assert.deepEqual(validarEfeito({ tipo: "pulso", cor: [300, -5, 7], periodo: 50 }), { tipo: "pulso", cor: [255, 0, 7], periodo: 400, minimo: 8 });
  assert.equal(validarEfeito({ tipo: "gradiente", cores: [[1, 2, 3]] }), null);
  assert.equal(validarEfeito({ tipo: "gradiente", cores: Array(20).fill([9, 9, 9]) }).cores.length, 8);
  assert.equal(validarEfeito({ tipo: "nativo", id: 99 }).id, 0x15);
  assert.equal(validarEfeito({ tipo: "nativo", id: "x" }), null);
  assert.equal(validarEfeito({ tipo: "script", codigo: "rm -rf" }), null);
});

test("voz: 'luz pulsando em verde' manda a receita para o celular", async () => {
  const ev = []; const parar = ouvir(e => e.tipo === "led" && ev.push(e));
  const r = await processar({ texto: "deixa a luz pulsando em verde", deps: com });
  parar();
  assert.match(r.texto, /pulsando em verde/);
  assert.equal(ev.at(-1).acao, "efeito"); assert.equal(ev.at(-1).efeito.tipo, "pulso");
});

test("sinal de atenção: #FF0700 pulsando, uma vez só, e 'fim' restaura", () => {
  const ev = []; const parar = ouvir(e => e.tipo === "led" && ev.push(e));
  assert.equal(ledManual({ acao: "sinal", tipo: "atencao" }, com).ativo, true);
  ledManual({ acao: "sinal", tipo: "atencao" }, com);            // repetido: não reenvia
  assert.equal(ev.filter(e => e.acao === "efeito").length, 1);
  assert.deepEqual(ev[0].efeito, SINAL_ATENCAO); assert.equal(ev[0].temporario, true);
  assert.deepEqual(ev[0].efeito.cor, [0xff, 0x07, 0x00]);
  ledManual({ acao: "sinal", tipo: "fim" }, com);
  assert.equal(ev.at(-1).acao, "restaurar");
  ledManual({ acao: "sinal", tipo: "fim" }, com);                // sem sinal ativo: nada
  assert.equal(ev.filter(e => e.acao === "restaurar").length, 1);
  parar();
});
test("efeito pelo painel é validado", () => {
  assert.equal(ledManual({ acao: "efeito", efeito: { tipo: "gradiente", cores: [[255, 0, 0], [0, 0, 255]], transicao: 2000 } }, com).ok, true);
  assert.equal(ledManual({ acao: "efeito", efeito: { tipo: "outro" } }, com).ok, false);
});
test("sinal com o celular desconectado fica no log", () => {
  const ev = []; const parar = ouvir(e => ev.push(e));
  const r = ledManual({ acao: "sinal", tipo: "atencao" }, { pontesConectadas: () => 0 });
  parar();
  assert.equal(ev.at(-1).tipo, "led_indisponivel");
  assert.equal(r.pendente, true);
  // o estado fica guardado: o fim também vira "restaurar" para o celular receber quando voltar
  const ev2 = []; const parar2 = ouvir(e => e.tipo === "led" && ev2.push(e));
  ledManual({ acao: "sinal", tipo: "fim" }, { pontesConectadas: () => 0 });
  parar2();
  assert.equal(ev2.at(-1)?.acao, "restaurar");
});
test("gradiente entre cores citadas (o que antes virava só uma cor)", () => {
  const casos = [
    ["eu quero que a LED tenha um Gradiente do vermelho para o azul"],
    ["eu quero que a LED tenha um degradê do azul para o verde"],
    ["eu quero que a LED tenha um Gradiente do vermelho cru azul"],      // "pro" mal ouvido (aconteceu no dia 25)
    ["efeito de gradiente da cor verde para a cor azul"],
  ];
  for (const [frase] of casos) {
    const e = efeitoDoTexto(frase, corDoTexto, {});
    assert.equal(e?.tipo, "gradiente", frase);
    const nomes = frase.match(/vermelho|azul|verde/g);
    assert.deepEqual(e.cores, nomes.map(n => corDoTexto(n).rgb), frase);
    assert.equal(e.cores.length, 2, frase);
    assert.ok(validarEfeito(e), frase);
  }
  const tres = efeitoDoTexto("gradiente vermelho, roxo e azul", corDoTexto, {});
  assert.equal(tres.cores.length, 3); assert.equal(tres.nome, "vermelho, roxo e azul");
  assert.equal(efeitoDoTexto("gradiente do vermelho para o azul", corDoTexto, {}).nome, "de vermelho para azul");
  assert.equal(efeitoDoTexto("gradiente pôr do sol", corDoTexto, {}).tipo, "gradiente");   // os prontos continuam
});
test("pedido de gradiente pela voz liga o gradiente, mesmo se a IA disser led_cor", async () => {
  const ev = []; const parar = ouvir(e => e.tipo === "led" && ev.push(e));
  const r = await processar({ texto: "quero um gradiente do vermelho para o azul na led", origem: "teste", deps: { pontesConectadas: () => 1 } });
  parar();
  assert.equal(ev.at(-1)?.acao, "efeito", r.texto);
  assert.equal(ev.at(-1).efeito.tipo, "gradiente");
  assert.match(r.texto, /gradiente de vermelho para azul/);
});
