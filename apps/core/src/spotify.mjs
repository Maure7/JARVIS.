// SPOTIFY (API oficial, conta Premium do Maurício). Login sem segredo (PKCE): só o SPOTIFY_CLIENT_ID no .env.
//   1) uma vez: abra http://127.0.0.1:7777/spotify/entrar neste PC e aceite no site do Spotify
//   2) o Spotify devolve para /spotify/callback; o "refresh token" fica em .jarvis/spotify.json (só neste PC)
// Depois disso o JARVIS lista os aparelhos (PC, celular), toca música/artista/álbum/playlist, pausa, pula e muda o volume.
// Regras do modo de desenvolvimento (fev/2026): conta Premium, até 5 usuários, busca com no máximo 10 resultados.
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DADOS } from "./paths.mjs";
import { registrar } from "./auditoria.mjs";

export const REDIRECT = "http://127.0.0.1:7777/spotify/callback";
const ESCOPOS = "user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative";
const ARQ = () => join(DADOS, "spotify.json");
const API = "https://api.spotify.com/v1";
const b64url = buf => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const norm = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export const spotifyConfigurado = () => !!process.env.SPOTIFY_CLIENT_ID;
export const spotifyConectado = () => { try { return !!JSON.parse(readFileSync(ARQ(), "utf8")).refresh; } catch { return false; } };

// ---------------------------------------------------------------- login (PKCE)
const pendentes = new Map(); // state -> { verificador, em }
export function linkDeEntrada({ clientId = process.env.SPOTIFY_CLIENT_ID } = {}) {
  if (!clientId) throw new Error("falta SPOTIFY_CLIENT_ID no .env");
  const verificador = b64url(randomBytes(48)), state = b64url(randomBytes(16));
  for (const [k, v] of pendentes) if (Date.now() - v.em > 10 * 60_000) pendentes.delete(k);
  pendentes.set(state, { verificador, em: Date.now() });
  const desafio = b64url(createHash("sha256").update(verificador).digest());
  const q = new URLSearchParams({ client_id: clientId, response_type: "code", redirect_uri: REDIRECT, code_challenge_method: "S256", code_challenge: desafio, state, scope: ESCOPOS });
  return `https://accounts.spotify.com/authorize?${q}`;
}
export async function concluirEntrada({ code, state, fetchFn = fetch, clientId = process.env.SPOTIFY_CLIENT_ID }) {
  const p = pendentes.get(String(state ?? ""));
  if (!p) throw new Error("login expirado ou de outra aba: abra /spotify/entrar de novo");
  pendentes.delete(state);
  const r = await fetchFn("https://accounts.spotify.com/api/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: String(code), redirect_uri: REDIRECT, client_id: clientId, code_verifier: p.verificador }) });
  const j = await r.json();
  if (!r.ok || !j.refresh_token) throw new Error(j.error_description || j.error || `Spotify respondeu ${r.status}`);
  salvar({ refresh: j.refresh_token, acesso: j.access_token, expira: Date.now() + (j.expires_in - 60) * 1000 });
  registrar("spotify_conectado", {});
  return true;
}
let sessao = null;
function salvar(s) { sessao = s; writeFileSync(ARQ(), JSON.stringify({ refresh: s.refresh })); }
async function acesso({ fetchFn = fetch, clientId = process.env.SPOTIFY_CLIENT_ID } = {}) {
  if (!sessao) { try { sessao = { refresh: JSON.parse(readFileSync(ARQ(), "utf8")).refresh }; } catch {} }
  if (!sessao?.refresh) throw Object.assign(new Error("Spotify não conectado: abra http://127.0.0.1:7777/spotify/entrar no PC"), { semLogin: true });
  if (sessao.acesso && Date.now() < sessao.expira) return sessao.acesso;
  const r = await fetchFn("https://accounts.spotify.com/api/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: sessao.refresh, client_id: clientId }) });
  const j = await r.json();
  if (!r.ok) { if (j.error === "invalid_grant") { sessao = null; try { writeFileSync(ARQ(), "{}"); } catch {} } throw new Error(`login do Spotify recusado (${j.error || r.status}): conecte de novo em /spotify/entrar`); }
  salvar({ refresh: j.refresh_token || sessao.refresh, acesso: j.access_token, expira: Date.now() + (j.expires_in - 60) * 1000 });
  return sessao.acesso;
}

async function chamar(metodo, rota, { corpo, fetchFn = fetch } = {}) {
  const t = await acesso({ fetchFn });
  const r = await fetchFn(API + rota, { method: metodo, signal: AbortSignal.timeout(8000),
    headers: { authorization: `Bearer ${t}`, ...(corpo ? { "content-type": "application/json" } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
  if (r.status === 204) return {};
  const texto = await r.text();
  const j = texto ? (() => { try { return JSON.parse(texto); } catch { return {}; } })() : {};
  if (!r.ok) {
    const motivo = j.error?.reason || j.error?.message || `Spotify respondeu ${r.status}`;
    throw Object.assign(new Error(motivo === "NO_ACTIVE_DEVICE" ? "nenhum aparelho com o Spotify aberto" : motivo === "PREMIUM_REQUIRED" ? "precisa do Premium" : motivo), { status: r.status, motivo });
  }
  return j;
}

// ---------------------------------------------------------------- aparelhos e escolha
export async function dispositivos(o = {}) {
  const j = await chamar("GET", "/me/player/devices", o);
  return (j.devices ?? []).map(d => ({ id: d.id, nome: d.name, tipo: d.type, ativo: d.is_active, volume: d.volume_percent, restrito: d.is_restricted }));
}
/** "pc" -> o computador; "celular" -> o smartphone; ou pelo nome. Sem pedido: o ativo; senão, o único. */
export function escolherDispositivo(lista, onde) {
  const o = norm(onde);
  const uteis = lista.filter(d => !d.restrito);
  if (/\b(pc|computador|desktop|notebook|windows)\b/.test(o)) return uteis.find(d => d.tipo === "Computer") ?? null;
  if (/\b(celular|telefone|smartphone|a15|galaxy)\b/.test(o)) return uteis.find(d => d.tipo === "Smartphone") ?? null;
  if (o) return uteis.find(d => norm(d.nome).includes(o) || o.includes(norm(d.nome))) ?? null;
  return uteis.find(d => d.ativo) ?? (uteis.length === 1 ? uteis[0] : null);
}

/** Melhor resultado da busca (máx. 10 por tipo no modo de desenvolvimento). */
export function escolherResultado(j, tipo, busca) {
  const q = norm(busca);
  const pega = (lista, nomeDe) => (lista ?? []).filter(Boolean).find(x => norm(nomeDe(x)) === q) ?? (lista ?? []).filter(Boolean)[0];
  const faixa = pega(j.tracks?.items, x => x.name), artista = pega(j.artists?.items, x => x.name),
    album = pega(j.albums?.items, x => x.name), lista = pega(j.playlists?.items, x => x.name);
  const de = { musica: faixa, artista, album, playlist: lista }[tipo];
  const r = de ?? (artista && norm(artista.name) === q ? artista : null) ?? faixa ?? lista ?? album ?? artista;
  if (!r) return null;
  const nome = r.type === "track" ? `${r.name}, de ${r.artists?.map(a => a.name).join(", ")}` : r.name;
  return { tipo: r.type, uri: r.uri, nome };
}

// ---------------------------------------------------------------- playlists: as dele primeiro
const parecido = (a, b) => {
  // 0..1: palavras em comum + letras em comum (aguenta "treino" x "Treinos 2026", "mix diario 1" x "Daily Mix 1")
  const pa = norm(a).split(" ").filter(Boolean), pb = norm(b).split(" ").filter(Boolean);
  if (!pa.length || !pb.length) return 0;
  const comuns = pa.filter(w => pb.some(x => x === w || (w.length > 3 && (x.startsWith(w) || w.startsWith(x))))).length;
  const pal = comuns / Math.max(pa.length, 1);
  const bi = s => { const t = norm(s).replace(/ /g, ""); return new Set([...t].map((_, i) => t.slice(i, i + 2)).filter(x => x.length === 2)); };
  const A = bi(a), B = bi(b); const inter = [...A].filter(x => B.has(x)).length;
  return Math.max(pal, (2 * inter) / ((A.size + B.size) || 1));
};
const DIARIA = /\b(daily mix|mix diario|mix do dia|discover weekly|descobertas da semana|radar de novidades|release radar|on repeat|repeat rewind|mix)\b/;
/**
 * Ordem pedida pelo Maurício: 1) playlists salvas dele (favoritas) com o nome igual ou contido;
 * 2) algo parecido nas playlists diárias dele (Daily Mix, Descobertas da Semana...) ou nas salvas;
 * 3) nada parecido: uma playlist pública do Spotify (devolve null aqui e a busca geral escolhe).
 */
export function acharPlaylist(minhas, busca) {
  const lista = (minhas ?? []).filter(p => p?.name && p?.uri);
  const b = norm(busca);
  if (!b || !lista.length) return null;
  const exata = lista.find(p => norm(p.name) === b) ?? lista.find(p => b.length > 3 && (norm(p.name).includes(b) || b.includes(norm(p.name))));
  if (exata) return { tipo: "playlist", uri: exata.uri, nome: `sua playlist ${exata.name}` };
  const notas = lista.map(p => ({ p, nota: parecido(b, p.name) + (DIARIA.test(norm(p.name)) && DIARIA.test(b) ? 0.2 : 0) })).sort((x, y) => y.nota - x.nota);
  if (notas[0]?.nota >= 0.6) return { tipo: "playlist", uri: notas[0].p.uri, nome: `${DIARIA.test(norm(notas[0].p.name)) ? "sua playlist diária" : "sua playlist"} ${notas[0].p.name}` };
  return null;
}

// ---------------------------------------------------------------- ações (a ferramenta "spotify" do Gemini usa estas)
// Por enquanto a música toca SÓ no PC (pedido do Maurício em 26/11): o "onde" é ignorado.
export const SO_NO_PC = true;
export async function tocar({ onde, busca, tipo = "qualquer", fetchFn } = {}) {
  const o = { fetchFn };
  const lista = await dispositivos(o);
  const alvo = escolherDispositivo(lista, SO_NO_PC ? "pc" : onde);
  if (!alvo) return { erro: "o Spotify não está aberto no PC: abra o aplicativo do Spotify no computador e peça de novo" };
  let corpo = undefined, nome = "o que estava tocando";
  if (busca && String(busca).trim()) {
    const b = String(busca).trim().slice(0, 100);
    // playlists dele primeiro (pelo nome), depois a busca geral do Spotify
    const minhas = [];
    for (let pag = 0; pag < 4; pag++) {   // até 200 playlists salvas
      const j = await chamar("GET", `/me/playlists?limit=50&offset=${pag * 50}`, o);
      minhas.push(...(j.items ?? []).filter(Boolean));
      if (!j.next) break;
    }
    let achado = (tipo === "playlist" || tipo === "qualquer") ? acharPlaylist(minhas, b) : null;
    if (!achado) {
      const tipos = { musica: "track", artista: "artist", album: "album", playlist: "playlist" }[tipo] ?? "track,artist,playlist,album";
      achado = escolherResultado(await chamar("GET", `/search?${new URLSearchParams({ q: b, type: tipos, limit: "5", market: "BR" })}`, o), tipo, b);
    }
    if (!achado) return { erro: `não achei "${b}" no Spotify` };
    corpo = achado.tipo === "track" ? { uris: [achado.uri] } : { context_uri: achado.uri };
    nome = achado.nome;
  }
  await chamar("PUT", `/me/player/play?device_id=${encodeURIComponent(alvo.id)}`, { corpo: corpo ?? {}, fetchFn });
  registrar("spotify", { acao: "tocar", onde: alvo.tipo, o_que: nome.slice(0, 80) });
  return { ok: true, tocando: nome, onde: alvo.nome };
}
export async function controlar(acao, { volume, fetchFn } = {}) {
  const o = { fetchFn };
  if (acao === "pausar") await chamar("PUT", "/me/player/pause", o);
  else if (acao === "continuar") await chamar("PUT", "/me/player/play", o);
  else if (acao === "proxima") await chamar("POST", "/me/player/next", o);
  else if (acao === "anterior") await chamar("POST", "/me/player/previous", o);
  else if (acao === "volume") await chamar("PUT", `/me/player/volume?volume_percent=${Math.max(0, Math.min(100, Math.round(Number(volume) || 50)))}`, o);
  else return { erro: "ação desconhecida" };
  registrar("spotify", { acao });
  return { ok: true };
}
export async function oQueToca(o = {}) {
  const j = await chamar("GET", "/me/player", o);
  if (!j?.item) return { tocando: false };
  return { tocando: !!j.is_playing, musica: j.item.name, artista: j.item.artists?.map(a => a.name).join(", "), aparelho: j.device?.name };
}
export async function minhasPlaylists(o = {}) {
  return { playlists: ((await chamar("GET", "/me/playlists?limit=50", o)).items ?? []).filter(Boolean).map(p => p.name) };
}

/** Ponto único para a ferramenta do Gemini e para o chat do PC. */
export async function spotifyFerramenta(a = {}, o = {}) {
  if (!spotifyConfigurado()) return { erro: "Spotify não configurado (falta SPOTIFY_CLIENT_ID no .env)" };
  try {
    switch (a.acao) {
      case "tocar": return await tocar({ onde: a.onde, busca: a.busca, tipo: a.tipo, ...o });
      case "dispositivos": return { dispositivos: (await dispositivos(o)).map(d => ({ nome: d.nome, tipo: d.tipo, ativo: d.ativo })) };
      case "o_que_toca": return await oQueToca(o);
      case "minhas_playlists": return await minhasPlaylists(o);
      default: return await controlar(a.acao, { volume: a.volume, ...o });
    }
  } catch (e) {
    registrar("spotify_erro", { acao: String(a.acao).slice(0, 20), erro: String(e.message).slice(0, 120) });
    return { erro: e.message };
  }
}
export const _zerarSpotify = () => { sessao = null; pendentes.clear(); };
