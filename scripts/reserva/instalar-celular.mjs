// RODA NO PC (uma vez): instala o MODO RESERVA no Galaxy A15 pelo cabo USB (adb).
//   1) baixa o Termux oficial do F-Droid e instala
//   2) dá ao Termux acesso à pasta Download (só para ler o instalador) e tira ele da economia de bateria
//   3) copia o instalador para o celular, abre o Termux e digita o comando de instalação
//   4) espera o "OK" do instalador (Node no Termux + cópia do cérebro rodando em 127.0.0.1:7777)
// Uso:  node scripts/reserva/instalar-celular.mjs     (saída também em .jarvis/testes/reserva-instalacao.txt)
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync, statSync, readFileSync, appendFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const aqui = dirname(fileURLToPath(import.meta.url)), RAIZ = join(aqui, "..", "..");
const LOG = join(RAIZ, ".jarvis", "testes", "reserva-instalacao.txt");
writeFileSync(LOG, "");
const log = m => { const l = `[${new Date().toLocaleTimeString("pt-BR")}] ${m}`; console.log(l); appendFileSync(LOG, l + "\n"); };
const ADB = join(process.env.LOCALAPPDATA ?? "", "Android", "Sdk", "platform-tools", "adb.exe");
const adb = (...a) => { try { return execFileSync(ADB, a, { encoding: "utf8", timeout: 120_000 }).trim(); } catch (e) { return String(e.stdout ?? "") + String(e.stderr ?? e.message); } };
const sh = cmd => adb("shell", cmd);
const dormir = s => new Promise(r => setTimeout(r, s * 1000));
const PASTA = "/sdcard/Download/jarvis-reserva";
const TERMUX_URL = "https://f-droid.org/repo/com.termux_1002.apk"; // Termux 0.118.3, estável, do F-Droid (fonte oficial)

const lista = adb("devices");
if (!/\tdevice\b/.test(lista)) {
  log("Nenhum celular pelo cabo. Confira: cabo de DADOS ligado no PC, 'Depuração USB' ligada e o aviso 'Permitir depuração USB?' aceito no celular.");
  log(lista); process.exit(1);
}
log("celular conectado: " + sh("getprop ro.product.model"));

// 1) Termux
const boot = join(RAIZ, ".jarvis", "reserva-bootstrap");
await import("./preparar.mjs");
if (!sh("pm list packages com.termux").includes("package:com.termux")) {
  const apk = join(boot, "termux.apk");
  if (!existsSync(apk) || statSync(apk).size < 1e6) {
    log("baixando o Termux do F-Droid…");
    const r = await fetch(TERMUX_URL);
    if (!r.ok) { log(`download falhou: HTTP ${r.status}`); process.exit(1); }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.subarray(0, 2).toString() !== "PK") { log("o arquivo baixado não é um APK"); process.exit(1); }
    writeFileSync(apk, buf);
    log(`Termux baixado (${(buf.length / 1e6).toFixed(1)} MB)`);
  }
  log("instalando o Termux: " + adb("install", "-r", apk));
} else log("Termux já instalado");

// 2) permissões (a pasta Download só para ler o instalador) e bateria
for (const p of ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"]) sh(`pm grant com.termux ${p}`);
sh("dumpsys deviceidle whitelist +com.termux");
const rc = sh("pm grant com.example.jarvisponte com.termux.permission.RUN_COMMAND");
log("app Jarvis Ponte pode ligar a reserva pelo Termux: " + (rc ? rc : "sim"));

// 3) instalador no celular
sh(`rm -rf ${PASTA} && mkdir -p ${PASTA}`);
for (const f of ["instalar.sh", "sincronizar.mjs", "rodar.sh", "env.reserva"]) adb("push", join(boot, f), `${PASTA}/${f}`);
writeFileSync(join(boot, "env.reserva"), ""); // o .env não fica sobrando no PC fora do lugar
log("instalador copiado para " + PASTA);

sh("input keyevent KEYCODE_WAKEUP");
sh("am start -n com.termux/.app.TermuxActivity");
log("Termux aberto; esperando ele preparar o sistema (primeira vez ~30 s)…");
await dormir(35);
sh(`input text "bash%s${PASTA}/instalar.sh"`);
sh("input keyevent 66");
log("comando digitado no Termux; instalando Node e o cérebro (pode levar 5–10 min no A15)…");

// 4) espera o resultado
let status = "";
for (let i = 0; i < 90 && !status; i++) {
  await dormir(10);
  status = sh(`cat ${PASTA}/status.txt 2>/dev/null`).trim();
  if (i % 6 === 5) log("…ainda instalando");
}
adb("exec-out", "screencap", "-p"); // acorda a captura
try { writeFileSync(join(RAIZ, ".jarvis", "testes", "celular.png"), execFileSync(ADB, ["exec-out", "screencap", "-p"])); } catch {}
const log2 = sh(`tail -n 40 ${PASTA}/instalar.log 2>/dev/null`);
log("---- fim do log do Termux ----\n" + log2);
sh(`rm -f ${PASTA}/env.reserva`);
log(status === "OK" ? "PRONTO: cérebro reserva rodando no celular." : `resultado: ${status || "sem resposta em 15 min"}`);
sh("am start -n com.example.jarvisponte/.MainActivity");
process.exit(status === "OK" ? 0 : 2);
