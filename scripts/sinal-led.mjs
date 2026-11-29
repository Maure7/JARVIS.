// SINAL DA LED para hooks do Claude Code: `node scripts/sinal-led.mjs atencao` (ou `fim`).
// atencao = fita em #FF0700 pulsando (o Claude está esperando você ou usando o computador)
// fim     = a fita volta ao que estava antes.
// Nunca atrapalha o Claude: sem o cérebro no ar, sem celular ou com erro, sai quieto em menos de 1,5 s.
const tipo = process.argv[2] === "fim" ? "fim" : "atencao";
process.stdin.resume(); process.stdin.on("data", () => {}); // o hook manda um JSON pela entrada; não precisamos dele
try {
  await fetch(`http://127.0.0.1:${process.env.JARVIS_PORT || 7777}/led`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ acao: "sinal", tipo }), signal: AbortSignal.timeout(1500),
  });
} catch { /* cérebro desligado: tudo bem */ }
process.exit(0);
