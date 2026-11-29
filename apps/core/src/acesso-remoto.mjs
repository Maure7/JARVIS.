// ACESSO REMOTO (iPhone pelo Tailscale): o painel completo fora deste PC, com duas travas.
//  1) Só aparelhos da SUA rede Tailscale chegam aqui (IP 100.64.0.0/10 ou nome *.ts.net).
//  2) Mesmo assim, precisa entrar com a senha do Protocolo Zero uma vez: vira um cookie de sessão
//     (HttpOnly, SameSite=Strict, 30 dias). No disco fica só o hash da sessão, nunca o valor.
// Tentativas erradas: 5 por aparelho a cada 15 min, depois bloqueia (e vai para o log).
import { randomBytes, createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hostname } from "node:os";
import { DADOS } from "./paths.mjs";
import { conferir, senhasDeVoz } from "./senha.mjs";

const ARQ = join(DADOS, "sessoes-remotas.json");
const DIAS = 30;
export const COOKIE = "jarvis_s";
const sha = s => createHash("sha256").update(s).digest("hex");

const semPrefixo = ip => String(ip ?? "").replace(/^::ffff:/, "");
/** IP da rede Tailscale (CGNAT 100.64.0.0/10 ou IPv6 fd7a:115c:a1e0::/48). */
export function ehTailscale(ip) {
  const v = semPrefixo(ip);
  const m = v.match(/^100\.(\d+)\.\d+\.\d+$/);
  if (m) return Number(m[1]) >= 64 && Number(m[1]) <= 127;
  return /^fd7a:115c:a1e0:/i.test(v);
}
const HOST_LOOP = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
const HOST_TS = /^(100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net)(:\d+)?$/i;
/** Host aceito para quem vem da rede Tailscale (bloqueia DNS rebinding com outros nomes). */
// também o nome curto do PC pelo MagicDNS (ex.: http://desktop-1ec24ca): nome de um rótulo só, nenhum site público tem
const NOME_PC = hostname().toLowerCase().replace(/[^a-z0-9-]/g, "");
export const hostTailscale = host => {
  const h = String(host ?? "").toLowerCase();
  return HOST_TS.test(h) || (!!NOME_PC && new RegExp(`^${NOME_PC}(:\\d+)?$`).test(h));
};
// repassado por um proxy (tailscale serve)? então não é "este PC", mesmo vindo de 127.0.0.1
const REPASSE = ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "tailscale-user-login", "tailscale-user-name", "forwarded"];
export const repassado = req => REPASSE.some(h => req.headers[h] !== undefined);
/** Host que o navegador usou (atrás do proxy, o X-Forwarded-Host). */
export const hostVisto = req => String((repassado(req) && req.headers["x-forwarded-host"]) || req.headers.host || "").split(",")[0].trim();
export const hostLocal = host => HOST_LOOP.test(String(host ?? ""));

/**
 * O pedido veio de fora deste PC pela rede Tailscale?
 *  - direto: IP 100.x conectado na porta do Jarvis
 *  - pelo "tailscale serve": chega como 127.0.0.1, mas com Host *.ts.net / 100.x
 */
export function viaTailscale(req) {
  const ip = req.socket?.remoteAddress;
  if (ehTailscale(ip)) return hostTailscale(req.headers.host);
  const loop = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip);
  return loop && (hostTailscale(req.headers.host) || repassado(req));
}

let sessoes = null; // { hash: expiraEm }
function carregar() {
  if (sessoes) return sessoes;
  try { sessoes = existsSync(ARQ) ? JSON.parse(readFileSync(ARQ, "utf8")) : {}; } catch { sessoes = {}; }
  return sessoes;
}
function gravar() {
  const agora = Date.now();
  for (const [h, exp] of Object.entries(sessoes)) if (exp < agora) delete sessoes[h];
  try { writeFileSync(ARQ, JSON.stringify(sessoes), { mode: 0o600 }); } catch {}
}
function lerCookie(req) {
  const c = String(req.headers.cookie ?? "");
  const m = c.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,100})`));
  return m?.[1] ?? null;
}
export function sessaoValida(req) {
  const t = lerCookie(req);
  if (!t) return false;
  const exp = carregar()[sha(t)];
  return typeof exp === "number" && exp > Date.now();
}

const tentativas = new Map(); // ip -> [instantes de erro]
const JANELA = 15 * 60_000, MAX = 5;
function bloqueado(ip, agora) {
  const l = (tentativas.get(ip) ?? []).filter(t => agora - t < JANELA);
  tentativas.set(ip, l);
  return l.length >= MAX;
}

/** Confere a senha e devolve { ok, cookie } ou { ok:false, motivo }. */
export function entrar(senha, ip, { hashes = senhasDeVoz(), agora = Date.now() } = {}) {
  ip = semPrefixo(ip);
  if (!hashes) return { ok: false, motivo: "sem_senha", status: 503 };
  if (bloqueado(ip, agora)) return { ok: false, motivo: "bloqueado", status: 429 };
  if (typeof senha !== "string" || senha.length > 100 || !conferir(senha.trim(), hashes)) {
    tentativas.get(ip).push(agora);
    return { ok: false, motivo: "senha", status: 401 };
  }
  tentativas.delete(ip);
  const token = randomBytes(32).toString("base64url");
  carregar()[sha(token)] = agora + DIAS * 864e5;
  gravar();
  return { ok: true, cookie: `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${DIAS * 86400}` };
}
export function sair(req) {
  const t = lerCookie(req);
  if (t && carregar()[sha(t)]) { delete sessoes[sha(t)]; gravar(); }
  return `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
}
/** Origin do próprio painel aberto pelo endereço Tailscale (ex.: http://100.101.1.2:7777). */
export function origemDoProprioHost(req) {
  const o = req.headers.origin;
  if (!o) return false;
  try { const u = new URL(o); return u.host.toLowerCase() === hostVisto(req).toLowerCase() && hostTailscale(u.host) && /^https?:$/.test(u.protocol); } catch { return false; }
}
export const _zerar = () => { sessoes = {}; tentativas.clear(); };
