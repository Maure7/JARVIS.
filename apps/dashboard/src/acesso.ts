// ACESSO REMOTO: aberto pelo Tailscale (iPhone), o painel pede a senha do Protocolo Zero uma vez.
// No PC (127.0.0.1) nada muda: o cérebro responde { remoto:false, logado:true }.
export async function garantirAcesso(api: string): Promise<void> {
  let estado: { remoto: boolean; logado: boolean };
  try { estado = await (await fetch(`${api}/acesso`, { credentials: "same-origin" })).json(); }
  catch { return; } // cérebro desligado: o painel mostra "cérebro desligado" como sempre
  if (estado.remoto && estado.logado) return adicionarSair(api);
  if (!estado.remoto) return;
  const tela = document.createElement("div");
  tela.className = "acesso-tela";
  tela.innerHTML = `<form class="glass acesso-caixa" autocomplete="off">
      <h1>J.A.R.V.I.S.</h1>
      <p>Acesso de fora do PC. Digite a senha do Protocolo Zero.</p>
      <label class="sr-only" for="acesso-senha">Senha</label>
      <input id="acesso-senha" type="password" autocapitalize="none" autocorrect="off" spellcheck="false" required maxlength="100" />
      <button type="submit">Entrar</button>
      <p class="erro" role="alert"></p>
    </form>`;
  document.body.append(tela);
  const form = tela.querySelector("form")!, campo = tela.querySelector("input")!, erro = tela.querySelector(".erro")!;
  campo.focus();
  await new Promise<void>(() => {
    form.onsubmit = async e => {
      e.preventDefault();
      erro.textContent = "";
      try {
        const r = await fetch(`${api}/acesso/entrar`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ senha: campo.value }) });
        if (r.ok) { location.reload(); return; }
        const { erro: motivo } = await r.json().catch(() => ({ erro: "" }));
        erro.textContent = motivo === "bloqueado" ? "Muitas tentativas. Espere 15 minutos." : motivo === "sem_senha" ? "Defina a senha no PC: npm run hash-senha" : "Senha incorreta.";
        campo.value = ""; campo.focus();
      } catch { erro.textContent = "O PC não respondeu."; }
    };
  });
}
function adicionarSair(api: string) {
  const caixa = document.querySelector("#ajustes");
  if (!caixa || caixa.querySelector(".acesso-sair")) return;
  const b = document.createElement("button");
  b.className = "btn-texto acesso-sair"; b.textContent = "Sair deste aparelho";
  b.style.cssText = "margin-top:16px;display:block";
  b.onclick = async () => { await fetch(`${api}/acesso/sair`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {}); location.reload(); };
  caixa.append(b);
}
