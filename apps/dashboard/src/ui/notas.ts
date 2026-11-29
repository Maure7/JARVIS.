// OBSIDIAN NO PAINEL PRINCIPAL
//  - carrossel no card "Trabalhos": Moodle → Tarefas do Obsidian → Notas recentes → Cofre em números
//    (arrastar para o lado, setas do teclado, rodinha horizontal ou os pontinhos)
//  - card "Projetos · Obsidian": notas da pasta Projetos com o progresso das caixinhas
// Tudo vem do cérebro (/obsidian e /obsidian/grafo); nada da pasta Privado aparece.
import { recarregarTrabalhos } from "./trabalhos";

export type ItemNota = { texto?: string; titulo?: string; nota?: string; caminho: string; link: string; quando?: number };
const $ = (id: string) => document.getElementById(id)!;
const ehLinkObsidian = (l: string) => /^obsidian:\/\/open\?/.test(l);

export function vazio(ul: HTMLElement, texto: string, comando?: string) {
  ul.innerHTML = `<li class="vazio"></li>`;
  const li = ul.firstElementChild as HTMLElement;
  li.textContent = texto;
  if (comando) { const c = document.createElement("code"); c.textContent = comando; li.append(document.createElement("br"), c); }
}
export const haQuanto = (ms: number) => {
  const min = Math.round((Date.now() - ms) / 6e4);
  return min < 1 ? "agora" : min < 60 ? `${min} min` : min < 1440 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`;
};
// Uma linha clicável que abre a nota no Obsidian (textContent sempre: título de nota nunca vira HTML)
export function linhaNota(i: ItemNota, tipo: "tarefa" | "nota") {
  const li = document.createElement("li");
  const a = document.createElement("a");
  if (ehLinkObsidian(i.link)) a.href = i.link;
  a.title = `Abrir ${i.caminho} no Obsidian`;
  const esq = document.createElement("span");
  const marca = document.createElement("span"); marca.className = tipo === "tarefa" ? "caixa" : "estrela";
  esq.append(marca, document.createTextNode(tipo === "tarefa" ? i.texto ?? "" : i.titulo ?? ""));
  const dir = document.createElement("span"); dir.className = "de";
  dir.textContent = tipo === "tarefa" ? i.nota ?? "" : i.quando ? haQuanto(i.quando) : "";
  a.append(esq, dir); li.append(a);
  return li;
}

// ---------------- carrossel ----------------
let atual = 0;
function iniciarCarrossel(aoRecarregarObsidian: () => void) {
  const caixa = $("carrossel"), trilho = $("carrossel-trilho"), titulo = $("titulo-trabalhos"), pontos = $("carrossel-pontos");
  const slides = Array.from(trilho.querySelectorAll<HTMLElement>(".slide"));
  slides.forEach((s, i) => {
    const b = document.createElement("button");
    b.role = "tab"; b.setAttribute("aria-label", s.dataset.titulo ?? `Painel ${i + 1}`); b.title = s.dataset.titulo ?? "";
    b.onclick = () => ir(i);
    pontos.append(b);
  });
  function ir(i: number, { pulso = false } = {}) {
    atual = (i + slides.length) % slides.length;
    trilho.style.transform = `translateX(${-atual * 100}%)`;
    Array.from(pontos.children).forEach((b, j) => b.setAttribute("aria-selected", String(j === atual)));
    slides.forEach((s, j) => s.toggleAttribute("inert", j !== atual)); // só o slide visível recebe Tab/leitor de tela
    titulo.classList.add("trocando");
    setTimeout(() => { titulo.textContent = slides[atual].dataset.titulo ?? ""; titulo.classList.remove("trocando"); }, 140);
    if (pulso) { slides[atual].classList.remove("slide-pulso"); void slides[atual].offsetWidth; slides[atual].classList.add("slide-pulso"); }
  }
  ir(0);
  $("atualizar-trabalhos").onclick = () => (atual === 0 ? recarregarTrabalhos() : aoRecarregarObsidian());

  // arrastar (mouse, caneta ou dedo): só conta se o gesto for mais horizontal que vertical
  let x0 = 0, y0 = 0, dx = 0, ativo = false, decidido = false;
  caixa.addEventListener("pointerdown", e => {
    if ((e.target as HTMLElement).closest("a, button")) return; // clicar em link/botão não arrasta
    x0 = e.clientX; y0 = e.clientY; dx = 0; ativo = true; decidido = false;
  });
  caixa.addEventListener("pointermove", e => {
    if (!ativo) return;
    dx = e.clientX - x0;
    if (!decidido) {
      if (Math.abs(dx) < 6 && Math.abs(e.clientY - y0) < 6) return;
      if (Math.abs(e.clientY - y0) > Math.abs(dx)) { ativo = false; return; } // é rolagem vertical da lista
      decidido = true; caixa.classList.add("arrastando"); caixa.setPointerCapture(e.pointerId);
    }
    trilho.style.transform = `translateX(calc(${-atual * 100}% + ${dx}px))`;
  });
  const soltar = () => {
    if (!ativo) return;
    ativo = false; caixa.classList.remove("arrastando");
    if (!decidido) return;
    if (Math.abs(dx) > caixa.clientWidth * 0.18) ir(atual + (dx < 0 ? 1 : -1)); else ir(atual);
  };
  caixa.addEventListener("pointerup", soltar);
  caixa.addEventListener("pointercancel", soltar);
  // touchpad / rodinha horizontal
  let ultimaRoda = 0;
  caixa.addEventListener("wheel", e => {
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY) || Math.abs(e.deltaX) < 20 || Date.now() - ultimaRoda < 450) return;
    ultimaRoda = Date.now(); ir(atual + (e.deltaX > 0 ? 1 : -1));
  }, { passive: true });
  caixa.addEventListener("keydown", e => {
    if (e.key === "ArrowRight") { e.preventDefault(); ir(atual + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); ir(atual - 1); }
  });
  return ir;
}

// ---------------- dados ----------------
function mostrarNumeros(el: HTMLElement, n: { notas: number; palavras: number; conexoes: number; tarefasAbertas: number; tarefasFeitas: number }) {
  const itens: [string, number][] = [["notas", n.notas], ["conexões", n.conexoes], ["tarefas abertas", n.tarefasAbertas], ["palavras", n.palavras]];
  el.replaceChildren(...itens.map(([rotulo, v]) => {
    const d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span");
    b.textContent = v.toLocaleString("pt-BR"); s.textContent = rotulo; d.append(b, s); return d;
  }));
}
function mostrarProjetos(ul: HTMLElement, lista: { titulo: string; progresso: number; status: string; link: string; feitas: number; total: number }[]) {
  if (!lista.length) return vazio(ul, "Crie notas na pasta Projetos do Obsidian, com caixinhas - [ ] de tarefas.");
  ul.replaceChildren(...lista.map(p => {
    const li = document.createElement("li"); li.className = "projeto"; li.tabIndex = 0; li.title = "Abrir no Obsidian";
    const linha = document.createElement("div"); linha.className = "projeto-linha";
    const nome = document.createElement("span"); nome.className = "font-medium"; nome.textContent = p.titulo;
    const pct = document.createElement("span"); pct.className = "text-muted tabular"; pct.textContent = p.total ? `${p.feitas}/${p.total}` : "—";
    linha.append(nome, pct);
    const barra = document.createElement("div"); barra.className = "progresso"; barra.setAttribute("role", "progressbar");
    barra.setAttribute("aria-valuenow", String(p.progresso)); barra.setAttribute("aria-valuemin", "0"); barra.setAttribute("aria-valuemax", "100"); barra.setAttribute("aria-label", p.titulo);
    const preenche = document.createElement("span"); barra.append(preenche);
    const st = document.createElement("p"); st.textContent = p.status;
    li.append(linha, barra, st);
    const abrir = () => { if (ehLinkObsidian(p.link)) location.href = p.link; };
    li.onclick = abrir; li.onkeydown = e => { if (e.key === "Enter") abrir(); };
    requestAnimationFrame(() => requestAnimationFrame(() => (preenche.style.width = `${p.progresso}%`)));
    return li;
  }));
}

export function iniciarNotas(api: string, abrirGalaxia: () => void) {
  const tarefas = $("car-tarefas"), recentes = $("car-recentes"), numeros = $("car-numeros"), projetos = $("projetos");
  async function carregar() {
    const botao = $("atualizar-trabalhos");
    botao.classList.add("girando");
    try {
      const [r, g] = await Promise.all([(await fetch(`${api}/obsidian`)).json(), (await fetch(`${api}/obsidian/grafo`)).json()]);
      if (!r.configurado) {
        for (const ul of [tarefas, recentes, projetos]) vazio(ul, "Cofre do Obsidian não encontrado. Confira obsidian.cofre em config/jarvis.config.json.");
        numeros.textContent = ""; return;
      }
      if (r.tarefas.length) tarefas.replaceChildren(...r.tarefas.map((i: ItemNota) => linhaNota(i, "tarefa")));
      else vazio(tarefas, "Nenhuma tarefa aberta. Diga “anota: preciso…” para criar uma.");
      if (r.recentes.length) recentes.replaceChildren(...r.recentes.map((i: ItemNota) => linhaNota(i, "nota")));
      else vazio(recentes, "Nenhuma nota ainda.");
      if (g.configurado) mostrarNumeros(numeros, g.numeros);
      mostrarProjetos(projetos, r.projetos ?? []);
    } catch {
      for (const ul of [tarefas, recentes, projetos]) vazio(ul, "Cérebro desligado (ou ainda sem a rota /obsidian). Reinicie:", "npm run jarvis");
    } finally {
      botao.classList.remove("girando");
    }
  }
  const ir = iniciarCarrossel(carregar);
  carregar();
  setInterval(carregar, 60_000);
  // anotou por voz: atualiza e mostra o slide de tarefas/notas na hora
  window.addEventListener("jarvis:notas", async e => { await carregar(); ir((e as CustomEvent).detail?.tarefa ? 1 : 2, { pulso: true }); });
  $("ver-galaxia").onclick = abrirGalaxia;
}
