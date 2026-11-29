// Estado do assistente: ocioso | pensando | falando. Reflete no dock e no globo.
export type Estado = "ocioso" | "pensando" | "falando";
const ouvintes = new Set<(e: Estado) => void>();
export const aoMudarEstado = (fn: (e: Estado) => void) => ouvintes.add(fn);
let timer: number | undefined;

export function definirEstado(e: Estado) {
  document.documentElement.dataset.estado = e;
  ouvintes.forEach(fn => fn(e));
  clearTimeout(timer);
  // Segurança: se nenhuma resposta chegar, volta ao ocioso depois de 4 min
  if (e !== "ocioso") timer = window.setTimeout(() => definirEstado("ocioso"), 240_000);
}
