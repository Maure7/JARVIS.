import "./styles/app.css";
import "./styles/leve.css";
// VERSÃO LEVE (iPhone/celular): tela estreita ou de toque => sem globo, sem galáxia, sem efeitos pesados.
// Forçar: ?leve=1 ou ?leve=0 (fica salvo).
const LEVE = (() => {
  const q = new URLSearchParams(location.search).get("leve");
  try { if (q === "1" || q === "0") localStorage.setItem("jarvis.leve", q); } catch {}
  let salvo: string | null = null; try { salvo = localStorage.getItem("jarvis.leve"); } catch {}
  if (salvo === "1" || salvo === "0") return salvo === "1";
  return matchMedia("(max-width: 820px)").matches || matchMedia("(pointer: coarse) and (max-width: 1100px)").matches;
})();
if (LEVE) document.documentElement.dataset.leve = "1";
import { aplicarPreferencias, salvar, prefs, TEMAS, aoMudarTema } from "./theme";
import { iniciarCerebro, simularEventos, API } from "./cerebro";
import { iniciarTrabalhos, simularTrabalhos } from "./ui/trabalhos";
import { iniciarNotas } from "./ui/notas";
import { iniciarGithub } from "./ui/github";
import { garantirAcesso } from "./acesso";
import { iniciarLuz } from "./ui/luz";
import { aplicarPersona, personaSalva } from "./ui/persona";
import { iniciarResposta, mostrarResposta } from "./ui/resposta";
import { iniciarLog } from "./ui/log";
import { aoMudarEstado } from "./ui/estado";
import { iniciarRoda } from "./ui/roda";
import { iniciarAgenda } from "./ui/agenda";
import { iniciarSistema } from "./ui/sistema";
import { iniciarFaq, abrirFaq } from "./ui/faq";

const $ = (id: string) => document.getElementById(id)!;
aplicarPreferencias();
aplicarPersona(personaSalva(), false);
// aberto pelo Tailscale (iPhone): pede a senha antes de carregar qualquer dado
await garantirAcesso(API);

// ================= APARÊNCIA =================
const ajustes = $("ajustes") as HTMLDialogElement;
const caixaTemas = $("temas");
for (const t of TEMAS) {
  const b = document.createElement("button");
  b.className = "tema-op"; b.dataset.id = t.id;
  b.style.cssText = `--a:${t.a};--a2:${t.a2};--a3:${t.a3}`;
  b.innerHTML = `<span class="amostra"></span><span>${t.nome}</span>`;
  b.onclick = () => salvar({ tema: t.id });
  caixaTemas.append(b);
}
function segmentado(id: string, valor: () => string, definir: (v: string) => void) {
  const g = $(id);
  g.querySelectorAll<HTMLButtonElement>("button").forEach(b => (b.onclick = () => definir(b.dataset.v!)));
  aoMudarTema(() => g.querySelectorAll<HTMLButtonElement>("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === valor()))));
}
segmentado("seg-modo", () => prefs.modo, v => salvar({ modo: v as "dark" | "light" }));
segmentado("seg-motion", () => prefs.movimento, v => salvar({ movimento: v as "full" | "reduced" }));
const destaque = $("destaque") as HTMLInputElement;
destaque.oninput = () => salvar({ destaque: destaque.value, modo: "light" });
$("limpar-destaque").onclick = () => salvar({ destaque: undefined });
aoMudarTema(() => {
  caixaTemas.querySelectorAll<HTMLElement>(".tema-op").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.id === prefs.tema)));
  if (prefs.destaque) destaque.value = prefs.destaque;
});
aplicarPreferencias();
function abrirAjustes() {
  ajustes.showModal();
  ajustes.querySelector<HTMLElement>('.tema-op[aria-pressed="true"]')?.focus(); // foco no tema atual
}
$("abrir-ajustes").onclick = abrirAjustes;
document.querySelectorAll<HTMLElement>("[data-fechar]").forEach(b => (b.onclick = () => b.closest("dialog")!.close()));
document.querySelectorAll<HTMLDialogElement>("dialog").forEach(d =>
  d.addEventListener("click", e => { if (e.target === d) d.close(); })); // clicar fora fecha

// ================= RELÓGIO =================
function tick() {
  const agora = new Date();
  $("relogio").textContent = `${agora.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" })} · ${agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}
tick(); setInterval(tick, 10_000);

// ================= GLOBO, EFEITOS E CÉREBRO =================
// O globo (three.js, ~600 kB) só é baixado no PC; na versão leve nem existe.
type Globo = { pensando(s: boolean): void; pausar(s: boolean): void; oculto(s: boolean): void };
let globo: Globo = { pensando() {}, pausar() {}, oculto() {} };
if (!LEVE) import("./globo").then(m => {
  globo = m.iniciarGlobo($("globo"), () => prefs.movimento === "full");
  aplicarPausa(localStorage.getItem("jarvis.globoPausado") === "1");
});
aoMudarEstado(e => globo.pensando(e === "pensando"));
// Pausar a rotação do globo (fica salvo)
const botaoPausa = $("globo-pausa");
const aplicarPausa = (sim: boolean) => {
  globo.pausar(sim); botaoPausa.setAttribute("aria-pressed", String(sim));
  botaoPausa.title = sim ? "Retomar rotação do globo" : "Pausar rotação do globo";
  try { localStorage.setItem("jarvis.globoPausado", sim ? "1" : "0"); } catch {}
};
aplicarPausa(localStorage.getItem("jarvis.globoPausado") === "1");
botaoPausa.onclick = () => aplicarPausa(botaoPausa.getAttribute("aria-pressed") !== "true");
iniciarRoda(API);
iniciarLuz();
iniciarResposta();
const abrirLogs = iniciarLog(API);
iniciarCerebro();
iniciarTrabalhos(API);
iniciarGithub(API);
iniciarAgenda(API);
iniciarSistema(API);
iniciarFaq();
// ================= TELAS (barra lateral) =================
// Painel principal e tela do Obsidian. A tela escondida não desenha nada (globo e galáxia param).
let telaObsidianCarregada = false;
function irParaTela(nome: "painel" | "obsidian") {
  const obs = nome === "obsidian";
  $("tela-painel").hidden = obs; $("tela-obsidian").hidden = !obs;
  document.documentElement.dataset.tela = nome; // na galáxia o fundo vira espaço (sem grade nem aurora)
  document.querySelectorAll<HTMLElement>(".nav-btn[data-tela]").forEach(b => {
    const ativo = b.dataset.tela === nome;
    b.classList.toggle("ativo", ativo);
    if (ativo) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  globo.oculto(obs);
  if (obs || telaObsidianCarregada) import("./ui/tela-obsidian").then(m => { telaObsidianCarregada = true; m.mostrarTelaObsidian(obs, API); });
}
document.querySelectorAll<HTMLElement>(".nav-btn[data-tela]").forEach(b => (b.onclick = () => irParaTela(b.dataset.tela as "painel" | "obsidian")));
iniciarNotas(API, () => irParaTela("obsidian"));

// ================= ATALHOS DE TECLADO =================
document.addEventListener("keydown", e => {
  const digitando = (e.target as HTMLElement).closest("input, textarea, [contenteditable]");
  if (digitando || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
  if (e.key === "/") { e.preventDefault(); ($("comando") as HTMLInputElement).focus(); }
  else if (e.key.toLowerCase() === "l") { e.preventDefault(); abrirLogs(); }
  else if (e.key.toLowerCase() === "a") { e.preventDefault(); abrirAjustes(); }
  else if (e.key === "?" || e.key === "F1") { e.preventDefault(); abrirFaq(); }
  else if (e.key.toLowerCase() === "o" && !LEVE) { e.preventDefault(); irParaTela($("tela-obsidian").hidden ? "obsidian" : "painel"); }
});

// ================= MODO DESENVOLVIMENTO =================
// No console do navegador: jarvisDev.eventos(80), jarvisDev.persona("megabrain"), jarvisDev.resposta("texto")
if (import.meta.env.DEV) {
  Object.assign(window, { jarvisDev: { eventos: simularEventos, persona: aplicarPersona, resposta: (t: string) => mostrarResposta(t), trabalhos: simularTrabalhos } });
}
