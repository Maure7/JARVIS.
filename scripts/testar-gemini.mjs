// TESTE DO GEMINI LIVE, no PC, sem o celular: `npm run testar-gemini`
// Faz o mesmo caminho do celular: token temporário → WebSocket com o Google → setup → uma pergunta por texto
// → mede quanto demora para começar a falar → pede uma ferramenta (luz) e confere que ela chega.
// Resultado em .jarvis/testes/gemini.txt (a chave e o token NUNCA são escritos).
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const RAIZ = join(fileURLToPath(import.meta.url), "..", "..");
try { process.loadEnvFile(join(RAIZ, ".env")); } catch {}
const { criarSessao, MODELOS } = await import("../apps/core/src/gemini-live.mjs");
const { lerConfig } = await import("../apps/core/src/config.mjs");
const URL_WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=";
// 1ª parte: qual modelo Live tem cota nesta chave? (só abre e fecha a sessão; não gasta nada)
async function soSetup(modelo) {
  const base = lerConfig();
  const cfg = { ...base, ia: { ...base.ia, gemini: { ...(base.ia?.gemini ?? {}), modelo } } };
  const s = await criarSessao({ cfg, origem: "teste" });
  if (!s.ok) return `token recusado (${s.status} ${s.erro})`;
  return await new Promise(ok => {
    const w = new WebSocket(URL_WS + encodeURIComponent(s.token));
    const t = setTimeout(() => { ok("sem resposta em 8 s"); try { w.close(); } catch {} }, 8000);
    w.onopen = () => w.send(JSON.stringify({ setup: s.setup }));
    w.onmessage = async ev => { const tx = typeof ev.data === "string" ? ev.data : Buffer.from(await ev.data.arrayBuffer()).toString("utf8");
      if (JSON.parse(tx).setupComplete) { clearTimeout(t); ok("OK"); w.close(); } };
    w.onclose = e => { clearTimeout(t); ok(`fechou ${e.code}: ${String(e.reason).slice(0, 110)}`); };
  });
}
const saida = [];
const log = (...a) => { const l = a.join(" "); saida.push(l); console.log(l); };
const fim = () => { mkdirSync(join(RAIZ, ".jarvis", "testes"), { recursive: true }); writeFileSync(join(RAIZ, ".jarvis", "testes", "gemini.txt"), saida.join("\n") + "\n"); process.exit(0); };
setTimeout(() => { log("TEMPO ESGOTADO (80 s)"); fim(); }, 80_000);

log(`Teste do Gemini Live — ${new Date().toLocaleString("pt-BR")}`);
log(`Chave no .env: ${(process.env.GEMINI_API_KEY ?? "").length >= 20 ? "sim" : "NÃO"}`);
const resultados = {};
for (const m of MODELOS) { resultados[m] = await soSetup(m); log(`   ${m}: ${resultados[m]}`); }
const bom = MODELOS.find(m => resultados[m] === "OK");
if (!bom) { log("Nenhum modelo Live com cota nesta chave."); fim(); }
log(`Teste completo com: ${bom}`);
const base = lerConfig();
const t0 = Date.now();
const s = await criarSessao({ origem: "teste", cfg: { ...base, ia: { ...base.ia, gemini: { ...(base.ia?.gemini ?? {}), modelo: bom } } } });
if (!s.ok) { log(`1) Token: FALHOU (${s.status}) ${s.erro}`); fim(); }
log(`1) Token: ok em ${Date.now() - t0} ms · modelo ${s.setup.model} · voz ${s.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName}`);

const ws = new WebSocket(URL_WS + encodeURIComponent(s.token));
let etapa = "conectar", t1 = Date.now(), tPergunta = 0, primeiroAudio = 0, bytesAudio = 0, fala = "", ferramentaVista = false;
const enviar = o => ws.send(JSON.stringify(o));
ws.onopen = () => { log(`2) WebSocket aberto em ${Date.now() - t1} ms`); enviar({ setup: s.setup }); etapa = "setup"; };
ws.onerror = e => log(`ERRO no WebSocket (${etapa}): ${e?.message ?? e?.type ?? e}`);
ws.onclose = e => { log(`WebSocket fechado na etapa "${etapa}": código ${e.code} ${e.reason ? `motivo: ${e.reason}` : "(sem motivo)"}`); fim(); };
ws.onmessage = async ev => {
  const texto = typeof ev.data === "string" ? ev.data : Buffer.from(await ev.data.arrayBuffer()).toString("utf8");
  const m = JSON.parse(texto);
  if (m.error) log(`ERRO do Google: ${JSON.stringify(m.error).slice(0, 400)}`);
  if (m.setupComplete) {
    log(`3) Setup aceito pelo Google em ${Date.now() - t1} ms`);
    etapa = "pergunta"; tPergunta = Date.now();
    enviar({ clientContent: { turns: [{ role: "user", parts: [{ text: "Responda numa frase curta: quanto é dois mais dois?" }] }], turnComplete: true } });
  }
  const c = m.serverContent;
  if (c) {
    for (const p of c.modelTurn?.parts ?? []) if (p.inlineData?.data) { if (!primeiroAudio) primeiroAudio = Date.now(); bytesAudio += Buffer.from(p.inlineData.data, "base64").length; }
    if (c.outputTranscription?.text) fala += c.outputTranscription.text;
    if (c.turnComplete && etapa === "pergunta") {
      log(`4) Resposta: "${fala.trim()}"`);
      log(`   começou a falar em ${primeiroAudio ? primeiroAudio - tPergunta : "?"} ms · ${(bytesAudio / 48000).toFixed(1)} s de áudio`);
      etapa = "ferramenta"; fala = "";
      enviar({ clientContent: { turns: [{ role: "user", parts: [{ text: "Deixe a luz do quarto azul." }] }], turnComplete: true } });
    } else if (c.turnComplete && etapa === "ferramenta") {
      log(`6) Resposta depois da ferramenta: "${fala.trim()}"`);
      log(ferramentaVista ? "TUDO CERTO ✅" : "Atenção: o modelo não pediu a ferramenta");
      etapa = "fim"; ws.close();
    }
  }
  if (m.toolCall) {
    ferramentaVista = true;
    const chamadas = m.toolCall.functionCalls ?? [];
    log(`5) Ferramenta pedida: ${chamadas.map(f => `${f.name}(${JSON.stringify(f.args)})`).join(", ")} (no teste a luz NÃO muda)`);
    enviar({ toolResponse: { functionResponses: chamadas.map(f => ({ id: f.id, name: f.name, response: { ok: true } })) } });
  }
};
