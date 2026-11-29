// Identidade de cada assistente: nome na marca, emblema, subtítulo e textos.
export type PersonaId = "jarvis" | "megabrain";

const PERSONAS: Record<PersonaId, { marca: string; nome: string; sub: string; placeholder: string }> = {
  jarvis: { marca: "J.A.R.V.I.S.", nome: "Jarvis", sub: "Mordomo digital · Sant'Ana do Livramento", placeholder: "Às suas ordens. Escreva ou segure Alt + Shift…" },
  megabrain: { marca: "MEGA<span class=\"ponto-marca\">·</span>BRAIN", nome: "Mega Brain", sub: "", placeholder: "Manda aí, chefe. Escreve ou segura Alt + Shift…" },
};
const CHAVE = "jarvis.persona";

export function personaSalva(): PersonaId {
  const p = localStorage.getItem(CHAVE);
  return p === "megabrain" ? "megabrain" : "jarvis";
}
export const nomeDaPersona = (id: PersonaId) => PERSONAS[id].nome;

export function aplicarPersona(id: string, animar = true) {
  const pid: PersonaId = id === "megabrain" ? "megabrain" : "jarvis";
  const html = document.documentElement;
  if (html.dataset.persona === pid && !animar) return;
  const p = PERSONAS[pid];
  const marca = document.getElementById("marca-nome")!;
  const trocar = () => {
    html.dataset.persona = pid;
    marca.innerHTML = p.marca;
    marca.setAttribute("aria-label", p.nome);
    document.getElementById("marca-sub")!.textContent = p.sub;
    document.getElementById("persona")!.textContent = p.nome;
    document.querySelectorAll<HTMLElement>("#seletor-persona button").forEach(b => b.setAttribute("aria-checked", String(b.dataset.p === pid)));
    document.getElementById("resposta-quem")!.textContent = p.nome;
    (document.getElementById("comando") as HTMLInputElement).placeholder = p.placeholder;
    for (const id of ["emblema-uso", "resposta-emblema"]) document.getElementById(id)?.setAttribute("href", `#emb-${pid}`);
    document.title = p.nome.toUpperCase();
    marca.classList.remove("trocando");
  };
  try { localStorage.setItem(CHAVE, pid); } catch {}
  if (animar && html.dataset.persona !== pid && html.dataset.motion !== "reduced") {
    marca.classList.add("trocando");
    setTimeout(trocar, 260);
  } else trocar();
}
