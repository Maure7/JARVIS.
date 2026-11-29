// RODA DE CORES da LED: escolha cor (ângulo = matiz, distância do centro = saturação) e brilho.
// Envia direto ao cérebro (POST /led), sem IA. Arrastar aplica ao vivo. A aba "Efeitos" fica em efeitos.ts.
import { iniciarEfeitos } from "./efeitos";
const $ = (id: string) => document.getElementById(id)!;

function hsvParaRgb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255)];
}
const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("");

let api = "";
let cor: [number, number, number] = [255, 255, 255];
let ultimoEnvio = 0, agendado: number | undefined;
let corMudou = false; // houve escolha de cor desde que a janela abriu (só então registra no log ao fechar)

async function enviar(corpo: object) {
  try {
    const r = await (await fetch(`${api}/led`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) })).json();
    $("roda-status").textContent = r.ok ? "" : (r.texto || "Não foi possível.");
  } catch { $("roda-status").textContent = "Cérebro desligado (npm run cerebro)."; }
}
// Ao arrastar, manda no máximo ~7 vezes por segundo (a fita não precisa de mais)
function enviarCor() {
  const agora = Date.now();
  clearTimeout(agendado);
  corMudou = true;
  const vai = () => { ultimoEnvio = Date.now(); enviar({ acao: "cor", r: cor[0], g: cor[1], b: cor[2], aoVivo: true }); };
  if (agora - ultimoEnvio > 140) vai(); else agendado = window.setTimeout(vai, 140);
}

function desenharRoda(cv: HTMLCanvasElement) {
  const ctx = cv.getContext("2d")!, t = cv.width, r = t / 2;
  const img = ctx.createImageData(t, t);
  for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) {
    const dx = x - r, dy = y - r, d = Math.hypot(dx, dy) / r;
    const i = (y * t + x) * 4;
    if (d > 1) { img.data[i + 3] = 0; continue; }
    const h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    const [R, G, B] = hsvParaRgb(h, d, 1);
    img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B;
    img.data[i + 3] = d > 0.985 ? Math.round((1 - d) / 0.015 * 255) : 255; // borda suave
  }
  ctx.putImageData(img, 0, 0);
}

function escolherNoPonto(cv: HTMLCanvasElement, e: PointerEvent) {
  const rect = cv.getBoundingClientRect(), r = rect.width / 2;
  let dx = e.clientX - rect.left - r, dy = e.clientY - rect.top - r;
  const d = Math.min(1, Math.hypot(dx, dy) / r);
  const ang = Math.atan2(dy, dx);
  const h = (ang * 180 / Math.PI + 360) % 360;
  cor = hsvParaRgb(h, d, 1);
  const mira = $("roda-mira");
  mira.style.left = `${r + Math.cos(ang) * d * r}px`; mira.style.top = `${r + Math.sin(ang) * d * r}px`;
  mira.style.background = hex(...cor);
  $("roda-previa").style.background = hex(...cor);
  $("roda-hex").textContent = hex(...cor).toUpperCase();
  enviarCor();
}

export function abrirRoda() {
  const d = $("janela-roda") as HTMLDialogElement;
  if (!d.open) d.showModal();
}

export function iniciarRoda(urlApi: string) {
  api = urlApi;
  const cv = $("roda-canvas") as HTMLCanvasElement;
  desenharRoda(cv);
  let arrastando = false;
  cv.addEventListener("pointerdown", e => { arrastando = true; cv.setPointerCapture(e.pointerId); escolherNoPonto(cv, e); });
  cv.addEventListener("pointermove", e => { if (arrastando) escolherNoPonto(cv, e); });
  cv.addEventListener("pointerup", () => { arrastando = false; });

  const brilho = $("roda-brilho") as HTMLInputElement;
  let tb: number | undefined;
  brilho.addEventListener("input", () => {
    $("roda-brilho-valor").textContent = `${brilho.value}%`;
    clearTimeout(tb); tb = window.setTimeout(() => enviar({ acao: "brilho", valor: Number(brilho.value) }), 120);
  });
  document.querySelectorAll<HTMLButtonElement>("#roda-presets button").forEach(b => b.onclick = () => {
    const [r, g, bl] = b.dataset.rgb!.split(",").map(Number);
    cor = [r, g, bl];
    $("roda-previa").style.background = hex(...cor); $("roda-hex").textContent = hex(...cor).toUpperCase();
    corMudou = true;
    enviar({ acao: "cor", r, g, b: bl, aoVivo: true });
  });
  // Ao fechar a janela: registra no log só a cor final escolhida
  ($("janela-roda") as HTMLDialogElement).addEventListener("close", () => {
    clearTimeout(agendado);
    if (!corMudou) return;
    corMudou = false;
    enviar({ acao: "cor", r: cor[0], g: cor[1], b: cor[2] });
  });
  $("roda-ligar").onclick = () => enviar({ acao: "ligar" });
  $("roda-desligar").onclick = () => enviar({ acao: "desligar" });
  $("abrir-roda").onclick = abrirRoda;
  iniciarEfeitos(urlApi);
}
