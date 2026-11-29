// RODA NO PC: monta a pasta que vai para o celular (scripts + .env só com o necessário + IP do PC).
// Saída: .jarvis/reserva-bootstrap/  (o .env dela é apagado do celular logo depois da instalação)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { networkInterfaces } from "node:os";
const aqui = dirname(fileURLToPath(import.meta.url)), RAIZ = join(aqui, "..", "..");
const saida = join(RAIZ, ".jarvis", "reserva-bootstrap");
mkdirSync(saida, { recursive: true });
for (const f of ["instalar.sh", "sincronizar.mjs", "rodar.sh"]) {
  // finais de linha do Linux (o bash do Termux não aceita \r)
  writeFileSync(join(saida, f), readFileSync(join(aqui, f), "utf8").replace(/\r\n/g, "\n"));
}
const env = existsSync(join(RAIZ, ".env")) ? readFileSync(join(RAIZ, ".env"), "utf8") : "";
const QUERO = ["JARVIS_TOKEN", "GEMINI_API_KEY", "JARVIS_VOICE_PASSWORD_HASH", "JARVIS_VOICE_PASSWORD_HASH_ALT", "MOODLE_URL", "MOODLE_TOKEN", "GITHUB_USER", "JARVIS_VOCAB_EXTRA"];
const linhas = env.split(/\r?\n/).filter(l => QUERO.includes(l.split("=")[0].trim()));
const virtual = /virtual|vmware|vbox|hyper-v|vethernet|loopback|wsl|bluetooth|tailscale|zerotier/i;
let ip = "";
for (const [nome, l] of Object.entries(networkInterfaces())) {
  if (virtual.test(nome)) continue;
  const v4 = (l ?? []).find(i => i.family === "IPv4" && !i.internal && /^(192\.168|10\.|172\.)/.test(i.address));
  if (v4) { ip = v4.address; break; }
}
linhas.push(`JARVIS_PC_HOST=${ip}`);
writeFileSync(join(saida, "env.reserva"), linhas.join("\n") + "\n");
console.log(`pronto: ${saida} (PC em ${ip || "IP não encontrado"}, ${linhas.length - 1} chaves)`);
