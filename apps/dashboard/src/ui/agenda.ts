// "Próximo prazo" e "Próximos marcos" vêm da agenda do config (GET /agenda), a mesma que o Jarvis usa para
// responder "quantos dias faltam pro TCC?". Mudou a data no config: muda no painel e na voz.
type Evento = { nome: string; quando: number };
const $ = (id: string) => document.getElementById(id)!;
const JANELA = 30 * 864e5; // a barra do prazo mostra os últimos 30 dias até ele
let eventos: Evento[] = [];

// "a apresentação do TCC (FOUX)" -> "Apresentação do TCC (FOUX)"
export const tituloDoEvento = (nome: string) => {
  const s = nome.replace(/^(a|o|as|os)\s+/i, "");
  return s ? s[0].toUpperCase() + s.slice(1) : nome;
};
const fuso = { timeZone: "America/Sao_Paulo" } as const;
const semHora = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" }) === "12:00";

function desenharPrazo() {
  const prox = eventos.find(e => e.quando > Date.now());
  const card = $("contagem").closest(".card") as HTMLElement;
  if (!prox) {
    $("prazo-titulo").textContent = "Nenhum prazo na agenda";
    $("contagem").textContent = "—"; $("prazo-dias").textContent = "livre"; $("prazo-quando").textContent = "";
    $("prazo-progresso").style.width = "0%"; card.removeAttribute("aria-label");
    return;
  }
  const ms = prox.quando - Date.now();
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
  $("prazo-titulo").textContent = tituloDoEvento(prox.nome);
  $("contagem").textContent = `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
  $("prazo-dias").textContent = d > 1 ? `${d} dias` : d === 1 ? "amanhã" : "hoje";
  $("prazo-progresso").style.width = `${Math.max(0, Math.min(100, (1 - ms / JANELA) * 100)).toFixed(1)}%`;
  const data = new Date(prox.quando).toLocaleDateString("pt-BR", { ...fuso, day: "2-digit", month: "2-digit" });
  const hora = semHora(prox.quando) ? "" : ` · ${new Date(prox.quando).toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" })}`;
  $("prazo-quando").textContent = data + hora;
}

function desenharMarcos() {
  const futuros = eventos.filter(e => e.quando > Date.now() - 864e5).slice(0, 5);
  const ol = $("marcos");
  if (!futuros.length) { ol.innerHTML = `<li class="vazio">Nada marcado. Adicione em "agenda" no config.</li>`; return; }
  ol.replaceChildren(...futuros.map(e => {
    const li = document.createElement("li"), t = document.createElement("time"), s = document.createElement("span");
    const d = new Date(e.quando);
    t.dateTime = d.toISOString();
    t.textContent = `${d.toLocaleDateString("pt-BR", { ...fuso, day: "2-digit" })} ${d.toLocaleDateString("pt-BR", { ...fuso, month: "short" }).replace(".", "")}`;
    s.textContent = tituloDoEvento(e.nome);
    li.append(t, s);
    return li;
  }));
}

async function carregar(api: string) {
  try {
    const r = await (await fetch(`${api}/agenda`)).json();
    eventos = Array.isArray(r.eventos) ? r.eventos : [];
    desenharPrazo(); desenharMarcos();
  } catch {
    if (!eventos.length) { $("prazo-titulo").textContent = "Cérebro desligado"; $("marcos").innerHTML = `<li class="vazio">Sem conexão com o cérebro.</li>`; }
  }
}

export function iniciarAgenda(api: string) {
  carregar(api);
  setInterval(desenharPrazo, 10_000);                 // contagem
  setInterval(() => carregar(api), 10 * 60_000);      // mudanças no config
  window.addEventListener("jarvis:conectado", () => carregar(api));
}
