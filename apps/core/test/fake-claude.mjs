// Finge ser o Claude Code: lê o pedido e devolve JSON no mesmo formato.
// Com FAKE_ANTIGO=1, recusa --system-prompt (simula uma versão antiga).
const args = process.argv.slice(2);
if (process.env.FAKE_ANTIGO && args.includes("--system-prompt")) { console.error("error: unknown option '--system-prompt'"); process.exit(1); }
if (process.env.FAKE_SEM_SAFE && args.includes("--safe-mode")) { console.error("error: unknown option '--safe-mode'"); process.exit(1); }
const marca = args.includes("--safe-mode") ? " N0" : args.includes("--tools") ? " N1" : args.includes("--disallowedTools") ? " N2" : "";
const extras = args.includes("--no-session-persistence") ? " privado" : "";
let s = ""; process.stdin.on("data", d => (s += d));
process.stdin.on("end", async () => {
  if (process.env.FAKE_LENTO) await new Promise(r => setTimeout(r, 3000));
  const modelo = args[args.indexOf("--model") + 1];
  const rapido = args.includes("--system-prompt");
  const pedido = s.includes("Pedido: ") ? s.split("Pedido: ")[1] : s;
  const sistema = rapido ? args[args.indexOf("--system-prompt") + 1] : "";
  console.log(JSON.stringify({ result: `[${modelo}${rapido ? " rapido" : ""}] ${pedido} | ${sistema.slice(0, 40)} |${marca}${extras} env=${process.env.DISABLE_TELEMETRY ?? "-"}`, usage: { input_tokens: rapido ? 900 : 100000, output_tokens: 20 }, is_error: false }));
});
