import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SPOTIFY_CLIENT_ID = "teste123";
const sp = await import("../src/spotify.mjs");
const { writeFileSync } = await import("node:fs");
const { join } = await import("node:path");
const { DADOS } = await import("../src/paths.mjs");

const APARELHOS = [{ id: "pc1", name: "DESKTOP-MAURE", type: "Computer", is_active: false }, { id: "cel1", name: "Galaxy A15", type: "Smartphone", is_active: true }];

test("login PKCE: link com desafio S256, sem segredo, voltando para o PC", () => {
  const u = new URL(sp.linkDeEntrada());
  assert.equal(u.host, "accounts.spotify.com");
  assert.equal(u.searchParams.get("code_challenge_method"), "S256");
  assert.equal(u.searchParams.get("redirect_uri"), "http://127.0.0.1:7777/spotify/callback");
  assert.ok(!u.searchParams.has("client_secret"));
  assert.match(u.searchParams.get("scope"), /user-modify-playback-state/);
});

test("escolhe o aparelho: pc, celular, pelo nome ou o ativo", () => {
  const l = APARELHOS.map(d => ({ id: d.id, nome: d.name, tipo: d.type, ativo: d.is_active }));
  assert.equal(sp.escolherDispositivo(l, "no pc").id, "pc1");
  assert.equal(sp.escolherDispositivo(l, "celular").id, "cel1");
  assert.equal(sp.escolherDispositivo(l, "galaxy").id, "cel1");
  assert.equal(sp.escolherDispositivo(l, "").id, "cel1");       // sem dizer: o que já está tocando
  assert.equal(sp.escolherDispositivo(l.map(d => ({ ...d, ativo: false })), ""), null); // ninguém ativo: pergunta
});

test("resultado da busca: o tipo pedido; artista com o nome exato ganha da música", () => {
  const j = { tracks: { items: [{ type: "track", name: "Dias de Luta", uri: "spotify:track:1", artists: [{ name: "Ira!" }] }] },
    artists: { items: [{ type: "artist", name: "Ira!", uri: "spotify:artist:9" }] }, playlists: { items: [null, { type: "playlist", name: "Rock BR", uri: "spotify:playlist:3" }] } };
  assert.equal(sp.escolherResultado(j, "artista", "ira").uri, "spotify:artist:9");
  assert.equal(sp.escolherResultado(j, "qualquer", "Ira!").uri, "spotify:artist:9");
  assert.equal(sp.escolherResultado(j, "qualquer", "dias de luta").nome, "Dias de Luta, de Ira!");
  assert.equal(sp.escolherResultado(j, "playlist", "rock").uri, "spotify:playlist:3");
});

test("tocar: pergunta onde quando não dá para saber; toca a playlist dele no PC", async () => {
  sp._zerarSpotify();
  writeFileSync(join(DADOS, "spotify.json"), JSON.stringify({ refresh: "r1" }));
  const chamadas = [];
  const fetchFn = async (url, o = {}) => {
    chamadas.push(`${o.method ?? "GET"} ${url}`);
    const resp = (st, corpo) => ({ ok: st < 300, status: st, json: async () => corpo, text: async () => (corpo ? JSON.stringify(corpo) : "") });
    if (url.includes("/api/token")) return resp(200, { access_token: "a1", expires_in: 3600 });
    if (url.endsWith("/me/player/devices")) return resp(200, { devices: APARELHOS.map(d => ({ ...d, is_active: false })) });
    if (url.includes("/me/playlists")) return resp(200, { items: [{ name: "Treino pesado", uri: "spotify:playlist:77" }] });
    if (url.includes("/me/player/play")) return resp(204, null);
    return resp(404, { error: { message: "?" } });
  };
  const r = await sp.tocar({ onde: "celular", busca: "treino", fetchFn });   // pediu celular: toca no PC mesmo (só PC por enquanto)
  assert.equal(r.ok, true); assert.match(r.tocando, /Treino pesado/);
  const play = chamadas.find(c => c.startsWith("PUT") && c.includes("/me/player/play"));
  assert.match(play, /device_id=pc1/);
  assert.equal(chamadas.filter(c => c.includes("/api/token")).length, 1); // o token é reaproveitado
});

test("playlist: salvas primeiro, depois parecidas (inclui as diárias); nada parecido = busca pública", () => {
  const minhas = [{ name: "Treino pesado", uri: "u:1" }, { name: "Daily Mix 2", uri: "u:2" }, { name: "Rock Nacional", uri: "u:3" }, { name: "Estudar lofi", uri: "u:4" }];
  assert.equal(sp.acharPlaylist(minhas, "rock nacional").uri, "u:3");
  assert.equal(sp.acharPlaylist(minhas, "treino").uri, "u:1");
  assert.equal(sp.acharPlaylist(minhas, "mix diário 2").uri, "u:2");
  assert.equal(sp.acharPlaylist(minhas, "lofi pra estudar").uri, "u:4");
  assert.equal(sp.acharPlaylist(minhas, "sertanejo universitário"), null);
});
test("sem o Spotify aberto no PC, avisa (não toca no celular)", async () => {
  sp._zerarSpotify(); writeFileSync(join(DADOS, "spotify.json"), JSON.stringify({ refresh: "r1" }));
  const fetchFn = async url => url.includes("/api/token") ? { ok: true, json: async () => ({ access_token: "a", expires_in: 3600 }) }
    : { ok: true, status: 200, text: async () => JSON.stringify({ devices: [{ id: "cel1", name: "Galaxy A15", type: "Smartphone", is_active: true }] }) };
  assert.match((await sp.tocar({ busca: "x", fetchFn })).erro, /não está aberto no PC/);
});
test("ferramenta sem login avisa como conectar", async () => {
  sp._zerarSpotify(); writeFileSync(join(DADOS, "spotify.json"), "{}");
  const r = await sp.spotifyFerramenta({ acao: "pausar" });
  assert.match(r.erro, /spotify\/entrar/);
});
