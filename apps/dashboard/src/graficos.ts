// Gráficos em SVG puro: leves, nítidos e coloridos pelo tema (var(--accent)).

export function gauge(el: HTMLElement, frac: number) {
  const f = Math.max(0, Math.min(1, frac)), r = 80, c = Math.PI * r;
  const cor = f > 0.9 ? "#ff4d5e" : f > 0.7 ? "#ffb84d" : "var(--accent)";
  const marcas = Array.from({ length: 31 }, (_, i) => {
    const a = Math.PI * (1 - i / 30), longa = i % 5 === 0, r1 = 93, r2 = longa ? 100 : 97;
    return `<line x1="${100 + r1 * Math.cos(a)}" y1="${100 - r1 * Math.sin(a)}" x2="${100 + r2 * Math.cos(a)}" y2="${100 - r2 * Math.sin(a)}" stroke="var(--muted)" stroke-width="${longa ? 1.2 : .7}" opacity="${i / 30 <= f ? 1 : .45}"/>`;
  }).join("");
  if (!el.querySelector("svg")) {
    el.innerHTML = `<svg viewBox="0 0 200 106" role="img">
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--border-strong)" stroke-width="8" stroke-linecap="round"/>
      <path class="gauge-arco" d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}"/>
      <g class="marcas"></g>
      <text x="100" y="94" text-anchor="middle" class="gauge-num">0%</text></svg>`;
  }
  const svg = el.querySelector("svg")!, arco = svg.querySelector<SVGPathElement>(".gauge-arco")!;
  svg.setAttribute("aria-label", `Uso do limite diário: ${Math.round(f * 100)}%`);
  arco.setAttribute("stroke", cor);
  arco.style.filter = `drop-shadow(0 0 6px ${cor})`;
  requestAnimationFrame(() => arco.setAttribute("stroke-dashoffset", String(c * (1 - f))));
  svg.querySelector(".marcas")!.innerHTML = marcas;
  svg.querySelector(".gauge-num")!.textContent = `${Math.round(f * 100)}%`;
}
