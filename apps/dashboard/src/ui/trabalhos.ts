// Card "Trabalhos · Moodle": prazos com contagem regressiva, link direto e botão "Fazer".
// O Jarvis NUNCA envia nada ao Moodle: o "Fazer" prepara a entrega para você revisar.
import { enviar } from "../cerebro";

type Trabalho = { id: string; nome: string; curso: string; cursoNome?: string; prazo: number; url: string; podeFazer: boolean; tipo: string };
let lista: Trabalho[] = [];
const $ = (id: string) => document.getElementById(id)!;

function restante(ms: number) {
  if (ms <= 0) return { texto: "prazo encerrado", nivel: "vencido" };
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
  const texto = d > 0 ? `${d}d ${String(h).padStart(2, "0")}h` : `${h}h ${String(m).padStart(2, "0")}m`;
  const nivel = ms < 864e5 ? "urgente" : ms < 3 * 864e5 ? "atencao" : "ok";
  return { texto, nivel };
}

function item(t: Trabalho) {
  const li = document.createElement("li");
  li.className = "trabalho"; li.dataset.id = t.id; li.tabIndex = 0;
  const r = restante(t.prazo - Date.now());
  li.dataset.nivel = r.nivel;
  li.innerHTML = `
    <div class="trabalho-topo"><span class="tag curso"></span><span class="tempo tabular" aria-label="Tempo restante"></span></div>
    <p class="trabalho-nome"></p>
    <p class="trabalho-prazo"></p>
    <div class="trabalho-acoes"></div>`;
  (li.querySelector(".curso") as HTMLElement).textContent = t.curso;
  (li.querySelector(".curso") as HTMLElement).title = t.cursoNome || t.curso;
  (li.querySelector(".tempo") as HTMLElement).textContent = r.texto;
  (li.querySelector(".trabalho-nome") as HTMLElement).textContent = t.nome;
  (li.querySelector(".trabalho-prazo") as HTMLElement).textContent = new Date(t.prazo)
    .toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const acoes = li.querySelector(".trabalho-acoes")!;
  if (/^https:\/\//.test(t.url)) {
    const a = document.createElement("a");
    a.className = "btn"; a.href = t.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    a.textContent = "Abrir no Moodle ↗";
    acoes.append(a);
  }
  if (t.podeFazer) {
    const b = document.createElement("button");
    b.className = "btn primario"; b.textContent = "Fazer";
    b.title = "Lê o enunciado e os materiais e prepara a entrega para você revisar";
    b.onclick = () => enviar("/trabalhos/fazer", { id: t.id });
    acoes.append(b);
  }
  return li;
}

function mensagem(texto: string, comando?: string) {
  const ul = $("trabalhos");
  ul.innerHTML = `<li class="vazio"></li>`;
  const li = ul.firstElementChild as HTMLElement;
  li.textContent = texto;
  if (comando) { const c = document.createElement("code"); c.textContent = comando; li.append(document.createElement("br"), c); }
}

function renderizar() {
  const ul = $("trabalhos");
  const futuros = lista.filter(t => t.prazo > Date.now() - 864e5).sort((a, b) => a.prazo - b.prazo);
  if (!futuros.length) return mensagem("Nenhum trabalho pendente. Aproveite, senhor.");
  ul.replaceChildren(...futuros.map(item));
}

// Atualiza só o relógio de cada item (barato, sem recriar a lista)
function tick() {
  document.querySelectorAll<HTMLElement>(".trabalho").forEach(li => {
    const t = lista.find(x => x.id === li.dataset.id); if (!t) return;
    const r = restante(t.prazo - Date.now());
    li.dataset.nivel = r.nivel;
    li.querySelector(".tempo")!.textContent = r.texto;
  });
}

async function carregar(api: string, forcar = false) {
  const botao = $("atualizar-trabalhos");
  botao.classList.add("girando");
  try {
    const r = await (await fetch(`${api}/trabalhos${forcar ? "?forcar=1" : ""}`)).json();
    if (!r.configurado) return mensagem("Moodle ainda não conectado. No terminal da pasta do Jarvis:", "npm run moodle-token -- https://apnp.ifsul.edu.br");
    if (r.erro) return mensagem(`Não consegui falar com o Moodle: ${r.erro}`);
    lista = r.trabalhos; renderizar();
  } catch {
    mensagem("Cérebro desligado. Rode:", "npm run cerebro");
  } finally {
    botao.classList.remove("girando");
  }
}

// O botão ↻ do card é do carrossel: no slide do Moodle ele chama esta função
export let recarregarTrabalhos = () => {};
export function iniciarTrabalhos(api: string) {
  carregar(api);
  recarregarTrabalhos = () => carregar(api, true);
  setInterval(tick, 30_000);
  setInterval(() => carregar(api), 15 * 60_000); // o cérebro guarda cache de 15 min
}

// Para testes visuais no modo dev
export function simularTrabalhos() {
  const h = 36e5;
  lista = [
    { id: "assign-1", nome: "Relatório: camadas do modelo OSI", curso: "REDES", cursoNome: "Redes de Computadores", prazo: Date.now() + 18 * h, url: "https://apnp.ifsul.edu.br/", podeFazer: true, tipo: "assign" },
    { id: "quiz-2", nome: "Questionário 3: normalização", curso: "BD II", prazo: Date.now() + 2.5 * 24 * h, url: "https://apnp.ifsul.edu.br/", podeFazer: false, tipo: "quiz" },
    { id: "assign-3", nome: "Projeto final: API REST com autenticação", curso: "WEB III", prazo: Date.now() + 9 * 24 * h, url: "https://apnp.ifsul.edu.br/", podeFazer: true, tipo: "assign" },
  ];
  renderizar();
}
