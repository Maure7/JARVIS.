// TELA DO OBSIDIAN: galáxia de notas no centro, números do cofre à esquerda, atividade e tarefas à direita.
import { iniciarGalaxia, corDaPasta, type No, type Aresta } from "../galaxia";
import { linhaNota, vazio, type ItemNota } from "./notas";
import { prefs } from "../theme";

const $ = (id: string) => document.getElementById(id)!;
type Grafo = { configurado: boolean; nos: No[]; arestas: Aresta[]; numeros: Record<string, number>;
  porPasta: Record<string, number>; tags: { tag: string; n: number }[]; atividade: { dia: string; n: number }[] };

let galaxia: ReturnType<typeof iniciarGalaxia> | null = null;
let api = "", timer = 0;

function numeros(g: Grafo) {
  const el = $("obs-numeros"), n = g.numeros;
  const itens: [string, number][] = [["notas", n.notas], ["palavras", n.palavras], ["conexões", n.conexoes], ["tags", g.tags.length]];
  el.replaceChildren(...itens.map(([r, v]) => { const d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span");
    b.className = "tabular"; b.textContent = v.toLocaleString("pt-BR"); s.textContent = r; d.append(b, s); return d; }));
  // anel das tarefas: feitas / total
  const total = n.tarefasAbertas + n.tarefasFeitas, f = total ? n.tarefasFeitas / total : 0, R = 38, C = 2 * Math.PI * R;
  $("obs-anel").innerHTML = `<svg viewBox="0 0 92 92" role="img" aria-label="${Math.round(f * 100)}% das tarefas feitas">
    <circle cx="46" cy="46" r="${R}" fill="none" stroke="var(--border-strong)" stroke-width="7"/>
    <circle cx="46" cy="46" r="${R}" fill="none" stroke="var(--accent)" stroke-width="7" stroke-linecap="round" transform="rotate(-90 46 46)"
      stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}" style="filter:drop-shadow(0 0 6px var(--accent));transition:stroke-dashoffset .8s var(--ease-out)"/>
    <text x="46" y="51" text-anchor="middle" style="font: 600 17px var(--font-display); fill: var(--text)">${Math.round(f * 100)}%</text></svg>
    <p><b>${n.tarefasFeitas}</b> feitas de <b>${total}</b><br>${n.tarefasAbertas} em aberto</p>`;
}
function pastas(g: Grafo) {
  const ul = $("obs-pastas"), lista = Object.entries(g.porPasta).sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  const max = Math.max(1, ...lista.map(([, v]) => v));
  if (!lista.length) return vazio(ul, "Nenhuma nota ainda.");
  ul.replaceChildren(...lista.map(([nome, v], i) => {
    const li = document.createElement("li"), a = document.createElement("span"), b = document.createElement("span"), barra = document.createElement("i");
    a.textContent = nome; b.className = "text-muted tabular"; b.textContent = String(v);
    li.style.setProperty("--cor", `#${corDaPasta(i).getHexString()}`);   // mesma cor da galáxia dessa pasta
    barra.style.setProperty("--w", "0%"); li.append(a, b, barra);
    requestAnimationFrame(() => requestAnimationFrame(() => barra.style.setProperty("--w", `${(v / max) * 100}%`)));
    return li;
  }));
  const tags = $("obs-tags");
  tags.replaceChildren(...(g.tags.length ? g.tags.map(t => { const s = document.createElement("span"), b = document.createElement("b");
    s.textContent = `#${t.tag}`; b.textContent = String(t.n); s.append(b); return s; }) : [Object.assign(document.createElement("span"), { textContent: "Sem tags ainda. Use #algo nas notas." })]));
}
function atividade(g: Grafo) {
  const el = $("obs-calor"), max = Math.max(1, ...g.atividade.map(a => a.n)), hoje = g.atividade.at(-1)?.dia;
  const total = g.atividade.reduce((s, a) => s + a.n, 0);
  $("obs-ativ-total").textContent = `${total} nota${total === 1 ? "" : "s"}`;
  el.setAttribute("aria-label", `Notas alteradas por dia nas últimas 4 semanas: ${total} no total`);
  el.replaceChildren(...g.atividade.map(a => { const i = document.createElement("i");
    i.style.setProperty("--n", String(a.n ? 0.25 + 0.75 * a.n / max : 0)); if (a.dia === hoje) i.className = "hoje";
    i.title = `${a.dia.split("-").reverse().join("/")}: ${a.n} nota${a.n === 1 ? "" : "s"}`; return i; }));
}

async function carregar() {
  try {
    const [g, r]: [Grafo, any] = await Promise.all([(await fetch(`${api}/obsidian/grafo`)).json(), (await fetch(`${api}/obsidian`)).json()]);
    const avisoVazio = $("galaxia-vazia");
    if (!g.configurado) { avisoVazio.hidden = false; avisoVazio.textContent = "Cofre do Obsidian não encontrado. Confira obsidian.cofre em config/jarvis.config.json."; return; }
    avisoVazio.hidden = g.nos.length > 0; avisoVazio.textContent = "Seu cofre ainda está vazio. Crie notas e ligue umas às outras com [[links]].";
    $("obs-cofre").textContent = `${g.numeros.notas} notas`;
    numeros(g); pastas(g); atividade(g);
    galaxia?.dados(g.nos, g.arestas);
    const t = $("obs-tarefas"), rec = $("obs-recentes");
    if (r.tarefas?.length) t.replaceChildren(...r.tarefas.map((i: ItemNota) => linhaNota(i, "tarefa"))); else vazio(t, "Nenhuma tarefa aberta.");
    if (r.recentes?.length) rec.replaceChildren(...r.recentes.map((i: ItemNota) => linhaNota(i, "nota"))); else vazio(rec, "Nenhuma nota ainda.");
  } catch {
    const aviso = $("galaxia-vazia"); aviso.hidden = false; aviso.textContent = "Cérebro desligado (ou sem a rota /obsidian/grafo). Reinicie o Jarvis.";
  }
}

export function mostrarTelaObsidian(sim: boolean, enderecoApi: string) {
  api = enderecoApi;
  if (sim && !galaxia) {
    galaxia = iniciarGalaxia($("galaxia"), {
      movimento: () => prefs.movimento === "full",
      aoAbrir: n => { if (n.link && /^obsidian:\/\/open\?/.test(n.link)) location.href = n.link; },
    });
    $("galaxia-centralizar").onclick = () => galaxia!.centralizar();
    const f = $("galaxia-fantasmas");
    f.onclick = () => { const on = f.getAttribute("aria-pressed") !== "true"; f.setAttribute("aria-pressed", String(on)); galaxia!.fantasmas(on); };
    $("obs-atualizar").onclick = carregar;
    window.addEventListener("jarvis:notas", () => { if (!$("tela-obsidian").hidden) carregar(); });
  }
  galaxia?.ativa(sim);
  clearInterval(timer);
  if (sim) { carregar(); timer = window.setInterval(carregar, 60_000); }
}
