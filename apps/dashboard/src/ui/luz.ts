// LUZ DE BORDA + INCLINAÇÃO SUTIL
// Só o card sob o mouse reage: a luz percorre a borda perto do cursor e o card inclina no máximo 2°.
// Atualiza no ritmo da tela (requestAnimationFrame) e desliga em toque e em "movimento reduzido".
import { prefs } from "../theme";

const MAX_GRAUS = 2;
let atual: HTMLElement | null = null;
let pendente: PointerEvent | null = null;

function aplicar() {
  const e = pendente; pendente = null;
  if (!e || !atual) return;
  const r = atual.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  atual.style.setProperty("--mx", `${x}px`);
  atual.style.setProperty("--my", `${y}px`);
  if (prefs.movimento === "full" && !atual.classList.contains("sem-inclinar")) {
    const nx = x / r.width - 0.5, ny = y / r.height - 0.5;
    atual.style.setProperty("--ry", `${(nx * MAX_GRAUS * 2).toFixed(2)}deg`);
    atual.style.setProperty("--rx", `${(-ny * MAX_GRAUS * 2).toFixed(2)}deg`);
  }
}

function soltar(el: HTMLElement) {
  el.style.setProperty("--luz", "0");
  el.style.setProperty("--rx", "0deg");
  el.style.setProperty("--ry", "0deg");
}

export function iniciarLuz() {
  if (matchMedia("(pointer: coarse)").matches) return; // toque: sem efeito de cursor
  document.addEventListener("pointermove", e => {
    const alvo = (e.target as Element).closest<HTMLElement>(".card, .hud-item, .chip.glass");
    if (alvo !== atual) {
      if (atual) soltar(atual);
      atual = alvo;
      if (atual) atual.style.setProperty("--luz", "1");
    }
    if (!atual) return;
    if (!pendente) requestAnimationFrame(aplicar);
    pendente = e;
  }, { passive: true });
  document.addEventListener("pointerleave", () => { if (atual) soltar(atual); atual = null; });
}
