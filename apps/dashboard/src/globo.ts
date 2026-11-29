// GLOBO HOLOGRÁFICO: continentes em pontos de luz, grade, atmosfera e arcos.
// Arraste para girar, role para aproximar. Gira sozinho se o movimento estiver completo.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { feature } from "topojson-client";
import terra from "world-atlas/land-110m.json";

const R = 1;
const LOCAIS = [
  { nome: "Sant'Ana do Livramento", lat: -30.89, lon: -55.53 },
  { nome: "Rivera", lat: -30.9, lon: -55.55 },
  { nome: "Montevidéu", lat: -34.9, lon: -56.16 },
  { nome: "Porto Alegre", lat: -30.03, lon: -51.23 },
  { nome: "São Paulo", lat: -23.55, lon: -46.63 },
];

const corDoTema = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#2f80ff";

function paraXYZ(lat: number, lon: number, r = R) {
  const phi = (90 - lat) * Math.PI / 180, theta = (lon + 180) * Math.PI / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

// Desenha os continentes num canvas plano e usa os pixels como "máscara" de terra
function mascaraDeTerra(): (lat: number, lon: number) => boolean {
  const W = 720, H = 360, cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  const geo: any = feature(terra as any, (terra as any).objects.land);
  ctx.fillStyle = "#fff";
  for (const f of geo.features ?? [geo]) {
    const polis = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poli of polis) {
      ctx.beginPath();
      for (const anel of poli) anel.forEach(([lon, lat]: number[], i: number) => {
        const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      });
      ctx.fill("evenodd");
    }
  }
  const px = ctx.getImageData(0, 0, W, H).data;
  return (lat, lon) => {
    const x = Math.min(W - 1, Math.floor((lon + 180) / 360 * W)), y = Math.min(H - 1, Math.floor((90 - lat) / 180 * H));
    return px[(y * W + x) * 4 + 3] > 128;
  };
}

function pontosDaTerra(ehTerra: (lat: number, lon: number) => boolean) {
  const pos: number[] = [];
  for (let lat = -84; lat <= 84; lat += 1.4) {
    const passo = 1.4 / Math.max(Math.cos(lat * Math.PI / 180), 0.15); // densidade uniforme
    for (let lon = -180; lon < 180; lon += passo) {
      if (ehTerra(lat, lon)) { const v = paraXYZ(lat, lon, R * 1.002); pos.push(v.x, v.y, v.z); }
    }
  }
  return new THREE.Float32BufferAttribute(pos, 3);
}

function arco(a: THREE.Vector3, b: THREE.Vector3) {
  const meio = a.clone().add(b).multiplyScalar(0.5);
  meio.normalize().multiplyScalar(R + a.distanceTo(b) * 0.6 + 0.05);
  return new THREE.QuadraticBezierCurve3(a, meio, b).getPoints(48);
}

export type ControleGlobo = { pensando: (sim: boolean) => void; pausar: (sim: boolean) => void; oculto: (sim: boolean) => void };

export function iniciarGlobo(el: HTMLElement, movimentoCompleto: () => boolean): ControleGlobo {
  let alvoIntensidade = 0, intensidade = 0, pausado = false;
  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const DIRECAO = new THREE.Vector3(0, -0.33, 0.94).normalize(); // vista levemente de baixo (hemisfério sul)
  let zoom = 1; // 1 = enquadrado; <1 aproxima
  const distanciaIdeal = () => {
    const meia = THREE.MathUtils.degToRad(camera.fov / 2);
    const raio = 1.42; // globo + anel
    const porAltura = raio / Math.tan(meia), porLargura = raio / (Math.tan(meia) * camera.aspect);
    return Math.max(porAltura, porLargura) * 1.22; // folga: o canvas agora ocupa a coluna inteira (título e campo por cima)
  };
  const render = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  render.setPixelRatio(Math.min(devicePixelRatio, 1.5)); // acima de 1.5 quase não se vê diferença e custa GPU/RAM
  el.prepend(render.domElement);

  const grupo = new THREE.Group();
  grupo.rotation.y = -0.61; // Livramento de frente (azimute 35°)
  cena.add(grupo);

  const cor = new THREE.Color(corDoTema());
  const mats: { color: THREE.Color }[] = [];
  const registrar = <T extends { color: THREE.Color }>(m: T) => (mats.push(m), m);

  // Núcleo escuro (esconde os pontos do outro lado)
  grupo.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.995, 64, 64),
    new THREE.MeshBasicMaterial({ color: 0x05070c, transparent: true, opacity: 0.92 })));

  // Continentes em pontos
  const geoTerra = new THREE.BufferGeometry();
  geoTerra.setAttribute("position", pontosDaTerra(mascaraDeTerra()));
  grupo.add(new THREE.Points(geoTerra, registrar(new THREE.PointsMaterial({ color: cor, size: 0.011, transparent: true, opacity: 0.95 }))));

  // Grade de latitude/longitude
  const grade = registrar(new THREE.LineBasicMaterial({ color: cor, transparent: true, opacity: 0.12 }));
  for (let lat = -60; lat <= 60; lat += 30) {
    const pts = Array.from({ length: 129 }, (_, i) => paraXYZ(lat, -180 + i * 360 / 128, R * 1.004));
    grupo.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), grade));
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const pts = Array.from({ length: 65 }, (_, i) => paraXYZ(-90 + i * 180 / 64, lon, R * 1.004));
    grupo.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), grade));
  }

  // Anel orbital
  const anel = new THREE.Mesh(new THREE.TorusGeometry(R * 1.35, 0.002, 8, 200),
    registrar(new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.35 })));
  anel.rotation.x = Math.PI / 2.3;
  cena.add(anel);

  // Atmosfera (brilho na borda)
  const atmosfera = new THREE.ShaderMaterial({
    uniforms: { cor: { value: cor.clone() }, forca: { value: 1 } },
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 cor; uniform float forca; varying vec3 vN; void main(){ float i = pow(0.68 - dot(vN, vec3(0,0,1.)), 3.2) * 0.75 * forca; gl_FragColor = vec4(cor, clamp(i, 0., 1.)); }`,
    side: THREE.BackSide, transparent: true, depthWrite: false, // mistura normal: brilha no escuro e no claro
  });
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.18, 64, 64), atmosfera));

  // Locais + arcos saindo de Livramento
  const origem = paraXYZ(LOCAIS[0].lat, LOCAIS[0].lon, R * 1.01);
  const matArco = registrar(new THREE.LineBasicMaterial({ color: cor, transparent: true, opacity: 0.8 }));
  const pulsos: THREE.Mesh[] = [];
  for (const l of LOCAIS) {
    const p = paraXYZ(l.lat, l.lon, R * 1.01);
    const ponto = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 12), registrar(new THREE.MeshBasicMaterial({ color: cor })));
    ponto.position.copy(p); grupo.add(ponto);
    const pulso = new THREE.Mesh(new THREE.RingGeometry(0.015, 0.02, 32),
      registrar(new THREE.MeshBasicMaterial({ color: cor, transparent: true, side: THREE.DoubleSide })));
    pulso.position.copy(p); pulso.lookAt(p.clone().multiplyScalar(2)); grupo.add(pulso); pulsos.push(pulso);
    if (l !== LOCAIS[0] && l.nome !== "Rivera")
      grupo.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(arco(origem, p)), matArco));
  }

  // Estrelas
  const est: number[] = [];
  for (let i = 0; i < 900; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(6 + Math.random() * 8); est.push(v.x, v.y, v.z); }
  const geoEst = new THREE.BufferGeometry(); geoEst.setAttribute("position", new THREE.Float32BufferAttribute(est, 3));
  cena.add(new THREE.Points(geoEst, new THREE.PointsMaterial({ color: 0xffffff, size: 0.02, transparent: true, opacity: 0.5 })));

  // Controles: girar e zoom, sem arrastar para fora
  const ctrl = new OrbitControls(camera, render.domElement);
  ctrl.enablePan = false; ctrl.enableDamping = true; ctrl.dampingFactor = 0.06;
  ctrl.enableZoom = false; ctrl.rotateSpeed = 0.6;

  // ZOOM SÓ COM SHIFT + ROLAGEM (rolar sem Shift não mexe no globo)
  render.domElement.addEventListener("wheel", e => {
    if (!e.shiftKey) return;
    e.preventDefault();
    const delta = e.deltaY || e.deltaX; // com Shift, alguns navegadores mandam a rolagem como horizontal
    zoom = THREE.MathUtils.clamp(zoom * (delta > 0 ? 1.08 : 0.92), 0.6, 1.5);
    posicionarCamera();
  }, { passive: false });
  render.domElement.addEventListener("dblclick", () => { zoom = 1; posicionarCamera(); });

  // Troca de tema: recolore tudo
  // Brilho: aditivo no escuro (luz de verdade), normal no claro (aditivo vira cinza sobre fundo claro)
  const ajustarMistura = () => {
    const claro = document.documentElement.dataset.mode === "light";
    atmosfera.blending = claro ? THREE.NormalBlending : THREE.AdditiveBlending;
    atmosfera.needsUpdate = true;
  };
  ajustarMistura();
  new MutationObserver(() => {
    const c = new THREE.Color(corDoTema());
    mats.forEach(m => m.color.copy(c));
    atmosfera.uniforms.cor.value.copy(c);
    ajustarMistura();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-mode", "style"] });

  function posicionarCamera() {
    const dir = camera.position.lengthSq() > 0 ? camera.position.clone().normalize() : DIRECAO.clone();
    camera.position.copy(dir.multiplyScalar(distanciaIdeal() * zoom));
  }
  camera.position.copy(DIRECAO);
  const ajustar = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return; // layout ainda sem tamanho: ignora (evita globo sumir)
    render.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    posicionarCamera();
  };
  new ResizeObserver(ajustar).observe(el); ajustar();

  // Pausa quando a aba não está visível (economia)
  let visivel = true;
  document.addEventListener("visibilitychange", () => (visivel = !document.hidden));

  // 30 quadros/s sempre (também com o globo parado, para ficar suave); nada quando a tela está escondida
  let ultimo = 0, oculto = false;
  const relogio = new THREE.Clock();
  render.setAnimationLoop((agora: number) => {
    if (!visivel || oculto) return;
    const intervalo = 33;
    if (agora - ultimo < intervalo) return;
    const passo = Math.min((agora - ultimo) / 16.7, 4); // mantém a mesma velocidade de giro com menos quadros
    ultimo = agora;
    const t = relogio.getElapsedTime();
    intensidade += (alvoIntensidade - intensidade) * (1 - 0.95 ** passo);
    atmosfera.uniforms.forca.value = 1 + intensidade * (0.25 + 0.2 * Math.sin(t * 3.5));
    if (movimentoCompleto() && !pausado) {
      grupo.rotation.y += (0.0012 + intensidade * 0.0018) * passo;
      anel.rotation.z += 0.0008 * passo;
      pulsos.forEach((p, i) => { const s = 1 + ((t * 0.8 + i * 0.3) % 1) * 2.2; p.scale.setScalar(s);
        (p.material as THREE.MeshBasicMaterial).opacity = 1 - ((t * 0.8 + i * 0.3) % 1); });
    }
    ctrl.update();
    render.render(cena, camera);
  });
  return { pensando: sim => { alvoIntensidade = sim ? 1 : 0; }, pausar: sim => { pausado = sim; }, oculto: sim => { oculto = sim; } };
}
