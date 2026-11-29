// RESPOSTAS LOCAIS SEM IA (custo zero, resposta instantânea)
//  - horaEm(texto): "que horas são na Tailândia?" -> fuso pelo relógio do próprio PC (Intl), sem internet
//  - calcular(texto): "quanto é 12 vezes 8?" -> conta feita aqui, com um analisador próprio (nada de eval)
// Antes, perguntas assim iam para o Claude e levavam de 18 a 36 segundos.

const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// [como falar, fuso IANA, apelidos (já sem acento)]
const LUGARES = [
  ["em Brasília", "America/Sao_Paulo", ["brasil", "brasilia", "sao paulo", "rio de janeiro", "porto alegre", "livramento", "santana do livramento", "sant'ana do livramento"]],
  ["em Manaus", "America/Manaus", ["manaus", "amazonas"]],
  ["no Acre", "America/Rio_Branco", ["acre", "rio branco"]],
  ["em Fernando de Noronha", "America/Noronha", ["fernando de noronha", "noronha"]],
  ["no Uruguai", "America/Montevideo", ["uruguai", "montevideu", "rivera"]],
  ["na Argentina", "America/Argentina/Buenos_Aires", ["argentina", "buenos aires"]],
  ["no Chile", "America/Santiago", ["chile", "santiago"]],
  ["no Paraguai", "America/Asuncion", ["paraguai", "assuncao"]],
  ["na Bolívia", "America/La_Paz", ["bolivia", "la paz"]],
  ["no Peru", "America/Lima", ["peru", "lima"]],
  ["na Colômbia", "America/Bogota", ["colombia", "bogota"]],
  ["na Venezuela", "America/Caracas", ["venezuela", "caracas"]],
  ["no México", "America/Mexico_City", ["mexico", "cidade do mexico"]],
  ["em Cuba", "America/Havana", ["cuba", "havana"]],
  ["em Nova York", "America/New_York", ["nova york", "nova iorque", "new york", "estados unidos", "eua", "miami", "washington", "boston"]],
  ["em Chicago", "America/Chicago", ["chicago", "texas", "dallas", "houston"]],
  ["em Los Angeles", "America/Los_Angeles", ["los angeles", "california", "san francisco", "seattle", "las vegas"]],
  ["no Canadá", "America/Toronto", ["canada", "toronto", "montreal"]],
  ["em Vancouver", "America/Vancouver", ["vancouver"]],
  ["em Portugal", "Europe/Lisbon", ["portugal", "lisboa", "porto"]],
  ["em Londres", "Europe/London", ["londres", "inglaterra", "reino unido", "escocia"]],
  ["na Irlanda", "Europe/Dublin", ["irlanda", "dublin"]],
  ["na Espanha", "Europe/Madrid", ["espanha", "madri", "madrid", "barcelona"]],
  ["na França", "Europe/Paris", ["franca", "paris"]],
  ["na Itália", "Europe/Rome", ["italia", "roma", "milao", "napoles"]],
  ["na Alemanha", "Europe/Berlin", ["alemanha", "berlim", "munique"]],
  ["na Holanda", "Europe/Amsterdam", ["holanda", "amsterda", "amsterdam"]],
  ["na Suíça", "Europe/Zurich", ["suica", "zurique", "genebra"]],
  ["na Polônia", "Europe/Warsaw", ["polonia", "varsovia"]],
  ["na Suécia", "Europe/Stockholm", ["suecia", "estocolmo"]],
  ["na Noruega", "Europe/Oslo", ["noruega", "oslo"]],
  ["na Grécia", "Europe/Athens", ["grecia", "atenas"]],
  ["na Ucrânia", "Europe/Kyiv", ["ucrania", "kiev"]],
  ["na Turquia", "Europe/Istanbul", ["turquia", "istambul"]],
  ["na Rússia (Moscou)", "Europe/Moscow", ["russia", "moscou"]],
  ["em Israel", "Asia/Jerusalem", ["israel", "jerusalem", "tel aviv"]],
  ["no Egito", "Africa/Cairo", ["egito", "cairo"]],
  ["na África do Sul", "Africa/Johannesburg", ["africa do sul", "joanesburgo", "cidade do cabo"]],
  ["em Angola", "Africa/Luanda", ["angola", "luanda"]],
  ["em Moçambique", "Africa/Maputo", ["mocambique", "maputo"]],
  ["na Arábia Saudita", "Asia/Riyadh", ["arabia saudita", "riad"]],
  ["em Dubai", "Asia/Dubai", ["dubai", "emirados", "emirados arabes"]],
  ["na Índia", "Asia/Kolkata", ["india", "nova deli", "mumbai"]],
  ["na Tailândia", "Asia/Bangkok", ["tailandia", "bangkok", "banguecoque"]],
  ["no Vietnã", "Asia/Ho_Chi_Minh", ["vietna", "vietname"]],
  ["na Indonésia (Jacarta)", "Asia/Jakarta", ["indonesia", "jacarta"]],
  ["em Singapura", "Asia/Singapore", ["singapura"]],
  ["nas Filipinas", "Asia/Manila", ["filipinas", "manila"]],
  ["na China", "Asia/Shanghai", ["china", "pequim", "xangai"]],
  ["em Hong Kong", "Asia/Hong_Kong", ["hong kong"]],
  ["na Coreia do Sul", "Asia/Seoul", ["coreia do sul", "coreia", "seul"]],
  ["no Japão", "Asia/Tokyo", ["japao", "toquio", "osaka"]],
  ["na Austrália (Sydney)", "Australia/Sydney", ["australia", "sydney", "melbourne"]],
  ["na Nova Zelândia", "Pacific/Auckland", ["nova zelandia", "auckland"]],
];
// apelidos mais longos primeiro ("coreia do sul" antes de "coreia")
const APELIDOS = LUGARES.flatMap(([nome, tz, al]) => al.map(a => ({ a, nome, tz }))).sort((x, y) => y.a.length - x.a.length);
const esc = s => s.replace(/[.*+?^${}()|[\]\\']/g, "\\$&");

const PERGUNTA_HORA = /\b(que horas|horas sao|que hora|horario|fuso)\b/;

// devolve { nome, tz } | { desconhecido: true } (fala de hora em algum lugar que não conheço) | null
// Todos os lugares citados, na ordem em que aparecem ("na França e em Londres" -> França, Londres)
export function lugaresDaHora(texto) {
  const t = norm(texto).replace(/[?!.,]/g, " ");
  const ocupado = [], achados = [];
  for (const { a, nome, tz } of APELIDOS) {   // mais longos primeiro: "coreia do sul" ganha de "coreia"
    for (const m of t.matchAll(new RegExp(`\\b(na|no|em|de|da|do|nos|nas|pra|para)\\s+(${esc(a)})\\b`, "g"))) {
      const ini = m.index + m[0].length - m[2].length, fim = m.index + m[0].length;
      if (ocupado.some(([i, f]) => ini < f && fim > i)) continue;
      ocupado.push([ini, fim]);
      if (!achados.some(x => x.nome === nome)) achados.push({ nome, tz, pos: ini });
    }
  }
  return achados.sort((x, y) => x.pos - y.pos).slice(0, 4).map(({ nome, tz }) => ({ nome, tz }));
}

export function lugarDaHora(texto) {
  const t = norm(texto).replace(/[?!.,]/g, " ");
  if (!PERGUNTA_HORA.test(t)) return null;
  const achados = lugaresDaHora(t);
  if (achados.length) return achados[0];
  // "que horas são em Xyz" com lugar que não está na tabela -> deixa a IA responder
  if (/\b(que horas|horas sao|horario|fuso)\b.*\b(na|no|em|nos|nas)\s+(?!(casa|ponto|momento|geral|media|minha|sua|seu|meu|nossa|tempo|hora|horas|real|serie|primeiro|segundo|terceiro|mesmo|outro|outra|quarto|sala|aula|escola|faculdade|trabalho)\b)[a-z]{3,}/.test(t)) return { desconhecido: true };
  return null;
}

function minutosDoFuso(tz, quando) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(quando)
    .find(x => x.type === "timeZoneName")?.value ?? "GMT";
  const m = p.match(/GMT([+-])(\d{2}):(\d{2})/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

export function respostaHoraEm({ nome, tz }, agora = new Date()) {
  const hora = agora.toLocaleTimeString("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const diaLa = agora.toLocaleDateString("pt-BR", { timeZone: tz });
  const diaAqui = agora.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const dif = (minutosDoFuso(tz, agora) - minutosDoFuso("America/Sao_Paulo", agora)) / 60;
  if (tz === "America/Sao_Paulo") return `${nome[0].toUpperCase()}${nome.slice(1)} são ${hora}.`;
  const n = Math.abs(dif);
  const qt = Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR");
  const relacao = dif === 0 ? "mesmo horário de Brasília"
    : `${qt} ${n === 1 ? "hora" : "horas"} ${dif > 0 ? "à frente" : "atrás"} de Brasília`;
  const dia = diaLa === diaAqui ? "" : dif > 0 ? ", já é amanhã por lá" : ", ainda é ontem por lá";
  return `${nome[0].toUpperCase()}${nome.slice(1)} são ${hora} (${relacao}${dia}).`;
}

// ---------------- CONTAS ----------------
const INICIO_CONTA = /^(quanto (e|eh|da|dao|sao|fica)|calcul[ae]r?|faz a conta( de)?|qual (e |eh )?o resultado de|resultado de)\s+/;

// Números por extenso: "vinte e cinco" -> 25, "dois mil e trezentos" -> 2300
const UNIDADES = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500,
  seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
function porExtenso(t) {
  const p = t.split(/\s+/), saida = [];
  for (let i = 0; i < p.length; i++) {
    if (!(p[i] in UNIDADES) && p[i] !== "mil") { saida.push(p[i]); continue; }
    let total = 0, atual = 0;
    for (; i < p.length; i++) {
      const w = p[i];
      if (w in UNIDADES) atual += UNIDADES[w];
      else if (w === "mil") { total += (atual || 1) * 1000; atual = 0; }
      else if (w === "e" && (p[i + 1] in UNIDADES || p[i + 1] === "mil")) continue;
      else break;
    }
    i--; saida.push(String(total + atual));
  }
  return saida.join(" ");
}

// "quanto é 2 mais 2" -> { expressao: "2 + 2", valor: 4 } | null (não é conta pura)
export function calcular(texto) {
  let t = norm(texto).replace(/^(jarvis|mega ?brain)[,\s]+/, "").replace(/[?!]+$/, "").trim();
  if (!INICIO_CONTA.test(t)) return null;
  t = porExtenso(t.replace(INICIO_CONTA, "").replace(/\b(elevado (a|ao) )?(ao )?quadrado\b/g, " ^ 2").replace(/\b(elevado (a|ao) )?(ao )?cubo\b/g, " ^ 3"))
    .replace(/(\d)\.(?=\d{3}\b)/g, "$1")                 // 1.000 -> 1000
    .replace(/(\d),(\d)/g, "$1.$2")                       // 2,5 -> 2.5
    .replace(/raiz quadrada de|raiz de/g, " r ")
    .replace(/(\d+(?:\.\d+)?)\s*(%|por ?cento)\s*de\s*/g, "$1 p ")
    .replace(/elevado (a|ao|na)( potencia)?|\bna potencia\b/g, " ^ ")
    .replace(/\bao quadrado\b/g, " ^ 2").replace(/\bao cubo\b/g, " ^ 3")
    .replace(/multiplicado por|\bvezes\b|\bx\b|×/g, " * ")
    .replace(/dividido por|\bsobre\b|÷|:/g, " / ")
    .replace(/\bmais\b/g, " + ").replace(/\bmenos\b/g, " - ");
  if (!/^[\d.\s+\-*/^()rp]+$/.test(t) || !/\d/.test(t)) return null;
  const tokens = t.match(/\d+(?:\.\d+)?|[+\-*/^()rp]/g);
  let i = 0;
  const ver = () => tokens[i], tirar = () => tokens[i++];
  const expr = () => { let v = termo(); while (ver() === "+" || ver() === "-") v = tirar() === "+" ? v + termo() : v - termo(); return v; };
  const termo = () => {
    let v = potencia();
    while (["*", "/", "p"].includes(ver())) {
      const op = tirar(), d = potencia();
      if (op === "/" && d === 0) throw new Error("zero");
      v = op === "*" ? v * d : op === "/" ? v / d : (v / 100) * d;
    }
    return v;
  };
  const potencia = () => { const b = unario(); return ver() === "^" ? (tirar(), b ** potencia()) : b; };
  const unario = () => ver() === "-" ? (tirar(), -unario()) : ver() === "r" ? (tirar(), Math.sqrt(unario())) : primario();
  const primario = () => {
    const tk = tirar();
    if (tk === "(") { const v = expr(); if (tirar() !== ")") throw new Error("parêntese"); return v; }
    if (tk === undefined || isNaN(Number(tk))) throw new Error("token");
    return Number(tk);
  };
  try {
    const valor = expr();
    if (i !== tokens.length || !Number.isFinite(valor)) return null;
    return { expressao: tokens.join(" "), valor };
  } catch (e) {
    return e.message === "zero" ? { erro: "zero" } : null;
  }
}

export function respostaConta(r) {
  if (r.erro === "zero") return "Não dá para dividir por zero.";
  const v = r.valor;
  // número enorme: em voz, 300 dígitos não servem para nada
  if (Math.abs(v) >= 1e15) {
    const [m, e] = v.toExponential(2).split("e");
    return `Dá cerca de ${Number(m).toLocaleString("pt-BR")} vezes 10 elevado a ${Number(e)}.`;
  }
  return `Dá ${v.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}.`;
}
