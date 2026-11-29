// Finge ser o Claude Code em modo stream-json: lê perguntas (NDJSON) e responde cada uma com um "result".
import { createInterface } from "node:readline";
const args = process.argv.slice(2);
if (process.env.FAKE_SESSAO_QUEBRADA && args.includes("--input-format")) process.exit(3);
if (process.env.FAKE_SEM_SAFE && args.includes("--safe-mode")) process.exit(2);
if (!args.includes("--input-format")) { // modo avulso: lê tudo e responde uma vez (como o fake antigo)
  let t = ""; process.stdin.on("data", d => (t += d));
  process.stdin.on("end", () => console.log(JSON.stringify({ result: `[avulso] ${t}`, usage: {}, is_error: false })));
} else {
const sistema = args.includes("--system-prompt") ? args[args.indexOf("--system-prompt") + 1] : "";
console.log(JSON.stringify({ type: "system", subtype: "init", session_id: "fake" }));
let n = 0;
createInterface({ input: process.stdin }).on("line", async linha => {
  const msg = JSON.parse(linha);
  const texto = msg.message.content[0].text;
  if (process.env.FAKE_LENTO) await new Promise(r => setTimeout(r, 3000));
  n++;
  console.log(JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "..." }] } }));
  console.log(JSON.stringify({ type: "result", result: `pid=${process.pid} n=${n} nivel=${args.includes("--safe-mode") ? 0 : args.includes("--tools") ? 1 : 2} sis=${sistema.slice(0, 12)} | ${texto}`, usage: { input_tokens: 50, output_tokens: 10 } }));
});
}
