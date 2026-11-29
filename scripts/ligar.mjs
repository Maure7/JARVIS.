// BOTÃO "LIGAR JARVIS" (o atalho com o globo na área de trabalho chama este arquivo pelo Ligar JARVIS.bat).
// 1) garante que o agente está rodando (se não, abre ele escondido)  2) pede para ligar cérebro + voz
// 3) espera o painel responder e abre no navegador.   `node scripts/ligar.mjs --desligar` desliga tudo.
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const AGENTE = "http://127.0.0.1:7780";
const desligar = process.argv.includes("--desligar");
const espera = ms => new Promise(r => setTimeout(r, ms));
const pedir = async (rota, corpo) => {
  const r = await fetch(AGENTE + rota, corpo ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(8000) }
    : { signal: AbortSignal.timeout(1500) });
  return r.json();
};
const agenteNoAr = async () => { try { return (await pedir("/agente")).ok === true; } catch { return false; } };

console.log("\n   ◉  J A R V I S\n");
if (!(await agenteNoAr())) {
  if (desligar) { console.log("   Nada para desligar: o agente não está rodando."); process.exit(0); }
  console.log("   Abrindo o agente…");
  spawn(process.execPath, [join(RAIZ, "scripts", "agente.mjs")], { cwd: RAIZ, detached: true, stdio: "ignore", windowsHide: true }).unref();
  for (let i = 0; i < 20 && !(await agenteNoAr()); i++) await espera(250);
  if (!(await agenteNoAr())) { console.log("   ❌ O agente não abriu. Rode `node scripts/agente.mjs` e veja o erro."); process.exit(1); }
}
if (desligar) {
  await pedir("/agente/desligar", { alvo: "tudo" });
  console.log("   JARVIS desligado (cérebro e voz).");
  process.exit(0);
}
const r = await pedir("/agente/ligar", { alvo: "tudo" });
console.log(r.ja?.length ? `   Já estava ligado: ${r.ja.join(" e ")}.` : "   Ligando o cérebro e a voz…");
const inicio = Date.now();
let online = false;
while (Date.now() - inicio < 120_000) {           // a primeira vez depois de mudanças compila o painel (até ~1 min)
  try { online = (await fetch("http://127.0.0.1:7777/status", { signal: AbortSignal.timeout(1500) })).ok; } catch {}
  if (online) break;
  process.stdout.write("."); await espera(1000);
}
if (!online) { console.log("\n   ❌ O cérebro não respondeu em 2 min. Veja .jarvis/logs/cerebro.log"); process.exit(1); }
console.log("\n   ✅ JARVIS no ar. Abrindo o painel…");
if (process.platform === "win32") spawn("cmd", ["/c", "start", "", "http://127.0.0.1:7777"], { detached: true, stdio: "ignore", windowsHide: true }).unref();
await espera(400);
process.exit(0);
