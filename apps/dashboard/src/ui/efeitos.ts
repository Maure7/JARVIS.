// ABA "EFEITOS" da janela da LED: pulso em qualquer cor, gradientes prontos e seus, e os efeitos de fábrica.
// A prévia (bolinha) anima com a MESMA conta do celular (mistura em OKLab), então o que você vê é o que a fita faz.
type Rgb = [number, number, number];
type Receita =
  | { tipo: "pulso"; cor: Rgb; periodo: number; minimo: number }
  | { tipo: "gradiente"; cores: Rgb[]; transicao: number; pausa: number; vaivem: boolean }
  | { tipo: "nativo"; id: number; velocidade: number };
type Catalogo = { gradientes: Record<string, Rgb[]>; proprios: string[]; padrao: string[]; nativos: { nome: string; id: number }[] };

const $ = (id: string) => document.getElementById(id)!;
const hex = (c: Rgb) => "#" + c.map(x => x.toString(16).padStart(2, "0")).join("");
const deHex = (h: string): Rgb => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const seg = (ms: number) => `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
const titulo = (s: string) => s.replace(/(^|\s)\S/g, m => m.toUpperCase());

// ---- OKLab (igual ao Efeitos.kt) ----
const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const gam = (v: number) => { const c = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.sign(v) * Math.abs(v) ** (1 / 2.4) - 0.055; return Math.max(0, Math.min(255, Math.round(c * 255))); };
function oklab([r0, g0, b0]: Rgb) {
  const r = lin(r0), g = lin(g0), b = lin(b0);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function srgb([L, A, B]: number[]): Rgb {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
// Cores aproximadas dos efeitos de fábrica, só para a prévia
const NATIVO_PREVIA: Record<number, Rgb[]> = { 0: [[255, 0, 0], [0, 255, 0], [0, 0, 255]], 8: [[255, 0, 0], [0, 255, 0]], 9: [[255, 0, 0], [0, 0, 255]], 10: [[0, 255, 0], [0, 0, 255]],
  11: [[255, 0, 0], [255, 255, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [255, 0, 255]] };
const BASICAS: Rgb[] = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255], [255, 0, 255], [255, 255, 255]];

export function corEm(e: Receita, t: number): Rgb {
  if (e.tipo === "pulso") {
    const onda = ((1 - Math.cos(2 * Math.PI * ((t % e.periodo) / e.periodo))) / 2) ** 1.6;
    const k = e.minimo / 100 + (1 - e.minimo / 100) * onda;
    return e.cor.map(c => Math.round(c * k)) as Rgb;
  }
  if (e.tipo === "nativo") {
    const ms = e.velocidade * 350, id = e.id;
    const cores = NATIVO_PREVIA[id] ?? (id >= 1 && id <= 7 ? [BASICAS[id - 1], [0, 0, 0] as Rgb] : id >= 12 && id <= 19 ? null : BASICAS);
    if (!cores) { const c = id === 12 ? BASICAS[Math.floor(t / ms) % 7] : BASICAS[id - 13]; return Math.floor(t / (ms / 2)) % 2 ? [0, 0, 0] : c; } // estrobo
    if (id >= 20) return cores[Math.floor(t / ms) % cores.length];                                                                         // saltos
    return corEm({ tipo: "gradiente", cores, transicao: ms * 2, pausa: 0, vaivem: false }, t);
  }
  const passos = e.vaivem ? [...e.cores, ...e.cores.slice(1, -1).reverse()] : e.cores;
  const trecho = e.transicao + e.pausa, i = Math.floor(t / trecho) % passos.length, dentro = t % trecho;
  if (dentro < e.pausa) return passos[i];
  let p = (dentro - e.pausa) / e.transicao; p = p * p * (3 - 2 * p);
  const a = oklab(passos[i]), b = oklab(passos[(i + 1) % passos.length]);
  return srgb(a.map((v, k) => v + (b[k] - v) * p));
}

let api = "", catalogo: Catalogo | null = null, previa: Receita | null = null, raf = 0;
let paradas: Rgb[] = [[255, 60, 0], [255, 0, 70], [120, 0, 160]];

async function enviar(corpo: object) {
  try {
    const r = await (await fetch(`${api}/led`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) })).json();
    $("ef-status").textContent = r.ok ? "Enviado para a fita." : (r.texto || "Não foi possível.");
  } catch { $("ef-status").textContent = "Cérebro desligado."; }
}
function mostrar(e: Receita, nome: string) {
  previa = e; $("ef-nome").textContent = nome;
  cancelAnimationFrame(raf);
  const el = $("ef-previa"), t0 = performance.now();
  const passo = (t: number) => {
    const c = hex(corEm(e, t - t0));
    el.style.background = c; el.style.color = c;
    if (!$("aba-efeitos").hidden && ($("janela-roda") as HTMLDialogElement).open) raf = requestAnimationFrame(passo);
  };
  raf = requestAnimationFrame(passo);
}
const usar = (e: Receita, nome: string) => { mostrar(e, nome); enviar({ acao: "efeito", efeito: e }); };
const fundo = (cores: Rgb[]) => `linear-gradient(90deg, ${cores.map(hex).join(", ")})`;

function desenharGradientes() {
  const caixa = $("ef-gradientes");
  if (!catalogo) { caixa.innerHTML = `<span class="text-muted text-xs">Sem conexão com o cérebro.</span>`; return; }
  const transicao = () => Number(($("ef-transicao") as HTMLInputElement).value);
  caixa.replaceChildren(...Object.entries(catalogo.gradientes).map(([nome, cores]) => {
    const b = document.createElement("button");
    b.className = "ef-grad"; b.style.setProperty("--g", fundo(cores));
    b.innerHTML = `<span class="ef-grad-cor"></span><span class="ef-grad-nome"></span>`;
    b.querySelector(".ef-grad-nome")!.textContent = titulo(nome);
    b.title = `Usar o gradiente ${nome}${catalogo!.proprios.includes(nome) ? " (seu; clique com o botão direito para editar)" : ""}`;
    b.onclick = () => usar({ tipo: "gradiente", cores, transicao: transicao(), pausa: 0, vaivem: ($("ef-vaivem") as HTMLInputElement).checked }, titulo(nome));
    b.oncontextmenu = ev => { ev.preventDefault(); paradas = cores.map(c => [...c] as Rgb); ($("ef-nome-novo") as HTMLInputElement).value = nome; desenharParadas(); };
    return b;
  }));
  const sel = $("ef-nativo") as HTMLSelectElement;
  if (!sel.options.length) sel.replaceChildren(...catalogo.nativos.map(n => new Option(titulo(n.nome), String(n.id))));
}

function desenharParadas() {
  const caixa = $("ef-paradas");
  caixa.replaceChildren(...paradas.map((c, i) => {
    const w = document.createElement("span"); w.className = "ef-parada";
    const inp = document.createElement("input"); inp.type = "color"; inp.value = hex(c); inp.setAttribute("aria-label", `Cor ${i + 1}`);
    inp.oninput = () => { paradas[i] = deHex(inp.value); mostrarNovo(); };
    w.append(inp);
    if (paradas.length > 2) {
      const x = document.createElement("button"); x.className = "ef-tirar"; x.textContent = "×"; x.setAttribute("aria-label", `Tirar a cor ${i + 1}`);
      x.onclick = () => { paradas.splice(i, 1); desenharParadas(); };
      w.append(x);
    }
    return w;
  }));
  if (paradas.length < 8) {
    const mais = document.createElement("button"); mais.className = "ef-mais"; mais.textContent = "+"; mais.setAttribute("aria-label", "Adicionar cor");
    mais.onclick = () => { paradas.push([...paradas[paradas.length - 1]] as Rgb); desenharParadas(); };
    caixa.append(mais);
  }
  caixa.style.setProperty("--g", fundo(paradas));
  mostrarNovo();
}
const novo = (): Receita => ({ tipo: "gradiente", cores: paradas, transicao: Number(($("ef-transicao") as HTMLInputElement).value), pausa: 0, vaivem: ($("ef-vaivem") as HTMLInputElement).checked });
const mostrarNovo = () => mostrar(novo(), ($("ef-nome-novo") as HTMLInputElement).value.trim() || "Gradiente novo");

async function carregar() {
  try { catalogo = await (await fetch(`${api}/led/efeitos`)).json(); } catch { catalogo = null; }
  desenharGradientes();
}

export function iniciarEfeitos(urlApi: string) {
  api = urlApi;
  const abas = $("roda-abas");
  abas.querySelectorAll<HTMLButtonElement>("button").forEach(b => b.onclick = () => {
    const ef = b.dataset.aba === "efeitos";
    abas.querySelectorAll("button").forEach(x => { x.setAttribute("aria-pressed", String(x === b)); x.setAttribute("aria-selected", String(x === b)); });
    $("aba-cor").hidden = ef; $("aba-efeitos").hidden = !ef;
    if (ef) { if (!catalogo) carregar(); if (previa) mostrar(previa, $("ef-nome").textContent ?? ""); else desenharParadas(); }
  });
  const ritmo = $("ef-pulso-ritmo") as HTMLInputElement, corPulso = $("ef-pulso-cor") as HTMLInputElement;
  const pulso = (): Receita => ({ tipo: "pulso", cor: deHex(corPulso.value), periodo: Number(ritmo.value), minimo: 8 });
  ritmo.oninput = () => { $("ef-pulso-ritmo-v").textContent = seg(Number(ritmo.value)); mostrar(pulso(), `Pulso ${corPulso.value.toUpperCase()}`); };
  corPulso.oninput = () => mostrar(pulso(), `Pulso ${corPulso.value.toUpperCase()}`);
  $("ef-pulsar").onclick = () => usar(pulso(), `Pulso ${corPulso.value.toUpperCase()}`);

  const tr = $("ef-transicao") as HTMLInputElement;
  tr.oninput = () => { $("ef-transicao-v").textContent = seg(Number(tr.value)); mostrarNovo(); };
  ($("ef-vaivem") as HTMLInputElement).onchange = mostrarNovo;
  $("ef-testar").onclick = () => usar(novo(), ($("ef-nome-novo") as HTMLInputElement).value.trim() || "Gradiente novo");
  $("ef-salvar").onclick = async () => {
    const nome = ($("ef-nome-novo") as HTMLInputElement).value.trim();
    if (nome.length < 2) { $("ef-status").textContent = "Dê um nome ao gradiente para salvar."; ($("ef-nome-novo") as HTMLInputElement).focus(); return; }
    try {
      const r = await (await fetch(`${api}/led/gradiente`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nome, cores: paradas }) })).json();
      $("ef-status").textContent = r.ok ? `Salvo. Diga: "Jarvis, gradiente ${r.nome} na luz".` : (r.erro || "Não salvou.");
      if (r.ok) carregar();
    } catch { $("ef-status").textContent = "Cérebro desligado."; }
  };
  $("ef-usar-nativo").onclick = () => {
    const sel = $("ef-nativo") as HTMLSelectElement;
    usar({ tipo: "nativo", id: Number(sel.value), velocidade: Number(($("ef-nativo-vel") as HTMLInputElement).value) }, sel.selectedOptions[0]?.text ?? "Efeito de fábrica");
  };
  $("ef-parar").onclick = () => { cancelAnimationFrame(raf); previa = null; $("ef-nome").textContent = "Cor fixa"; enviar({ acao: "parar" }); };
  ($("janela-roda") as HTMLDialogElement).addEventListener("close", () => cancelAnimationFrame(raf));
}
