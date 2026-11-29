// Testa a leitura do cofre real do Obsidian (sem escrever nada): npm run testar-obsidian
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const { RAIZ } = await import("../apps/core/src/paths.mjs");
const o = await import("../apps/core/src/obsidian.mjs");
const linhas = [];
const t0 = Date.now();
linhas.push(`configurado: ${o.obsidianConfigurado()} | notas: ${await o.atualizarIndice({ forcar: true })} | ${Date.now() - t0} ms`);
for (const q of ["o que eu anotei sobre a apresentação do tcc", "slides", "jarvis"]) {
  const t = Date.now(); const r = await o.buscarNotas(q);
  linhas.push(`${Date.now() - t} ms | ${q} -> ${r.map(x => `${x.titulo}: ${x.trecho}`).join(" || ") || "(nada)"}`);
}
const r = await o.resumoObsidian();
linhas.push(`tarefas: ${r.tarefas.map(t => `${t.texto} (${t.nota})`).join("; ")}`);
linhas.push(`recentes: ${r.recentes.map(t => t.titulo).join(", ")}`);
console.log(linhas.join("\n"));
mkdirSync(join(RAIZ, ".jarvis", "testes"), { recursive: true });
writeFileSync(join(RAIZ, ".jarvis", "testes", "obsidian.txt"), linhas.join("\n"));
