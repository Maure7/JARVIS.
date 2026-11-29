// FAQ DE CADA TELA: um "?" no topo (ou a tecla ?) abre a ajuda já na tela em que você está.
// Cada seção diz o que a tela faz, de onde vêm os dados e as tecnologias usadas.
type Secao = { id: string; titulo: string; oQueFaz: string[]; dados?: string[]; tecnologias: string[]; atalhos?: string[] };

export const SECOES: Secao[] = [
  { id: "painel", titulo: "Painel",
    oQueFaz: [
      "Mostra o seu dia de relance: o próximo prazo e os marcos vêm da agenda do config, a mesma que o Jarvis usa por voz.",
      "O card de trabalhos é um carrossel: trabalhos do Moodle, tarefas abertas e notas recentes do Obsidian, e o cofre em números.",
      "O card Commits mostra o seu calendário de contribuições do GitHub; o card Sistema mostra a RAM do PC e se a IA, a voz e o celular estão no ar.",
      "A caixa de baixo fala com o assistente: escreva, ou segure Alt + Shift para falar.",
    ],
    dados: ["Moodle do IFSul (web service)", "GitHub (calendário público do perfil)", "Obsidian (arquivos .md do cofre)", "o próprio cérebro do Jarvis (uso, eventos ao vivo)"],
    tecnologias: ["Vite", "TypeScript", "Tailwind CSS v4", "three.js (globo)", "SVG (gráficos)", "Server-Sent Events", "Node.js 22"],
    atalhos: ["/ escrever", "Alt + Shift falar", "L histórico", "A aparência", "O galáxia do Obsidian", "? esta ajuda"] },
  { id: "obsidian", titulo: "Obsidian",
    oQueFaz: [
      "A galáxia mostra o seu cofre: cada pasta é uma galáxia, cada nota uma estrela e cada [[link]] uma rota entre elas.",
      "Clique numa estrela para abrir a nota no Obsidian; duplo clique voa até ela. Estrelas cinza são notas citadas que ainda não existem.",
      "Os cards mostram o cofre em números, pastas, tags, a atividade das últimas 4 semanas, as tarefas abertas e as notas recentes.",
      "A pasta Privado (e notas com #privado) nunca aparece aqui nem é enviada para nenhuma IA.",
    ],
    dados: ["arquivos .md do cofre, lidos direto do disco e reconferidos a cada 15 s"],
    tecnologias: ["three.js com shaders próprios (estrelas)", "SQLite FTS5 (busca)", "protocolo obsidian:// (abrir notas)"] },
  { id: "led", titulo: "LED",
    oQueFaz: [
      "Aba Cor: roda de cores, cores rápidas e brilho. Arrastar a roda muda a fita ao vivo.",
      "Aba Efeitos: pulso em qualquer cor, gradientes prontos e os seus (de 2 a 8 cores), e os 22 efeitos de fábrica da fita. A bolinha mostra a prévia exata do que a fita faz.",
      "O celular anima a fita (cerca de 25 quadros por segundo) por Bluetooth. Qualquer cor ou ligar/desligar encerra o efeito.",
      "Fita vermelha (#FF0700) pulsando = o Claude está usando o computador ou esperando uma permissão sua.",
    ],
    tecnologias: ["Canvas 2D", "cores misturadas em OKLab", "Bluetooth LE (fita BJ_LED / MohuanLED)", "app Android em Kotlin"],
    atalhos: ["por voz: \"luz pulsando em azul\", \"gradiente pôr do sol\", \"modo arco-íris\""] },
  { id: "voz", titulo: "Voz e celular",
    oQueFaz: [
      "Diga \"Jarvis\" ou \"Mega Brain\" perto do celular: a conversa é com o Gemini Live, com voz natural e em tempo real (dá para interromper falando por cima).",
      "Quando o Gemini precisa agir (luz, Moodle, notas, clima, notícias, feriados), quem executa é o cérebro no PC, com as regras de segurança.",
      "Comandos simples (\"liga a luz\") são entendidos na hora por um classificador local; conversas sem internet ficam com a IA local.",
      "No PC: segure Alt + Shift e fale. Também é o Gemini, com a mesma voz e as mesmas ferramentas do celular; sem internet, o Whisper e a IA local assumem.",
      "Música: \"toca alguma coisa no Spotify\" → ele pergunta se é no PC ou no celular e o que tocar. Pausa, próxima e volume também.",
      "Notas: pergunte do jeito que falaria (\"o que eu decidi sobre o TCC?\"): a busca entende o sentido, não só as palavras.",
    ],
    dados: ["notícias: GZH e A Plateia", "feriados e taxas: BrasilAPI", "clima: Open-Meteo", "cotação: AwesomeAPI", "música: Spotify (conecte uma vez em 127.0.0.1:7777/spotify/entrar)"],
    tecnologias: ["Gemini Live (WebSocket, voz 16/24 kHz) no celular e no PC", "Vosk (palavra de ativação offline)", "Ollama (qwen3:4b e nomic-embed-text)", "Whisper e edge-tts (reserva no PC)", "Spotify Web API (PKCE)", "Claude (tarefas complexas)"] },
  { id: "historico", titulo: "Histórico",
    oQueFaz: [
      "Tudo o que aconteceu nos últimos 7 dias: pedidos, respostas, luz, conversas do Gemini, erros e segurança.",
      "Busque por palavra ou filtre por tipo. Senhas de voz aparecem mascaradas.",
    ],
    tecnologias: ["auditoria em arquivos JSONL por dia", "Server-Sent Events"], atalhos: ["L abre o histórico"] },
  { id: "aparencia", titulo: "Aparência",
    oQueFaz: [
      "Cinco temas de cor, modo claro ou escuro, movimento completo ou reduzido e uma cor de destaque própria.",
      "Tudo fica salvo neste navegador.",
    ],
    tecnologias: ["CSS custom properties (tokens de design)", "localStorage"], atalhos: ["A abre a aparência"] },
];

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function mostrar(id: string) {
  const s = SECOES.find(x => x.id === id) ?? SECOES[0];
  $("faq-abas").querySelectorAll<HTMLButtonElement>("button").forEach(b => { const ativo = b.dataset.id === s.id; b.setAttribute("aria-pressed", String(ativo)); b.setAttribute("aria-selected", String(ativo)); });
  $("faq-corpo").innerHTML = `
    <h3 class="titulo-card">${esc(s.titulo)}</h3>
    <p class="eyebrow mt-3">O que faz</p>
    <ul class="faq-lista">${s.oQueFaz.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
    ${s.dados ? `<p class="eyebrow mt-3">De onde vêm os dados</p><ul class="faq-lista">${s.dados.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    <p class="eyebrow mt-3">Tecnologias</p>
    <div class="faq-chips">${s.tecnologias.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
    ${s.atalhos ? `<p class="eyebrow mt-3">Atalhos</p><div class="faq-chips">${s.atalhos.map(t => `<kbd>${esc(t)}</kbd>`).join("")}</div>` : ""}`;
}

/** Abre a ajuda numa seção (padrão: a tela visível agora). */
export function abrirFaq(id?: string) {
  const d = $("janela-faq") as HTMLDialogElement;
  mostrar(id ?? ($("tela-obsidian").hidden ? "painel" : "obsidian"));
  if (!d.open) d.showModal();
}

export function iniciarFaq() {
  $("faq-abas").replaceChildren(...SECOES.map(s => {
    const b = document.createElement("button");
    b.dataset.id = s.id; b.textContent = s.titulo; b.setAttribute("role", "tab");
    b.onclick = () => mostrar(s.id);
    return b;
  }));
  $("abrir-faq").onclick = () => abrirFaq();
  // "?" dentro das janelas abre a ajuda daquela janela
  document.querySelectorAll<HTMLElement>("[data-faq]").forEach(b => b.onclick = () => {
    b.closest("dialog")?.close(); abrirFaq(b.dataset.faq);
  });
}
