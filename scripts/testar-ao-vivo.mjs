// Testa as fontes rápidas (clima, cotação, feriados, taxas e notícias) com a internet de verdade: npm run testar-ao-vivo
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const { RAIZ } = await import("../apps/core/src/paths.mjs");
const { responderAoVivo, responderClima } = await import("../apps/core/src/fontes-rapidas.mjs");
const linhas = [];
const J = { nome: "Jarvis" }, M = { nome: "Mega Brain" };
for (const [q, p] of [["vai chover amanhã?", J], ["como tá o tempo hoje", M], ["quantos graus tá fazendo", J], ["previsão pro fim de semana", J],
  ["vai chover amanhã em Porto Alegre?", M], ["como vai estar o tempo em Montevideo no sábado", J], ["qual a cotação do dólar hoje", J], ["quanto tá o euro e o peso argentino", M],
  ["qual o próximo feriado?", J], ["amanhã é feriado?", M], ["quanto está a Selic e o IPCA?", J],
  ["quais as notícias de hoje?", J], ["notícias de Livramento", M], ["o que tem na Zero Hora", J]]) {
  const t = Date.now(); const r = await responderAoVivo(q, p);
  linhas.push(`${((Date.now() - t) / 1000).toFixed(2)}s | ${q}\n   -> ${r}`);
}
const t = Date.now(); const r2 = await responderClima("vai chover amanhã?", J); // segunda vez: do cache
linhas.push(`${((Date.now() - t) / 1000).toFixed(2)}s | (cache) vai chover amanhã?\n   -> ${r2}`);
console.log(linhas.join("\n"));
mkdirSync(join(RAIZ, ".jarvis", "testes"), { recursive: true });
writeFileSync(join(RAIZ, ".jarvis", "testes", "ao-vivo.txt"), linhas.join("\n"));
