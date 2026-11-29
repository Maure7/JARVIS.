// Define a senha de voz: pergunta sem mostrar na tela e grava SÓ o hash no .env.
// Uso: npm run hash-senha              -> senha principal
//      npm run hash-senha -- alternativa -> senha alternativa (as duas valem)
// Depois reinicie o Jarvis.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gerarHash, conferir } from "../apps/core/src/senha.mjs";

const ENV = join(dirname(fileURLToPath(import.meta.url)), "..", ".env");
function perguntar(texto) {
  return new Promise(ok => {
    process.stdout.write(texto);
    let s = "";
    process.stdin.setRawMode?.(true); process.stdin.resume(); process.stdin.setEncoding("utf8");
    const ao = c => {
      if (c === "\r" || c === "\n") { process.stdin.off("data", ao); process.stdin.setRawMode?.(false); process.stdin.pause(); process.stdout.write("\n"); ok(s); }
      else if (c === "\u0003") process.exit(1);
      else if (c === "\b" || c === "\u007f") s = s.slice(0, -1);
      else s += c;
    };
    process.stdin.on("data", ao);
  });
}
const ALT = /^alt/i.test(process.argv[2] ?? "");
const CHAVE = ALT ? "JARVIS_VOICE_PASSWORD_HASH_ALT" : "JARVIS_VOICE_PASSWORD_HASH";
const senha = (await perguntar((ALT ? "Senha ALTERNATIVA" : "Senha PRINCIPAL") + " de voz (uma palavra, não aparece na tela): ")).trim();
if (!/^\p{L}[\p{L}\p{N}]{3,}$/u.test(senha)) { console.log("Use UMA palavra com pelo menos 4 letras (sem espaço)."); process.exit(1); }
const de_novo = (await perguntar("Repita: ")).trim();
const hash = gerarHash(senha);
if (!conferir(de_novo, hash)) { console.log("As duas não batem. Nada foi alterado."); process.exit(1); }
let env = existsSync(ENV) ? readFileSync(ENV, "utf8") : "";
const linha = `${CHAVE}=${hash}`;
const re = new RegExp(`^${CHAVE}=.*$`, "m");
env = re.test(env) ? env.replace(re, linha) : env.replace(/\n?$/, "\n") + linha + "\n";
writeFileSync(ENV, env);
console.log((ALT ? "✔ Senha alternativa gravada" : "✔ Senha principal gravada") + " no .env (só o hash). Reinicie o Jarvis: npm run jarvis");
