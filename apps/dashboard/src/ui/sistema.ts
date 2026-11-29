// Card "SISTEMA": saúde real do Jarvis. RAM do PC (com a fatia de cada parte do Jarvis),
// IA local (Ollama e modelo carregado), voz e celular. Dados: GET /sistema, a cada 15 s com a aba visível.
type Sistema = {
  ram: { totalMb: number; usadaMb: number };
  jarvis: { cerebroMb: number; node: number; python: number; ollama: number };
  ia: { ligada: boolean; online: boolean; modelo: string | null; carregados: { nome: string; mb: number }[] };
  voz: { online: boolean };
  celular: { conectados: number };
  ativoDesde: number;
};
const $ = (id: string) => document.getElementById(id)!;
const gb = (mb: number) => mb >= 1024 ? `${(mb / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB` : `${mb} MB`;
const pct = (v: number, t: number) => `${Math.max(0, Math.min(100, (v / t) * 100)).toFixed(1)}%`;
function haQuanto(t: number) {
  const m = Math.floor((Date.now() - t) / 6e4);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d`;
}

function linha(id: string, ok: boolean | null, texto: string) {
  const li = $(id);
  li.querySelector(".ponto")!.className = `ponto${ok === true ? " ok" : ok === false ? " desligado" : ""}`;
  li.querySelector(".sis-valor")!.textContent = texto;
}

function desenhar(s: Sistema) {
  const { totalMb, usadaMb } = s.ram;
  // Fatias: Ollama, voz (Python), Node (cérebro e painel), resto do PC
  // o modelo carregado roda num processo do Ollama que nem sempre aparece com esse nome: vale o maior dos dois
  const ollama = Math.max(s.jarvis.ollama, s.ia.carregados.reduce((t, m) => t + m.mb, 0)), voz = s.jarvis.python, node = s.jarvis.node || s.jarvis.cerebroMb;
  const resto = Math.max(0, usadaMb - ollama - voz - node);
  const barra = $("sis-barra");
  (barra.querySelector('[data-p="ollama"]') as HTMLElement).style.width = pct(ollama, totalMb);
  (barra.querySelector('[data-p="voz"]') as HTMLElement).style.width = pct(voz, totalMb);
  (barra.querySelector('[data-p="node"]') as HTMLElement).style.width = pct(node, totalMb);
  (barra.querySelector('[data-p="resto"]') as HTMLElement).style.width = pct(resto, totalMb);
  barra.setAttribute("aria-label", `RAM: ${gb(usadaMb)} de ${gb(totalMb)} em uso. Jarvis: ${gb(ollama + voz + node)}.`);
  $("sis-ram").textContent = `${gb(usadaMb)} / ${gb(totalMb)}`;
  $("sis-leg-ollama").textContent = gb(ollama);
  $("sis-leg-voz").textContent = gb(voz);
  $("sis-leg-node").textContent = gb(node);

  const carregado = s.ia.carregados.find(m => m.nome === s.ia.modelo) ?? s.ia.carregados[0];
  linha("sis-ia", !s.ia.ligada ? null : s.ia.online,
    !s.ia.ligada ? "desligada" : !s.ia.online ? "Ollama fora do ar" : carregado ? `${carregado.nome} · na memória` : `${s.ia.modelo ?? "—"} · dormindo`);
  linha("sis-voz", s.voz.online, s.voz.online ? "ouvindo" : "fora do ar");
  linha("sis-celular", s.celular.conectados > 0, s.celular.conectados ? (s.celular.conectados > 1 ? `${s.celular.conectados} conectados` : "conectado") : "desconectado");
  $("sis-ativo").textContent = `no ar há ${haQuanto(s.ativoDesde)}`;
}

async function carregar(api: string, forcar = false) {
  try { desenhar(await (await fetch(`${api}/sistema${forcar ? "?forcar=1" : ""}`)).json()); }
  catch { $("sis-ativo").textContent = "offline"; for (const id of ["sis-ia", "sis-voz", "sis-celular"]) linha(id, false, "—"); }
}

export function iniciarSistema(api: string) {
  carregar(api);
  setInterval(() => { if (document.visibilityState === "visible" && !$("tela-painel").hidden) carregar(api); }, 15_000);
  $("sis-ativo").addEventListener("click", () => carregar(api, true));
  window.addEventListener("jarvis:conectado", () => carregar(api));
}
