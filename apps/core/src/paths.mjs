import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";

// Raiz do projeto Jarvis (duas pastas acima de apps/core/src)
export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
// Nos testes automáticos (node --test), os dados vão para uma pasta temporária:
// histórico, uso do Pro e Protocolo Zero reais nunca são tocados.
export const DADOS = process.env.NODE_TEST_CONTEXT ? mkdtempSync(join(tmpdir(), "jarvis-dados-")) : join(RAIZ, ".jarvis");
const CONFIG_REAL = join(RAIZ, "config", "jarvis.config.json");
// Nos testes, uma CÓPIA do config: trocar persona num teste não muda o seu assistente.
export const CONFIG = process.env.NODE_TEST_CONTEXT ? (() => { const c = join(DADOS, "config.json"); copyFileSync(CONFIG_REAL, c); return c; })() : CONFIG_REAL;
export const LOCK = join(DADOS, "PROTOCOLO_ZERO");
mkdirSync(join(DADOS, "auditoria"), { recursive: true });
