import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { CONFIG } from "./paths.mjs";

const PERMITIDAS = ["jarvis", "megabrain"];
let ultimaBoa = null; // se o arquivo for estragado à mão, segue com a última versão que funcionou

export function lerConfig() {
  let cfg;
  try { cfg = JSON.parse(readFileSync(CONFIG, "utf8")); ultimaBoa = structuredClone(cfg); }
  catch (e) {
    if (!ultimaBoa) throw new Error(`config/jarvis.config.json inválido: ${e.message}`);
    console.error("⚠️  config/jarvis.config.json com erro; usando a última versão boa:", e.message);
    cfg = structuredClone(ultimaBoa);
  }
  // Trava: só Jarvis e Mega Brain existem, mesmo que o arquivo seja editado à mão.
  cfg.personas = Object.fromEntries(Object.entries(cfg.personas ?? {}).filter(([id]) => PERMITIDAS.includes(id)));
  if (!PERMITIDAS.includes(cfg.assistenteAtivo)) cfg.assistenteAtivo = "jarvis";
  return cfg;
}
// Grava em um arquivo temporário e troca de uma vez: a voz (que lê o mesmo arquivo) nunca pega ele pela metade
export function salvarConfig(cfg) {
  const tmp = `${CONFIG}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(cfg, null, 2));
  renameSync(tmp, CONFIG);
  ultimaBoa = structuredClone(cfg);
}
export function personaAtiva(cfg = lerConfig()) {
  return cfg.personas[cfg.assistenteAtivo];
}
