// CONHECIMENTO LOCAL: fatos estáveis respondidos na hora (sem IA) e a memória persistente
// das respostas e dos resumos do Moodle, num SQLite em .jarvis/conhecimento.db.
// Nada disso sai do PC.
import { join } from "node:path";
import { DADOS } from "./paths.mjs";
import { PAISES, APELIDOS, CONTINENTES, ESTADOS, COPAS, HISTORIA } from "./dados-fatos.mjs";

export const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const linhas = txt => txt.trim().split("\n").map(l => l.split("|"));

const paises = new Map();
for (const [nome, prep, capital, cont, moeda] of linhas(PAISES)) paises.set(norm(nome), { nome, prep, capital, cont, moeda });
for (const [apelido, nome] of Object.entries(APELIDOS)) paises.set(apelido, paises.get(norm(nome)));
const estados = new Map();
for (const [sigla, nome, prep, capital, regiao] of linhas(ESTADOS)) {
  const e = { sigla, nome, prep, capital, regiao, estado: true };
  estados.set(norm(nome), e);
}
const porCapital = new Map();
for (const p of paises.values()) porCapital.set(norm(p.capital.split(/[,(]/)[0]), p);
for (const e of estados.values()) if (!porCapital.has(norm(e.capital))) porCapital.set(norm(e.capital), e);

// Acha o país ou estado citado no trecho ("da russia", "do rio grande do sul agora")
function acharLugar(trecho, { preferirEstado = false } = {}) {
  const t = norm(trecho).replace(/^(d[aeo]s?|de|o|a|os|as|pais|estado)\s+/g, "").replace(/^(d[aeo]s?|o|a)\s+/, "");
  const fontes = preferirEstado ? [estados, paises] : [paises, estados];
  for (const f of fontes) if (f.has(t)) return f.get(t);
  // o nome mais longo que aparece no trecho ("rio grande do sul" vence "rio grande")
  let melhor = null, tam = 0;
  for (const f of fontes) for (const [k, v] of f) {
    if (k.length > tam && new RegExp(`(^| )${k}( |$)`).test(t)) { melhor = v; tam = k.length; }
  }
  return melhor;
}

const sorteia = a => a[Math.floor(Math.random() * a.length)];
const minuscula = b => /^(A|O|As|Os) /.test(b) ? b[0].toLowerCase() + b.slice(1) : b;
const comPersona = (persona, base) => {
  if (persona?.nome === "Mega Brain") return sorteia([`${base}.`, `${base}, tchê.`, `Bah, essa é fácil: ${minuscula(base)}.`]);
  return `${base}, senhor.`;
};

// "do" -> "O Egito", "da" -> "A Bahia", "de" -> "Portugal"
const ARTIGOS = { do: "O ", da: "A ", dos: "Os ", das: "As ", de: "" };
const comArtigo = l => `${ARTIGOS[l.prep] ?? ""}${l.nome}`;

// Pergunta de fato estável -> resposta pronta (ou null)
export function responderFato(texto, persona) {
  const t = norm(texto).replace(/^(jarvis|mega ?brain)\s+/, "");
  let m;
  if ((m = t.match(/\bcapital (?:d[aeo]s?|de) (.+)$/))) {
    const estadoDito = /\bestado\b/.test(m[1]);
    const l = acharLugar(m[1], { preferirEstado: estadoDito });
    if (l) return comPersona(persona, `A capital ${l.prep} ${l.nome} é ${l.capital}`);
  }
  if ((m = t.match(/^(.+?) (?:e|eh) (?:a )?capital de (?:que|qual) (pais|estado)/))) {
    const l = porCapital.get(norm(m[1]).replace(/^(a|o)\s+/, ""));
    if (l) return comPersona(persona, `${l.capital.split(/[,(]/)[0].trim()} é a capital ${l.prep} ${l.nome}`);
  }
  if ((m = t.match(/\bmoeda (?:d[aeo]s?|de|usada (?:n[aeo]s?|em)) (.+)$/))) {
    const l = acharLugar(m[1]);
    if (l && !l.estado) return comPersona(persona, `A moeda ${l.prep} ${l.nome} é ${/^(o |a )/.test(l.moeda) ? "" : "o "}${l.moeda}`);
  }
  if ((m = t.match(/\b(?:em )?(?:que|qual) continente (?:fica |esta |e )?(.+)$/)) || (m = t.match(/^onde fica (?:o |a |os |as )?(.+)$/))) {
    const l = acharLugar(m[1]);
    if (l && !l.estado) return comPersona(persona, `${comArtigo(l)} fica ${CONTINENTES[l.cont]}`);
    if (l?.estado) return comPersona(persona, `${comArtigo(l)} fica na região ${l.regiao} do Brasil`);
  }
  if ((m = t.match(/\b(?:quem (?:ganhou|venceu|foi campeao)(?: d?a)? copa(?: do mundo)?(?: de)?|campeao da copa(?: do mundo)?(?: de)?) (\d{4})\b/))) {
    const ano = Number(m[1]);
    if (COPAS[ano]) return comPersona(persona, `${["Brasil", "Uruguai"].includes(COPAS[ano]) ? "O" : "A"} ${COPAS[ano]} ganhou a Copa de ${ano}`);
  }
  if (/\bquantas copas\b.*\bbrasil\b/.test(t)) {
    const anos = Object.entries(COPAS).filter(([, p]) => p === "Brasil").map(([a]) => a);
    return comPersona(persona, `O Brasil tem ${anos.length} Copas: ${anos.slice(0, -1).join(", ")} e ${anos.at(-1)}`);
  }
  if (/^(quando|em que ano|que ano|qual a data|que dia)/.test(t)) {
    for (const [palavras, resposta] of HISTORIA) if (palavras.every(p => t.includes(p))) return comPersona(persona, resposta);
  }
  return null;
}

// ---------------- memória persistente (SQLite embutido no Node) ----------------
let db = null, tentou = false, erroBanco = null;
export const motivoSemBanco = () => erroBanco;
const memoria = new Map(); // reserva se o Node não tiver o SQLite embutido
async function abrir() {
  if (tentou) return db;
  tentou = true;
  // o Node avisa que o SQLite é "experimental": funciona bem; o aviso só polui o terminal
  const avisar = process.emitWarning;
  process.emitWarning = (w, ...r) => (String(w?.message ?? w).includes("SQLite") ? undefined : avisar.call(process, w, ...r));
  try {
    const { DatabaseSync } = await import("node:sqlite");
    db = new DatabaseSync(process.env.JARVIS_CONHECIMENTO_DB || join(DADOS, "conhecimento.db"));
    db.exec(`CREATE TABLE IF NOT EXISTS respostas (chave TEXT PRIMARY KEY, texto TEXT NOT NULL, criado INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS resumos (id TEXT PRIMARY KEY, assinatura TEXT NOT NULL, resumo TEXT NOT NULL, criado INTEGER NOT NULL);`);
  } catch (e) { db = null; erroBanco = e.message; }
  finally { process.emitWarning = avisar; }
  return db;
}
await abrir();

const VALIDADE_MS = 30 * 86_400_000;
export function lembrar(chave, texto) {
  if (!chave || !texto) return;
  if (!db) { memoria.set(chave, { texto, criado: Date.now() }); return; }
  db.prepare("INSERT OR REPLACE INTO respostas (chave, texto, criado) VALUES (?, ?, ?)").run(chave, texto, Date.now());
}
export function recordar(chave) {
  if (!chave) return null;
  const r = db ? db.prepare("SELECT texto, criado FROM respostas WHERE chave = ?").get(chave) : memoria.get(chave);
  return r && Date.now() - r.criado < VALIDADE_MS ? r.texto : null;
}
export function esquecerTudo() {
  memoria.clear();
  db?.exec("DELETE FROM respostas");
}
export function resumoGuardado(id, assinatura) {
  const r = db ? db.prepare("SELECT resumo, assinatura FROM resumos WHERE id = ?").get(id) : memoria.get(`resumo:${id}`);
  return r && r.assinatura === assinatura ? r.resumo : null;
}
// Na hora de falar: o último resumo feito para esse trabalho
export function resumoPorId(id) {
  const r = db ? db.prepare("SELECT resumo FROM resumos WHERE id = ?").get(id) : memoria.get(`resumo:${id}`);
  return r?.resumo || null;
}
export function guardarResumo(id, assinatura, resumo) {
  if (!db) { memoria.set(`resumo:${id}`, { resumo, assinatura }); return; }
  db.prepare("INSERT OR REPLACE INTO resumos (id, assinatura, resumo, criado) VALUES (?, ?, ?, ?)").run(id, assinatura, resumo, Date.now());
}
export const bancoAtivo = () => !!db;
