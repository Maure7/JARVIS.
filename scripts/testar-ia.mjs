// Mede a IA local (Ollama) com frases reais: npm run testar-ia
// Mostra o que ela entendeu, a resposta e o tempo. Nada sai do PC.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { RAIZ } from "../apps/core/src/paths.mjs";
if (existsSync(join(RAIZ, ".env"))) process.loadEnvFile(join(RAIZ, ".env"));
const { lerConfig, personaAtiva } = await import("../apps/core/src/config.mjs");
const { entender, aquecerLocal, modeloLocal, iaLocalLigada } = await import("../apps/core/src/ia-local.mjs");
const { responderFato } = await import("../apps/core/src/conhecimento.mjs");

const cfg = lerConfig();
if (!iaLocalLigada(cfg)) { console.log("IA local desligada no config (ia.local) ou modelo inválido."); process.exit(1); }
const frases = process.argv.slice(2).length ? process.argv.slice(2) : [
  "qual a capital da russia", "deixa o quarto num tom de mar", "apaga tudo aí", "bota a luz mais fraquinha",
  "me conta uma piada curta", "quanto ficou o jogo do inter ontem", "quais trabalhos eu tenho pra essa semana",
  "o que tu acha do grêmio", "quem é o maior campeão da Libertadores", "me dá uma dica de série", "escreve um e-mail pro professor pedindo mais prazo",
];
for (const [id, persona, semSotaque] of [["jarvis", cfg.personas.jarvis], ["megabrain", cfg.personas.megabrain], ["megabrain", cfg.personas.megabrain, true]]) {
  console.log(`\n=== ${persona.nome}${semSotaque ? " (no celular: sem gírias)" : ""} (${modeloLocal(cfg)}) ===`);
  let t = Date.now();
  const ok = await aquecerLocal({ persona, cfg });
  console.log(ok ? `aquecido em ${((Date.now() - t) / 1000).toFixed(1)} s` : "❌ não consegui falar com o Ollama (ele está aberto?)");
  if (!ok) process.exit(1);
  for (const f of frases) {
    t = Date.now();
    const fato = responderFato(f, persona);
    const r = fato ? { acao: "fato do banco", resposta: fato } : await entender({ texto: f, persona, cfg, semSotaque });
    const extra = r ? Object.entries(r).filter(([k]) => !["acao", "resposta"].includes(k)).map(([k, v]) => `${k}=${v}`).join(" ") : "";
    console.log(`${((Date.now() - t) / 1000).toFixed(1).padStart(5)} s | ${f}\n        -> [${r?.acao ?? "ERRO"}${extra ? " " + extra : ""}] ${r?.resposta ?? ""}`);
  }
}
void personaAtiva;
