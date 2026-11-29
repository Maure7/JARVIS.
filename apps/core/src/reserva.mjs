// MODO RESERVA: uma cópia leve do cérebro roda no Galaxy A15 (Termux) para quando o PC está desligado.
//  - O PC monta um "pacote" (código do cérebro + config + notas do Obsidian, sem a pasta Privado)
//    e o celular baixa pela rede de casa, com o token, sempre que o PC está ligado.
//  - O que for anotado no celular enquanto o PC está fora volta para o cofre do PC na próxima sincronização.
import { readdirSync, readFileSync, statSync, existsSync, appendFileSync, writeFileSync, renameSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { RAIZ, DADOS } from "./paths.mjs";
import { opcoesObsidian } from "./obsidian.mjs";
import { lerConfig } from "./config.mjs";

export const emReserva = () => process.env.JARVIS_RESERVA === "1";
const PENDENTES = join(DADOS, "anotacoes-reserva.jsonl");

function listar(pasta, filtro, base = pasta, saida = []) {
  if (!existsSync(pasta)) return saida;
  for (const nome of readdirSync(pasta)) {
    if (nome.startsWith(".") || nome === "node_modules") continue;
    const p = join(pasta, nome), st = statSync(p);
    if (st.isDirectory()) listar(p, filtro, base, saida);
    else if (filtro(nome, relative(base, p).split(sep).join("/"))) saida.push(p);
  }
  return saida;
}

/** Arquivos que o celular precisa (caminho relativo -> conteúdo em base64). */
export function pacoteReserva({ cfg = lerConfig(), limiteBytes = 8 * 1024 * 1024 } = {}) {
  const arquivos = [];
  let total = 0;
  const pôr = (rel, abs) => {
    const buf = readFileSync(abs);
    total += buf.length;
    if (total > limiteBytes) throw Object.assign(new Error("pacote grande demais"), { status: 507 });
    arquivos.push({ p: rel, b: buf.toString("base64") });
  };
  for (const abs of listar(join(RAIZ, "apps", "core", "src"), n => n.endsWith(".mjs")))
    pôr("apps/core/src/" + relative(join(RAIZ, "apps", "core", "src"), abs).split(sep).join("/"), abs);
  pôr("apps/core/package.json", join(RAIZ, "apps", "core", "package.json"));
  pôr("config/jarvis.config.json", join(RAIZ, "config", "jarvis.config.json"));
  for (const abs of listar(join(RAIZ, "scripts", "reserva"), n => /\.(mjs|sh)$/.test(n)))
    pôr("scripts/reserva/" + relative(join(RAIZ, "scripts", "reserva"), abs).split(sep).join("/"), abs);
  const op = opcoesObsidian(cfg);
  if (op.cofre && existsSync(op.cofre)) {
    const privada = rel => op.privadas.includes(rel.split("/")[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());
    for (const abs of listar(op.cofre, (n, rel) => n.toLowerCase().endsWith(".md") && !privada(rel)))
      pôr("cofre/" + relative(op.cofre, abs).split(sep).join("/"), abs);
  }
  return { gerado: Date.now(), arquivos, bytes: total };
}

/** No celular: guarda a anotação para devolver ao PC depois. */
export function guardarParaDevolver(texto, agora = Date.now()) {
  if (!emReserva()) return;
  appendFileSync(PENDENTES, JSON.stringify({ texto, quando: agora }) + "\n", "utf8");
}
/** No celular: lê e limpa as anotações pendentes (o sincronizador chama depois de entregar). */
export function anotacoesPendentes() {
  if (!existsSync(PENDENTES)) return [];
  return readFileSync(PENDENTES, "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
export function limparPendentes(entregues) {
  const resto = anotacoesPendentes().filter(a => !entregues.some(e => e.quando === a.quando && e.texto === a.texto));
  const tmp = PENDENTES + ".tmp";
  writeFileSync(tmp, resto.map(a => JSON.stringify(a)).join("\n") + (resto.length ? "\n" : ""), "utf8");
  renameSync(tmp, PENDENTES);
}
