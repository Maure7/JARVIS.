// LANÇADOR ÚNICO: `npm run jarvis` sobe o cérebro + a voz numa janela só, sem o Vite.
// O painel compilado é servido pelo próprio cérebro em http://127.0.0.1:7777 (bem menos RAM que o modo dev).
// Ctrl+C aqui encerra tudo junto (no Windows, inclusive os processos "filhos").
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const semVoz = process.argv.includes("--sem-voz");

// 1) painel compilado: compila se ainda não existe OU se o código do painel mudou depois da última compilação
//    (assim "reiniciar o Jarvis" já traz as mudanças do painel; o Vite sai da memória ao terminar)
const PAINEL = join(RAIZ, "apps", "dashboard");
function maisNovo(pasta) {
  let max = 0;
  for (const nome of readdirSync(pasta, { withFileTypes: true })) {
    const c = join(pasta, nome.name);
    max = Math.max(max, nome.isDirectory() ? maisNovo(c) : statSync(c).mtimeMs);
  }
  return max;
}
const saida = join(PAINEL, "dist", "index.html");
const mudou = !existsSync(saida) || Math.max(maisNovo(join(PAINEL, "src")), statSync(join(PAINEL, "index.html")).mtimeMs) > statSync(saida).mtimeMs;
if (mudou) {
  console.log(existsSync(saida) ? "🛠️  O painel mudou: compilando de novo..." : "🛠️  Compilando o painel pela primeira vez (npm run painel)...");
  const r = spawnSync("npm", ["run", "build", "-w", "apps/dashboard"], { cwd: RAIZ, stdio: "inherit", shell: win });
  if (r.status !== 0) { console.error("❌ Não consegui compilar o painel. Rode `npm run painel` e veja o erro."); process.exit(1); }
}

const filhos = [];
function subir(nome, cor, cmd, args) {
  const p = spawn(cmd, args, { cwd: RAIZ, shell: false, windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" } });
  const pre = `\x1b[${cor}m[${nome}]\x1b[0m `;
  const linhas = s => s.toString().split(/\r?\n/).filter(Boolean).forEach(l => console.log(pre + l));
  p.stdout.on("data", linhas); p.stderr.on("data", linhas);
  p.on("exit", c => {
    console.log(`${pre}encerrado (código ${c}).`);
    if (!encerrando && c) console.log(`${pre}dica: já tem outro Jarvis aberto (porta 7777 ou a voz)? Feche a outra janela e rode de novo.`);
    if (!encerrando) encerrar();
  });
  p.on("error", e => console.log(`${pre}não iniciou: ${e.message}`));
  filhos.push(p);
}
let encerrando = false;
function encerrar() {
  encerrando = true;
  for (const p of filhos) {
    try { if (win && p.pid) spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true }); else p.kill(); } catch {}
  }
  setTimeout(() => process.exit(0), 300);
}
process.on("SIGINT", encerrar); process.on("SIGTERM", encerrar);

subir("cérebro", "36", process.execPath, [join(RAIZ, "apps", "core", "src", "server.mjs")]);
if (!semVoz) subir("voz", "35", win ? "python" : "python3", [join(RAIZ, "apps", "voz", "voz.py")]);
console.log("\n🌐 Painel: http://127.0.0.1:7777   (Ctrl+C encerra tudo)\n");
