// "Jarvis, protocolo zero" -> cria o lock e bloqueia todas as ações.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", ".jarvis");
const lock = join(dir, "PROTOCOLO_ZERO");
const modo = process.argv[2];

if (modo === "on") {
  mkdirSync(dir, { recursive: true });
  writeFileSync(lock, `ATIVO ${new Date().toISOString()}`);
  console.log("🔴 PROTOCOLO ZERO ATIVADO. Todas as ações do Jarvis estão bloqueadas.");
} else if (modo === "off") {
  mkdirSync(dir, { recursive: true });
  writeFileSync(lock, `LIBERADO ${new Date().toISOString()}`);
  console.log("🟢 Protocolo Zero desativado. Jarvis liberado.");
} else {
  const ativo = existsSync(lock) && readFileSync(lock, "utf8").startsWith("ATIVO");
  console.log(ativo ? "Status: 🔴 bloqueado" : "Status: 🟢 liberado");
}
