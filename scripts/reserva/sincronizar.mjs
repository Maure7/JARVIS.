// SINCRONIZADOR DO MODO RESERVA (roda no celular, dentro do Termux).
// Com o PC ligado: (1) devolve ao PC o que foi anotado no celular, (2) baixa a cópia nova do cérebro e das notas.
// Saída: 0 = nada mudou no código | 10 = código mudou (reiniciar o servidor) | 2 = PC fora da rede.
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, unlinkSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createSocket } from "node:dgram";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DADOS = join(RAIZ, ".jarvis");
const COFRE = join(RAIZ, "cofre");
mkdirSync(DADOS, { recursive: true });
if (existsSync(join(RAIZ, ".env"))) process.loadEnvFile(join(RAIZ, ".env"));
const TOKEN = process.env.JARVIS_TOKEN ?? "";
const PORTA = Number(process.env.JARVIS_PC_PORTA || 7777);
const ARQ_HOST = join(DADOS, "pc-host.txt");
const log = m => console.log(`[${new Date().toLocaleString("pt-BR")}] ${m}`);
const cab = { authorization: `Bearer ${TOKEN}` };

async function testar(host) {
  if (!host) return false;
  try { return (await fetch(`http://${host}:${PORTA}/status`, { headers: cab, signal: AbortSignal.timeout(3000) })).ok; } catch { return false; }
}
function descobrir() {
  return new Promise(ok => {
    const s = createSocket("udp4");
    const fim = v => { try { s.close(); } catch {} ok(v); };
    s.on("message", (m, info) => { try { if (JSON.parse(String(m)).jarvis) fim(info.address); } catch {} });
    s.on("error", () => fim(null));
    s.bind(() => { s.setBroadcast(true); s.send("JARVIS?", 7778, "255.255.255.255"); });
    setTimeout(() => fim(null), 3000);
  });
}

async function principal() {
  if (TOKEN.length < 32) { log("sem token no .env"); return 2; }
  let host = existsSync(ARQ_HOST) ? readFileSync(ARQ_HOST, "utf8").trim() : process.env.JARVIS_PC_HOST;
  if (!(await testar(host))) {
    const achado = await descobrir();
    if (!achado || !(await testar(achado))) { log("PC fora da rede: sigo com a cópia que tenho"); return 2; }
    host = achado;
  }
  writeFileSync(ARQ_HOST, host);
  const base = `http://${host}:${PORTA}`;

  // 1) devolve as anotações feitas no celular
  const PEND = join(DADOS, "anotacoes-reserva.jsonl");
  if (existsSync(PEND)) {
    const linhas = readFileSync(PEND, "utf8").split("\n").filter(Boolean);
    const resto = [];
    for (const l of linhas) {
      try {
        const a = JSON.parse(l);
        const r = await fetch(`${base}/reserva/anotacao`, { method: "POST", headers: { ...cab, "content-type": "application/json" }, body: JSON.stringify(a), signal: AbortSignal.timeout(8000) });
        if (!r.ok && r.status !== 400) resto.push(l);
      } catch { resto.push(l); }
    }
    writeFileSync(PEND + ".tmp", resto.length ? resto.join("\n") + "\n" : ""); renameSync(PEND + ".tmp", PEND);
    log(`anotações devolvidas ao PC: ${linhas.length - resto.length}`);
  }

  // 2) baixa o pacote novo
  const r = await fetch(`${base}/reserva/pacote`, { headers: cab, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) { log(`pacote recusado: HTTP ${r.status}`); return 2; }
  const { arquivos } = await r.json();
  let codigoMudou = false, notas = 0;
  const vistos = new Set();
  for (const { p, b } of arquivos) {
    if (typeof p !== "string" || p.includes("..") || p.startsWith("/")) continue; // nada fora da pasta
    const destino = p.startsWith("cofre/") ? join(COFRE, p.slice(6)) : join(RAIZ, p);
    vistos.add(destino);
    const novo = Buffer.from(b, "base64");
    if (existsSync(destino) && readFileSync(destino).equals(novo)) continue;
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino + ".tmp", novo); renameSync(destino + ".tmp", destino);
    if (p.startsWith("cofre/")) notas++; else codigoMudou = true;
  }
  // espelho do cofre: nota apagada no PC some do celular também
  const varrer = d => existsSync(d) ? readdirSync(d).flatMap(n => { const x = join(d, n); return statSync(x).isDirectory() ? varrer(x) : [x]; }) : [];
  for (const f of varrer(COFRE)) if (!vistos.has(f)) { try { unlinkSync(f); } catch {} }
  writeFileSync(join(DADOS, "ultima-sincronizacao.txt"), new Date().toISOString());
  log(`sincronizado com ${host}: ${arquivos.length} arquivos, ${notas} notas novas${codigoMudou ? ", código novo" : ""}`);
  return codigoMudou ? 10 : 0;
}
process.exit(await principal().catch(e => { log("erro: " + e.message); return 2; }));
