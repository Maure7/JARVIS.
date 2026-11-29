// MOODLE FALADO: transforma a lista de trabalhos numa fala curta e objetiva.
// "TADS - 29-12-2026" nunca é lido: vira o nome da matéria e um prazo do jeito que se fala.
// Resumo de cada tarefa: feito pela IA local UMA vez (em segundo plano) e guardado no SQLite.
import { createHash } from "node:crypto";
import { chamar as chamarMoodle, decodificar, moodleConfigurado } from "./moodle.mjs";
import { resumoGuardado, resumoPorId, guardarResumo } from "./conhecimento.mjs";
import { resumirTarefa, aquecerLocal, iaLocalLigada } from "./ia-local.mjs";
import { personaAtiva } from "./config.mjs";
import { registrar } from "./auditoria.mjs";

const PEQUENAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "a", "o", "para", "com"]);
const tituloBonito = s => s.toLowerCase().split(" ").map((p, i) => /^(i|ii|iii|iv|v|vi)$/.test(p) ? p.toUpperCase()
  : i && PEQUENAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(" ");

export function nomeDaMateria(curso = "", cursoNome = "") {
  const limpar = bruto => {
    let n = decodificar(bruto)
      .replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, " ")     // datas 29-12-2026
      .replace(/\b(19|20)\d{2}(\s*[/.-]\s*\d)?\b/g, " ")          // 2026 e 2026/2
      .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")                      // (códigos) [turmas]
      .replace(/\b(turma|t)\s*\d+\w*\b/gi, " ")
      .replace(/\b\d+\s*º?\s*(semestre|sem|periodo|período|ano)\b/gi, " ");
    // códigos no começo ou no fim: "TADS - ", " - ADS123"
    for (let i = 0; i < 3; i++) n = n.replace(/^\s*[A-Z0-9_.]{2,12}\s*[-–:|]\s*/, "").replace(/\s*[-–:|]\s*[A-Z0-9_.]{2,12}\s*$/, "");
    n = n.replace(/\s*[-–:|]+\s*/g, " - ").replace(/^[\s-]+|[\s-]+$/g, "").replace(/\s+/g, " ").trim();
    if (!/[a-záéíóúâêôãõç]/.test(n) && n.length > 6) n = tituloBonito(n); // TUDO MAIÚSCULO -> Título
    return /[a-záéíóúâêôãõç]/i.test(n) && !/^[A-Z0-9 ]{1,6}$/.test(n) ? n : "";
  };
  return limpar(cursoNome) || limpar(curso) || "";
}

const DIA = 86_400_000;
const diaEmSP = t => new Date(t).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
export function prazoFalado(prazo, agora = Date.now()) {
  const dias = Math.round((Date.parse(diaEmSP(prazo)) - Date.parse(diaEmSP(agora))) / DIA);
  if (prazo - agora < 3_600_000) return "em menos de uma hora";
  if (dias <= 0) {
    const [h, m] = new Date(prazo).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).split(":").map(Number);
    return `hoje, até as ${h}${m ? ` e ${m}` : " horas"}`;
  }
  if (dias === 1) return "amanhã";
  if (dias === 2) return "depois de amanhã";
  return `em ${dias} dias`;
}

const TIPOS = { quiz: "um questionário", forum: "uma participação no fórum", lesson: "uma lição", workshop: "uma avaliação entre colegas", choice: "uma enquete" };
const assinatura = t => createHash("sha1").update(String(t ?? "")).digest("hex").slice(0, 16);

// "Uma tarefa de Banco de Dados para entregar em 5 dias" ou, com resumo, "Banco de Dados: modelar o diagrama ER, para entregar em 5 dias"
export function descreverTrabalho(t, agora = Date.now()) {
  const materia = nomeDaMateria(t.curso, t.cursoNome);
  const prazo = prazoFalado(t.prazo, agora);
  const resumo = t.resumo ?? (t.id ? resumoPorId(t.id) : null);
  if (resumo) return `${materia ? `${materia}: ` : ""}${resumo[0].toLowerCase()}${resumo.slice(1)}, para entregar ${prazo}`;
  const oque = TIPOS[t.tipo] ?? "uma tarefa";
  return `${oque}${materia ? ` de ${materia}` : ""} para entregar ${prazo}`;
}

export function falaDosTrabalhos(lista, { persona, maximo = 3, agora = Date.now() } = {}) {
  const mb = persona?.nome === "Mega Brain";
  const pendentes = (lista ?? []).filter(t => t.prazo > agora).sort((a, b) => a.prazo - b.prazo);
  if (!pendentes.length) return mb ? "Nada pendente no Moodle, tchê. Folga total." : "Nenhum trabalho pendente no Moodle, senhor.";
  const n = pendentes.length;
  const abre = n === 1 ? (mb ? "Só uma entrega, Maure:" : "O senhor tem uma entrega:")
    : (mb ? `Bah, tu tens ${n} entregas.` : `O senhor tem ${n} entregas.`);
  const [primeira, ...resto] = pendentes.slice(0, maximo).map(t => descreverTrabalho(t, agora));
  const frases = [n === 1 ? `${abre} ${primeira}.` : `${abre} A mais próxima: ${primeira}.`];
  if (resto.length) frases.push(`Depois, ${resto.join("; e ")}.`);
  const mais = n - maximo;
  if (mais > 0) frases.push(mb ? `E mais ${mais === 1 ? "uma" : mais} pra frente.` : `E ${mais === 1 ? "mais uma" : `outras ${mais}`} mais adiante.`);
  return frases.join(" ").replace(/\s+/g, " ");
}

// ---------- resumos em segundo plano ----------
const limparHtml = s => decodificar(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
let rodando = false;
export async function prepararResumos(lista, { cfg, deps = {}, maximo = 8 } = {}) {
  if (rodando || !iaLocalLigada(cfg) || process.env.NODE_TEST_CONTEXT && !deps.resumir) return 0;
  if (!moodleConfigurado() && !deps.buscarEnunciados) return 0;
  const tarefas = (lista ?? []).filter(t => t.tipo === "assign" && t.prazo > Date.now());
  if (!tarefas.length) return 0;
  rodando = true;
  let feitos = 0;
  try {
    const enunciados = await (deps.buscarEnunciados ?? buscarEnunciados)(tarefas);
    for (const t of tarefas) {
      if (feitos >= maximo) break;
      const intro = enunciados.get(t.instancia) ?? "";
      const sig = assinatura(intro);
      if (!intro || resumoGuardado(t.id, sig)) continue;
      const resumo = await (deps.resumir ?? resumirTarefa)({ nome: t.nome, materia: nomeDaMateria(t.curso, t.cursoNome), enunciado: intro, cfg });
      if (resumo) { guardarResumo(t.id, sig, resumo); feitos++; }
    }
    if (feitos) registrar("moodle_resumos", { feitos });
  } finally {
    rodando = false;
    // os resumos usam outro texto fixo: devolve a persona "aquecida" para a próxima pergunta
    if (feitos && !deps.resumir) aquecerLocal({ persona: personaAtiva(cfg), cfg }).catch(() => {});
  }
  return feitos;
}
// O resumo é refeito só quando o enunciado muda (a assinatura do texto fica guardada junto)
async function buscarEnunciados(tarefas) {
  const cursos = [...new Set(tarefas.map(t => t.cursoId).filter(Boolean))];
  const { courses = [] } = await chamarMoodle("mod_assign_get_assignments", { courseids: cursos });
  const mapa = new Map();
  for (const a of courses.flatMap(c => c.assignments || [])) mapa.set(a.id, limparHtml(a.intro));
  return mapa;
}
export const _assinatura = assinatura;
