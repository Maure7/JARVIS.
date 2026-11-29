// A senha de voz nunca fica em texto: só o hash (scrypt + sal) no .env.
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";

const normalizar = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function gerarHash(senha) {
  const sal = randomBytes(16);
  return `${sal.toString("hex")}:${scryptSync(normalizar(senha), sal, 32).toString("hex")}`;
}
/** Senha principal + alternativa (as duas valem). */
export const senhasDeVoz = () => [process.env.JARVIS_VOICE_PASSWORD_HASH, process.env.JARVIS_VOICE_PASSWORD_HASH_ALT].filter(Boolean).join(",");

export function conferir(senhaFalada, hashSalvo) {
  if (!hashSalvo || !senhaFalada) return false;
  if (hashSalvo.includes(",")) return hashSalvo.split(",").some(h => conferir(senhaFalada, h.trim()));
  const [salHex, hashHex] = hashSalvo.split(":");
  const tentativa = scryptSync(normalizar(senhaFalada), Buffer.from(salHex, "hex"), 32);
  const certo = Buffer.from(hashHex, "hex");
  return certo.length === tentativa.length && timingSafeEqual(certo, tentativa);
}
// A senha pode vir dentro da frase: "<sua senha>, pode apagar"
export function frasePossuiSenha(frase, hashSalvo) {
  return normalizar(frase).split(/[^a-z0-9]+/).some(p => p && conferir(p, hashSalvo));
}

// Nunca grava a senha no log: troca a palavra da senha por "••••" antes de registrar.
// Só confere frases do contexto em que a senha é usada (cada conferência custa ~50 ms de scrypt).
const CONTEXTO_SENHA = /protocolo zero|liber|desbloque|destrav|confirm|autoriz|senha/;
export function ocultarSenha(frase, hashSalvo) {
  if (!hashSalvo || !frase) return frase; // sempre: a senha nunca vai para o log, em nenhum contexto
  return frase.replace(/[\p{L}\p{N}]+/gu, p => conferir(p, hashSalvo) ? "••••" : p);
}
