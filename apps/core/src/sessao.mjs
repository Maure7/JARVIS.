// SESSÃO RÁPIDA SEMPRE ABERTA (Claude Code em modo "stream-json")
// Antes: cada pergunta abria um Claude Code novo (vários segundos só para iniciar).
// Agora: uma sessão fica aberta e PRÉ-AQUECIDA; as perguntas entram por stdin, uma por linha.
//  - reinicia a cada MAX_TURNOS (o contexto não cresce: economiza tokens)
//  - reinicia quando a persona muda (instruções diferentes)
//  - fecha depois de OCIOSO_MS parada (libera RAM) e reabre na próxima pergunta
// Qualquer falha -> quem chamou usa o modo antigo (um processo por pergunta).
import { spawn } from "node:child_process";

const MAX_TURNOS = 6;
const OCIOSO_MS = 15 * 60_000;

export class SessaoRapida {
  constructor({ comando, argsBase, cwd, env }) {
    this.comando = comando;     // { exe, prefixo } ex.: node + cli.js
    this.argsBase = argsBase;   // argumentos comuns (modelo, sem ferramentas...)
    this.cwd = cwd; this.env = env;
    this.proc = null; this.chave = null; this.turnos = 0;
    this.fila = Promise.resolve(); this.pendente = null; this.buffer = ""; this.timerOcioso = null;
  }

  // Abre (ou reaproveita) a sessão para estas instruções de sistema
  preparar(sistema, modelo) {
    const chave = `${modelo}\n${sistema}`;
    if (this.proc && this.chave === chave && this.turnos < MAX_TURNOS) return;
    this.fechar();
    const args = [...this.comando.prefixo, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
      "--model", modelo, "--system-prompt", sistema, ...this.argsBase];
    const p = spawn(this.comando.exe, args, { cwd: this.cwd, env: this.env, windowsHide: true });
    this.proc = p; this.chave = chave; this.turnos = 0; this.buffer = "";
    p.stdout.on("data", d => this.#ler(d));
    p.on("error", e => this.#falhar(e));
    p.on("close", () => { if (this.proc === p) { this.proc = null; this.#falhar(new Error("sessão encerrada")); } });
  }

  #ler(d) {
    this.buffer += d;
    let i;
    while ((i = this.buffer.indexOf("\n")) >= 0) {
      const linha = this.buffer.slice(0, i).trim(); this.buffer = this.buffer.slice(i + 1);
      if (!linha) continue;
      let ev; try { ev = JSON.parse(linha); } catch { continue; }
      if (ev.type === "result" && this.pendente) {
        const { resolve } = this.pendente; this.pendente = null;
        resolve({ texto: ev.result ?? "", usage: ev.usage ?? {}, erro: ev.is_error ? (ev.result || "erro") : null, sessao: true });
      }
    }
  }

  #falhar(e) {
    if (this.pendente) { const { reject } = this.pendente; this.pendente = null; reject(e); }
  }

  perguntar({ sistema, modelo, texto, timeoutMs = 60_000 }) {
    // uma pergunta por vez, em fila
    const tarefa = this.fila.then(() => new Promise((resolve, reject) => {
      this.preparar(sistema, modelo);
      clearTimeout(this.timerOcioso);
      const timer = setTimeout(() => { this.fechar(); reject(new Error("tempo esgotado")); }, timeoutMs);
      this.pendente = {
        resolve: v => {
          clearTimeout(timer); this.turnos++; this.#agendarOcioso(); resolve(v);
          // limite de turnos: já reabre uma sessão limpa e aquecida para a próxima pergunta
          if (this.turnos >= MAX_TURNOS) setImmediate(() => {
            if (this.pendente || this.turnos < MAX_TURNOS) return; // outra pergunta já está usando: ela mesma reabre
            this.fechar(); this.aquecer(sistema, modelo);
          });
        },
        reject: e => { clearTimeout(timer); reject(e); },
      };
      const msg = { type: "user", message: { role: "user", content: [{ type: "text", text: texto }] } };
      this.proc.stdin.write(JSON.stringify(msg) + "\n");
    }));
    this.fila = tarefa.catch(() => {});
    return tarefa;
  }

  #agendarOcioso() {
    clearTimeout(this.timerOcioso);
    this.timerOcioso = setTimeout(() => this.fechar(), OCIOSO_MS);
    this.timerOcioso.unref?.();
  }

  // Abre já, sem perguntar nada (a primeira pergunta não paga a inicialização)
  aquecer(sistema, modelo) { try { this.preparar(sistema, modelo); this.#agendarOcioso(); } catch {} }

  cancelar() {
    this.#falhar(new Error("cancelado"));
    this.fechar();
  }

  fechar() {
    this.#falhar(new Error("sessão fechada")); // ninguém fica esperando uma sessão que fechou
    const p = this.proc; this.proc = null; this.chave = null;
    if (!p) return;
    try { p.stdin.end(); } catch {}
    try {
      if (process.platform === "win32" && p.pid) spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true });
      else p.kill("SIGKILL");
    } catch {}
  }
}
