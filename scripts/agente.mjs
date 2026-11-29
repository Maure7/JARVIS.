// AGENTE DO JARVIS: um processo pequeno que fica SEMPRE ligado no Windows (sobe junto com o Windows) e liga ou
// desliga o cérebro e a voz quando o celular, o botão "Ligar JARVIS" ou o painel pedem. Também desliga o PC.
//   GET  /agente                -> o que está rodando
//   POST /agente/ligar          {alvo: "tudo" | "cerebro" | "voz"}
//   POST /agente/desligar       {alvo: "tudo" | "cerebro" | "voz"}
//   POST /agente/pc             {acao: "desligar" | "cancelar"}  (desligar exige o cabeçalho x-jarvis-confirmar: segurou)
// Porta 7780 na rede de casa. Deste PC: livre. Do celular: só com o token (JARVIS_TOKEN do .env).
// Pedidos vindos de navegador (com Origin) são recusados: uma página da internet não consegue mandar nada aqui.
// Sem dependências. Saída do cérebro e da voz em .jarvis/logs/.
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync, createWriteStream } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { hostname } from "node:os";

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PORTA_AGENTE = 7780;
const win = process.platform === "win32";
const LOCAL = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];
const PRIVADO = /^(::ffff:)?(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** Regras de acesso (puras, testáveis). null = pode; texto = motivo da recusa. */
export function recusar({ ip, origem, metodo, tipo, autorizacao, token }) {
  if (origem) return "pedido de navegador";
  if (metodo === "POST" && !String(tipo ?? "").startsWith("application/json")) return "tipo";
  if (LOCAL.includes(ip)) return null;
  if (!PRIVADO.test(ip ?? "")) return "fora da rede de casa";
  if (!token || autorizacao !== `Bearer ${token}`) return "token";
  return null;
}

export function criarAgente({ raiz = RAIZ, spawnFn = spawn, matar, desligarPc, cerebroOnline, agora = Date.now } = {}) {
  const proc = { cerebro: null, voz: null };
  const desde = { cerebro: null, voz: null };
  const logs = join(raiz, ".jarvis", "logs");
  const comandos = {
    // o lançador já compila o painel quando o código mudou; --sem-voz: a voz é um processo separado (liga/desliga sozinha)
    cerebro: [process.execPath, [join(raiz, "scripts", "jarvis.mjs"), "--sem-voz"]],
    voz: [win ? "python" : "python3", [join(raiz, "apps", "voz", "voz.py")]],
  };
  matar ??= p => { try { if (win && p.pid) spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true }); else p.kill(); } catch {} };

  function saidaPara(nome) {
    try {
      mkdirSync(logs, { recursive: true });
      const arq = join(logs, `${nome}.log`);
      if (existsSync(arq) && statSync(arq).size > 5e6) writeFileSync(arq, ""); // não cresce para sempre
      const s = createWriteStream(arq, { flags: "a" });
      s.write(`\n===== ${new Date().toLocaleString("pt-BR")} · ligado pelo agente =====\n`);
      return s;
    } catch { return null; }
  }

  function ligarUm(nome) {
    if (proc[nome]) return { ja: true };
    const [cmd, args] = comandos[nome];
    const p = spawnFn(cmd, args, { cwd: raiz, windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" } });
    const saida = saidaPara(nome);
    p.stdout?.on("data", d => saida?.write(d)); p.stderr?.on("data", d => saida?.write(d));
    p.on?.("exit", c => { if (proc[nome] === p) { proc[nome] = null; desde[nome] = null; } saida?.write(`===== encerrado (código ${c}) =====\n`); saida?.end(); });
    p.on?.("error", e => { saida?.write(`não iniciou: ${e.message}\n`); if (proc[nome] === p) { proc[nome] = null; desde[nome] = null; } });
    proc[nome] = p; desde[nome] = agora();
    return { ja: false };
  }
  function desligarUm(nome) {
    const p = proc[nome];
    if (!p) return { ja: true };
    proc[nome] = null; desde[nome] = null; matar(p);
    return { ja: false };
  }
  const alvos = a => (a === "cerebro" || a === "voz" ? [a] : ["cerebro", "voz"]);

  // "o cérebro responde?" guardado por 2 s: a bandeja pergunta a cada 3 s e a resposta sai na hora
  let ultimoOnline = { v: false, em: 0 };
  async function estado({ fresco = false } = {}) {
    let online;
    if (cerebroOnline) online = await cerebroOnline();
    else if (!fresco && Date.now() - ultimoOnline.em < 2000) online = ultimoOnline.v;
    else {
      try { online = (await fetch("http://127.0.0.1:7777/status", { signal: AbortSignal.timeout(1200) })).ok; } catch { online = false; }
      ultimoOnline = { v: online, em: Date.now() };
    }
    return {
      ok: true, pc: hostname(),
      cerebro: { rodando: !!proc.cerebro || online, peloAgente: !!proc.cerebro, online, desde: desde.cerebro },
      voz: { rodando: !!proc.voz, desde: desde.voz },
    };
  }

  async function tratar({ metodo, caminho, corpo, confirmar }) {
    if (metodo === "GET" && caminho === "/agente") return [200, await estado()];
    if (metodo === "POST" && caminho === "/agente/ligar") {
      const ja = [];
      for (const a of alvos(corpo.alvo)) {
        // cérebro já aberto à mão (npm run jarvis)? não abre outro: a porta 7777 é dele
        if (a === "cerebro" && !proc.cerebro && (await estado({ fresco: true })).cerebro.online) { ja.push(a); continue; }
        if (ligarUm(a).ja) ja.push(a);
      }
      return [200, { ok: true, ja, ...(await estado()) }];
    }
    if (metodo === "POST" && caminho === "/agente/desligar") {
      for (const a of alvos(corpo.alvo)) desligarUm(a);
      return [200, { ok: true, ...(await estado()) }];
    }
    if (metodo === "POST" && caminho === "/agente/pc") {
      if (corpo.acao === "cancelar") { (desligarPc ?? padraoPc)("cancelar"); return [200, { ok: true, cancelado: true }]; }
      if (corpo.acao === "desligar") {
        if (confirmar !== "segurou" || corpo.confirmado !== true) return [400, { ok: false, motivo: "segure o botão para confirmar" }];
        (desligarPc ?? padraoPc)("desligar");
        return [200, { ok: true, desligandoEm: 60 }];
      }
      return [400, { ok: false, motivo: "ação inválida" }];
    }
    return [404, { ok: false, motivo: "rota não encontrada" }];
  }
  const padraoPc = acao => {
    if (!win) return;
    if (acao === "cancelar") spawnSync("shutdown", ["/a"], { windowsHide: true });
    else spawnSync("shutdown", ["/s", "/t", "60", "/c", "JARVIS: o PC desliga em 1 minuto (pedido do celular)."], { windowsHide: true });
  };
  return { tratar, estado, ligarUm, desligarUm, encerrarTudo: () => { desligarUm("cerebro"); desligarUm("voz"); } };
}

// ---------------------------------------------------------------- servidor
async function iniciar() {
  const env = join(RAIZ, ".env");
  if (existsSync(env)) process.loadEnvFile(env);
  const token = process.env.JARVIS_TOKEN || "";
  const agente = criarAgente();
  const servidor = createServer(async (req, res) => {
    const json = (st, obj) => { res.writeHead(st, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(obj)); };
    const motivo = recusar({ ip: req.socket.remoteAddress, origem: req.headers.origin, metodo: req.method,
      tipo: req.headers["content-type"], autorizacao: req.headers.authorization, token });
    if (motivo) return json(motivo === "token" ? 401 : 403, { ok: false, motivo });
    let s = "";
    for await (const c of req) { s += c; if (s.length > 2000) return json(413, { ok: false }); }
    let corpo = {};
    try { corpo = s ? JSON.parse(s) : {}; } catch { return json(400, { ok: false, motivo: "JSON inválido" }); }
    try {
      const [st, obj] = await agente.tratar({ metodo: req.method, caminho: req.url.split("?")[0], corpo, confirmar: req.headers["x-jarvis-confirmar"] });
      json(st, obj);
    } catch (e) { json(500, { ok: false, motivo: String(e.message).slice(0, 120) }); }
  });
  servidor.on("error", e => {
    if (e.code === "EADDRINUSE") { console.log("O agente já está rodando (porta 7780)."); process.exit(0); }
    console.error(e); process.exit(1);
  });
  servidor.listen(PORTA_AGENTE, "0.0.0.0", () => console.log(`Agente do JARVIS na porta ${PORTA_AGENTE}.`));
  setInterval(() => agente.estado({ fresco: true }).catch(() => {}), 2000).unref(); // mantém o status pronto para a bandeja
  const sair = () => { agente.encerrarTudo(); setTimeout(() => process.exit(0), 300); };
  process.on("SIGINT", sair); process.on("SIGTERM", sair);
  // ligar tudo junto com o Windows (padrão: sim). Desligue em config/jarvis.config.json -> agente.ligarAoIniciar
  try {
    const cfg = JSON.parse((await import("node:fs")).readFileSync(join(RAIZ, "config", "jarvis.config.json"), "utf8"));
    if (process.argv.includes("--ligar") || cfg.agente?.ligarAoIniciar !== false) await agente.tratar({ metodo: "POST", caminho: "/agente/ligar", corpo: { alvo: "tudo" } });
  } catch {}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) iniciar();
