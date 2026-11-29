// Atividade ao vivo (card limitado) + janela com o histórico completo, filtros e busca.
export type Evento = { quando: string; tipo: string; [k: string]: unknown };

const NO_CARD = 40;       // o card mostra só os últimos 40 (o resto fica na janela)
const MAX_MEMORIA = 2000;

const INFO: Record<string, { rotulo: string; icone: string; grupo: string }> = {
  pedido: { rotulo: "pedido", icone: "›", grupo: "conversa" },
  resposta: { rotulo: "resposta", icone: "‹", grupo: "conversa" },
  ia_inicio: { rotulo: "IA pensando", icone: "◌", grupo: "ia" },
  ia_fim: { rotulo: "IA respondeu", icone: "●", grupo: "ia" },
  ia_erro: { rotulo: "erro na IA", icone: "!", grupo: "erro" },
  erro_servidor: { rotulo: "erro no servidor", icone: "!", grupo: "erro" },
  protocolo_zero: { rotulo: "protocolo zero", icone: "⛨", grupo: "seguranca" },
  senha_incorreta: { rotulo: "senha incorreta", icone: "⛨", grupo: "seguranca" },
  acesso_negado: { rotulo: "acesso negado", icone: "⛨", grupo: "seguranca" },
  persona_recusada: { rotulo: "persona recusada", icone: "⛨", grupo: "seguranca" },
  confirmacao_pedida: { rotulo: "pediu confirmação", icone: "?", grupo: "ia" },
  confirmacao_respondida: { rotulo: "confirmação", icone: "✓", grupo: "ia" },
  limite_perto: { rotulo: "limite perto", icone: "▲", grupo: "seguranca" },
  led: { rotulo: "LED", icone: "◐", grupo: "sistema" },
  led_indisponivel: { rotulo: "LED sem resposta", icone: "!", grupo: "erro" },
  led_gradiente: { rotulo: "gradiente salvo", icone: "◐", grupo: "sistema" },
  classificador: { rotulo: "entendido na hora", icone: "⚡", grupo: "ia" },
  gemini_sessao: { rotulo: "conversa Gemini", icone: "◆", grupo: "ia" },
  gemini_ferramenta: { rotulo: "Gemini agiu", icone: "◆", grupo: "ia" },
  gemini_erro: { rotulo: "erro no Gemini", icone: "!", grupo: "erro" },
  modo: { rotulo: "modo", icone: "◇", grupo: "sistema" },
  persona: { rotulo: "persona", icone: "◇", grupo: "sistema" },
  inicio: { rotulo: "cérebro ligado", icone: "⏻", grupo: "sistema" },
  tema: { rotulo: "tema", icone: "◑", grupo: "sistema" },
  abrir_roda: { rotulo: "roda de cores", icone: "◉", grupo: "sistema" },
  cancelado: { rotulo: "raciocínio cancelado", icone: "■", grupo: "ia" },
  cancelar_pedido: { rotulo: "cancelar", icone: "■", grupo: "ia" },
  ponte_conectada: { rotulo: "celular conectado", icone: "◉", grupo: "sistema" },
  ponte_desconectada: { rotulo: "celular desconectado", icone: "○", grupo: "sistema" },
};
const GRUPOS = [
  ["todos", "Tudo"], ["conversa", "Conversa"], ["ia", "IA"], ["seguranca", "Segurança"], ["erro", "Erros"], ["sistema", "Sistema"],
] as const;

const memoria: Evento[] = [];
const info = (t: string) => INFO[t] ?? { rotulo: t, icone: "·", grupo: "sistema" };
const hexCor = (ev: Evento) => "#" + [ev.r, ev.g, ev.b].map(x => Number(x).toString(16).padStart(2, "0")).join("").toUpperCase();
const detalhe = (ev: Evento) => ev.tipo === "ia_fim" && typeof ev.ms === "number"
  ? `${ev.modelo}${ev.rapido ? " ⚡ rápido" : ""} · ${(ev.ms / 1000).toFixed(1)} s`
  : ev.tipo === "led" && ev.acao === "cor" && typeof ev.r === "number"
  ? `cor ${hexCor(ev)}${ev.nome ? " · " + ev.nome : ""}`
  : String(ev.texto ?? ev.modelo ?? ev.estado ?? ev.modo ?? ev.nome ?? ev.ativa ?? ev.acao ?? ev.erro ?? ev.pedido ?? "");
const classe = (g: string) => (g === "ia" ? "tipo-ia" : g === "erro" ? "tipo-erro" : g === "seguranca" ? "tipo-seg" : "");

function linha(ev: Evento, completo = false) {
  const i = info(ev.tipo), d = new Date(ev.quando);
  const li = document.createElement("li");
  const hora = completo ? d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
                        : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  li.innerHTML = `<span class="hora"></span><span class="${classe(i.grupo)}" aria-hidden="true">${i.icone}</span><span class="msg"></span>`;
  (li.children[0] as HTMLElement).textContent = hora;
  const msg = li.children[2] as HTMLElement;
  msg.textContent = `${i.rotulo}${detalhe(ev) ? " · " + detalhe(ev) : ""}`;
  msg.title = msg.textContent;
  return li;
}

export function adicionarEvento(ev: Evento) {
  memoria.unshift(ev);
  if (memoria.length > MAX_MEMORIA) memoria.length = MAX_MEMORIA;
  const lista = document.getElementById("log")!;
  lista.querySelector(".vazio")?.remove();
  const li = linha(ev); li.classList.add("novo");
  lista.prepend(li);
  while (lista.children.length > NO_CARD) lista.lastElementChild!.remove();
}

// ---- Janela completa ----
let filtro = "todos";
function renderizarCompleto() {
  const busca = (document.getElementById("busca-logs") as HTMLInputElement).value.toLowerCase().trim();
  const ol = document.getElementById("log-completo")!;
  const itens = memoria.filter(ev => (filtro === "todos" || info(ev.tipo).grupo === filtro)
    && (!busca || (info(ev.tipo).rotulo + " " + detalhe(ev)).toLowerCase().includes(busca)));
  ol.replaceChildren(...itens.slice(0, 600).map(ev => linha(ev, true)));
  document.getElementById("contagem-logs")!.textContent =
    itens.length > 600 ? `600 de ${itens.length} eventos` : `${itens.length} evento${itens.length === 1 ? "" : "s"}`;
  if (!itens.length) ol.innerHTML = `<li class="vazio">Nada encontrado.</li>`;
}

export function iniciarLog(api: string) {
  const dialogo = document.getElementById("janela-logs") as HTMLDialogElement;
  const filtros = document.getElementById("filtros-logs")!;
  for (const [id, nome] of GRUPOS) {
    const b = document.createElement("button");
    b.className = "filtro"; b.textContent = nome; b.dataset.g = id;
    b.setAttribute("aria-pressed", String(id === filtro));
    b.onclick = () => { filtro = id; filtros.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); renderizarCompleto(); };
    filtros.append(b);
  }
  document.getElementById("busca-logs")!.addEventListener("input", renderizarCompleto);

  const abrir = async () => {
    // Puxa o histórico salvo (7 dias) para incluir o que aconteceu antes de abrir a página
    try {
      const { eventos } = await (await fetch(`${api}/historico?limite=2000`)).json();
      const vistos = new Set(memoria.map(e => e.quando + e.tipo));
      for (const ev of eventos as Evento[]) if (!vistos.has(ev.quando + ev.tipo)) memoria.push(ev);
      memoria.sort((a, b) => b.quando.localeCompare(a.quando));
    } catch { /* cérebro desligado: mostra só o que está na memória */ }
    renderizarCompleto();
    dialogo.showModal();
  };
  document.getElementById("ver-logs")!.onclick = abrir;
  document.getElementById("abrir-logs")!.onclick = abrir;
  return abrir;
}
