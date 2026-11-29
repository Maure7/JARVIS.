// Conexão do dashboard com o cérebro local (apps/core): comandos, status e eventos ao vivo.
import { gauge } from "./graficos";
import { adicionarEvento, type Evento } from "./ui/log";
import { aplicarPersona } from "./ui/persona";
import { mostrarResposta } from "./ui/resposta";
import { definirEstado } from "./ui/estado";
import { abrirRoda } from "./ui/roda";
import { salvar } from "./theme";

// No PC em modo dev (Vite, porta 5173) fala com o cérebro em 127.0.0.1:7777.
// Servido pelo próprio cérebro (no PC ou pelo Tailscale no iPhone): mesmo endereço da página.
export const API = location.port === "5173" ? "http://127.0.0.1:7777" : location.origin;
const $ = (id: string) => document.getElementById(id)!;
let online = false;

function chipStatus(id: string, classe: "ok" | "alerta" | "", texto: string) {
  $(id).innerHTML = `<span class="ponto ${classe}" aria-hidden="true"></span> ${texto}`;
}

async function atualizarStatus() {
  try {
    const s = await (await fetch(`${API}/status`)).json();
    aplicarPersona(s.personaId ?? (s.persona === "Mega Brain" ? "megabrain" : "jarvis"));
    $("modo-atual").textContent = s.modo;
    const total = s.uso.entrada + s.uso.saida;
    $("uso-tokens").textContent = total.toLocaleString("pt-BR");
    $("uso-chamadas").textContent = String(s.uso.chamadas);
    const modelos = Object.keys(s.uso.porModelo ?? {});
    $("uso-modelo").textContent = modelos.length ? modelos.join(" · ") : "—";
    gauge($("gauge"), total / (s.limite || 400_000));
    $("uso-limite").textContent = `${Math.round((s.limite || 400_000) / 1000)} mil`;
    chipStatus("zero-status", s.protocoloZero ? "alerta" : "ok", s.protocoloZero ? "Protocolo Zero <b>ATIVO</b>" : "Sistema liberado");
  } catch { /* cérebro desligado */ }
}

// Ações que o cérebro pede ao painel (tema, roda de cores) — por texto, voz ou SSE
function aplicarExtras(r: any) {
  if (r.tema || r.modo) salvar({ ...(r.tema ? { tema: r.tema } : {}), ...(r.modo ? { modo: r.modo } : {}) });
  if (r.abrirRoda) abrirRoda();
}

function tratarEvento(ev: Evento) {
  if (ev.aoVivo) return; // comando ao vivo da roda de cores: vai pro celular, não pro log
  adicionarEvento(ev);
  if (ev.tipo === "tema") aplicarExtras(ev);
  if (ev.tipo === "abrir_roda") abrirRoda();
  if (ev.tipo === "obsidian_anotado") window.dispatchEvent(new CustomEvent("jarvis:notas", { detail: { tarefa: !!ev.tarefa } })); // os cards de notas se atualizam
  if (ev.tipo === "ia_inicio") definirEstado("pensando");
  if (ev.tipo === "resposta" || ev.tipo === "ia_erro" || ev.tipo === "cancelado") definirEstado("ocioso");
  if (ev.tipo === "persona" && typeof ev.ativa === "string") aplicarPersona(ev.ativa);
  if (["protocolo_zero", "ia_fim", "modo", "persona"].includes(ev.tipo)) atualizarStatus();
}

export async function enviar(rota: string, corpo: object) {
  definirEstado("pensando");
  try {
    const r = await (await fetch(`${API}${rota}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) })).json();
    if (r.persona) aplicarPersona(r.persona);
    if (r.cancelado) return;                       // cancelado: não responde nada
    aplicarExtras(r);
    if (r.silencioso) { confirmarRapido(); return; } // comandos da casa: só executa
    mostrarResposta((r.composto ? r.falar : r.texto) || r.texto || r.erro || "Sem resposta.", {
      confirmacao: r.confirmacao,
      aoConfirmar: (id, aceitar, modelo) => enviar("/confirmar", { id, aceitar, modelo }),
    });
  } catch {
    mostrarResposta("O cérebro está desligado. Abra um terminal na pasta do Jarvis e rode:  npm run cerebro");
  } finally {
    definirEstado("ocioso");
    atualizarStatus();
  }
}

// Pisca o campo de comando em verde: "feito" (para comandos silenciosos, como a LED)
function confirmarRapido() {
  const dock = $("form-comando");
  dock.classList.remove("feito"); void dock.offsetWidth; dock.classList.add("feito");
}

export async function cancelarRaciocinio() {
  try { await fetch(`${API}/cancelar`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); } catch { /* cérebro desligado */ }
  definirEstado("ocioso");
}

export function iniciarCerebro() {
  gauge($("gauge"), 0);
  // Enquanto pensa, o botão de enviar vira "cancelar" (não corta resposta: impede que ela aconteça)
  $("btn-enviar").addEventListener("click", e => {
    if (document.documentElement.dataset.estado !== "pensando") return;
    e.preventDefault();
    cancelarRaciocinio();
  });
  ($("form-comando") as HTMLFormElement).onsubmit = e => {
    e.preventDefault();
    if (document.documentElement.dataset.estado === "pensando") return;
    const input = $("comando") as HTMLInputElement;
    const texto = input.value.trim();
    if (texto) enviar("/comando", { texto, origem: "dashboard" });
    input.value = "";
  };
  // Seletor manual de assistente (sem IA, troca na hora)
  document.querySelectorAll<HTMLButtonElement>("#seletor-persona button").forEach(b => b.onclick = async () => {
    if (b.getAttribute("aria-checked") === "true") return;
    try {
      const r = await (await fetch(`${API}/persona`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: b.dataset.p }) })).json();
      if (r.persona) aplicarPersona(r.persona);
      mostrarResposta(r.texto);
    } catch {
      mostrarResposta("O cérebro está desligado, então não consigo trocar de assistente. Rode:  npm run cerebro");
    }
  });

  let tentativa = 0;
  const conectar = () => {
    const es = new EventSource(`${API}/eventos`);
    es.onopen = () => { online = true; tentativa = 0; chipStatus("conexao", "ok", "cérebro conectado"); atualizarStatus(); window.dispatchEvent(new Event("jarvis:conectado")); };
    es.onmessage = m => tratarEvento(JSON.parse(m.data));
    es.onerror = () => {
      online = false;
      chipStatus("conexao", "alerta", "cérebro desligado");
      es.close();
      // Tenta de novo com espera crescente (2s, 4s, 8s... até 30s)
      setTimeout(conectar, Math.min(30_000, 2000 * 2 ** tentativa++));
    };
  };
  conectar();
  setInterval(() => online && atualizarStatus(), 15_000);
}

// Para testes visuais no modo de desenvolvimento: simula eventos sem o cérebro ligado.
export function simularEventos(n = 60) {
  const tipos = ["pedido", "ia_inicio", "ia_fim", "resposta", "modo", "protocolo_zero", "senha_incorreta", "ia_erro"];
  const agora = Date.now();
  for (let i = n; i > 0; i--) {
    const tipo = tipos[i % tipos.length];
    tratarEvento({ quando: new Date(agora - i * 37_000).toISOString(), tipo,
      texto: tipo === "pedido" ? "qual a capital do Uruguai?" : tipo === "resposta" ? "Montevidéu, senhor." : undefined,
      modelo: tipo.startsWith("ia") ? "haiku" : undefined, estado: tipo === "protocolo_zero" ? "LIBERADO" : undefined });
  }
}
