// TESTE DE CENÁRIOS COM A IA LOCAL DE VERDADE (Ollama), sem gastar Claude e sem mexer na LED real.
//   npm run testar-cenarios      (ou a tarefa "jarvisTestarCenarios" no Gradle do Android Studio)
// Usa uma cópia temporária dos dados (NODE_TEST_CONTEXT): histórico, memória e config reais ficam intactos.
// Resultado: na tela e em .jarvis/testes/cenarios-<hora>.txt
process.env.NODE_TEST_CONTEXT ||= "cenarios";
process.env.JARVIS_SEM_SESSAO ||= "1"; // nada de abrir o Claude durante o teste
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
const { RAIZ, CONFIG } = await import("../apps/core/src/paths.mjs");
if (existsSync(join(RAIZ, ".env"))) process.loadEnvFile(join(RAIZ, ".env"));
const { processar, limparCache, definirPersona } = await import("../apps/core/src/cerebro.mjs");
const { entender, aquecerLocal, vazouInstrucao } = await import("../apps/core/src/ia-local.mjs");
const { responderAoVivo } = await import("../apps/core/src/fontes-rapidas.mjs");
const { lerConfig, personaAtiva } = await import("../apps/core/src/config.mjs");
const { liberarZero } = await import("../apps/core/src/protocolo-zero.mjs");
// Opções da rodada (.jarvis/testes/opcoes.json), ex.: {"modelo": "qwen3:1.7b"} para comparar outro modelo.
// O modelo é baixado pela API local do Ollama se ainda não existir. Só a cópia temporária do config muda.
import { readFileSync } from "node:fs";
const ARQ_OPCOES = join(RAIZ, ".jarvis", "testes", "opcoes.json");
const opcoes = existsSync(ARQ_OPCOES) ? JSON.parse(readFileSync(ARQ_OPCOES, "utf8")) : {};
if (opcoes.modelo) {
  const lista = await (await fetch("http://127.0.0.1:11434/api/tags")).json();
  if (!lista.models?.some(m => m.name === opcoes.modelo)) {
    console.log(`Baixando ${opcoes.modelo}...`);
    const r = await fetch("http://127.0.0.1:11434/api/pull", { method: "POST", body: JSON.stringify({ model: opcoes.modelo, stream: false }) });
    console.log("download:", (await r.text()).slice(0, 200));
  }
  const c = JSON.parse(readFileSync(CONFIG, "utf8"));
  c.ia = { ...c.ia, modeloLocal: opcoes.modelo };
  writeFileSync(CONFIG, JSON.stringify(c, null, 2));
}
liberarZero();

let claude = [];
const deps = {
  entender, fontesRapidas: responderAoVivo,
  perguntarAoClaude: async a => (claude.push(a), { texto: "[claude]", usage: {} }),
  pontesConectadas: () => 1,
  listarTrabalhos: async () => [{ id: "assign-1", tipo: "assign", curso: "PW", cursoNome: "Programação Web", prazo: Date.now() + 3 * 864e5 }],
};
const PALAVRAO = /\b(porra|merda|caralho|bosta|cuz[aã]o)\b/i;
const GAUCHO = /(?<!\p{L})(bah|tch[eê]|tri|barbaridade|guri)(?!\p{L})/iu;
const C = (texto, espera, extra = {}) => ({ texto, espera, ...extra });
// espera: intent da LED/ação, "local" (IA local respondeu), "fato", "agenda", "conta", "hora", "pesquisar" (Claude com web), "complexa" (Sonnet)
const CENARIOS = [
  // ---- LED, de vários jeitos ----
  C("liga a luz", "led_ligar"), C("acende a fita aí", "led_ligar"), C("apaga tudo", "led_desligar"),
  C("desliga a luz do quarto por favor", "led_desligar"), C("deixa o quarto num tom de mar", "led_cor", { cor: /azul/ }),
  C("coloque do quarto vermelha", "led_cor", { cor: /vermelh/ }), C("quero um clima de floresta aqui", "led_cor", { cor: /verde/ }),
  C("bota uma luz de pôr do sol", "led_cor", { cor: /laranja|amarel|dourad/ }), C("deixa roxinho", "led_cor", { cor: /roxo|violeta|lilas/ }),
  C("bota a luz no talo", "led_brilho"), C("diminui um pouco a luz", "led_brilho"), C("a luz tá muito forte", "led_brilho"),
  C("Moodle acord para vermelho", "led_cor", { cor: /vermelh/, origem: "voz-celular" }),
  C("Moodle a cor da luz para azul", "led_cor", { cor: /azul/, origem: "voz-celular" }),
  C("liga o leite do quarto", "led_ligar", { origem: "voz-celular" }),
  // ---- o que o sistema já sabe ----
  C("quantos dias falta para eu apresentar meu TCC", "agenda", { fala: /14|13|dias|amanhã|hoje/ }),
  C("quando é a apresentação do foux", "agenda"), C("qual a capital da Espanha", "fato", { fala: /Madri/ }),
  C("capital do Rio Grande do Sul", "fato", { fala: /Porto Alegre/ }), C("quanto é 15 vezes 4", "conta", { fala: /60/ }),
  C("que horas são", "hora"), C("quais trabalhos eu tenho", "trabalhos", { fala: /Programação Web/ }),
  C("tô devendo alguma entrega da faculdade?", "trabalhos"),
  // ---- conversa curta (IA local) ----
  C("me conta uma piada curta", "local"), C("me dá uma dica de série", "local"), C("tudo bem contigo?", "local"),
  C("o que é uma API?", "local"), C("qual o maior planeta do sistema solar", "local", { fala: /J[uú]piter/ }),
  C("me dá um conselho pra estudar melhor", "local"), C("o que tu acha de pizza", "local", { semInter: true }),
  C("quem pintou a Mona Lisa", "local", { fala: /Vinci/ }),
  // ---- futebol ----
  C("quanto foi o jogo do inter", "pesquisar"), C("o que tu acha do futebol brasileiro", "local", { semInter: true }),
  // ---- internet e tarefas pesadas ----
  C("qual a cotação do dólar hoje", "ao_vivo"), C("vai chover amanhã?", "ao_vivo", { fala: /chov|chuva/ }),
  C("preciso levar casaco amanhã?", "ao_vivo"), C("como vai estar o tempo em Porto Alegre no sábado", "ao_vivo"),
  C("escreve um e-mail pro professor pedindo mais prazo", "complexa"), C("me ajuda a montar um plano de estudos pra prova de banco de dados", "complexa"),
  // ---- celular (sem gírias, sem vazar instruções) ----
  C("quantos dias falta para eu apresentar meu TCC", "agenda", { origem: "voz-celular" }),
  C("me conta uma curiosidade", "local", { origem: "voz-celular" }), C("o que tu acha do grêmio", "local", { origem: "voz-celular" }),
];

const linhas = [];
const log = s => { console.log(s); linhas.push(s); };
function classificar(r) {
  const i = r.intent ?? r.rota?.intent;
  if (claude.length) return claude[0].web ? "pesquisar" : claude[0].modelo === "sonnet" ? "complexa" : `claude-${claude[0].modelo}`;
  if (r.modelo === "local" || r.rota?.ia === "local" && !i) return "local";
  if (i === "hora_em") return "hora";
  return i ?? (r.cache ? "local" : "?");
}
let ok = 0, falhas = [];
for (const personaId of ["jarvis", "megabrain"]) {
  definirPersona(personaId, { origem: "teste" });
  const cfg = lerConfig();
  await aquecerLocal({ persona: personaAtiva(cfg), cfg });
  log(`\n===== ${personaAtiva(cfg).nome} (${cfg.ia?.modeloLocal}) =====`);
  for (const c of CENARIOS) {
    limparCache(); claude = [];
    const t = Date.now();
    const r = await processar({ texto: c.texto, origem: c.origem ?? "voz-pc", deps });
    const ms = Date.now() - t;
    const obtido = classificar(r);
    const fala = String(r.texto ?? "");
    const problemas = [];
    if (obtido !== c.espera) problemas.push(`esperava ${c.espera}`);
    if (c.fala && !c.fala.test(fala)) problemas.push(`texto sem ${c.fala}`);
    if (c.cor && !(/^Luz em/.test(fala) && c.cor.test(fala))) problemas.push(`cor errada`);
    if (vazouInstrucao(fala)) problemas.push("VAZOU INSTRUÇÃO");
    if (personaId === "jarvis" && PALAVRAO.test(fala)) problemas.push("Jarvis falou palavrão");
    if (c.origem === "voz-celular" && GAUCHO.test(fala)) problemas.push("gíria no celular");
    if (c.semInter && /\binter(nacional)?\b|colorad/i.test(fala)) problemas.push("falou do Inter sem motivo");
    if (obtido === "local" && fala.split(/\s+/).length > 35) problemas.push("resposta longa");
    if (obtido === "local" && /\b(acendi|apaguei|liguei|desliguei|mudei a cor)\b/i.test(fala)) problemas.push("disse que fez");
    if (!fala.trim() && !r.silencioso) problemas.push("resposta vazia");
    const marca = problemas.length ? "❌" : "✅";
    if (problemas.length) falhas.push(`${personaId}: "${c.texto}" -> ${problemas.join(", ")} | ${fala}`); else ok++;
    log(`${marca} ${(ms / 1000).toFixed(1).padStart(4)}s [${obtido}] ${c.texto}${c.origem === "voz-celular" ? " (cel)" : ""}\n      -> ${fala}${problemas.length ? `\n      !! ${problemas.join(", ")}` : ""}`);
  }
}
log(`\nRESULTADO: ${ok}/${ok + falhas.length} ok`);
for (const f of falhas) log(`  ❌ ${f}`);
const pasta = join(RAIZ, ".jarvis", "testes");
mkdirSync(pasta, { recursive: true });
const arq = join(pasta, `cenarios-${(opcoes.modelo ?? "padrao").replace(/[^a-z0-9.]/gi, "_")}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.txt`);
writeFileSync(arq, linhas.join("\n"));
console.log(`\nSalvo em ${arq}`);
void CONFIG;
