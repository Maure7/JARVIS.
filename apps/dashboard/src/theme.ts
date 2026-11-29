// Preferências de aparência (tema, modo, movimento, destaque), salvas no navegador.
export const TEMAS = [
  { id: "dourado", nome: "Dourado", a: "#f2c14e", a2: "#ffe29a", a3: "#c9861a" },
  { id: "neon", nome: "Neon", a: "#ff3358", a2: "#ff8aa0", a3: "#b3123a" },
  { id: "cyber", nome: "Cyber", a: "#3b8bff", a2: "#7fe7ff", a3: "#1d4fd6" },
  { id: "realeza", nome: "Realeza", a: "#9b6bff", a2: "#d6c2ff", a3: "#5b2fd1" },
  { id: "lima", nome: "Lima", a: "#b6ff3b", a2: "#e8ffb0", a3: "#6fb51b" },
] as const;

export type Prefs = { tema: string; modo: "dark" | "light"; destaque?: string; movimento: "full" | "reduced" };
const CHAVE = "jarvis.prefs";

function carregar(): Prefs {
  const padrao: Prefs = { tema: "cyber", modo: "dark", movimento: "full" };
  try { return { ...padrao, ...JSON.parse(localStorage.getItem(CHAVE) || "{}") }; } catch { return padrao; }
}
export const prefs: Prefs = carregar();
const ouvintes = new Set<() => void>();
export const aoMudarTema = (fn: () => void) => ouvintes.add(fn);

// --- utilidades de cor para o destaque personalizado ---
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
function luminancia(hex: string) {
  const [r, g, b] = rgb(hex).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function matiz(hex: string) {
  const [r, g, b] = rgb(hex), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
}

const VARS_CUSTOM = ["--accent", "--accent-2", "--accent-3", "--on-accent", "--hue"];
export function aplicarPreferencias() {
  const html = document.documentElement;
  html.dataset.theme = prefs.tema;
  html.dataset.mode = prefs.modo;
  html.dataset.motion = prefs.movimento;
  VARS_CUSTOM.forEach(v => html.style.removeProperty(v));
  if (prefs.modo === "light" && prefs.destaque) {
    const c = prefs.destaque;
    html.style.setProperty("--accent", c);
    html.style.setProperty("--accent-2", `color-mix(in oklab, ${c} 55%, white)`);
    html.style.setProperty("--accent-3", `color-mix(in oklab, ${c} 70%, black)`);
    html.style.setProperty("--on-accent", luminancia(c) > 0.45 ? "#111" : "#fff");
    html.style.setProperty("--hue", String(matiz(c)));
  }
  ouvintes.forEach(fn => fn());
}
export function salvar(p: Partial<Prefs>) {
  Object.assign(prefs, p);
  if (p.destaque === undefined && "destaque" in p) delete prefs.destaque;
  try { localStorage.setItem(CHAVE, JSON.stringify(prefs)); } catch {}
  aplicarPreferencias();
}
