// ROTEADOR: decide quem atende cada pedido, para poupar o limite do Pro.
//   local  -> resolvido aqui, sem IA (custo zero)
//   haiku  -> perguntas e tarefas simples (padrão)
//   sonnet -> tarefas que exigem qualidade
//   perguntar -> tarefa grande: sugere modelo/esforço e espera o "sim"

import { lugarDaHora, calcular } from "./locais.mjs";

const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const LOCAIS = [
  { intent: "protocolo_zero", re: /protocolo zero/ },
  { intent: "liberar", re: /\b(encerrar|encerra|encerre|desativar|desativa|desative|desligar|desliga|desligue|cancelar|cancela|cancele|desbloquear|desbloqueia|destravar|destrava|parar|para|sair|sai|finalizar|finaliza|terminar|termina)\b( (o|do|com o|desse|deste|esse|este))? protocolo zero|\blibera\w* (o )?(sistema|jarvis|mega brain)\b|\bme libera\b/ },
  { intent: "tema", re: /\b(tema|interface|painel|dashboard|tela|sistema|visual)\b.*\b(dourad\w*|amarel\w*|ouro|neon|vermelh\w*|cyber|ciber|azul|roxo|roxa|realeza|lilas|lima|verde|claro|escuro|light|dark)\b|\bmodo (claro|escuro)\b/ },
  { intent: "roda_cores", re: /\b(roda|circulo|paleta|seletor|espectro|espectral|escolher|escolha)\b.*\b(cor|cores|colorida|led|luz)\b|\b(roda|paleta) de cores?\b/ },
  { intent: "led_efeito", re: /\b(pulsa\w*|pulsar|respira\w*|gradiente|degrade|arco.?iris|pisca\w*|estrob\w*|efeito)\b.*\b(leds?|luz|luzes|fita)\b|\b(leds?|luz|luzes|fita)\b.*\b(pulsa\w*|respira\w*|gradiente|degrade|efeito|arco.?iris|pisca\w*|estrob\w*|modo)\b|\b(modo|efeito) (arco.?iris|festa|balada)\b/ },
  { intent: "led_cor", re: /\b(cor|colorid\w*)\b.*\b(leds?|luz|luzes|fita|quarto|para|pra|em)\b|\b(leds?|luz|luzes|fita)\b.*\b(vermelh\w*|verde|azul|amarel\w*|laranja|roxa?|roxo|rosa|branc\w*|ciano|lilas|violeta|dourad\w*|turquesa|magenta|quente|fria)\b|\b(deixa|coloca|bota|muda|poe)\b.*\b(vermelh\w*|verde|azul|amarel\w*|laranja|roxa?|rosa|branc\w*|ciano|lilas|violeta|dourad\w*|turquesa|magenta)\b/ },
  { intent: "led_brilho", re: /\b(brilho|intensidade)\b.*\d+|\b(diminu\w*|abaix\w*|aument\w*|sobe|baix\w*|clare\w*|escurec\w*)\b.*\b(leds?|luz|luzes|fita|brilho|quarto)\b|\b(leds?|luz|luzes|fita)\b.*\b(mais (fraca|forte|clara|escura)|no (maximo|minimo)|\d+ ?%)/ },
  { intent: "led_ligar", re: /\b(liga|acende|acender|ligar|acenda|ligue)\b.*\b(leds?|luz|luzes|fita|quarto|lampada)\b/ },
  { intent: "led_desligar", re: /\b(desliga|apaga|apagar|desligar|apague|desligue|desliguem|apaguem)\b.*\b(leds?|luz|luzes|fita|quarto|lampada)\b/ },
  { intent: "hora", re: /\b(que horas (sao|e|eh)\b|horas sao\b|hora (atual|certa)\b|que hora e\b|(me )?(diz|diga|fala|fale) (a|as) horas?\b)|^(jarvis |mega ?brain )?(que horas|qual (e )?o horario( agora| atual)?|horas)$/ },
  { intent: "data", re: /\b(que dia (e|eh) hoje|data de hoje)\b/ },
  { intent: "uso", re: /\b(quanto (eu )?(gastei|usei)|meu limite|uso do claude|consumo)\b/ },
  { intent: "trabalhos", re: /\b(trabalhos?|tarefas?|prazos?|entregas?)\b.*\b(pendentes?|do moodle|da faculdade|tenho|quais|pra fazer|para fazer)\b|\b(quais|meus|tenho)\b.*\b(trabalhos|tarefas|prazos)\b/ },
  { intent: "modo", re: /\b(modo) (foco|tcc|cacada|noturno|visitante|padrao)\b/ },
];

const GRANDE = /\b(projeto inteiro|todo o projeto|refator|reescrev|arquitetura|analise completa|relatorio completo|revise (meu|o) projeto|planej|crie um (sistema|app|site))\b/;
const QUALIDADE = /\b(codigo|programa|corrig|bug|erro|implement|escrev|redij|e-?mail|curriculo|carta|explique|compare|analis|sugest|melhori|revis)\b/;

// ---------- TROCA DE ASSISTENTE (Jarvis <-> Mega Brain) ----------
// Entende muitas formas: "volta pro Jarvis", "chama o mega brain", "quero falar com o Jarvis",
// "modo Jarvis", "Jarvis, assume", "troca de assistente"... O nome só no começo, como chamado
// ("Jarvis, que horas são?"), NÃO conta como troca.
const NOMES = [
  { id: "jarvis", re: /\bjarvis\b|\bjarbas\b|\bjarvi\b/g },
  { id: "megabrain", re: /\bmega ?(brain|brein|bren|brai)\b/g },
];
const VERBOS_TROCA = /\b(mud\w*|tro[cq]\w*|alter\w*|altern\w*|volt\w*|vir[aeo]\w*|ativ\w*|cham\w*|pass\w*|bot\w*|coloc\w*|quero|queria|prefiro|tra[zg]\w*|seja|ser|sej[ao]|vai de|vamos de|fala(r)? com|conversar com|assum\w*|modo|persona|personalidade|assistente|agente|entra|entre|aparece|apareca|ligue|liga|acorda|acorde)\b/;
const SO_CHAMADO = /^\s*(ei|oi|ola|e ai|fala)?\s*(jarvis|mega ?brain|megabrain)\s*[,!.?:]+\s*/;

export function detectarTrocaDePersona(texto) {
  const t = norm(texto).replace(/[^\w\s,!.?:]/g, " ").replace(/\s+/g, " ").trim();
  // menções a cada persona, com a posição (vale a ÚLTIMA mencionada)
  const mencoes = [];
  for (const { id, re } of NOMES) for (const m of t.matchAll(re)) mencoes.push({ id, pos: m.index });
  const generico = /\b(tro[cq]\w*|mud\w*|altern\w*|alter\w*)\b.*\b(persona|personalidade|assistente|agente)\b|\boutro (assistente|agente)\b/.test(t);
  const pedeNome = /\b(mud\w*|tro[cq]\w*|alter\w*)\b.*\b(seu nome|de nome|nome para|nome pra)\b|\b(se chame|te chamar de|passa a se chamar)\b/.test(t);
  if (!mencoes.length) return generico ? { alvo: "outro" } : pedeNome ? { alvo: "desconhecido" } : null;
  // tira o "chamado" do começo: "Jarvis, que horas são" -> "que horas são"
  const resto = t.replace(SO_CHAMADO, "");
  const mencoesResto = [];
  for (const { id, re } of NOMES) for (const m of resto.matchAll(re)) mencoesResto.push({ id, pos: m.index });
  // Só o nome ("Jarvis." / "Mega Brain!" / "ei jarvis"): é um chamado. O ativo responde; o outro assume.
  const semPontuacao = t.replace(/[,!.?:]/g, " ").replace(/\s+/g, " ").trim();
  if (!resto.trim() || /^[\s,!.?:]*$/.test(resto) || /^(ei |oi |ola |e ai |fala )?(jarvis|mega ?brain|megabrain|mega ?brein)$/.test(semPontuacao))
    return { alvo: mencoes[0].id, soNome: true };
  if (!mencoesResto.length) {
    // "Jarvis, assume" / "Mega Brain, apareça": o chamado + só um verbo de entrada = trocar para quem foi chamado
    const ENTRADA = /^(assum\w*|aparec\w*|apareca|entr[ae]|volt\w*|vem|venha|cheg\w*|ativ\w*|acord\w*|aqui)( ai| de volta| agora| por favor)?\s*[!.?]*$/;
    if (ENTRADA.test(resto)) return { alvo: mencoes.sort((a, b) => a.pos - b.pos)[0].id };
    return generico ? { alvo: "outro" } : null;
  }
  const alvo = mencoesResto.sort((a, b) => b.pos - a.pos)[0].id;
  // texto curto que é basicamente só o nome ("o Jarvis", "mega brain por favor") também vale
  const curto = resto.split(" ").length <= 4;
  if (VERBOS_TROCA.test(resto) || curto) return { alvo };
  return null;
}

// Pedido que dá para resolver aqui, sem IA (ou null)
function rotaLocal(texto) {
  const t = norm(texto).replace(/[?!.]+$/, "").trim();
  const lugar = lugarDaHora(texto);
  if (lugar?.tz) return { destino: "local", intent: "hora_em" };
  if (lugar?.desconhecido) return { destino: "haiku" };
  if (calcular(texto)) return { destino: "local", intent: "conta" };
  for (const { intent, re } of LOCAIS) {
    // "encerrar protocolo zero" deve vencer "protocolo zero"
    if (intent === "protocolo_zero" && LOCAIS[1].re.test(t)) continue;
    if (!re.test(t)) continue;
    // cor da LED e tema do painel só quando é uma ORDEM: "minha tela ficou azul de erro" ou
    // "a luz do painel do carro está vermelha" não mudam nada (vão para a IA)
    if ((intent === "led_cor" || intent === "led_efeito" || intent === "tema") && !ehOrdem(t)) continue;
    // pergunta sobre luz ("como ligar a luz do painel do carro?") não é ordem para a fita do quarto
    if (intent.startsWith("led_") && /^(como|por que|porque|pq|quando|quanto|onde|qual|quem|sera)\b|\b(carro|moto|caminhao|onibus|celular)\b/.test(t)) continue;
    if (intent === "trabalhos" && /\b(de casa|domestic\w*)\b/.test(t)) continue;
    return { destino: "local", intent };
  }
  return null;
}
const ORDEM = /\b(mud[aeo]r?|troc[aeo]r?|troque|coloc[ae]r?|coloque|deix[ae]r?|poe|ponha|bot[ae]r?|bote|ativ[ae]r?|us[ae]r?|aplic[ae]r?|aplique|quero|queria|vai de|vamos de|lig[ae]r?|ligue|acend[ae]r?|acenda|pint[ae]r?|volt[ae]r?|pode)\b/;
const ehOrdem = t => ORDEM.test(t) || t.split(/\s+/).length <= 5 && !/\b(esta|estao|ta|fic\w*|era|foi|e)\b/.test(t) || /\b(cor|tema)\b.*\b(para|pra)\b/.test(t);
const semNomes = texto => NOMES.reduce((t, { re }) => t.replace(re, " "), norm(texto))
  .replace(/^[\s,!.?:]*(ei|oi|ola|e ai)?[\s,!.?:]*/, "").replace(/\s+/g, " ").trim();

export function rotear(texto) {
  const t = norm(texto);
  // PÂNICO e liberação vêm antes de tudo ("Jarvis protocolo zero" sem vírgula também vale)
  if (LOCAIS[1].re.test(t)) return { destino: "local", intent: "liberar" };
  if (LOCAIS[0].re.test(t)) return { destino: "local", intent: "protocolo_zero" };

  const troca = detectarTrocaDePersona(texto);
  if (troca?.soNome) return { destino: "local", intent: "chamado", alvo: troca.alvo };
  if (troca) {
    // "Jarvis liga a luz azul" / "liga a luz, Mega Brain": é um comando com o nome junto, não uma troca
    const comando = rotaLocal(semNomes(texto));
    if (comando?.intent) return comando;
    return { destino: "local", intent: "trocar_persona", alvo: troca.alvo };
  }

  const r = rotaLocal(texto);
  if (r) return r;
  if (GRANDE.test(t) || t.length > 400)
    return { destino: "perguntar", sugestao: { modelo: "sonnet", esforco: "alto" },
             motivo: "tarefa grande: pode consumir bastante do limite" };
  if (QUALIDADE.test(t)) return { destino: "sonnet" };
  return { destino: "haiku" };
}
