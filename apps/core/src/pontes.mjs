// "Pontes": aparelhos da rede (o A15) conectados ao cérebro, que executam ordens da casa (LED).
const conectadas = new Map(); // id -> { ip, desde }
export const registrarPonte = (id, ip) => conectadas.set(id, { ip, desde: Date.now() });
export const removerPonte = id => conectadas.delete(id);
export const pontesConectadas = () => conectadas.size;
export const listarPontes = () => [...conectadas.values()];
// Eventos que a ponte recebe (o celular não precisa ver suas conversas)
export const TIPOS_PARA_PONTE = new Set(["led", "persona"]);
