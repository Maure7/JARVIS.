import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SPOTIFY_CLIENT_ID = "teste123";
const { spotifyNaFala, oQueTocar, _zerarFala } = await import("../src/spotify-fala.mjs");
const persona = { nome: "Jarvis" };
const falso = () => { const pedidos = []; return { pedidos, ferramenta: async a => (pedidos.push(a), a.acao === "tocar" ? { ok: true, tocando: a.busca ? `"${a.busca}"` : "o que estava tocando", onde: a.onde } : { ok: true }) }; };

test("extrai o que tocar", () => {
  assert.equal(oQueTocar("coloca a playlist treino no pc"), "treino");
  assert.equal(oQueTocar("toca Ira no celular"), "ira");
  assert.equal(oQueTocar("toca música no spotify"), "");
});
test("'toca música' pergunta só o quê (toca sempre no PC); a resposta seguinte toca", async () => {
  _zerarFala(); const f = falso();
  const p = await spotifyNaFala("Jarvis, toca uma música no Spotify", persona, f);
  assert.equal(p.texto, "Alguma música ou playlist específica, ou continuo o que estava tocando?"); assert.equal(p.continuar, true);
  const r = await spotifyNaFala("no pc, a playlist treino", persona, f);
  assert.deepEqual(f.pedidos.at(-1), { acao: "tocar", onde: "pc", busca: "treino", tipo: "playlist" });
  assert.match(r.texto, /Tocando "treino" no PC, senhor\./);
});
test("pedido completo toca direto; 'tanto faz' continua o que estava tocando", async () => {
  _zerarFala(); const f = falso();
  await spotifyNaFala("toca a banda Ira no celular", persona, f);
  assert.deepEqual(f.pedidos.at(-1), { acao: "tocar", onde: "pc", busca: "ira", tipo: "artista" }); // celular desligado por enquanto
  const q = await spotifyNaFala("coloca música no pc", persona, f);
  assert.match(q.texto, /Alguma música ou playlist/);
  await spotifyNaFala("tanto faz", persona, f);
  assert.equal(f.pedidos.at(-1).busca, undefined);
});
test("controles e o que não é música", async () => {
  _zerarFala(); const f = falso();
  assert.equal((await spotifyNaFala("pausa a música", persona, f)).texto, "Música pausada.");
  assert.equal((await spotifyNaFala("próxima música", persona, f)).texto, "Próxima.");
  await spotifyNaFala("volume da música em 30", persona, f);
  assert.deepEqual(f.pedidos.at(-1), { acao: "volume", volume: 30 });
  assert.equal(await spotifyNaFala("que horas são", persona, f), null);
  assert.equal(await spotifyNaFala("liga a luz azul", persona, f), null);
  assert.equal(await spotifyNaFala("para de falar", persona, f), null);
});
