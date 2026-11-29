// PONTE com o Claude Code em modo headless (-p).
// - Sempre roda DENTRO da pasta do Jarvis: a guarda (.claude/hooks) fica ativa.
// - O pedido vai pelo stdin (evita problemas de aspas no Windows).
// - Sem ninguém para aprovar, ações que pediriam confirmação são NEGADAS.
//
// MODO RÁPIDO (perguntas simples): sem ferramentas, sem conectores (MCP), com instruções curtas.
// Isso corta ~100 mil tokens de contexto por pergunta, deixando a resposta bem mais rápida.
// Se a versão do Claude Code não aceitar alguma opção, o modo rápido se desliga sozinho e tudo
// continua funcionando no modo normal.
import { spawn, execSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RAIZ, DADOS } from "./paths.mjs";
import { registrar } from "./auditoria.mjs";
import { SessaoRapida } from "./sessao.mjs";

const CMD = process.env.JARVIS_CLAUDE_CMD || "claude";
const MODELOS = { haiku: "haiku", sonnet: "sonnet", opus: "opus" };
const MCP_VAZIO = join(DADOS, "mcp-vazio.json");
const SEM_FERRAMENTAS = "Bash,Read,Write,Edit,MultiEdit,Glob,Grep,WebFetch,WebSearch,Task,TodoWrite,NotebookEdit,LS";
let rapidoDisponivel = process.env.JARVIS_SEM_RAPIDO ? false : true;

// Privacidade em TODAS as chamadas: sem telemetria, relatórios de erro e tráfego não essencial
const ENV_PRIVADO = { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_TELEMETRY: "1", DISABLE_ERROR_REPORTING: "1",
  DISABLE_BUG_COMMAND: "1", DO_NOT_TRACK: "1", CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY: "1" };

// NÍVEIS DO MODO RÁPIDO (do mais enxuto ao mais compatível). Se a versão do Claude Code recusar
// alguma opção, desce um nível sozinho. Docs: --safe-mode (sem CLAUDE.md/skills/plugins/hooks/MCP,
// login normal), --tools "" (sem ferramentas), --effort low, --no-session-persistence (nada salvo em disco).
const nivelArgs = () => [
  ["--safe-mode", "--tools", "", "--disable-slash-commands", "--effort", "low", "--no-session-persistence", "--strict-mcp-config", "--mcp-config", MCP_VAZIO],
  ["--tools", "", "--disable-slash-commands", "--no-session-persistence", "--strict-mcp-config", "--mcp-config", MCP_VAZIO],
  ["--strict-mcp-config", "--mcp-config", MCP_VAZIO, "--disallowedTools", SEM_FERRAMENTAS],
];
let nivel = Number(process.env.JARVIS_NIVEL_RAPIDO ?? 0);
let extrasNormalOk = !process.env.JARVIS_SEM_EXTRAS;
export const nivelRapido = () => nivel;
// Uma falha passageira (ex.: login expirado, sem internet) não pode deixar o modo rápido rebaixado para sempre:
// depois de 30 min, tenta de novo do nível mais enxuto.
let rebaixadoEm = 0;
const NOVA_TENTATIVA_MS = Number(process.env.JARVIS_NOVA_TENTATIVA_MS ?? 30 * 60_000);
function talvezRestaurar() {
  if (!rebaixadoEm || Date.now() - rebaixadoEm < NOVA_TENTATIVA_MS) return;
  rebaixadoEm = 0; nivel = Number(process.env.JARVIS_NIVEL_RAPIDO ?? 0);
  sessaoDisponivel = !process.env.JARVIS_SEM_SESSAO; rapidoDisponivel = !process.env.JARVIS_SEM_RAPIDO;
  extrasNormalOk = !process.env.JARVIS_SEM_EXTRAS;
  registrar("rapido_restaurado", {});
}
function descerNivel(motivo) {
  rebaixadoEm ||= Date.now();
  nivel++;
  registrar("rapido_nivel", { nivel, motivo: String(motivo).slice(0, 200) });
  return nivel < nivelArgs().length;
}

// Processos do Claude em andamento: o botão "cancelar" encerra todos (a resposta nem chega).
const ativos = new Set();
export function cancelarTudo() {
  let n = 0;
  if (sessao?.pendente) { sessao.cancelar(); n++; }
  for (const p of ativos) {
    p.cancelado = true;
    p.rejeitar?.(new Error("cancelado")); // libera quem está esperando NA HORA (antes esperava o processo fechar)
    encerrarArvore(p);
    ativos.delete(p); n++;
  }
  return n;
}
// No Windows, matar só o processo principal deixa os "filhos" segurando a saída por dezenas de segundos.
function encerrarArvore(p) {
  try {
    if (process.platform === "win32" && p.pid) spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true });
    else p.kill("SIGKILL");
  } catch { /* já terminou */ }
}

// Acha o cli.js do Claude Code para rodar SEM shell (no Windows o shell quebra textos com espaço).
let cli;
function localizarCli() {
  if (cli !== undefined) return cli;
  cli = null;
  const candidatos = [process.env.JARVIS_CLAUDE_CLI];
  if (process.env.APPDATA) candidatos.push(join(process.env.APPDATA, "npm", "node_modules", "@anthropic-ai", "claude-code", "cli.js"));
  try { candidatos.push(join(execSync("npm root -g", { encoding: "utf8", timeout: 8000, windowsHide: true }).trim(), "@anthropic-ai", "claude-code", "cli.js")); } catch {}
  cli = candidatos.find(c => c && existsSync(c)) ?? null;
  return cli;
}

function rodar(args, prompt, timeoutMs, envExtra = {}) {
  return new Promise((resolve, reject) => {
    const caminhoCli = CMD === "claude" ? localizarCli() : null;
    const proc = caminhoCli
      ? spawn(process.execPath, [caminhoCli, ...args], { cwd: RAIZ, windowsHide: true, env: { ...process.env, ...envExtra } })
      : spawn(CMD, args, { cwd: RAIZ, shell: process.platform === "win32" || CMD.includes(" "), windowsHide: true, env: { ...process.env, ...envExtra } });
    ativos.add(proc);
    proc.rejeitar = reject;
    let out = "", err = "";
    const timer = setTimeout(() => { proc.kill(); reject(new Error("tempo esgotado")); }, timeoutMs);
    proc.stdout.on("data", d => (out += d));
    proc.stderr.on("data", d => (err += d));
    proc.on("error", e => { clearTimeout(timer); ativos.delete(proc); reject(e); });
    proc.on("close", code => {
      clearTimeout(timer); ativos.delete(proc);
      if (proc.cancelado) return reject(new Error("cancelado"));
      try {
        const j = JSON.parse(out);
        resolve({ texto: j.result ?? "", usage: j.usage ?? {}, erro: j.is_error ? (j.result || "erro") : null });
      } catch {
        reject(new Error(`Claude Code saiu com código ${code}: ${(err || out).slice(0, 300)}`));
      }
    });
    proc.stdin.end(prompt);
  });
}

// ---- Sessão rápida sempre aberta (modo rápido) ----
const ENV_RAPIDO = { MAX_THINKING_TOKENS: "0", ...ENV_PRIVADO };
let sessao = null;
let sessaoDisponivel = !process.env.JARVIS_SEM_SESSAO;
function obterSessao() {
  if (!sessaoDisponivel) return null;
  const caminhoCli = CMD === "claude" ? localizarCli() : null;
  if (!caminhoCli) return null; // sem cli.js não dá para passar textos com espaço com segurança
  if (!existsSync(MCP_VAZIO)) writeFileSync(MCP_VAZIO, JSON.stringify({ mcpServers: {} }));
  sessao ??= new SessaoRapida({
    comando: { exe: process.execPath, prefixo: [caminhoCli] },
    argsBase: nivelArgs()[nivel],
    cwd: RAIZ, env: { ...process.env, ...ENV_RAPIDO },
  });
  return sessao;
}
export function aquecerSessao(sistema, modelo = "haiku") { obterSessao()?.aquecer(sistema, MODELOS[modelo] ?? modelo); }
export function fecharSessao() { sessao?.fechar(); }

// modoEscrita: libera SÓ leitura/escrita de arquivos dentro da pasta do Jarvis (sem terminal), usado pelo "Fazer".
// rapido: { sistema } — instruções curtas que substituem as do Claude Code; sem ferramentas e sem MCP.
// web: libera SÓ a pesquisa na internet (WebSearch/WebFetch), para dados ao vivo (placar, notícias, cotação).
export async function perguntarAoClaude({ prompt, modelo = "haiku", timeoutMs = 180_000, modoEscrita = false, rapido = null, web = false }) {
  const base = ["-p", "--model", MODELOS[modelo] ?? "haiku", "--output-format", "json"];
  talvezRestaurar();

  // 1º) sessão sempre aberta (o mais rápido)
  const s = rapido && !modoEscrita ? obterSessao() : null;
  if (s) {
    try {
      return { ...(await s.perguntar({ sistema: rapido.sistema, modelo: MODELOS[modelo] ?? "haiku", texto: prompt })), rapido: true };
    } catch (e) {
      if (e.message === "cancelado") throw e;
      s.fechar(); sessao = null;
      // demora não é problema de opção: não desce de nível, só responde pelo caminho avulso desta vez
      if (e.message === "tempo esgotado") return perguntarAoClaude({ prompt, modelo, timeoutMs, modoEscrita, rapido: null });
      // tenta a sessão de novo um nível abaixo; sem níveis, desliga a sessão e segue no avulso
      if (descerNivel(e.message)) return perguntarAoClaude({ prompt, modelo, timeoutMs, modoEscrita, rapido });
      sessaoDisponivel = false; nivel = Number(process.env.JARVIS_NIVEL_RAPIDO ?? 0);
      registrar("sessao_desligada", { motivo: String(e.message).slice(0, 200) });
    }
  }

  // 2º) modo rápido em processo avulso (mesmos níveis)
  if (rapido && rapidoDisponivel && !modoEscrita && (CMD !== "claude" || localizarCli())) {
    while (nivel < nivelArgs().length) {
      try {
        if (!existsSync(MCP_VAZIO)) writeFileSync(MCP_VAZIO, JSON.stringify({ mcpServers: {} }));
        const args = [...base, "--system-prompt", rapido.sistema, "--max-turns", "1", ...nivelArgs()[nivel]];
        const r = await rodar(args, prompt, Math.min(timeoutMs, 60_000), ENV_RAPIDO);
        return { ...r, rapido: true };
      } catch (e) {
        if (e.message === "cancelado" || e.message === "tempo esgotado") throw e;
        if (!descerNivel(e.message)) break;
      }
    }
    rapidoDisponivel = false; nivel = Number(process.env.JARVIS_NIVEL_RAPIDO ?? 0);
    registrar("rapido_desligado", { motivo: "nenhum nível funcionou" });
  }

  const args = [...base];
  if (modoEscrita) args.push("--permission-mode", "acceptEdits", "--allowedTools", "Read,Write,Edit,Glob,Grep");
  else if (web) args.push("--allowedTools", "WebSearch,WebFetch");
  // Modo normal mantém os hooks (a guarda de segurança), mas corta skills, conectores e histórico em disco
  if (extrasNormalOk) {
    if (!existsSync(MCP_VAZIO)) writeFileSync(MCP_VAZIO, JSON.stringify({ mcpServers: {} }));
    try {
      return await rodar([...args, "--disable-slash-commands", "--no-session-persistence", "--strict-mcp-config", "--mcp-config", MCP_VAZIO], prompt, timeoutMs, ENV_PRIVADO);
    } catch (e) {
      if (e.message === "cancelado" || e.message === "tempo esgotado") throw e;
      extrasNormalOk = false; rebaixadoEm ||= Date.now(); registrar("normal_sem_extras", { motivo: String(e.message).slice(0, 200) });
    }
  }
  return rodar(args, prompt, timeoutMs, ENV_PRIVADO);
}
