// TESTE DO CLASSIFICADOR com o modelo de verdade: `npm run testar-classificador`
// Precisa do Ollama aberto e do modelo baixado:  ollama pull nomic-embed-text
// Mostra o acerto com frases que NÃO estão nos exemplos, o tempo de cada uma e o limiar recomendado.
const { classificar, prepararClassificador, AJUSTES } = await import("../apps/core/src/classificador.mjs");
const { lerConfig } = await import("../apps/core/src/config.mjs");
const cfg = lerConfig();

// frase -> ação esperada (null = deve ir para a IA)
const CASOS = [
  ["o quarto tá um breu", "led_ligar"], ["acende aí pra mim", "led_ligar"], ["quero enxergar, liga a luz", "led_ligar"],
  ["pode desligar as luzes", "led_desligar"], ["já vou deitar, apaga", "led_desligar"], ["luz fora", "led_desligar"],
  ["deixa num azulzinho", "led_cor"], ["coloca vermelho na fita", "led_cor"], ["quero um verde aqui", "led_cor"],
  ["tá muito claro, diminui", "led_brilho"], ["brilho no talo", "led_brilho"], ["aumenta um pouquinho a luz", "led_brilho"],
  ["deixa a luz respirando", "led_efeito"], ["põe o modo festa", "led_efeito"], ["faz um degradê na fita", "led_efeito"],
  ["tem hora aí?", "hora"], ["quantas horas", "hora"], ["dia de hoje", "data"], ["hoje é que dia", "data"],
  ["vai dar chuva?", "clima"], ["leva casaco hoje?", "clima"], ["como vai estar o tempo amanhã", "clima"],
  ["o que tenho do moodle", "trabalhos"], ["falta entregar alguma coisa?", "trabalhos"],
  ["quem descobriu o Brasil", null], ["me explica recursão", null], ["tudo bem contigo?", null], ["valeu, jarvis", null],
  ["qual a cor da bandeira do Inter", null], ["como funciona a luz de um semáforo", null], ["que horas são em Tóquio", null],
  ["me dá uma ideia de projeto", null], ["escreve um poema curto", null], ["o tempo voa, né", null],
];

console.log("Preparando os vetores dos exemplos (só demora na primeira vez)…");
const t0 = Date.now();
await prepararClassificador({ cfg });
console.log(`Pronto em ${Date.now() - t0} ms.\n`);

const resultados = [];
for (const [frase, esperado] of CASOS) {
  const r = await classificar(frase, { cfg, ajustes: { ...AJUSTES, limiar: 0, margem: 0, brutas: true } }); // sem corte: guardamos a nota
  resultados.push({ frase, esperado, r });
}
const { writeFileSync } = await import("node:fs");
writeFileSync(new URL("../.jarvis/testes/classificador-sims.json", import.meta.url), JSON.stringify(resultados.map(({ frase, esperado, r }) => ({ frase, esperado, sims: r?.sims }))));
const { decidir, _testes } = await import("../apps/core/src/classificador.mjs");
const norm = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const acaoCom = (r, frase, a) => r?.sims ? _testes.escolherNaFamilia(decidir(r.sims, { ...AJUSTES, ...a }), norm(frase))?.acao ?? null : null;
const avaliar = (limiar, margem) => {
  let certo = 0, erradoPerigoso = 0;
  for (const { frase, esperado, r } of resultados) {
    const acao = acaoCom(r, frase, { limiar, margem });
    if (acao === esperado) certo++; else if (acao !== null) erradoPerigoso++;
  }
  return { limiar, margem, certo, erradoPerigoso };
};
for (const { frase, esperado, r } of resultados) {
  const acao = acaoCom(r, frase, {});
  const ok = acao === esperado ? "✅" : acao === null ? "↪️ (vai para a IA)" : "❌";
  console.log(`${ok} ${frase.padEnd(40)} → ${String(acao).padEnd(13)} esperado ${String(esperado).padEnd(13)} nota ${r?.melhor ?? "-"} folga ${r?.folga ?? "-"} ${r?.ms ?? "-"} ms`);
}
const opcoes = [];
for (let l = 0.55; l <= 0.9; l += 0.01) for (const m of [0, 0.01, 0.02, 0.03, 0.05]) opcoes.push(avaliar(+l.toFixed(2), m));
// melhor = nenhum comando errado executado e o máximo de acertos
const melhor = opcoes.filter(o => o.erradoPerigoso === 0).sort((a, b) => b.certo - a.certo || a.limiar - b.limiar)[0];
const atual = avaliar(AJUSTES.limiar, AJUSTES.margem);
const tempos = resultados.map(x => x.r?.ms).filter(Number.isFinite).sort((a, b) => a - b);
console.log(`\nAjuste atual (limiar ${AJUSTES.limiar}, margem ${AJUSTES.margem}): ${atual.certo}/${CASOS.length} certos, ${atual.erradoPerigoso} comandos errados.`);
if (melhor) console.log(`Recomendado: limiar ${melhor.limiar}, margem ${melhor.margem} → ${melhor.certo}/${CASOS.length} certos, nenhum comando errado.`);
console.log(`Tempo por pedido: mediana ${tempos[Math.floor(tempos.length / 2)]} ms, pior ${tempos.at(-1)} ms.`);
console.log(`(Os que vão para a IA não estão errados: só demoram os 2–4 s de sempre.)`);
