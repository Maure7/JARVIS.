// Bolha de resposta: separada do campo de texto, com rolagem própria e efeito de digitação.
import { nomeDaPersona, type PersonaId } from "./persona";

const $ = (id: string) => document.getElementById(id)!;
let digitando: number | undefined;

export type Confirmacao = { id: string; sugestao: { modelo: string } };

export function mostrarResposta(texto: string, opcoes: { confirmacao?: Confirmacao; aoConfirmar?: (id: string, aceitar: boolean, modelo?: string) => void } = {}) {
  const caixa = $("resposta"), alvo = $("resposta-texto");
  caixa.hidden = false;
  caixa.style.animation = "none"; void caixa.offsetWidth; caixa.style.animation = "";
  $("resposta-quem").textContent = nomeDaPersona((document.documentElement.dataset.persona ?? "jarvis") as PersonaId);
  clearInterval(digitando);

  const reduzido = document.documentElement.dataset.motion === "reduced";
  if (reduzido || texto.length > 600) alvo.textContent = texto;
  else {
    alvo.textContent = "";
    let i = 0;
    const passo = Math.max(1, Math.round(texto.length / 90)); // ~1,5 s no máximo
    digitando = window.setInterval(() => {
      i = Math.min(texto.length, i + passo);
      alvo.textContent = texto.slice(0, i);
      if (i >= texto.length) clearInterval(digitando);
    }, 16);
  }

  const conf = $("confirmacao");
  conf.innerHTML = ""; conf.hidden = !opcoes.confirmacao;
  if (opcoes.confirmacao && opcoes.aoConfirmar) {
    const c = opcoes.confirmacao, cb = opcoes.aoConfirmar;
    const botao = (rotulo: string, aceitar: boolean, modelo?: string, primario = false) => {
      const b = document.createElement("button");
      b.className = "btn" + (primario ? " primario" : ""); b.textContent = rotulo;
      b.onclick = () => { conf.hidden = true; cb(c.id, aceitar, modelo); };
      conf.append(b);
    };
    botao(`Sim, com ${c.sugestao.modelo}`, true, c.sugestao.modelo, true);
    botao("Haiku (econômico)", true, "haiku");
    botao("Opus (máximo)", true, "opus");
    botao("Cancelar", false);
  }
}

export function fecharResposta() {
  clearInterval(digitando);
  $("resposta").hidden = true;
}

export function iniciarResposta() {
  $("fechar-resposta").onclick = fecharResposta;
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !document.querySelector("dialog[open]")) fecharResposta();
  });
}
