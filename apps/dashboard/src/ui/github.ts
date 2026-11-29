// WIDGET "COMMITS · GITHUB": o calendário de contribuições (os quadradinhos do perfil), na cor do tema.
// Colunas = semanas, linhas = domingo a sábado; mostra quantas semanas couberem no card.
// Dados: cérebro (/github), que lê o calendário PÚBLICO do perfil, sem token, e corta nos últimos 6 meses. Atualiza a cada 30 min.
type Dia = { dia: string; n: number; nivel: number };
type Resposta = { configurado: boolean; meses?: number; usuario?: string; perfil?: string; dias?: Dia[]; total?: number; semana?: number;
  sequencia?: number; maiorSequencia?: number; melhorDia?: { dia: string; n: number }; erro?: string; desatualizado?: boolean };
const $ = (id: string) => document.getElementById(id)!;
const CELULA = 11, VAO = 3;
let ultimo: Resposta | null = null;

const dataBonita = (iso: string) => new Date(`${iso}T12:00:00-03:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
const contribs = (n: number) => `${n.toLocaleString("pt-BR")} contribuiç${n === 1 ? "ão" : "ões"}`;

function desenhar() {
  const grade = $("gh-grade"), r = ultimo;
  if (!r?.dias?.length) return;
  const semanas = Math.max(6, Math.min(53, Math.floor((grade.clientWidth + VAO) / (CELULA + VAO))));
  // última coluna = semana de hoje (do domingo até hoje); as anteriores completas
  const dias = r.dias, hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  let ultimoIdx = dias.length - 1;
  while (ultimoIdx > 0 && dias[ultimoIdx].dia > hoje) ultimoIdx--;
  const diaSemana = new Date(`${dias[ultimoIdx].dia}T12:00:00-03:00`).getDay();
  const inicio = Math.max(0, ultimoIdx - diaSemana - (semanas - 1) * 7);
  const pedaco = dias.slice(inicio, ultimoIdx + 1);
  grade.style.setProperty("--semanas", String(Math.ceil(pedaco.length / 7)));
  grade.replaceChildren(...pedaco.map((d, i) => {
    const c = document.createElement("i");
    c.dataset.nivel = String(d.nivel);
    c.style.setProperty("--col", String(Math.floor(i / 7)));
    if (d.dia === hoje) c.classList.add("hoje");
    c.title = `${contribs(d.n)} em ${dataBonita(d.dia)}`;
    return c;
  }));
  const ativos = pedaco.filter(d => d.n > 0).length;
  grade.setAttribute("aria-label", `Contribuições no GitHub nas últimas ${Math.ceil(pedaco.length / 7)} semanas: ${pedaco.reduce((s, d) => s + d.n, 0)} no total, em ${ativos} dias`);
}

async function carregar(api: string, forcar = false) {
  try {
    const r: Resposta = await (await fetch(`${api}/github${forcar ? "?forcar=1" : ""}`)).json();
    const usuario = $("gh-usuario") as HTMLAnchorElement;
    if (!r.configurado) { usuario.textContent = "configure github.usuario"; return; }
    usuario.textContent = `@${r.usuario}`;
    if (r.perfil && /^https:\/\/github\.com\/[\w-]+$/.test(r.perfil)) usuario.href = r.perfil;
    if (r.erro && !r.dias) { $("gh-total").textContent = "offline"; $("gh-total").title = `Não consegui ler o GitHub: ${r.erro}`; return; }
    ultimo = r;
    $("gh-total").textContent = `${(r.total ?? 0).toLocaleString("pt-BR")} em ${r.meses ?? 6} meses`;
    $("gh-total").title = r.desatualizado ? "GitHub fora do ar agora: mostrando a última leitura" :
      `Melhor dia: ${r.melhorDia?.n ? `${contribs(r.melhorDia.n)} em ${dataBonita(r.melhorDia.dia)}` : "—"} · maior sequência: ${r.maiorSequencia ?? 0} dias`;
    $("gh-semana").textContent = String(r.semana ?? 0);
    $("gh-seq").textContent = String(r.sequencia ?? 0);
    $("gh-seq-rotulo").textContent = r.sequencia === 1 ? "dia seguido" : "dias seguidos";
    desenhar();
  } catch {
    $("gh-total").textContent = "offline";
  }
}

export function iniciarGithub(api: string) {
  carregar(api);
  setInterval(() => carregar(api), 30 * 60_000);
  new ResizeObserver(() => desenhar()).observe($("gh-grade"));
  $("gh-total").onclick = () => carregar(api, true);
}
