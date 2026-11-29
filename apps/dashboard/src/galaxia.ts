// GALÁXIA DE NOTAS (Obsidian): cada PASTA é uma galáxia em espiral, cada NOTA uma estrela
// (maior = mais texto e mais conexões) e cada [[link]] uma rota de luz entre as estrelas.
// Notas citadas que ainda não existem aparecem como estrelas apagadas (como no grafo do Obsidian).
// Cores vêm do tema do painel. Só desenha quando a tela está aberta (economia).
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type No = { id: string; titulo: string; pasta: string; tags: string[]; palavras: number; tarefasAbertas: number;
  tarefasFeitas: number; conexoes: number; link?: string; fantasma?: boolean; mtime?: number };
export type Aresta = { de: string; para: string };

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
// "aleatório" fixo por nota: a galáxia não muda de forma a cada atualização
function semente(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296; }

// Paleta das pastas a partir do tema (destaque, destaque 2, destaque 3 e variações de matiz)
export function corDaPasta(i: number): THREE.Color {
  const base = [css("--accent"), css("--accent-2"), css("--accent-3")].map(c => new THREE.Color(c || "#3b8bff"));
  return i < 3 ? base[i].clone() : base[0].clone().offsetHSL(((i - 2) * 0.13) % 1, 0, 0.05);
}

function texturaBrilho() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d")!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.22, "rgba(255,255,255,.85)");
  r.addColorStop(0.5, "rgba(255,255,255,.18)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function texturaAnel() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 50, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 2; g.setLineDash([6, 10]); g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.stroke();
  return new THREE.CanvasTexture(c);
}

const VERTICE = `
  attribute float tamanho; attribute vec3 cor; attribute float fase;
  uniform float tempo; uniform float escala;
  varying vec3 vCor; varying float vLuz;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vLuz = 0.8 + 0.2 * sin(tempo * 1.6 + fase);
    gl_PointSize = tamanho * escala * vLuz / -mv.z;
    vCor = cor;
  }`;
const FRAGMENTO = `
  uniform sampler2D mapa; varying vec3 vCor; varying float vLuz;
  void main() {
    float a = texture2D(mapa, gl_PointCoord).a;
    if (a < 0.02) discard;
    vec3 nucleo = mix(vCor, vec3(1.0), smoothstep(0.55, 1.0, a) * 0.85); // centro quase branco, borda na cor
    gl_FragColor = vec4(nucleo * vLuz, a);
  }`;

export function iniciarGalaxia(el: HTMLElement, opcoes: { aoAbrir: (n: No) => void; movimento: () => boolean }) {
  const render = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  render.setPixelRatio(Math.min(devicePixelRatio, 2));
  el.prepend(render.domElement);
  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 500);
  const DIRECAO_VISTA = new THREE.Vector3(0, 0.42, 1).normalize();
  let VISTA = DIRECAO_VISTA.clone().multiplyScalar(17);
  camera.position.copy(VISTA);
  const ctrl = new OrbitControls(camera, render.domElement);
  ctrl.enableDamping = true; ctrl.dampingFactor = 0.07; ctrl.minDistance = 2.5; ctrl.maxDistance = 70; ctrl.rotateSpeed = 0.55;
  ctrl.autoRotate = opcoes.movimento(); ctrl.autoRotateSpeed = 0.28;

  const brilho = texturaBrilho();
  const rotulos = el.querySelector<HTMLElement>(".galaxia-rotulos")!, dica = el.querySelector<HTMLElement>(".galaxia-dica")!;
  const claro = () => document.documentElement.dataset.mode === "light";
  const mistura = () => (claro() ? THREE.NormalBlending : THREE.AdditiveBlending);

  // ---- fundo: poeira de estrelas distantes ----
  const fundo = (() => {
    const pos: number[] = [], r = semente("fundo");
    for (let i = 0; i < 1400; i++) {
      const u = r() * 2 - 1, t = r() * Math.PI * 2, d = 90 + r() * 120, s = Math.sqrt(1 - u * u);
      pos.push(d * s * Math.cos(t), d * u, d * s * Math.sin(t));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: 0.9, map: brilho, transparent: true, opacity: 0.55, depthWrite: false, color: 0xcfd8ff }));
  })();
  cena.add(fundo);

  const mundo = new THREE.Group(); cena.add(mundo);
  const uniformes = { tempo: { value: 0 }, escala: { value: 1 }, mapa: { value: brilho } };
  const matEstrelas = new THREE.ShaderMaterial({ uniforms: uniformes, vertexShader: VERTICE, fragmentShader: FRAGMENTO,
    transparent: true, depthWrite: false, blending: mistura() });
  const mira = new THREE.Sprite(new THREE.SpriteMaterial({ map: texturaAnel(), transparent: true, depthWrite: false, opacity: 0 }));
  cena.add(mira);

  let nos: No[] = [], arestas: Aresta[] = [], fantasmasVisiveis = true, montou = false;
  let posDe = new Map<string, THREE.Vector3>(), corDe = new Map<string, THREE.Color>();
  let estrelas: THREE.Points | null = null, visiveis: No[] = [];
  let rotas: THREE.LineSegments | null = null, rotasAtivas: THREE.LineSegments | null = null;
  let galaxias: { nome: string; centro: THREE.Vector3; poeira: THREE.Points; nucleo: THREE.Sprite; rotulo: HTMLElement; tam: number }[] = [];

  function limpar() {
    mundo.traverse(o => { const m = o as THREE.Mesh; if (m.geometry && !(o instanceof THREE.Sprite)) m.geometry.dispose(); /* a geometria dos sprites é compartilhada */ const mat = m.material as THREE.Material | undefined; if (mat && mat !== matEstrelas) mat.dispose(); });
    mundo.clear(); rotulos.replaceChildren(); galaxias = []; estrelas = rotas = rotasAtivas = null;
  }

  function curva(a: THREE.Vector3, b: THREE.Vector3) {
    const meio = a.clone().add(b).multiplyScalar(0.5);
    meio.y += a.distanceTo(b) * 0.22 + 0.15;                // rotas fazem um arco "por cima" do plano
    return new THREE.QuadraticBezierCurve3(a, meio, b).getPoints(18);
  }
  function linhas(lista: Aresta[], opacidade: number, largas = false) {
    const pos: number[] = [], cor: number[] = [];
    for (const a of lista) {
      const p1 = posDe.get(a.de), p2 = posDe.get(a.para); if (!p1 || !p2) continue;
      const c1 = corDe.get(a.de)!, c2 = corDe.get(a.para)!, pts = curva(p1, p2);
      for (let i = 0; i < pts.length - 1; i++) {
        const t1 = i / (pts.length - 1), t2 = (i + 1) / (pts.length - 1);
        pos.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
        const ca = c1.clone().lerp(c2, t1), cb = c1.clone().lerp(c2, t2);
        cor.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(cor, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: opacidade, depthWrite: false, blending: mistura(), linewidth: largas ? 2 : 1 }));
    return l;
  }

  function montar() {
    limpar();
    const reais = nos.filter(n => !n.fantasma);
    const pastas = [...new Set(reais.map(n => n.pasta))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const R = pastas.length <= 1 ? 0 : 3.2 + pastas.length * 1.15;
    posDe = new Map(); corDe = new Map();
    pastas.forEach((pasta, i) => {
      const ang = (i / pastas.length) * Math.PI * 2 + 0.4, rnd = semente(pasta);
      const centro = new THREE.Vector3(Math.cos(ang) * R, (rnd() - 0.5) * 2.2, Math.sin(ang) * R);
      const cor = corDaPasta(i);
      const daPasta = reais.filter(n => n.pasta === pasta).sort((a, b) => b.conexoes - a.conexoes || b.palavras - a.palavras);
      // estrelas em espiral (ângulo de ouro): as mais conectadas ficam no centro
      daPasta.forEach((n, k) => {
        const r2 = semente(n.id), a = k * 2.39996 + i, raio = 0.35 + 0.62 * Math.sqrt(k);
        posDe.set(n.id, centro.clone().add(new THREE.Vector3(Math.cos(a) * raio, (r2() - 0.5) * 0.45, Math.sin(a) * raio)));
        corDe.set(n.id, cor.clone().offsetHSL((r2() - 0.5) * 0.04, 0, (r2() - 0.5) * 0.12));
      });
      // poeira da galáxia: dois braços em espiral que giram devagar
      const tam = 1.6 + Math.sqrt(daPasta.length) * 0.75, pos: number[] = [];
      for (let j = 0; j < 650; j++) {
        const t = Math.pow(rnd(), 0.7), braco = j % 2, raio = 0.2 + t * tam, ang2 = raio * 2.3 + braco * Math.PI + (rnd() - 0.5) * 0.7;
        pos.push(Math.cos(ang2) * raio, (rnd() - 0.5) * 0.22 * (1 - t), Math.sin(ang2) * raio);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      const poeira = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.13, map: brilho, color: cor, transparent: true, opacity: 0.62, depthWrite: false, blending: mistura() }));
      poeira.position.copy(centro); poeira.rotation.x = (rnd() - 0.5) * 0.5; mundo.add(poeira);
      const nucleo = new THREE.Sprite(new THREE.SpriteMaterial({ map: brilho, color: cor, transparent: true, opacity: 0.45, depthWrite: false, blending: mistura() }));
      nucleo.scale.setScalar(1.4 + tam * 0.6); nucleo.position.copy(centro); mundo.add(nucleo);
      const rotulo = document.createElement("span"); rotulo.textContent = pasta; rotulos.append(rotulo);
      galaxias.push({ nome: pasta, centro, poeira, nucleo, rotulo, tam });
    });
    // notas fantasma: perto da primeira nota que cita cada uma
    const cinza = new THREE.Color(claro() ? "#8a8f99" : "#7c8497");
    for (const n of nos.filter(n => n.fantasma)) {
      const quem = arestas.find(a => a.para === n.id)?.de, base = (quem && posDe.get(quem)) || new THREE.Vector3(), r = semente(n.id);
      posDe.set(n.id, base.clone().add(new THREE.Vector3((r() - 0.5) * 2.4, 0.6 + r() * 0.8, (r() - 0.5) * 2.4)));
      corDe.set(n.id, cinza);
    }
    visiveis = nos.filter(n => fantasmasVisiveis || !n.fantasma);
    const pos: number[] = [], cor: number[] = [], tamanho: number[] = [], fase: number[] = [];
    for (const n of visiveis) {
      const p = posDe.get(n.id)!, c = corDe.get(n.id)!;
      pos.push(p.x, p.y, p.z); cor.push(c.r, c.g, c.b);
      tamanho.push(n.fantasma ? 26 : 42 + 16 * Math.log2(1 + n.palavras / 60) + 12 * Math.min(n.conexoes, 8));
      fase.push(semente(n.id)() * 6.28);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("cor", new THREE.Float32BufferAttribute(cor, 3));
    g.setAttribute("tamanho", new THREE.Float32BufferAttribute(tamanho, 1)); g.setAttribute("fase", new THREE.Float32BufferAttribute(fase, 1));
    estrelas = new THREE.Points(g, matEstrelas); mundo.add(estrelas);
    rotas = linhas(arestas.filter(a => fantasmasVisiveis || !a.para.startsWith("fantasma:")), claro() ? 0.55 : 0.38);
    mundo.add(rotas);
    // câmera enquadra o cofre inteiro (poucas notas = mais perto; muitas = mais longe)
    let raio = 2;
    for (const g of galaxias) raio = Math.max(raio, g.centro.length() + 1.6 + Math.sqrt(reais.filter(n => n.pasta === g.nome).length) * 0.75);
    const novaVista = DIRECAO_VISTA.clone().multiplyScalar(Math.max(5, raio * 2));
    const primeira = !montou; montou = true;
    if (primeira || Math.abs(novaVista.length() - VISTA.length()) > 0.5) { VISTA = novaVista; if (primeira) { camera.position.copy(VISTA); ctrl.target.set(0, 0, 0); } else voarPara(new THREE.Vector3(), VISTA.length()); }
  }

  // ---- interação: passar o mouse mostra a nota; clique abre no Obsidian; duplo clique voa até ela ----
  const raio = new THREE.Raycaster(); raio.params.Points = { threshold: 0.32 };
  const mouse = new THREE.Vector2();
  let sobre: No | null = null, xBaixo = 0, yBaixo = 0;
  function apontar(e: PointerEvent) {
    const r = render.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    if (!estrelas) return;
    raio.setFromCamera(mouse, camera);
    const hit = raio.intersectObject(estrelas)[0];
    const n = hit?.index !== undefined ? visiveis[hit.index] : null;
    if (n !== sobre) {
      sobre = n;
      if (rotasAtivas) { mundo.remove(rotasAtivas); rotasAtivas.geometry.dispose(); rotasAtivas = null; }
      if (n) { rotasAtivas = linhas(arestas.filter(a => a.de === n.id || a.para === n.id), 1, true); mundo.add(rotasAtivas); }
    }
    render.domElement.classList.toggle("sobre-estrela", !!n && !n.fantasma);
    if (!n) { dica.hidden = true; return; }
    dica.hidden = false;
    dica.style.left = `${e.clientX - r.left}px`; dica.style.top = `${e.clientY - r.top}px`;
    const b = document.createElement("b"); b.textContent = n.titulo;
    const s = document.createElement("span");
    s.textContent = n.fantasma ? "Nota citada que ainda não existe" :
      [n.pasta, `${n.conexoes} conexõ${n.conexoes === 1 ? "ão" : "es"}`, n.tarefasAbertas ? `${n.tarefasAbertas} tarefa(s) aberta(s)` : "", n.tags.length ? n.tags.map(t => `#${t}`).join(" ") : ""].filter(Boolean).join(" · ");
    dica.replaceChildren(b, s);
  }
  render.domElement.addEventListener("pointermove", apontar);
  render.domElement.addEventListener("pointerleave", () => { dica.hidden = true; });
  render.domElement.addEventListener("pointerdown", e => { xBaixo = e.clientX; yBaixo = e.clientY; ctrl.autoRotate = false; });
  render.domElement.addEventListener("pointerup", e => {
    if (Math.hypot(e.clientX - xBaixo, e.clientY - yBaixo) < 5 && sobre && !sobre.fantasma) opcoes.aoAbrir(sobre);
  });
  let voo: { de: THREE.Vector3; para: THREE.Vector3; camDe: THREE.Vector3; camPara: THREE.Vector3; t: number } | null = null;
  function voarPara(alvo: THREE.Vector3, distancia: number) {
    const dir = camera.position.clone().sub(ctrl.target).normalize();
    voo = { de: ctrl.target.clone(), para: alvo.clone(), camDe: camera.position.clone(), camPara: alvo.clone().add(dir.multiplyScalar(distancia)), t: 0 };
  }
  render.domElement.addEventListener("dblclick", () => { if (sobre) voarPara(posDe.get(sobre.id)!, 4); });

  // ---- tema: recolore tudo ----
  new MutationObserver(() => { matEstrelas.blending = mistura(); matEstrelas.needsUpdate = true; if (nos.length) montar(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-mode", "style"] });

  const ajustar = () => {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    render.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    uniformes.escala.value = h * 0.9 / (2 * Math.tan((camera.fov * Math.PI / 180) / 2)) / 40; // estrelas no mesmo tamanho em qualquer tela
  };
  new ResizeObserver(ajustar).observe(el); ajustar();

  // ---- laço: só com a tela aberta; 60 quadros/s mexendo, 30 parado ----
  let ativa = false, mexendo = false, ultimo = 0;
  ctrl.addEventListener("start", () => (mexendo = true));
  ctrl.addEventListener("end", () => (mexendo = false));
  const relogio = new THREE.Clock(), v = new THREE.Vector3();
  render.setAnimationLoop(agora => {
    if (!ativa || document.hidden) return;
    const intervalo = mexendo || voo ? 16 : 33;
    if (agora - ultimo < intervalo) return;
    const passo = Math.min((agora - ultimo) / 16.7, 4); ultimo = agora;
    const anda = opcoes.movimento();
    if (anda) uniformes.tempo.value = relogio.getElapsedTime();
    if (anda) galaxias.forEach((g, i) => (g.poeira.rotation.y += (0.0016 + i * 0.0002) * passo));
    if (voo) {
      voo.t = Math.min(1, voo.t + 0.035 * passo);
      const e = 1 - Math.pow(1 - voo.t, 3);
      ctrl.target.lerpVectors(voo.de, voo.para, e); camera.position.lerpVectors(voo.camDe, voo.camPara, e);
      if (voo.t >= 1) voo = null;
    }
    if (sobre) { const p = posDe.get(sobre.id)!; mira.position.copy(p); mira.scale.setScalar(0.55 + 0.05 * Math.sin(agora / 180)); (mira.material as THREE.SpriteMaterial).opacity = 0.9; }
    else (mira.material as THREE.SpriteMaterial).opacity = 0;
    ctrl.update();
    render.render(cena, camera);
    // nomes das galáxias acompanham a câmera
    const w = el.clientWidth, h = el.clientHeight;
    for (const g of galaxias) {
      v.copy(g.centro).add(new THREE.Vector3(0, -0.55, g.tam + 0.35)).project(camera); // abaixo do disco, do lado da câmera
      g.rotulo.style.left = `${(v.x + 1) / 2 * w}px`; g.rotulo.style.top = `${(1 - v.y) / 2 * h}px`;
      g.rotulo.style.display = v.z > 1 ? "none" : ""; g.rotulo.classList.toggle("atras", v.z > 0.985);
    }
  });

  return {
    dados(n: No[], a: Aresta[]) {
      const mudou = JSON.stringify([n.map(x => [x.id, x.conexoes, x.palavras, x.pasta]), a]) !== JSON.stringify([nos.map(x => [x.id, x.conexoes, x.palavras, x.pasta]), arestas]);
      nos = n; arestas = a; if (mudou) montar();
    },
    ativa(sim: boolean) { ativa = sim; if (sim) { ajustar(); ctrl.autoRotate = opcoes.movimento(); } },
    fantasmas(sim: boolean) { fantasmasVisiveis = sim; montar(); },
    centralizar() { voarPara(new THREE.Vector3(), VISTA.length()); ctrl.autoRotate = opcoes.movimento(); },
  };
}
