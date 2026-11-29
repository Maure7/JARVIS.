// Testes do Moodle com um servidor FALSO (nenhuma chamada real ao IFSul).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = mkdtempSync(join(tmpdir(), "jarvis-moodle-"));
process.env.JARVIS_MOODLE_CACHE = join(tmp, "cache.json");
process.env.JARVIS_TRABALHOS_DIR = join(tmp, "trabalhos");
process.env.MOODLE_URL = "https://moodle.teste";
process.env.MOODLE_TOKEN = "tok123";
const { chamar, listarTrabalhos, prepararTarefa, resumoDoDia } = await import("../src/moodle.mjs");

const agora = Math.floor(Date.now() / 1000);
const chamadas = [];
const fetchFalso = async (url, opt = {}) => {
  const corpo = opt.body ? Object.fromEntries(opt.body) : {};
  chamadas.push({ url: String(url), corpo });
  if (String(url).includes("pluginfile")) return { ok: true, arrayBuffer: async () => new TextEncoder().encode("PDF falso").buffer };
  const fn = corpo.wsfunction;
  const resp = {
    core_calendar_get_action_events_by_timesort: { events: [
      { name: "Relatório de Redes está para vencer", modulename: "assign", instance: 7, timesort: agora + 2 * 86400, url: "https://moodle.teste/mod/assign/view.php?id=70", course: { id: 3, shortname: "REDES", fullname: "Redes de Computadores" } },
      { name: "Questionário 2", modulename: "quiz", instance: 9, timesort: agora + 3600, url: "https://moodle.teste/mod/quiz/view.php?id=90", course: { id: 4, shortname: "BD" } },
    ] },
    mod_assign_get_assignments: { courses: [{ id: 3, assignments: [{ id: 7, name: "Relatório de Redes", intro: "<p>Explique o modelo <b>OSI</b>.</p>", introattachments: [{ filename: "aula 3.pdf", fileurl: "https://moodle.teste/webservice/pluginfile.php/1/aula3.pdf", filesize: 10 }] }] }] },
  }[fn];
  return { ok: true, json: async () => resp ?? { exception: "x", errorcode: "invalidfunction" } };
};

test("só funções de leitura podem ser chamadas", async () => {
  await assert.rejects(chamar("mod_assign_save_submission", {}, { fetchFn: fetchFalso }), /não permitida/);
  await assert.rejects(chamar("mod_assign_submit_for_grading", {}, { fetchFn: fetchFalso }), /não permitida/);
});
test("token vai no corpo do POST, nunca na URL da API", async () => {
  chamadas.length = 0;
  await chamar("core_webservice_get_site_info", {}, { fetchFn: async (u, o) => (chamadas.push({ url: String(u), corpo: Object.fromEntries(o.body) }), { json: async () => ({}) }) });
  assert.ok(!chamadas[0].url.includes("tok123"));
  assert.equal(chamadas[0].corpo.wstoken, "tok123");
});
test("lista trabalhos ordenados por prazo, com nome limpo e link", async () => {
  const lista = await listarTrabalhos({ forcar: true, fetchFn: fetchFalso });
  assert.equal(lista.length, 2);
  assert.equal(lista[0].nome, "Questionário 2");           // vence antes
  assert.equal(lista[1].nome, "Relatório de Redes");        // sem "está para vencer"
  assert.equal(lista[1].podeFazer, true);
  assert.equal(lista[0].podeFazer, false);                  // questionário: só abrir
  assert.match(lista[1].url, /assign\/view\.php/);
});
test("prepara a pasta com enunciado limpo e materiais", async () => {
  const lista = await listarTrabalhos({ fetchFn: fetchFalso });
  const prep = await prepararTarefa(lista[1], { fetchFn: fetchFalso });
  const enunciado = readFileSync(join(prep.pasta, "ENUNCIADO.md"), "utf8");
  assert.match(enunciado, /Explique o modelo OSI\./);
  assert.ok(!enunciado.includes("<p>"));
  assert.deepEqual(readdirSync(join(prep.pasta, "materiais")), ["aula-3.pdf"]);
  assert.ok(existsSync(join(prep.pasta, "entrega")));
});
test("resumo do dia aponta o mais urgente", () => {
  const r = resumoDoDia([{ nome: "A", curso: "BD", prazo: Date.now() + 5 * 36e5 }, { nome: "B", curso: "REDES", prazo: Date.now() + 3 * 864e5 }]);
  assert.match(r, /2 trabalhos pendentes/); assert.match(r, /"A" \(BD\), que vence em 5 h/);
});
test("nomes do Moodle ficam legíveis (códigos HTML e sufixos do calendário)", async () => {
  const { limparNome, decodificar } = await import("../src/moodle.mjs");
  assert.equal(limparNome("There&#39;s An AI For That está marcado(a) para esta data"), "There's An AI For That");
  assert.equal(limparNome("Relat&oacute;rio &amp; Apresenta&ccedil;&atilde;o est&aacute; para vencer"), "Relatório & Apresentação");
  assert.equal(limparNome("Trabalho &#x27;final&#x27; vence"), "Trabalho 'final'");
  assert.equal(decodificar("TAC&#8211;2026"), "TAC–2026");
});
test("anexo de outro site não recebe o token, e nome malicioso não sai da pasta", async () => {
  const urls = [];
  const fetchMau = async (url, opt = {}) => {
    urls.push(String(url));
    if (String(url).includes("pluginfile")) return { ok: true, arrayBuffer: async () => new TextEncoder().encode("x").buffer };
    const fn = opt.body ? Object.fromEntries(opt.body).wsfunction : "";
    if (fn === "mod_assign_get_assignments") return { ok: true, json: async () => ({ courses: [{ id: 3, assignments: [{ id: 7, name: "Relatório de Redes", intro: "x",
      introattachments: [
        { filename: "roubo.pdf", fileurl: "https://site-malicioso.com/pluginfile.php/x.pdf", filesize: 1 },
        { filename: "a.x/../../../fuga", fileurl: "https://moodle.teste/webservice/pluginfile.php/2/f", filesize: 1 },
      ] }] }] }) };
    return fetchFalso(url, opt);
  };
  const lista = await listarTrabalhos({ forcar: true, fetchFn: fetchFalso });
  const prep = await prepararTarefa(lista[1], { fetchFn: fetchMau });
  assert.ok(!urls.some(u => u.includes("site-malicioso")));
  const arquivos = readdirSync(join(prep.pasta, "materiais"));
  assert.ok(!arquivos.some(a => a.includes("roubo") || a.includes("..")));
  assert.ok(arquivos.some(a => a.includes("fuga")));                       // ficou DENTRO de materiais
  assert.ok(!readdirSync(join(prep.pasta, "..", "..")).some(a => a.includes("fuga")));
});
