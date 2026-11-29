import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { LOCK } from "./paths.mjs";

export const zeroAtivo = () => existsSync(LOCK) && readFileSync(LOCK, "utf8").startsWith("ATIVO");
export const ativarZero = () => writeFileSync(LOCK, `ATIVO ${new Date().toISOString()}`);
export const liberarZero = () => writeFileSync(LOCK, `LIBERADO ${new Date().toISOString()}`);
