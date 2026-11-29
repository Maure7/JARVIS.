// SERVIDOR LOCAL DO JARVIS - só Node puro, zero dependências.
//   POST /comando     { texto, origem }      -> resposta do assistente
//   POST /confirmar   { id, aceitar, modelo } -> responde a uma confirmação pendente
//   GET  /status                              -> persona, modo, uso, Protocolo Zero
//   GET  /eventos                             -> painel ao vivo (Server-Sent Events)
//   POST /pc/desligar { confirmado:true } + x-jarvis-confirmar -> desliga em 60 s (celular)
//   POST /pc/cancelar                         -> cancela o desligamento
//   GET  /agenda  /sistema                    -> prazos do config e saúde do sistema (só este PC)
//   POST /live/sessao /live/ferramenta /live/registro -> Gemini Live do celular (gemini-live.mjs)
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, normalize, extname, sep } from "node:path";
import { RAIZ } from "./paths.mjs";

const env = join(RAIZ, ".env");
if (existsSync(env)) process.loadEnvFile(env);

const { processar, confirmar, listarPendentes, pedirFazer, definirPersona, ledManual, aquecer } = await import("./cerebro.mjs");
const { listarTrabalhos, moodleConfigurado } = await import("./moodle.mjs");
const { registrarPonte, removerPonte, listarPontes, TIPOS_PARA_PONTE } = await import("./pontes.mjs");
const { estadoParaPonte } = await import("./led-estado.mjs");
const { ouvir, limparAntigos, registrar, historico } = await import("./auditoria.mjs");
const { lerConfig, personaAtiva } = await import("./config.mjs");
const { usoDoDia } = await import("./uso.mjs");
const { zeroAtivo } = await import("./protocolo-zero.mjs");
const { desligarPc, cancelarDesligamento, desligamentoAgendado, macDoPc } = await import("./pc.mjs");
const remotoTs = await import("./acesso-remoto.mjs");
// MODO RESERVA (cópia no celular, Termux): ninguém é "este PC"; todo pedido precisa do token.
const RESERVA = process.env.JARVIS_RESERVA === "1";

const PORTA = Number(process.env.JARVIS_PORT || 7777);
const HOST = process.env.JARVIS_HOST || "127.0.0.1"; // só este PC, até a Fase 3
const ORIGENS = new Set(["http://127.0.0.1:5173", "http://localhost:5173", `http://127.0.0.1:${PORTA}`, `http://localhost:${PORTA}`]);
// Painel já compilado (npm run build): o próprio cérebro serve, sem precisar do Vite aberto (economiza RAM)
const PAINEL = join(RAIZ, "apps", "dashboard", "dist");
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".wav": "audio/wav", ".webmanifest": "application/manifest+json" };
function servirPainel(req, res) {
  if (!existsSync(PAINEL)) return false;
  const caminho = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const alvo = normalize(join(PAINEL, caminho === "/" ? "index.html" : caminho));
  if (!alvo.startsWith(PAINEL + sep) && alvo !== PAINEL) return false; // nada fora da pasta do painel
  const arquivo = existsSync(alvo) && statSync(alvo).isFile() ? alvo : join(PAINEL, "index.html");
  // Safari pede CSS/JS com "crossorigin": devolve a própria origem (só se for o mesmo endereço da página)
  if (remotoTs.origemDoProprioHost(req)) { res.setHeader("access-control-allow-origin", req.headers.origin); res.setHeader("vary", "Origin"); }
  // index.html nunca fica guardado no navegador (versão nova do painel aparece na hora); assets têm hash no nome
  res.setHeader("cache-control", extname(arquivo) === ".html" ? "no-cache" : "public, max-age=31536000, immutable");
  res.writeHead(200, { "content-type": TIPOS[extname(arquivo)] ?? "application/octet-stream",
    "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
    "content-security-policy": `default-src 'self'; connect-src 'self' http://127.0.0.1:${PORTA} http://localhost:${PORTA}; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'` });
  res.end(readFileSync(arquivo));
  return true;
}

// PROTEÇÃO CONTRA SITES MAL-INTENCIONADOS: uma página aberta no navegador poderia mandar pedidos
// para 127.0.0.1:7777 (ela "é" este PC). Bloqueamos: (1) qualquer Origin de fora da lista,
// (2) Host estranho (ataque de "DNS rebinding"), (3) POST que não seja JSON (evita formulários forjados).
const HOSTS_OK = /^(127\.0\.0\.1|localhost|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/;
function pedidoSuspeito(req) {
  const o = req.headers.origin;
  if (o && o !== "null" && !ORIGENS.has(o) && !remotoTs.origemDoProprioHost(req)) return "origem";
  if (o === "null") return "origem";
  if (!HOSTS_OK.test(req.headers.host ?? "") && !remotoTs.hostTailscale(req.headers.host)) return "host";
  if (req.method === "POST" && req.url !== "/cancelar" && !String(req.headers["content-type"] ?? "").startsWith("application/json")) return "tipo";
  return null;
}
const TOKEN = process.env.JARVIS_TOKEN; // exigido para quem não é este PC (celular)

function cors(req, res) {
  const o = req.headers.origin;
  if (o && ORIGENS.has(o)) {
    res.setHeader("Access-Control-Allow-Origin", o);
    res.setHeader("Access-Control-Allow-Headers", "content-type, authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  }
}
// "este PC" = conexão do próprio PC (127.0.0.1) que NÃO veio repassada pelo Tailscale
const local = req => !RESERVA && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress) && !remotoTs.viaTailscale(req);
// iPhone (ou outro aparelho seu) pela rede Tailscale, já logado com a senha: vê o painel inteiro
const remoto = req => !RESERVA && remotoTs.viaTailscale(req) && remotoTs.sessaoValida(req);
const painel = req => local(req) || remoto(req);
function autorizado(req) {
  if (painel(req)) return true;
  return !!TOKEN && req.headers.authorization === `Bearer ${TOKEN}`;
}
const json = (res, status, obj) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(obj)); };

async function corpo(req) {
  let s = "";
  for await (const c of req) { s += c; if (s.length > 20_000) throw Object.assign(new Error("corpo grande demais"), { status: 413 }); }
  try { const j = s ? JSON.parse(s) : {}; if (j && typeof j === "object" && !Array.isArray(j)) return j; } catch {}
  throw Object.assign(new Error("JSON inválido"), { status: 400 });
}

const servidor = createServer(async (req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  const suspeito = pedidoSuspeito(req);
  if (suspeito) { registrar("acesso_negado", { ip: req.socket.remoteAddress, rota: req.url, motivo: suspeito }); return json(res, 403, { erro: "bloqueado" }); }
  // Pela rede Tailscale, antes de entrar: só a página do painel (tela de senha) e o login
  if (remotoTs.viaTailscale(req) && !RESERVA) {
    const rota = req.url.split("?")[0];
    if (req.method === "POST" && rota === "/acesso/entrar") {
      const { senha } = await corpo(req).catch(() => ({}));
      const r = remotoTs.entrar(senha, req.socket.remoteAddress);
      registrar(r.ok ? "acesso_remoto" : "acesso_negado", { ip: req.socket.remoteAddress, rota, motivo: r.ok ? "entrou" : r.motivo });
      if (r.ok) res.setHeader("set-cookie", r.cookie);
      return json(res, r.ok ? 200 : r.status, r.ok ? { ok: true } : { erro: r.motivo });
    }
    if (req.method === "POST" && rota === "/acesso/sair") { res.setHeader("set-cookie", remotoTs.sair(req)); return json(res, 200, { ok: true }); }
    if (req.method === "GET" && rota === "/acesso") return json(res, 200, { remoto: true, logado: remotoTs.sessaoValida(req) });
    if (req.method === "GET" && !rota.startsWith("/eventos") && !remotoTs.sessaoValida(req) && /\.[a-z0-9]+$|^\/$/i.test(rota) && servirPainel(req, res)) return;
  }
  if (req.method === "GET" && req.url === "/acesso" && local(req)) return json(res, 200, { remoto: false, logado: true });
  if (!autorizado(req)) { registrar("acesso_negado", { ip: req.socket.remoteAddress, rota: req.url }); return json(res, 401, { erro: "não autorizado" }); }
  // O celular (mesmo com o token) só precisa de /status e /eventos. Histórico, comandos e o resto: só este PC.
  // Se o token vazar na Wi-Fi, ninguém lê as suas conversas nem manda comandos por aqui.
  // Exceção única: desligar/cancelar o PC (com confirmação e limite, ver pc.mjs).
  const caminho = req.url.split("?")[0];
  const rotaDaRede = (req.method === "GET" && (req.url === "/status" || caminho === "/eventos" || caminho === "/uso"))
    || (!RESERVA && req.method === "GET" && caminho === "/reserva/pacote")
    || (!RESERVA && req.method === "POST" && caminho === "/reserva/anotacao")
    || (req.method === "POST" && ["/pc/desligar", "/pc/cancelar", "/led/relato", "/live/sessao", "/live/ferramenta", "/live/registro", "/persona"].includes(req.url));
  if (!painel(req) && !rotaDaRede) {
    registrar("acesso_negado", { ip: req.socket.remoteAddress, rota: req.url, motivo: "rota só local" });
    return json(res, 403, { erro: "só neste PC" });
  }

  try {
    if (req.method === "GET" && req.url === "/status") {
      const cfg = lerConfig();
      return json(res, 200, { persona: personaAtiva(cfg).nome, personaId: cfg.assistenteAtivo, modo: cfg.modoAtual ?? "padrao",
        protocoloZero: zeroAtivo(), uso: usoDoDia(), pontes: listarPontes(), limite: cfg.limites?.tokensDia ?? 400_000, pendentes: listarPendentes(),
        mac: macDoPc(), desligandoEm: desligamentoAgendado(), vozGemini: cfg.ia?.gemini?.vozes?.[cfg.assistenteAtivo] ?? null });
    }
    // ---- MODO RESERVA: o celular baixa a cópia do cérebro e devolve o que anotou com o PC desligado ----
    if (!RESERVA && req.method === "GET" && caminho === "/reserva/pacote") {
      const { pacoteReserva } = await import("./reserva.mjs");
      const p = pacoteReserva();
      registrar("reserva_pacote", { ip: req.socket.remoteAddress, arquivos: p.arquivos.length, bytes: p.bytes });
      res.setHeader("cache-control", "no-store");
      return json(res, 200, p);
    }
    if (!RESERVA && req.method === "POST" && caminho === "/reserva/anotacao") {
      const { texto, quando } = await corpo(req);
      if (typeof texto !== "string" || !texto.trim() || texto.length > 600) return json(res, 400, { erro: "texto inválido" });
      const q = Number(quando);
      const { anotarNoDiario } = await import("./obsidian.mjs");
      const r = anotarNoDiario(texto, { agora: Number.isFinite(q) && q > 0 && q <= Date.now() + 60_000 ? q : Date.now() });
      registrar("reserva_devolvida", { nota: r.nota });
      return json(res, 200, { ok: true, nota: r.nota });
    }
    if (req.method === "POST" && req.url === "/pc/desligar") {
      const { confirmado } = await corpo(req);
      // o celular manda também este cabeçalho: um pedido "acidental" não basta
      const ok = confirmado === true && req.headers["x-jarvis-confirmar"] === "segurou";
      const r = await desligarPc({ confirmado: ok, origem: local(req) ? "pc" : "celular" });
      return json(res, r.ok ? 200 : 409, r);
    }
    if (req.method === "POST" && req.url === "/pc/cancelar") {
      return json(res, 200, await cancelarDesligamento({ origem: local(req) ? "pc" : "celular" }));
    }
    if (req.method === "GET" && req.url === "/agenda") {
      const agora = Date.now();
      const eventos = (lerConfig().agenda ?? []).filter(e => e?.nome && Date.parse(e.quando))
        .map(e => ({ nome: String(e.nome), quando: Date.parse(e.quando) })).sort((a, b) => a.quando - b.quando);
      return json(res, 200, { agora, eventos });
    }
    if (req.method === "GET" && req.url.startsWith("/sistema")) {
      const { estadoDoSistema } = await import("./sistema.mjs");
      return json(res, 200, await estadoDoSistema({ forcar: new URL(req.url, "http://x").searchParams.get("forcar") === "1" }));
    }
    if (req.method === "GET" && req.url.startsWith("/github")) {
      const { contribuicoesGithub } = await import("./github.mjs");
      return json(res, 200, await contribuicoesGithub({ forcar: new URL(req.url, "http://x").searchParams.get("forcar") === "1" }));
    }
    if (req.method === "GET" && req.url === "/obsidian/grafo") {
      const { grafoObsidian } = await import("./obsidian.mjs");
      return json(res, 200, await grafoObsidian());
    }
    if (req.method === "GET" && req.url === "/obsidian") {
      const { resumoObsidian } = await import("./obsidian.mjs");
      return json(res, 200, await resumoObsidian());
    }
    if (req.method === "GET" && req.url.startsWith("/trabalhos")) {
      if (!moodleConfigurado()) return json(res, 200, { configurado: false, trabalhos: [] });
      const forcar = new URL(req.url, "http://x").searchParams.get("forcar") === "1";
      try { return json(res, 200, { configurado: true, trabalhos: await listarTrabalhos({ forcar }) }); }
      catch (e) { registrar("moodle_erro", { erro: String(e.message) }); return json(res, 200, { configurado: true, erro: e.message, trabalhos: [] }); }
    }
    // ---- GEMINI LIVE (voz do celular): token temporário, ferramentas e registro da conversa ----
    if (req.method === "GET" && caminho === "/uso") {
      const { resumoUso } = await import("./uso.mjs");
      return json(res, 200, resumoUso({ cfg: lerConfig() }));
    }
    if (req.method === "POST" && req.url === "/live/sessao") {
      const { criarSessao } = await import("./gemini-live.mjs");
      const r = await criarSessao({ origem: local(req) ? "pc" : "celular" });
      if (r.ok) (await import("./uso.mjs")).somarGemini("sessao");
      res.setHeader("cache-control", "no-store");
      return json(res, r.ok ? 200 : r.status, r);
    }
    if (req.method === "POST" && req.url === "/live/ferramenta") {
      const { nome, args } = await corpo(req);
      if (typeof nome !== "string" || nome.length > 40) return json(res, 400, { erro: "ferramenta inválida" });
      const { executarFerramenta, luzPelaFerramenta } = await import("./gemini-live.mjs");
      const { corDoTexto } = await import("./cerebro.mjs");
      const { efeitoDoTexto } = await import("./led-efeitos.mjs");
      const ob = await import("./obsidian.mjs");
      const { responderClima } = await import("./fontes-rapidas.mjs");
      const { nomeDaMateria, prazoFalado } = await import("./moodle-fala.mjs");
      const persona = personaAtiva(lerConfig());
      const resultado = await executarFerramenta(nome, args, {
        luz: a => luzPelaFerramenta(a, { ledManual, corDoTexto, efeitoDoTexto }),
        trabalhos: async () => {
          if (!moodleConfigurado()) return { erro: "Moodle não configurado" };
          const agora = Date.now();
          const lista = (await listarTrabalhos()).filter(t => t.prazo > agora).sort((a, b) => a.prazo - b.prazo).slice(0, 8);
          return { trabalhos: lista.map(t => ({ materia: nomeDaMateria(t.curso, t.cursoNome), nome: t.nome, prazo: prazoFalado(t.prazo, agora) })) };
        },
        anotar: t => ob.anotarNoDiario(t),
        buscarNotas: async b => (await import("./busca-sentido.mjs")).buscarHibrido(b, { incluirPrivadas: false }),
        tarefas: () => ob.tarefasAbertas({ limite: 10 }),
        spotify: async a => (await import("./spotify.mjs")).spotifyFerramenta(a),
        clima: (dia, cidade) => responderClima(`clima ${dia || "hoje"}`, persona, { dia: dia || "hoje", cidade }),
        trocarPersona: alvo => definirPersona(alvo, { origem: "gemini" }),
        noticias: async jornal => {
          const F = await import("./fontes-rapidas.mjs");
          const [gzh, plateia] = await Promise.all([jornal === "aplateia" ? [] : F.noticiasGzh({ quantas: 5 }).catch(() => []),
            jornal === "gzh" ? [] : F.noticiasPlateia({ quantas: 5 }).catch(() => [])]);
          const so = l => l.map(n => ({ titulo: n.titulo, jornal: n.jornal, quando: n.data ? new Date(n.data).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "" }));
          return gzh.length || plateia.length ? { manchetes: [...so(gzh), ...so(plateia)] } : { erro: "os jornais não responderam agora" };
        },
        feriadosTaxas: async oQue => {
          const F = await import("./fontes-rapidas.mjs");
          if (oQue === "taxas") { const r = await F.responderTaxa("selic cdi ipca", persona); return r ? { taxas: r } : { erro: "BrasilAPI fora do ar" }; }
          const l = await F.proximosFeriados({ quantos: 4 }).catch(() => []);
          return l.length ? { proximos: l.map(f => ({ data: f.date, nome: f.name })) } : { erro: "BrasilAPI fora do ar" };
        },
      });
      return json(res, 200, { resultado });
    }
    if (req.method === "POST" && req.url === "/live/registro") {
      // o que foi dito na conversa com o Gemini aparece no histórico do painel (como as outras conversas)
      const { voce, resposta, erro } = await corpo(req);
      if (erro) registrar("gemini_erro", { origem: "celular", erro: String(erro).replace(/auth_tokens\/\S+/g, "auth_tokens/…").slice(0, 300) });
      const { ocultarSenha, senhasDeVoz } = await import("./senha.mjs");
      const limpo = v => ocultarSenha(String(v ?? "").slice(0, 1500), senhasDeVoz());
      if (voce) registrar("pedido", { origem: local(req) ? "gemini-pc" : "gemini-celular", texto: limpo(voce) });
      if (voce) (await import("./uso.mjs")).somarGemini("fala");
      if (resposta) registrar("resposta", { texto: limpo(resposta), modelo: "gemini" });
      return json(res, 200, { ok: true });
    }
    if (req.method === "POST" && req.url === "/led/relato") {
      // o celular avisa que a fita não respondeu (desligada da tomada, longe, Bluetooth fora): vai para o log
      const { acao, motivo } = await corpo(req);
      const curto = v => String(v ?? "").replace(/[^\p{L}\p{N} .,:()#-]/gu, "").slice(0, 80);
      registrar("led_indisponivel", { acao: curto(acao), motivo: curto(motivo), origem: "celular" });
      return json(res, 200, { ok: true });
    }
    if (req.method === "GET" && req.url === "/led/efeitos") {
      const { gradientesDo, NATIVOS, GRADIENTES } = await import("./led-efeitos.mjs");
      const cfg = lerConfig();
      return json(res, 200, { gradientes: gradientesDo(cfg), proprios: Object.keys(cfg.led?.gradientes ?? {}), padrao: Object.keys(GRADIENTES), nativos: NATIVOS });
    }
    if (req.method === "POST" && req.url === "/led/gradiente") {
      // salvar (ou apagar, sem "cores") um gradiente seu no config: aparece no painel e funciona por voz
      const { nome, cores } = await corpo(req);
      const { validarEfeito } = await import("./led-efeitos.mjs");
      const n = String(nome ?? "").normalize("NFC").trim().toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").slice(0, 24);
      if (n.length < 2) return json(res, 400, { erro: "nome inválido" });
      const cfg = lerConfig();
      cfg.led = { ...(cfg.led ?? {}), gradientes: { ...(cfg.led?.gradientes ?? {}) } };
      if (cores === undefined) delete cfg.led.gradientes[n];
      else {
        const v = validarEfeito({ tipo: "gradiente", cores });
        if (!v) return json(res, 400, { erro: "precisa de 2 a 8 cores" });
        cfg.led.gradientes[n] = v.cores;
      }
      const { salvarConfig } = await import("./config.mjs");
      salvarConfig(cfg);
      registrar("led_gradiente", { nome: n, apagado: cores === undefined });
      return json(res, 200, { ok: true, nome: n });
    }
    if (req.method === "POST" && req.url === "/led") {
      return json(res, 200, ledManual(await corpo(req)));
    }
    if (req.method === "POST" && req.url === "/cancelar") {
      const { cancelarTudo } = await import("./claude.mjs");
      const n = cancelarTudo();
      registrar("cancelar_pedido", { processos: n });
      return json(res, 200, { cancelados: n });
    }
    // ---- SPOTIFY: login uma vez neste PC (o navegador vai ao Spotify e volta para o /spotify/callback) ----
    if (req.method === "GET" && caminho.startsWith("/spotify")) {
      const sp = await import("./spotify.mjs");
      if (caminho === "/spotify") return json(res, 200, { configurado: sp.spotifyConfigurado(), conectado: sp.spotifyConectado() });
      const pagina = (st, titulo, texto) => { res.writeHead(st, { "content-type": "text/html; charset=utf-8" });
        res.end(`<!doctype html><meta charset="utf-8"><title>${titulo}</title><body style="font-family:system-ui;background:#0b1220;color:#eef1f7;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h1 style="font-weight:300">${titulo}</h1><p style="color:#8b93a7">${texto}</p></div>`); };
      if (caminho === "/spotify/entrar") {
        try { res.writeHead(302, { location: sp.linkDeEntrada() }); return res.end(); }
        catch (e) { return pagina(400, "Spotify", String(e.message).replace(/[<>&]/g, "")); }
      }
      if (caminho === "/spotify/callback") {
        const q = new URL(req.url, "http://x").searchParams;
        if (q.get("error")) return pagina(400, "Spotify não conectado", "Você recusou o acesso ou algo deu errado. Pode tentar de novo em /spotify/entrar.");
        try { await sp.concluirEntrada({ code: q.get("code"), state: q.get("state") }); return pagina(200, "Spotify conectado ✓", "O JARVIS já pode tocar música no PC e no celular. Pode fechar esta aba."); }
        catch (e) { return pagina(400, "Spotify não conectado", String(e.message).replace(/[<>&]/g, "")); }
      }
    }
    if (req.method === "POST" && req.url === "/persona") {
      const { id } = await corpo(req);
      return json(res, 200, definirPersona(String(id), { origem: local(req) ? "painel" : "celular" }));
    }
    if (req.method === "POST" && req.url === "/trabalhos/fazer") {
      const { id } = await corpo(req);
      if (typeof id !== "string" || id.length > 60) return json(res, 400, { erro: "id inválido" });
      return json(res, 200, await pedirFazer({ id }));
    }
    if (req.method === "GET" && req.url.startsWith("/historico")) {
      const limite = Math.min(Number(new URL(req.url, "http://x").searchParams.get("limite")) || 500, 2000);
      return json(res, 200, { eventos: historico({ limite }) });
    }
    if (req.method === "GET" && caminho === "/eventos") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      res.write(": conectado\n\n");
      // Aparelho da rede (celular) = "ponte": recebe só os eventos da casa, não as conversas
      const ehPonte = !painel(req);
      const idPonte = ehPonte ? `${req.socket.remoteAddress}:${req.socket.remotePort}` : null;
      if (ehPonte) {
        registrarPonte(idPonte, req.socket.remoteAddress); registrar("ponte_conectada", { ip: req.socket.remoteAddress });
        // perdeu ordens da LED enquanto estava fora? recebe o estado certo agora (?seq= último número que o celular viu)
        const visto = new URL(req.url, "http://x").searchParams.get("seq");
        const repor = estadoParaPonte(visto == null || visto === "" ? null : Number(visto));
        for (const ev of repor) res.write(`data: ${JSON.stringify(ev)}\n\n`);
        if (repor.length) registrar("led_reposto", { ordens: repor.map(e => e.acao), seq: repor[0].seq });
      }
      const parar = ouvir(ev => { if (!ehPonte || TIPOS_PARA_PONTE.has(ev.tipo)) res.write(`data: ${JSON.stringify(ev)}\n\n`); });
      const ping = setInterval(() => res.write(": ping\n\n"), 15_000); // o celular desiste após 40 s sem nada e reconecta
      req.on("close", () => { parar(); clearInterval(ping); if (ehPonte) { removerPonte(idPonte); registrar("ponte_desconectada", { ip: req.socket.remoteAddress }); } });
      return;
    }
    if (req.method === "POST" && req.url === "/comando") {
      const { texto, origem } = await corpo(req);
      if (!texto || typeof texto !== "string" || texto.length > 4000) return json(res, 400, { erro: "texto inválido" });
      return json(res, 200, await processar({ texto, origem: remoto(req) ? "iphone" : origem ?? (local(req) ? "pc" : "rede") }));
    }
    if (req.method === "POST" && req.url === "/confirmar") {
      const { id, aceitar, modelo } = await corpo(req);
      if (modelo && !["haiku", "sonnet", "opus"].includes(modelo)) return json(res, 400, { erro: "modelo inválido" });
      return json(res, 200, await confirmar({ id, aceitar: !!aceitar, modelo }));
    }
    if (req.method === "GET" && painel(req) && servirPainel(req, res)) return;
    json(res, 404, { erro: "rota não encontrada" });
  } catch (e) {
    if (e.status) return json(res, e.status, { erro: e.message }); // erro do pedido, não do servidor
    registrar("erro_servidor", { erro: String(e.message) });
    json(res, 500, { erro: "erro interno" });
  }
});

limparAntigos(7);
setInterval(() => limparAntigos(7), 6 * 36e5);
// Na rede (Fase 3), o celular encontra o PC sozinho pela descoberta UDP
if (HOST !== "127.0.0.1") {
  if (!TOKEN || TOKEN.length < 32) { console.error("❌ JARVIS_TOKEN ausente ou curto no .env: o cérebro só sobe na rede com um token forte."); process.exit(1); }
  const { iniciarDescoberta } = await import("./descoberta.mjs");
  iniciarDescoberta({ porta: PORTA });
}
servidor.on("error", e => {
  if (e.code === "EADDRINUSE") { console.error(`❌ A porta ${PORTA} já está em uso: provavelmente o Jarvis já está aberto em outra janela.`); process.exit(1); }
  throw e;
});
servidor.listen(PORTA, HOST, () => {
  console.log(`🤖 Cérebro do Jarvis ouvindo em http://${HOST}:${PORTA}`);
  registrar("inicio", { host: HOST, porta: PORTA });
  aquecer().catch(() => {}); // sessão rápida pronta antes da primeira pergunta
  // vetores das notas (busca pelo sentido) prontos antes da primeira pergunta; só as notas que mudaram
  setTimeout(() => import("./busca-sentido.mjs").then(m => m.atualizarSentido()).catch(() => {}), 15_000).unref?.();
});
