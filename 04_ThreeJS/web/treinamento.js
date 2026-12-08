/*
  Fase 00 · Treinamento básico - motor do treinamento
  Le treinamento/cenario_fase00.json (10 estacoes, acoes e pontos). Cada estacao explica, pede a acao e so avanca
  quando o aluno consegue. Nada desconta pontos: o que nao cabia vira "observacao" no relatorio.
  Paineis, legendas, vozes, personagens, portas e arma vieram do motor do Cassino clandestino (copiados, nao importados).

  Controles
    Computador: arrastar olha · W A S D anda · clique usa/fala/botoes · T menu · K checklist · F lanterna · Q arma (clique dispara) · R recarrega
    Quest:      analogico esquerdo anda, direito gira · gatilho direito teleporta/usa · Y ou B menu · grip lanterna · A arma · apertar o analogico direito recarrega
    Celular:    arrastar olha · circulo da esquerda anda · toque usa · botoes Menu, Lanterna, Arma, Recarregar
*/
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export async function iniciar(ctx) {
  const { scene, camera, rig, renderer, CFG } = ctx;
  const HQ = p => window.__h ? window.__h(p) : p;
  const CEN = await fetch(HQ('treinamento/cenario_fase00.json')).then(r => r.json());
  const V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
  const PT = n => CFG.pontos?.[n] || { pos: [0, 0, 0], rz: 0 };
  const PV = (n, dy = 0) => { const p = PT(n).pos; return new THREE.Vector3(p[0], p[1] + dy, p[2]); };
  const B = (x, y, h = 0) => new THREE.Vector3(x, h, -y);          // coordenadas da planta (Blender X, Y) -> cena web
  const invisivel = () => new THREE.MeshBasicMaterial({ visible: false });

  /* ================= estado ================= */
  const S = { ativo: false, inicio: 0, fim: 0, variacao: {}, feitos: new Map(), erros: [], graves: [], log: [],
    modo: 'treino', historia: false, armaNaMao: false, municao: 15, concluido: false };
  let F = {};                    // marcas da rodada (o que o aluno ja fez em cada estacao)
  let ei = -1, pi = 0;           // estacao atual (0 a 9) e passo dentro dela
  const acoes = {};
  CEN.fases.forEach(f => {
    (f.acoes || []).forEach(a => acoes[a.id] = { ...a, fase: f.id, tipo: 'acao' });
    (f.erros || []).forEach(a => acoes[a.id] = { ...a, fase: f.id, tipo: 'erro' });
  });
  const tempo = () => S.inicio ? ((S.fim || performance.now()) - S.inicio) / 1000 : 0;
  const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function registrar(id, extra = '') {
    const a = acoes[id]; if (!a || !S.ativo) return;
    if (a.tipo === 'acao') { if (S.feitos.has(id)) return; S.feitos.set(id, tempo()); }
    else S.erros.push({ id, texto: a.texto, pontos: 0, t: tempo(), extra, atendimento: ei + 1 });
    S.log.push({ t: +tempo().toFixed(1), atendimento: ei + 1, id, extra });
    cartao();
  }
  const espera = ms => new Promise(r => setTimeout(r, ms));
  const suave = (seg, passo) => new Promise(fim => {
    const t0 = performance.now();
    const tic = () => { const k = Math.min(1, (performance.now() - t0) / (seg * 1000)); passo(k * k * (3 - 2 * k)); k < 1 ? setTimeout(tic, 16) : fim(); };
    tic();
  });
  const dev = () => renderer.xr.isPresenting ? 'quest' : ctx.toque ? 'toque' : 'pc';
  const por = o => typeof o === 'string' ? o : (o[dev()] ?? o.pc);

  /* ================= paineis 3D (computador, celular e Quest) ================= */
  const paineis = [];
  class Painel {
    constructor(largura = 1.1) {
      this.largura = largura; this.botoes = [];
      this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, toneMapped: false, fog: false }));
      this.mesh.renderOrder = 1000; this.mesh.visible = false; scene.add(this.mesh); paineis.push(this);
      this.realce = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xf0a340, transparent: true, opacity: .32, depthTest: false, toneMapped: false, fog: false }));
      this.realce.renderOrder = 1001; this.realce.visible = false; this.mesh.add(this.realce);
    }
    apontar(ray) {
      if (!this.mesh.visible) return null;
      const h = ray.intersectObject(this.mesh, false)[0]; if (!h) return null;
      const py = (1 - h.uv.y) * this.H, b = this.botoes.find(b => py >= b.y0 && py <= b.y1);
      if (b) { this.realce.position.set(0, .5 - (b.y0 + b.y1) / 2 / this.H, .001); this.realce.scale.set(1 - 2 * 56 / 1024, (b.y1 - b.y0) / this.H, 1); this.realce.visible = true; }
      return h;
    }
    mostrar({ tag = '', titulo = '', texto = '', botoes = [], longe = 1.15 }) {
      const W = 1024, P = 56, cv = document.createElement('canvas'), g = cv.getContext('2d');
      cv.width = W; cv.height = 2400;
      const linhas = (txt, fonte, maxW) => { g.font = fonte; const out = []; for (const par of String(txt).split('\n')) { let l = ''; for (const w of par.split(' ')) { const t = l ? l + ' ' + w : w; if (g.measureText(t).width > maxW && l) { out.push(l); l = w; } else l = t; } out.push(l); } return out; };
      const lt = titulo ? linhas(titulo, '700 46px Segoe UI, sans-serif', W - 2 * P) : [];
      const lx = texto ? linhas(texto, '400 32px Segoe UI, sans-serif', W - 2 * P) : [];
      const lb = botoes.map(b => linhas(b.label, '600 30px Segoe UI, sans-serif', W - 2 * P - 40));
      let y = P; const H0 = P + (tag ? 40 : 0) + lt.length * 56 + (lx.length ? 16 + lx.length * 44 : 0) + lb.reduce((s, l) => s + 54 + l.length * 38, 0) + P + 10;
      cv.height = Math.min(2400, H0);
      g.fillStyle = 'rgba(11,14,22,.95)'; g.beginPath(); g.roundRect(0, 0, W, cv.height, 22); g.fill();
      g.strokeStyle = 'rgba(240,163,64,.5)'; g.lineWidth = 3; g.stroke();
      if (tag) { g.fillStyle = '#f0a340'; g.font = '500 24px Consolas, monospace'; g.fillText(tag.toUpperCase(), P, y + 22); y += 40; }
      g.fillStyle = '#efe9df'; g.font = '700 46px Segoe UI, sans-serif'; lt.forEach(l => { g.fillText(l, P, y + 44); y += 56; });
      if (lx.length) { y += 16; g.fillStyle = 'rgba(239,233,223,.86)'; g.font = '400 32px Segoe UI, sans-serif'; lx.forEach(l => { g.fillText(l, P, y + 32); y += 44; }); }
      y += 10; this.botoes = [];
      for (const [bi, b] of botoes.entries()) {
        y += 12; const h = 34 + lb[bi].length * 38;
        g.fillStyle = b.cor || 'rgba(240,163,64,.14)'; g.beginPath(); g.roundRect(P, y, W - 2 * P, h, 12); g.fill();
        g.strokeStyle = 'rgba(240,163,64,.55)'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#efe9df'; g.font = '600 30px Segoe UI, sans-serif';
        lb[bi].forEach((l, li) => g.fillText(l, P + 20, y + 46 + li * 38));
        this.botoes.push({ ...b, y0: y, y1: y + h }); y += h + 8;
      }
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      this.mesh.material.map?.dispose(); this.mesh.material.map = tex; this.mesh.material.needsUpdate = true;
      this.H = cv.height; this.mesh.scale.set(this.largura, this.largura * cv.height / W, 1);
      // no celular em pe a tela e estreita: o painel fica um pouco mais longe para caber
      const k = !renderer.xr.isPresenting && camera.aspect < 1 ? 1 + (1 - camera.aspect) * 1.6 : 1;
      camera.getWorldPosition(V); camera.getWorldDirection(V2); V2.y = 0; V2.normalize();
      this.mesh.position.copy(V).addScaledVector(V2, longe * k); this.mesh.position.y = V.y - .08;
      this.mesh.lookAt(V.x, this.mesh.position.y, V.z); this.mesh.visible = true;
      return this;
    }
    esconder() { this.mesh.visible = false; this.realce.visible = false; }
    clique(ray) {
      if (!this.mesh.visible) return false;
      const h = ray.intersectObject(this.mesh, false)[0]; if (!h) return false;
      const py = (1 - h.uv.y) * this.H, b = this.botoes.find(b => py >= b.y0 && py <= b.y1);
      if (b && b.acao) b.acao();
      return true;
    }
  }
  const menu = new Painel(1.1), dialogo = new Painel(1.15);
  const cursorVR = new THREE.Mesh(new THREE.CircleGeometry(.012, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, toneMapped: false, fog: false }));
  cursorVR.renderOrder = 1003; cursorVR.visible = false; scene.add(cursorVR);
  function apontar(raios) {
    for (const p of paineis) p.realce.visible = false;
    let ultimo = null;
    const hs = raios.map(r => { let h = null; for (const p of paineis) h = p.apontar(r) || h; if (h) ultimo = h; return h; });
    cursorVR.visible = !!ultimo;
    if (ultimo) { cursorVR.position.copy(ultimo.point); cursorVR.quaternion.copy(ultimo.object.quaternion); cursorVR.translateZ(.002); }
    return hs;
  }
  const fecharPaineis = () => paineis.forEach(p => p.esconder());

  /* legenda presa a camera (Quest) ou faixa HTML (computador e celular) */
  const lcv = document.createElement('canvas'); lcv.width = 1400; lcv.height = 200;
  const ltex = new THREE.CanvasTexture(lcv); ltex.colorSpace = THREE.SRGBColorSpace;
  const leg = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0 * 200 / 1400), new THREE.MeshBasicMaterial({ map: ltex, transparent: true, depthTest: false, toneMapped: false, fog: false }));
  leg.position.set(0, -.3, -.95); leg.renderOrder = 1001; leg.visible = false; camera.add(leg);
  let legAte = 0;
  function legenda(quem, texto, seg = 4) {
    const g = lcv.getContext('2d'); g.clearRect(0, 0, 1400, 200);
    g.fillStyle = 'rgba(5,7,12,.82)'; g.beginPath(); g.roundRect(0, 0, 1400, 200, 18); g.fill();
    g.fillStyle = '#f0a340'; g.font = '600 34px Segoe UI, sans-serif'; g.fillText(quem, 36, 54);
    g.fillStyle = '#efe9df'; g.font = '400 36px Segoe UI, sans-serif';
    let l = '', y = 104; for (const w of texto.split(' ')) { const t = l ? l + ' ' + w : w; if (g.measureText(t).width > 1330 && l) { g.fillText(l, 36, y); y += 42; l = w; } else l = t; } g.fillText(l, 36, y);
    ltex.needsUpdate = true; legAte = performance.now() + seg * 1000;
    const vr = renderer.xr.isPresenting; leg.visible = vr;
    const hl = document.getElementById('legendaHTML'); if (hl && !vr) { hl.innerHTML = `<b>${quem}:</b> ${texto}`; hl.hidden = false; }
  }
  // voz do navegador (pt-BR); 'm' = instrutor Lima, 'm2' = instrutor Prado, 'f' = central
  function vozSintetica(texto, voz = 'm') {
    if (S.voz === false || !('speechSynthesis' in window)) return null;
    const vs = speechSynthesis.getVoices().filter(v => v.lang && v.lang.replace('_', '-').startsWith('pt'));
    if (!vs.length) return null;
    try {
      const u = new SpeechSynthesisUtterance(texto); u.lang = 'pt-BR';
      const br = vs.filter(v => /BR/i.test(v.lang)), lista = br.length ? br : vs;
      const fem = lista.filter(v => /francisca|thalita|maria|luciana|feminin|female|google/i.test(v.name));
      const mas = lista.filter(v => /antonio|daniel|ricardo|masculin|male/i.test(v.name) && !/female/i.test(v.name));
      u.voice = (voz === 'f' ? fem[0] : voz === 'm2' ? (mas[1] || mas[0]) : mas[0]) || lista[(voz === 'f' ? 0 : 1) % lista.length];
      u.pitch = voz === 'm2' ? .75 : voz === 'm' ? .9 : 1.05; u.rate = 1.02;
      return new Promise(r => { u.onend = u.onerror = () => r(); speechSynthesis.speak(u); });
    } catch (e) { return null; }
  }
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  async function dizer(npc, quem, linha, voz = 'm') {
    const { texto, gesto } = linha;
    const seg = Math.max(2.5, texto.length / 13);
    legenda(quem, texto, seg + .6);
    if (npc && gesto) animar(npc, gesto, seg + 1.5);
    const p = vozSintetica(texto, voz);
    const f = npc && { sintetica: true, ate: performance.now() + (p ? seg + 6 : seg) * 1000 };
    if (npc) npc.userData.fala = f;
    await (p ? Promise.race([p, espera(seg * 1000 + 1500)]) : espera(seg * 1000));
    if (npc?.userData.fala === f) npc.userData.fala = null;
    await espera(250);
  }
  const calar = () => { try { speechSynthesis.cancel(); } catch (e) { } };

  /* ================= personagens (Microsoft Rocketbox, MIT) ================= */
  function boneco(nome, corRoupa, altura = 1.75) {
    const g = new THREE.Group(), s = altura / 1.7; g.name = 'NPC_' + nome;
    const pele = new THREE.MeshStandardMaterial({ color: 0xb98a68, roughness: .7 });
    const roupa = new THREE.MeshStandardMaterial({ color: corRoupa, roughness: .85 });
    const cap = (r, l, m, x, y, z) => { const k = new THREE.Mesh(new THREE.CapsuleGeometry(r * s, l * s, 4, 12), m); k.position.set(x * s, y * s, z * s); g.add(k); return k; };
    cap(.075, .7, roupa, -.1, .44, 0); cap(.075, .7, roupa, .1, .44, 0); cap(.17, .4, roupa, 0, 1.14, 0);
    const cab = new THREE.Mesh(new THREE.SphereGeometry(.115 * s, 24, 16), pele); cab.position.set(0, 1.62 * s, 0); g.add(cab);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, 1, 8), invisivel()); hit.scale.y = altura; hit.position.y = altura / 2; hit.userData.npc = nome; g.add(hit);
    g.userData = { hit, nome };
    return g;
  }
  const modelos = {};
  const modelosProntos = fetch(HQ('personagens/manifest.json')).then(r => r.ok ? r.json() : {}).then(man => {
    const gl = new GLTFLoader();
    return Promise.all(Object.entries(man).map(([papel, info]) => gl.loadAsync(HQ(info.arquivo)).then(g => { modelos[papel] = g; }).catch(() => { })));
  }).catch(() => { });
  function personagem(papel, nome, cor, altura = 1.78) {
    const base = modelos[papel];
    if (!base) return boneco(nome, cor, altura);
    const g = new THREE.Group(); g.name = 'NPC_' + nome;
    const m = SkeletonUtils.clone(base.scene);
    m.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    g.add(m);
    const mixer = new THREE.AnimationMixer(m), acs = {};
    for (const clip of base.animations) acs[clip.name.replace(/\.\d+$/, '')] = mixer.clipAction(clip);
    const parada = acs.parada || Object.values(acs)[0];
    if (parada) { parada.play(); parada.time = Math.random() * parada.getClip().duration; }
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, 1, 10), invisivel());
    hit.scale.y = altura; hit.position.y = altura / 2; hit.userData.npc = nome; g.add(hit);
    g.userData = { hit, nome, mixer, acoes: acs, atual: parada, modelo: m, real: true, rosto: montarRosto(m), olhar: montarOlhar(m) };
    return g;
  }
  function montarRosto(m) {
    const jaw = m.getObjectByName('Bip01_MJaw');
    if (!jaw) return null;
    const palp = [['Bip01_REyeBlinkTop', -1.25], ['Bip01_LEyeBlinkTop', -1.25], ['Bip01_REyeBlinkBottom', .35], ['Bip01_LEyeBlinkBottom', .35]]
      .map(([n, k]) => { const b = m.getObjectByName(n); return b && { b, base: b.position.clone(), k }; }).filter(Boolean);
    return { jaw, jawBase: jaw.quaternion.clone(), escrito: null, boca: 0, palp, piscaIni: 0, proxPisca: performance.now() + 1000 + Math.random() * 3000 };
  }
  const QZ = new THREE.Quaternion(), EIXO_Z = new THREE.Vector3(0, 0, 1);
  function montarOlhar(m) {
    let cabeca, pescoco, olhoE, olhoD;
    m.traverse(o => { if (!o.isBone) return;
      if (/_Head$/.test(o.name)) cabeca = o; else if (/_Neck$/.test(o.name)) pescoco = o;
      else if (/_LEye$/.test(o.name)) olhoE = o; else if (/_REye$/.test(o.name)) olhoD = o; });
    if (!(cabeca && olhoE && olhoD)) return null;
    const clavs = pescoco ? pescoco.children.filter(b => /Clavicle$/.test(b.name)) : [];
    const ossos = [pescoco, cabeca, ...clavs].filter(Boolean).map(b => ({ b, base: b.quaternion.clone(), escrito: null }));
    m.updateMatrixWorld(true);
    const frenteLocal = new THREE.Vector3(0, 0, 1).applyQuaternion(cabeca.getWorldQuaternion(new THREE.Quaternion()).invert());
    return { cabeca, pescoco, olhoE, olhoD, ossos, clavs, frenteLocal, peso: 0 };
  }
  const OV1 = new THREE.Vector3(), OV2 = new THREE.Vector3(), OV3 = new THREE.Vector3(), OQ1 = new THREE.Quaternion(), OQ2 = new THREE.Quaternion(), OQ3 = new THREE.Quaternion(), OQ0 = new THREE.Quaternion();
  function girarNoMundo(osso, q, fracao, maxAng) {
    OQ3.copy(OQ0).slerp(q, fracao);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(OQ3.w)));
    if (ang > maxAng) { const parcial = OQ3.clone(); OQ3.copy(OQ0).slerp(parcial, maxAng / ang); }
    osso.parent.getWorldQuaternion(OQ1); osso.getWorldQuaternion(OQ2);
    osso.quaternion.copy(OQ1.invert().multiply(OQ3.multiply(OQ2)));
    osso.updateMatrixWorld(true);
  }
  function frenteCabeca(o) {
    o.olhoE.getWorldPosition(OV1); o.olhoD.getWorldPosition(OV2); OV1.add(OV2).multiplyScalar(.5);
    return OV3.copy(o.frenteLocal).applyQuaternion(o.cabeca.getWorldQuaternion(OQ2)).normalize();
  }
  function olhar(n, dt, posPolicial) {
    const o = n.userData.olhar; if (!o) return;
    const perto = n.visible && !n.userData.destino && n.position.distanceTo(OV1.copy(posPolicial).setY(n.position.y)) < 4.5 && n.userData.pose !== 'rendido';
    o.peso += ((perto ? 1 : 0) - o.peso) * Math.min(1, dt * 2.5);
    for (const x of o.ossos) {
      if (x.escrito && x.b.quaternion.equals(x.escrito)) x.b.quaternion.copy(x.base); else x.base.copy(x.b.quaternion);
      x.escrito = null;
    }
    if (o.peso < .01) return;
    n.updateMatrixWorld(true);
    const ombros = o.clavs.map(b => b.getWorldQuaternion(new THREE.Quaternion()));
    for (const [osso, fr, max] of [[o.pescoco, .4, .55], [o.cabeca, 1, .75]]) {
      if (!osso) continue;
      const frente = frenteCabeca(o).clone(), alvo = OV2.copy(posPolicial).sub(OV1).normalize();
      girarNoMundo(osso, OQ0.clone().setFromUnitVectors(frente, alvo), fr * o.peso, max);
    }
    if (o.pescoco) o.clavs.forEach((b, i) => { o.pescoco.getWorldQuaternion(OQ1); b.quaternion.copy(OQ1.invert().multiply(ombros[i])); b.updateMatrixWorld(true); });
    for (const x of o.ossos) x.escrito = x.b.quaternion.clone();
  }
  function animarRosto(n, dt, agora) {
    const r = n.userData.rosto; if (!r) return;
    let alvo = 0; const f = n.userData.fala;
    if (f) { if (agora > f.ate) n.userData.fala = null; else alvo = Math.max(0, .3 + .45 * Math.sin(agora * .019) * Math.sin(agora * .0063 + 1.7)); }
    r.boca += (alvo - r.boca) * Math.min(1, dt * (alvo > r.boca ? 28 : 14));
    const q = r.jaw.quaternion;
    if (r.escrito && q.equals(r.escrito)) q.copy(r.jawBase);
    q.multiply(QZ.setFromAxisAngle(EIXO_Z, r.boca * .17)); r.escrito = q.clone();
    if (agora > r.proxPisca) { r.piscaIni = agora; r.proxPisca = agora + 2500 + Math.random() * 4000; }
    const t = (agora - r.piscaIni) / 75, k = t < 1 ? t : t < 2 ? 2 - t : 0;
    for (const p of r.palp) { p.b.position.copy(p.base); p.b.position.x += p.k * k; }
  }
  function animar(npc, nome, segundos = 6, fade = .5) {
    const u = npc?.userData; if (!u?.real || !u.acoes[nome]) return;
    u.pose = nome;
    const nova = u.acoes[nome];
    if (u.atual !== nova) { nova.reset().play(); u.atual?.crossFadeTo(nova, fade, false); u.atual = nova; }
    clearTimeout(u.volta);
    if (nome !== (u.base || 'parada')) u.volta = setTimeout(() => animar(npc, u.base || 'parada'), segundos * 1000);
  }
  function moverNPC(n, dt) {
    const u = n.userData;
    if (!u.destino && u.rota?.length) u.destino = u.rota.shift();
    if (!u.destino) return;
    V2.copy(u.destino).sub(n.position); V2.y = 0;
    const L = V2.length();
    if (L < .12) { u.destino = null; if (!u.rota?.length) { const cb = u.aoChegar; u.aoChegar = null; cb?.(); } return; }
    n.position.addScaledVector(V2.normalize(), Math.min(L, (u.vel || 1.3) * dt));
    const alvo = Math.atan2(V2.x, V2.z); let d = alvo - n.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    n.rotation.y += d * Math.min(1, dt * 8);
  }
  const rota = (n, pts, vel, anim, aoChegar) => {
    const u = n.userData; u.rota = pts.map(p => B(p[0], p[1], n.position.y)); u.vel = vel; u.aoChegar = aoChegar;
    u.base = anim; animar(n, anim, 1e6, .3);
  };
  const npcs = {};
  function criarNPCs() {
    Object.values(npcs).forEach(n => scene.remove(n));
    const mk = (k, papel, nome, ponto, voz) => {
      const n = personagem(papel, nome, 0x2b3a55); const p = PT(ponto);
      n.position.fromArray(p.pos); n.rotation.y = p.rz; n.userData.giroBase = p.rz; n.userData.chave = k; n.userData.papel = papel; n.userData.voz = voz;
      n.userData.base = 'parada'; scene.add(n); npcs[k] = n; return n;
    };
    mk('lima', 'instrutor', 'Instrutor Lima', 'Instrutor', 'm');
    mk('prado', 'instrutor_tiro', 'Instrutor Prado', 'Instrutor_Tiro', 'm2');
  }
  const diz = (n, texto, gesto = 'falando') => n ? dizer(n, n.userData.nome, { texto, gesto }, n.userData.voz) : Promise.resolve();

  /* ================= portas e objetos ================= */
  const portas = {};
  for (const [k, nome, aberta] of [['sala', 'I_Porta_Sala', 1.45], ['estande', 'I_Porta_Estande', 1.45]]) {
    const o = ctx.cena.getObjectByName(nome); if (!o) continue;
    o.updateWorldMatrix(true, false);
    const q = o.getWorldQuaternion(new THREE.Quaternion());
    const col = new THREE.Mesh(new THREE.BoxGeometry(.9, 2.1, .16), invisivel());
    o.getWorldPosition(col.position); col.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(q), .44); col.position.y += 1.05;
    col.quaternion.copy(q); col.userData.porta = k; col.geometry.computeBoundsTree(); scene.add(col); col.updateMatrixWorld(true);
    portas[k] = { o, base: o.rotation.y, aberta, col, ang: 0, frac: 0 };
  }
  function moverPorta(k, frac = 1, seg = .8) {
    const p = portas[k]; if (!p) return Promise.resolve();
    const cols = ctx.colisao(), i = cols.indexOf(p.col), alvo = p.aberta * frac, a0 = p.ang;
    if (frac > .5) { if (i >= 0) cols.splice(i, 1); } else if (i < 0) cols.push(p.col);
    if (seg > .3 && p.frac !== frac) window.__som?.tocar('porta_abrindo', p.col.position);
    p.frac = frac;
    return suave(seg, e => { p.ang = a0 + (alvo - a0) * e; p.o.rotation.y = p.base + p.ang; });
  }
  // objetos da mesa e a chave: uma esfera invisivel recebe o clique
  const itens = {}, hitsItem = [];
  for (const [k, nome, r] of [['radio', 'I_Radio', .16], ['prancheta', 'I_Prancheta', .2], ['lanterna', 'I_Lanterna', .16], ['chave', 'I_Chave_Estande', .14]]) {
    const o = ctx.cena.getObjectByName(nome); if (!o) continue;
    const h = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), invisivel());
    o.getWorldPosition(h.position); h.position.y += .04; h.userData.item = k; scene.add(h); h.updateMatrixWorld(true);
    itens[k] = { o, h }; hitsItem.push(h);
  }
  const noDeposito = p => p.x > -16 && p.x < -8 && p.z > -16.2 && p.z < -13;
  const noEstande = p => p.x > 2 && p.x < 16 && p.z < -15 && p.z > -33;

  /* ================= marcas visuais das estacoes: luzes para olhar, circulos no chao ================= */
  const matOrbe = new THREE.MeshBasicMaterial({ color: 0x5cf0ff, transparent: true, opacity: .95, toneMapped: false, fog: false });
  const orbes = [];
  const texBrilho = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(160,250,255,1)'); gr.addColorStop(.35, 'rgba(92,240,255,.45)'); gr.addColorStop(1, 'rgba(92,240,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  function criarOrbes() {
    limparOrbes();
    const c = PT('Inicio').pos;          // em volta do ponto de partida: esquerda, frente-direita no alto, e atras (pelo portao)
    for (const [dx, dy, h] of [[-3.6, .4, 2.0], [3.2, 2.8, 2.7], [0, -5.6, 1.9]]) {
      const g = new THREE.Group(); g.position.set(c[0] + dx, h, c[2] - dy);
      const esf = new THREE.Mesh(new THREE.SphereGeometry(.16, 20, 14), matOrbe);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texBrilho, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(1.1); g.add(esf, halo); g.userData = { foco: 0, ok: false, esf };
      scene.add(g); orbes.push(g);
    }
  }
  function limparOrbes() { orbes.forEach(o => scene.remove(o)); orbes.length = 0; }
  const anel = new THREE.Group(); anel.visible = false; scene.add(anel);
  {
    const m = new THREE.MeshBasicMaterial({ color: 0x5cf0ff, transparent: true, opacity: .85, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
    const r = new THREE.Mesh(new THREE.RingGeometry(.48, .62, 48).rotateX(-Math.PI / 2), m); r.position.y = .03;
    const coluna = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, 2.4, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x5cf0ff, transparent: true, opacity: .12, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide }));
    coluna.position.y = 1.2; anel.add(r, coluna); anel.userData.r = r;
  }
  function mostrarAnel(ponto) { if (!ponto) { anel.visible = false; return; } anel.position.copy(PV(ponto)); anel.visible = true; }
  const perto = (ponto, r = .8) => { camera.getWorldPosition(V3); const p = PT(ponto).pos; return Math.hypot(V3.x - p[0], V3.z - p[2]) < r; };
  const rumo = () => { camera.getWorldDirection(V3); return Math.atan2(V3.x, V3.z); };
  // mira no centro da tela (estacao 1, fora do VR)
  const mira = document.createElement('div');
  Object.assign(mira.style, { position: 'fixed', left: '50%', top: '50%', width: '22px', height: '22px', margin: '-11px 0 0 -11px', borderRadius: '50%',
    border: '2px solid rgba(92,240,255,.9)', boxShadow: '0 0 0 1px rgba(0,0,0,.4)', pointerEvents: 'none', zIndex: 4, display: 'none' });
  document.body.appendChild(mira);

  /* ================= alvos giratorios do estande ================= */
  function texAlvo(ameaca) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 420; const g = cv.getContext('2d');
    g.fillStyle = '#d9c9a3'; g.fillRect(0, 0, 256, 420);
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 3; for (let r = 30; r < 140; r += 28) { g.beginPath(); g.ellipse(128, 200, r * .75, r, 0, 0, 7); g.stroke(); }
    g.fillStyle = '#3c3f46'; g.beginPath(); g.arc(128, 92, 40, 0, 7); g.fill();                         // cabeca
    g.beginPath(); g.moveTo(58, 380); g.quadraticCurveTo(52, 160, 128, 140); g.quadraticCurveTo(204, 160, 198, 380); g.fill();   // tronco
    if (ameaca) {      // braco estendido com uma pistola (silhueta)
      g.fillRect(170, 180, 70, 22); g.fillStyle = '#111'; g.fillRect(212, 162, 40, 16); g.fillRect(222, 176, 12, 22);
    } else {           // mao junto ao rosto segurando um celular
      g.fillRect(166, 120, 22, 80); g.fillStyle = '#2a63b8'; g.fillRect(170, 96, 24, 40);
    }
    g.fillStyle = ameaca ? '#c8261e' : '#2459b0'; g.fillRect(0, 0, 256, 44);
    g.fillStyle = '#fff'; g.font = '700 30px Segoe UI, sans-serif'; g.textAlign = 'center'; g.fillText(ameaca ? 'AMEAÇA' : 'NÃO ATIRE', 128, 32);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const TEX_AMEACA = texAlvo(true), TEX_NEUTRO = texAlvo(false);
  const alvos = [1, 2, 3].map(i => {
    const p = PT('Alvo_' + i).pos, g = new THREE.Group(); g.position.set(p[0], p[1], p[2]);
    const frente = new THREE.Mesh(new THREE.PlaneGeometry(.5, .82), new THREE.MeshBasicMaterial({ map: TEX_AMEACA }));
    frente.position.y = 1.42; frente.userData.alvo = i - 1;
    const verso = new THREE.Mesh(new THREE.PlaneGeometry(.5, .82), new THREE.MeshStandardMaterial({ color: 0x8a6d47, roughness: .9 }));
    verso.position.y = 1.42; verso.rotation.y = Math.PI; ctx.iluminar(verso.material);
    const marcas = new THREE.Group(); frente.add(marcas);
    g.add(frente, verso); g.rotation.y = Math.PI / 2; scene.add(g);
    return { g, frente, marcas, ameaca: true, aberto: false };
  });
  const tiro = { ativo: false, prox: 0, mostrados: 0, ate: 0, atual: -1 };
  function virarAlvo(a, aberto) {
    if (a.aberto === aberto) return; a.aberto = aberto;
    const r0 = a.g.rotation.y, r1 = aberto ? 0 : Math.PI / 2;
    suave(.22, e => { a.g.rotation.y = r0 + (r1 - r0) * e; });
    if (!aberto) setTimeout(() => { a.marcas.clear(); }, 260);
  }
  function cicloAlvos(agora) {
    if (!tiro.ativo) return;
    if (tiro.atual >= 0 && agora > tiro.ate) { virarAlvo(alvos[tiro.atual], false); tiro.atual = -1; tiro.prox = agora + 900 + Math.random() * 700; }
    if (tiro.atual < 0 && agora > tiro.prox) {
      const i = Math.floor(Math.random() * 3), a = alvos[i];
      a.ameaca = tiro.mostrados < 2 ? true : Math.random() < .65;        // os dois primeiros sempre mostram ameaca
      a.frente.material.map = a.ameaca ? TEX_AMEACA : TEX_NEUTRO; a.frente.material.needsUpdate = true;
      tiro.mostrados++; tiro.atual = i; tiro.ate = agora + (a.ameaca ? 3000 : 2400); virarAlvo(a, true);
    }
  }
  function pararAlvos() { tiro.ativo = false; tiro.atual = -1; alvos.forEach(a => virarAlvo(a, false)); }

  /* ================= arma (copiada do cassino: saque, disparo, clarao, capsula, recarga) ================= */
  let AC = null;
  function estouro(dur, corte, vol, grave = 0) {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      const n = Math.floor(AC.sampleRate * dur), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) { const t = i / n; d[i] = ((Math.random() * 2 - 1) * (1 - grave) + Math.sin(i / AC.sampleRate * 2 * Math.PI * 55) * grave) * Math.pow(1 - t, 3.2); }
      const s = AC.createBufferSource(); s.buffer = b;
      const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = corte;
      const g = AC.createGain(); g.gain.value = vol; s.connect(f).connect(g).connect(AC.destination); s.start();
    } catch (e) { }
  }
  function bip(freq = 880, seg = .12, vol = .15) {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      const o = AC.createOscillator(), g = AC.createGain(); o.frequency.value = freq;
      g.gain.setValueAtTime(vol, AC.currentTime); g.gain.exponentialRampToValueAtTime(.0005, AC.currentTime + seg);
      o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + seg);
    } catch (e) { }
  }
  const somOu = (n, sintetico) => window.__som?.tocar(n) || sintetico();
  const somTiro = () => somOu('tiro_pistola', () => estouro(.3, 3200, .9, .25));
  const gl = new GLTFLoader();
  const arma = new THREE.Group(); arma.visible = false;
  const texFlash = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
    g.translate(64, 64);
    for (let k = 0; k < 7; k++) {
      g.rotate(Math.PI * 2 / 7 + (Math.random() - .5) * .3); const L = 34 + Math.random() * 28;
      const gr = g.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, 'rgba(255,240,190,1)'); gr.addColorStop(.5, 'rgba(255,170,60,.8)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, -9); g.lineTo(L, 0); g.lineTo(0, 9); g.fill();
    }
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(.5, 'rgba(255,200,90,.7)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const matFlash = new THREE.MeshBasicMaterial({ map: texFlash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
  const clarao = new THREE.Group();
  { const geo = new THREE.PlaneGeometry(.2, .2), a = new THREE.Mesh(geo, matFlash), b = new THREE.Mesh(geo, matFlash), c = new THREE.Mesh(geo, matFlash);
    b.rotation.y = Math.PI / 2; b.scale.x = 1.5; c.rotation.x = Math.PI / 2; c.scale.y = 1.5; clarao.add(a, b, c); clarao.visible = false; }
  clarao.position.set(0, 0, -.2); arma.add(clarao);
  function acenderFlash() { clarao.rotation.z = Math.random() * 6.28; clarao.scale.setScalar(.75 + Math.random() * .6); clarao.visible = true; setTimeout(() => { clarao.visible = false; }, 85); }
  const soltos = [], geoCaps = new THREE.CylinderGeometry(.0045, .0045, .019, 6), matCaps = new THREE.MeshBasicMaterial({ color: 0xb8923a });
  function capsula() {
    const m = new THREE.Mesh(geoCaps, matCaps); arma.getWorldPosition(m.position); m.position.y += .015;
    const lado = new THREE.Vector3(1, 0, 0).applyQuaternion(arma.getWorldQuaternion(new THREE.Quaternion()));
    scene.add(m); soltos.push({ m, v: lado.multiplyScalar(1.6 + Math.random()).add(new THREE.Vector3(0, 1.8, 0)), t: 0, vida: 1.1, giro: 20 });
  }
  const marcas = [], geoMarca = new THREE.CircleGeometry(.014, 10), matMarca = new THREE.MeshBasicMaterial({ color: 0x050505 });
  function marcar(h) {
    const m = marcas.length >= 40 ? marcas.shift() : new THREE.Mesh(geoMarca, matMarca);
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    m.position.copy(h.point).addScaledVector(n, .004); m.lookAt(h.point.clone().add(n)); scene.add(m); marcas.push(m);
  }
  gl.loadAsync(HQ('modelos/arma.glb')).then(g => {
    g.scene.traverse(o => { if (o.isMesh) o.material = [].concat(o.material).map(m => ctx.iluminar(m.clone()))[0]; });
    arma.add(g.scene);
  }).catch(() => { const k = new THREE.Mesh(new THREE.BoxGeometry(.035, .12, .19), new THREE.MeshStandardMaterial({ color: 0x1a1a1a })); k.position.set(0, -.03, -.05); arma.add(k); });
  const controle = mao => (ctx.controles || []).find(c => c.userData.mao === mao);
  function mostrarControle(mao, visivel) {
    const i = (ctx.controles || []).findIndex(c => c.userData.mao === mao);
    for (const [k, g] of (ctx.grips || []).entries()) if (g.userData.mao === mao || (g.userData.mao === undefined && k === i)) g.visible = visivel;
  }
  function sacarArma(on) {
    S.armaNaMao = on;
    const pai = renderer.xr.isPresenting ? (controle('right') || ctx.controles?.[0] || camera) : camera;
    pai.add(arma);
    if (pai === camera) { arma.position.set(.17, -.13, -.38); arma.rotation.set(0, 0, 0); } else { arma.position.set(0, 0, -.02); arma.rotation.set(0, 0, 0); }
    arma.visible = on; mostrarControle('right', !on); cartao();
  }
  // a arma so e liberada no estande (estacao 8, depois de ocupar a baia) ou depois de concluir o treinamento
  const armaLiberada = () => S.concluido || ei > 7 || (ei === 7 && pi >= 2);
  function sacar(on) {
    if (on && !armaLiberada()) {
      legenda('Instrutor', ei === 7 ? 'Ainda não: primeiro ocupe a baia do meio, na faixa amarela.' : 'A arma só é liberada no estande de tiro, na estação 8.', 4);
      return;
    }
    if (!on && S.recarregando) return;
    sacarArma(on);
  }
  let ultimoTiro = 0;
  const CARREGADOR = 15, MIRA = new THREE.Vector3(), BOCA = new THREE.Vector3();
  function recarregar() {
    if (!S.armaNaMao) { if (S.ativo && ei === 7) legenda('Instrutor', 'Para recarregar, a arma precisa estar na mão.', 3); return; }
    if (S.recarregando || (S.municao >= CARREGADOR && !F.querRecarga)) return;
    S.recarregando = true; cartao();
    const som = window.__som, seg = Math.min(4, (som?.tem?.('recarregar_pistola') && som.duracao('recarregar_pistola')) || 1.6);
    if (!som?.tocar('recarregar_pistola')) estouro(.08, 2500, .3);
    const rx = arma.rotation.x, rz = arma.rotation.z;
    suave(Math.min(.35, seg / 3), e => { arma.rotation.x = rx + .5 * e; arma.rotation.z = rz + .35 * e; });
    setTimeout(() => suave(.3, e => { arma.rotation.x = rx + .5 * (1 - e); arma.rotation.z = rz + .35 * (1 - e); }), Math.max(300, seg * 1000 - 320));
    setTimeout(() => { S.municao = CARREGADOR; S.recarregando = false; F.recarregou = true; cartao(); }, seg * 1000);
  }
  const rayT = new THREE.Raycaster(); rayT.firstHitOnly = true;
  function disparar(ray) {
    const agora = performance.now(); if (agora - ultimoTiro < 260 || S.recarregando) return true; ultimoTiro = agora;
    if (S.municao <= 0) { estouro(.03, 5000, .25); legenda('Instrutor', 'Carregador vazio: recarregue.', 2.5); return true; }
    S.municao--;
    if (arma.parent === camera) {
      const h0 = ray.intersectObjects([...ctx.colisao(), ...alvos.map(a => a.frente)], false)[0];
      MIRA.copy(h0 ? h0.point : ray.ray.origin.clone().addScaledVector(ray.ray.direction, 30));
      arma.lookAt(MIRA); arma.rotateY(Math.PI); arma.updateMatrixWorld(true);
      clarao.getWorldPosition(BOCA); rayT.set(BOCA, MIRA.clone().sub(BOCA).normalize());
    } else {
      arma.updateMatrixWorld(true); clarao.getWorldPosition(BOCA);
      rayT.set(BOCA, MIRA.set(0, 0, -1).applyQuaternion(arma.getWorldQuaternion(new THREE.Quaternion())).normalize());
    }
    somTiro(); acenderFlash(); capsula(); cartao(); const rx = arma.rotation.x; arma.rotation.x = rx + .22;
    setTimeout(() => { arma.rotation.x = rx; }, 130);
    // pessoas: no treino nunca se atira em pessoa
    const pessoas = Object.values(npcs).filter(n => n.visible);
    const hn = rayT.intersectObjects(pessoas.map(n => n.userData.hit), false)[0];
    const ha = rayT.intersectObjects(alvos.filter(a => a.aberto).map(a => a.frente), false)[0];
    const hp = rayT.intersectObjects(ctx.colisao(), false)[0];
    if (hn && (!hp || hn.distance < hp.distance) && (!ha || hn.distance < ha.distance)) {
      registrar(ei === 8 ? 'obs_sem_ordem' : 'obs_disparo_fora', 'disparo na direcao de uma pessoa');
      legenda('Instrutor', 'Pare! Nunca aponte nem atire numa pessoa sem uma ameaça real. Guarde a arma.', 6);
      return true;
    }
    if (ha && (!hp || ha.distance < hp.distance + .05)) {
      const a = alvos[ha.object.userData.alvo];
      const m = new THREE.Mesh(geoMarca, matMarca); m.position.copy(a.frente.worldToLocal(ha.point.clone())); m.position.z = .003; a.marcas.add(m);
      if (a.ameaca) {
        F.acertos = (F.acertos || 0) + 1; bip(1200, .1, .12);
        if (S.ativo && ei === 7 && pi === 3) legenda('Instrutor', `Acertou uma ameaça (${Math.min(3, F.acertos)} de 3).`, 2.5);
        tiro.ate = Math.min(tiro.ate, performance.now() + 250);
      } else {
        registrar('obs_alvo_neutro'); bip(300, .25, .1);
        legenda('Instrutor', 'Esse alvo não mostrava ameaça (só um celular). Só atire diante de uma ameaça.', 5);
      }
      return true;
    }
    if (hp?.face) marcar(hp);
    if (S.ativo && !(ei === 7 && pi === 3) && !noEstande(BOCA)) { registrar('obs_disparo_fora'); legenda('Instrutor', 'Fora do estande não se atira. Guarde a arma.', 4); }
    return true;
  }
  function efeitos(dt) {
    for (let i = soltos.length - 1; i >= 0; i--) {
      const o = soltos[i]; o.t += dt; o.v.y -= 9.8 * dt; o.m.position.addScaledVector(o.v, dt); if (o.giro) o.m.rotation.x += o.giro * dt;
      if (o.m.position.y < .02) { o.m.position.y = .02; o.v.set(0, 0, 0); }
      if (o.t > o.vida) { scene.remove(o.m); soltos.splice(i, 1); }
    }
  }

  /* ================= cartao da estacao (HTML no computador e celular; placa presa a vista no Quest) ================= */
  const cart = document.createElement('div'); cart.id = 'cartaoEstacao'; cart.hidden = true;
  Object.assign(cart.style, { position: 'fixed', right: '16px', top: '16px', width: 'min(360px, calc(100vw - 32px))', boxSizing: 'border-box', zIndex: 6,
    background: 'rgba(11,14,22,.9)', color: '#efe9df', border: '1px solid rgba(92,240,255,.55)', borderRadius: '6px', padding: '12px 14px',
    font: '14px/1.45 "Segoe UI", system-ui, sans-serif', pointerEvents: 'none' });
  if (ctx.toque && innerWidth < 700) Object.assign(cart.style, { top: '84px', right: '10px', width: 'calc(100vw - 20px)', fontSize: '13px' });
  document.body.appendChild(cart);
  const ccv = document.createElement('canvas'); ccv.width = 768; ccv.height = 420;
  const ctex = new THREE.CanvasTexture(ccv); ctex.colorSpace = THREE.SRGBColorSpace;
  const cartVR = new THREE.Mesh(new THREE.PlaneGeometry(.46, .46 * 420 / 768), new THREE.MeshBasicMaterial({ map: ctex, transparent: true, depthTest: false, toneMapped: false, fog: false }));
  cartVR.position.set(-.3, .2, -.9); cartVR.renderOrder = 1002; cartVR.visible = false; camera.add(cartVR);
  let ultimoCartao = '';
  function cartao() {
    const E = EST[ei], vr = renderer.xr.isPresenting;
    const on = S.ativo && !!E;
    const passos = on ? E.passos.map((p, i) => [por(p.curto || p.t), i < pi]) : [];
    const instr = on && E.passos[pi] ? por(E.passos[pi].t) : '';
    const armaTxt = S.armaNaMao ? (S.recarregando ? 'Arma: recarregando…' : `Arma na mão · ${S.municao}/${CARREGADOR}`) : '';
    const chave = [on, ei, pi, instr, armaTxt, vr, dev()].join('|');
    if (chave === ultimoCartao) return; ultimoCartao = chave;
    cart.hidden = !on || vr; cartVR.visible = on && vr;
    if (!on) return;
    cart.innerHTML = `<div style="color:#5cf0ff;font:600 11px Consolas,monospace;letter-spacing:.1em">ESTAÇÃO ${ei + 1} DE ${EST.length}</div>
      <div style="font-weight:700;font-size:16px;margin:2px 0 6px">${E.nome}</div>
      <div style="margin-bottom:6px">${instr}</div>
      ${passos.length > 1 ? passos.map(([t, ok]) => `<div style="color:${ok ? '#9fd49a' : '#a7a194'}">${ok ? '✓' : '·'} ${t}</div>`).join('') : ''}
      ${armaTxt ? `<div style="margin-top:6px;color:#f0a340;font:500 12px Consolas,monospace">${armaTxt}</div>` : ''}`;
    const g = ccv.getContext('2d'); g.clearRect(0, 0, 768, 420);
    g.fillStyle = 'rgba(11,14,22,.86)'; g.beginPath(); g.roundRect(0, 0, 768, 420, 18); g.fill();
    g.strokeStyle = 'rgba(92,240,255,.6)'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#5cf0ff'; g.font = '600 24px Consolas, monospace'; g.fillText(`ESTAÇÃO ${ei + 1} DE ${EST.length}`, 26, 42);
    g.fillStyle = '#efe9df'; g.font = '700 34px Segoe UI, sans-serif'; g.fillText(E.nome, 26, 86);
    g.font = '400 28px Segoe UI, sans-serif';
    let y = 132, l = '';
    for (const w of instr.split(' ')) { const t = l ? l + ' ' + w : w; if (g.measureText(t).width > 716 && l) { g.fillText(l, 26, y); y += 34; l = w; if (y > 360) break; } else l = t; }
    if (y <= 360) g.fillText(l, 26, y);
    if (armaTxt) { g.fillStyle = '#f0a340'; g.font = '500 24px Consolas, monospace'; g.fillText(armaTxt, 26, 400); }
    ctex.needsUpdate = true;
  }

  /* ================= as 10 estacoes ================= */
  const T = (pc, quest, toque) => ({ pc, quest, toque: toque ?? pc });
  const lima = () => npcs.lima, prado = () => npcs.prado;
  let tokenFala = 0;
  async function instruir(texto, quem = 'lima') {          // o instrutor fala a instrucao do passo (a voz anterior e cortada)
    const t = ++tokenFala; calar(); await espera(60); if (t !== tokenFala) return;
    const n = quem === 'prado' ? prado() : lima();
    await dizer(n, n?.userData.nome || 'Instrutor', { texto, gesto: null }, n?.userData.voz || 'm');
  }
  const EST = [
    { nome: 'Olhar ao redor', passos: [
      { acao: 'e1_olhar', curto: 'Encontre as 3 luzes azuis',
        t: T('Segure o botão do mouse e arraste para olhar ao redor. Encontre as 3 luzes azuis e deixe cada uma no círculo do meio da tela por um instante.',
             'Vire a cabeça e o corpo para olhar ao redor. Encontre as 3 luzes azuis e olhe direto para cada uma por um instante.',
             'Arraste o dedo na tela para olhar ao redor. Encontre as 3 luzes azuis e deixe cada uma no círculo do meio da tela.'),
        entrar: criarOrbes, feito: () => orbes.length && orbes.every(o => o.userData.ok) } ] },
    { nome: 'Andar e girar', passos: [
      { curto: 'Ande até o 1º círculo azul',
        t: T('Use W A S D (ou as setas ↑ ↓) para andar até o círculo azul no chão. Segure Shift para correr.',
             'Empurre o analógico esquerdo para andar até o círculo azul no chão. Também dá para teleportar: aponte o controle direito para o chão e aperte o gatilho.',
             'Arraste o círculo no canto de baixo, à esquerda, para andar até o círculo azul no chão.'),
        entrar: () => mostrarAnel('Anel_A'), feito: () => perto('Anel_A') },
      { acao: 'e2_andar', curto: 'Ande até o 2º círculo', t: 'Muito bem. Agora vá até o próximo círculo azul.',
        entrar: () => mostrarAnel('Anel_B'), feito: () => perto('Anel_B') },
      { acao: 'e2_girar', curto: 'Dê meia-volta sem andar',
        t: T('Agora gire sem sair do lugar: use as setas ← → ou arraste o mouse. Dê meia-volta.',
             'Agora gire sem sair do lugar: empurre o analógico direito para o lado (gira de 30 em 30 graus) ou vire o corpo. Dê meia-volta.',
             'Agora gire sem sair do lugar: arraste o dedo na tela para o lado. Dê meia-volta.'),
        entrar: () => { mostrarAnel(null); F.giro = 0; F.rumo = rumo(); }, feito: () => F.giro >= Math.PI * .9 } ] },
    { nome: 'Marcadores', passos: [
      { acao: 'e3_marcadores', curto: 'Leia os 3 marcadores laranja',
        t: T('Os círculos laranja são marcadores: explicam lugares e objetos. Clique em cada um para ler (viatura, sala e estande). Clique de novo para fechar.',
             'Os círculos laranja são marcadores: explicam lugares e objetos. Aponte o controle para cada um e aperte o gatilho para ler (viatura, sala e estande). Gatilho de novo fecha.',
             'Os círculos laranja são marcadores: explicam lugares e objetos. Toque em cada um para ler (viatura, sala e estande). Toque de novo para fechar.'),
        entrar: () => { F.marc = new Set(); if (ctx.hotspots) ctx.hotspots.visible = true; }, feito: () => F.marc.size >= 3 } ] },
    { nome: 'Conversar', passos: [
      { acao: 'e4_conversar', curto: 'Fale com o instrutor Lima',
        t: T('Vá até o instrutor Lima, perto da porta da sala de instrução. Chegue perto, clique nele e escolha a melhor resposta.',
             'Vá até o instrutor Lima, perto da porta da sala de instrução. Chegue perto, aponte o controle para ele, aperte o gatilho e escolha a melhor resposta.',
             'Vá até o instrutor Lima, perto da porta da sala de instrução. Chegue perto, toque nele e escolha a melhor resposta.'),
        feito: () => F.conversou } ] },
    { nome: 'Menu, rádio e checklist', passos: [
      { acao: 'e5_menu', curto: 'Abra o menu',
        t: T('O menu guarda o rádio, o checklist e outras ações. Aperte T para abrir o menu.',
             'O menu guarda o rádio, o checklist e outras ações. Aperte o botão Y (controle esquerdo) ou B (controle direito).',
             'O menu guarda o rádio, o checklist e outras ações. Toque no botão Menu, embaixo à direita.'),
        feito: () => F.menuAberto },
      { acao: 'e5_radio', curto: 'Use o rádio', t: T('No menu, escolha “Rádio: informar à central”.', 'No menu, aponte para “Rádio: informar à central” e aperte o gatilho.', 'No menu, toque em “Rádio: informar à central”.'),
        feito: () => F.radio },
      { acao: 'e5_checklist', curto: 'Abra o checklist', t: T('Agora abra o checklist: pelo menu ou com a tecla K. Ele mostra o que já foi feito.', 'Agora abra o menu de novo e escolha “Checklist”. Ele mostra o que já foi feito.', 'Agora abra o menu de novo e toque em “Checklist”. Ele mostra o que já foi feito.'),
        feito: () => F.checklist } ] },
    { nome: 'Porta e objeto', passos: [
      { acao: 'e6_porta', curto: 'Abra a porta da sala',
        t: T('Portas se abrem do mesmo jeito em todas as fases. Chegue perto da porta da sala de instrução e clique nela.',
             'Portas se abrem do mesmo jeito em todas as fases. Chegue perto da porta da sala de instrução, aponte para ela e aperte o gatilho.',
             'Portas se abrem do mesmo jeito em todas as fases. Chegue perto da porta da sala de instrução e toque nela.'),
        feito: () => portas.sala?.frac > .5 || !portas.sala },
      { acao: 'e6_objeto', curto: 'Pegue a prancheta na mesa',
        t: T('Entre e pegue a prancheta que está sobre a mesa: clique nela.', 'Entre e pegue a prancheta que está sobre a mesa: aponte e aperte o gatilho.', 'Entre e pegue a prancheta que está sobre a mesa: toque nela.'),
        feito: () => F.prancheta } ] },
    { nome: 'Lanterna', passos: [
      { acao: 'e7_pegar', curto: 'Pegue a lanterna na mesa', t: 'Pegue a lanterna que está na mesa, ao lado do rádio.', feito: () => F.lanternaPega },
      { acao: 'e7_ligar', curto: 'Ligue a lanterna no depósito',
        t: T('Entre no depósito (passagem no fundo da sala, à direita). Está escuro: aperte F para ligar a lanterna.',
             'Entre no depósito (passagem no fundo da sala, à direita). Está escuro: aperte o grip, o botão lateral onde fica o dedo médio. A lanterna acompanha a sua mão.',
             'Entre no depósito (passagem no fundo da sala, à direita). Está escuro: toque no botão Lanterna.'),
        feito: () => F.lanternaPega && ctx.lanternaLigada() && (camera.getWorldPosition(V3), noDeposito(V3)) },
      { acao: 'e7_chave', curto: 'Pegue a chave do estande', t: 'Procure no quadro de chaves a chave do estande, com etiqueta vermelha, e pegue.', feito: () => F.chave } ] },
    { nome: 'Arma no estande', passos: [
      { curto: 'Abra a porta do estande', t: 'Vá até o estande de tiro, o prédio com a placa vermelha. A porta está trancada: com a chave, é só abrir a porta.', feito: () => portas.estande?.frac > .5 || !portas.estande },
      { acao: 'e8_baia', mudo: true, curto: 'Ocupe a baia do meio', t: 'Fale com o instrutor Prado se quiser e ocupe a baia do meio, no círculo azul junto à faixa amarela.',
        entrar: () => { mostrarAnel('Baia_2'); diz(prado(), 'Bem-vindo ao estande. Ocupe a baia do meio, na faixa amarela. Aqui a arma fica sempre apontada para os alvos.'); }, feito: () => perto('Baia_2', .7) },
      { acao: 'e8_sacar', curto: 'Saque a arma',
        t: T('Saque a arma: aperte Q. Com a arma na mão, o clique dispara onde você mirar.',
             'Saque a arma: aperte o botão A (controle direito). O gatilho direito dispara; mire com o próprio controle.',
             'Saque a arma: toque no botão Arma. Com a arma na mão, tocar na tela dispara naquele ponto.'),
        entrar: () => mostrarAnel(null), feito: () => S.armaNaMao },
      { acao: 'e8_acertos', curto: 'Acerte 3 alvos de ameaça',
        t: 'Os alvos vão girar. Atire só quando o alvo mostrar AMEAÇA (faixa vermelha, pessoa armada). Não atire em NÃO ATIRE (faixa azul, pessoa com celular). Acerte 3 ameaças.',
        entrar: () => { F.acertos = 0; tiro.ativo = true; tiro.mostrados = 0; tiro.prox = performance.now() + 1500; }, feito: () => (F.acertos || 0) >= 3 },
      { acao: 'e8_recarregar', curto: 'Recarregue a arma',
        t: T('Ótimo. Agora recarregue a arma: aperte R.', 'Ótimo. Agora recarregue a arma: aperte (clique) o analógico direito para baixo.', 'Ótimo. Agora recarregue a arma: toque no botão Recarregar.'),
        entrar: () => { pararAlvos(); F.recarregou = false; F.querRecarga = true; if (!S.armaNaMao) sacarArma(true); }, feito: () => F.recarregou },
      { acao: 'e8_guardar', curto: 'Guarde a arma no coldre',
        t: T('Terminou: arma no coldre. Aperte Q para guardar.', 'Terminou: arma no coldre. Aperte o botão A para guardar.', 'Terminou: arma no coldre. Toque no botão Arma para guardar.'),
        entrar: () => { F.querRecarga = false; }, feito: () => !S.armaNaMao } ] },
    { nome: 'Ordem verbal', passos: [
      { mudo: true, curto: 'Vá até o instrutor Prado no pátio', t: 'O instrutor Prado vai fazer o papel de uma pessoa em atitude suspeita, no pátio, perto da viatura. Vá até lá.',
        entrar: iniciarOrdem, feito: () => F.pradoChegou && (camera.getWorldPosition(V3), V3.distanceTo(prado().position.clone().setY(V3.y)) < 7) },
      { acao: 'e9_ordem', curto: 'Dê a ordem verbal',
        t: T('Antes de qualquer uso da força vem a ordem verbal. A uns três passos dele, clique nele e escolha o que dizer.',
             'Antes de qualquer uso da força vem a ordem verbal. A uns três passos dele, aponte para ele, aperte o gatilho e escolha o que dizer.',
             'Antes de qualquer uso da força vem a ordem verbal. A uns três passos dele, toque nele e escolha o que dizer.'),
        feito: () => F.ordem } ] },
    { nome: 'Conclusão', passos: [ { acao: 'e10_concluir', curto: 'Pronto para as fases', t: 'Treinamento básico concluído. Você está pronto para as fases.', entrar: () => concluir(), feito: () => true } ] }
  ];
  EST.forEach((E, i) => { E.fase = CEN.fases[i]; });

  function entrarPasso() {
    const E = EST[ei], p = E?.passos[pi]; if (!p) return;
    p.entrar?.();
    cartao();
    if (ei < 9 && !p.mudo) instruir(por(p.t), ei >= 7 ? 'prado' : 'lima');
  }
  function iniciarEstacao(i) {
    ei = i; pi = 0;
    if (i > 0 && i < 9) bip(660, .15, .1);
    entrarPasso();
  }
  let avancando = false;
  function conferirPasso() {
    if (!S.ativo || avancando) return;
    const E = EST[ei], p = E?.passos[pi]; if (!p) return;
    if (!p.feito()) return;
    if (p.acao) registrar(p.acao);
    if (ei === 8 && p.acao === 'e9_ordem') registrar('e9_distancia');
    pi++;
    if (pi < E.passos.length) { entrarPasso(); return; }
    if (ei >= 9) return;
    avancando = true; bip(990, .18, .12); setTimeout(() => bip(1320, .22, .12), 160);
    legenda('Instrutor', `Estação ${ei + 1} concluída!`, 2.2); cartao();
    setTimeout(() => { avancando = false; if (S.ativo) iniciarEstacao(ei + 1); }, 1800);
  }

  /* ---- estacao 4: conversa com o instrutor Lima ---- */
  function conversarLima() {
    const n = lima();
    if (!S.ativo) { diz(n, S.concluido ? 'Parabéns pelo treinamento! Pode explorar à vontade.' : 'Olá! Quando quiser, comece o treinamento pelo menu.'); return; }
    if (ei !== 3) { diz(n, ei < 3 ? 'Já já a gente conversa. Siga a estação atual.' : 'Siga em frente. Qualquer dúvida, o menu repete a instrução.'); return; }
    if (F.conversou) return;
    diz(n, 'Bom dia! Antes de começar: qual é a primeira coisa a fazer ao chegar a uma ocorrência?').then(() => {
      if (!S.ativo || ei !== 3) return;
      painelOpc('Conversa · instrutor Lima', 'Qual é a primeira coisa a fazer ao chegar a uma ocorrência?', [
        { fala: 'Observar o local e garantir a segurança antes de agir.', certo: true },
        { fala: 'Entrar correndo para resolver logo.', dica: 'Calma: pressa sem observar coloca você e os outros em risco. Tente de novo.' },
        { fala: 'Sacar a arma e apontar para todo mundo.', dica: 'A arma não é a primeira resposta. Primeiro observe e avalie. Tente de novo.' }
      ], op => {
        if (op.certo) { F.conversou = true; diz(n, 'Isso mesmo: observar primeiro. Nas fases você escolhe o que falar assim, apontando para a resposta.'); }
        else { registrar('obs_resposta'); diz(n, op.dica).then(() => { if (S.ativo && ei === 3 && !F.conversou) conversarLima(); }); }
      });
    });
  }
  function painelOpc(tag, titulo, lista, aoEscolher, texto = '') {
    fecharPaineis();
    dialogo.mostrar({ tag, titulo, texto, botoes: lista.map(op => ({ label: op.fala, acao: () => { dialogo.esconder(); aoEscolher?.(op); } })) });
  }

  /* ---- estacao 9: ordem verbal ---- */
  function iniciarOrdem() {
    const n = prado(); if (!n) return;
    F.pradoChegou = false;
    diz(n, 'Agora eu faço o papel de uma pessoa em atitude suspeita, lá no pátio perto da viatura. Vá até lá e, antes de qualquer força, dê a ordem verbal.');
    setTimeout(() => {
      const a = PT('Abordagem').pos;
      rota(n, [[3.66, 16.3], [3.66, 13.6], [a[0], -a[2]]], 1.4, 'andando', () => {
        n.userData.base = 'nervoso'; animar(n, 'nervoso', 1e6, .4); n.rotation.y = PT('Abordagem').rz; n.userData.giroBase = n.rotation.y; F.pradoChegou = true;
      });
    }, 2500);
  }
  function ordemVerbal() {
    const n = prado(); if (F.ordem || F.ordemDada) return;
    painelOpc('Ordem verbal', 'O que você faz?', [
      { fala: '“Polícia! Parado! Mostre as mãos e coloque-as na cabeça!”', certo: true },
      { fala: 'Sacar a arma e avançar sem falar nada.', dica: 'Antes de qualquer uso da força vem a ordem verbal, clara e em voz alta. Tente de novo.' },
      { fala: 'Segurar o braço dele de surpresa.', dica: 'Contato físico sem ordem antes aumenta o risco para todos. Primeiro a ordem verbal. Tente de novo.' }
    ], op => {
      if (!op.certo) { registrar('obs_sem_ordem'); legenda('Instrutor Prado', op.dica, 6); vozSintetica(op.dica, 'm2'); return; }
      camera.getWorldPosition(V3); const d = V3.distanceTo(n.position.clone().setY(V3.y));
      legenda('Você', 'Polícia! Parado! Mostre as mãos e coloque-as na cabeça!', 3.5);
      if (d < 1.8) { setTimeout(() => diz(n, 'A ordem está certa, mas você está perto demais. Afaste-se uns três passos e dê a ordem de novo.'), 1200); return; }
      setTimeout(() => {
        F.ordemDada = true; n.userData.base = 'rendido'; animar(n, 'rendido', 1e6, .4);
        diz(n, 'Perfeito: ordem clara, de uma distância segura, antes de qualquer força.', null).then(() => { F.ordem = true; });
      }, 900);
    });
  }

  /* ---- estacao 10: conclusao ---- */
  function concluir() {
    S.fim = performance.now(); S.concluido = true; cartao();
    if (ctx.hotspots) ctx.hotspots.visible = true;
    setTimeout(() => {
      registrar('e10_concluir'); S.ativo = false; cartao();
      const n = prado(); if (n) { n.userData.base = 'parada'; animar(n, 'parada', 1e6, .6); }
      bip(880, .2, .12); setTimeout(() => bip(1175, .2, .12), 180); setTimeout(() => bip(1568, .35, .12), 360);
      instruir('Parabéns! Você concluiu o treinamento básico. Está pronto para as fases. Comece pela Fase 01, A Casa em Silêncio.');
      telaFinal();
    }, 400);
  }
  function telaFinal() {
    const r = relatorio(), prox = CEN.proxima_fase;
    fecharPaineis();
    menu.mostrar({ tag: 'Fase 00 · concluída', titulo: 'Pronto para as fases',
      texto: `Tempo: ${r.tempo} · Estações: ${r.estacoes_concluidas} de 10\n\nVocê já sabe olhar, andar, ler marcadores, conversar, usar o menu, abrir portas, pegar objetos, usar a lanterna, a arma no estande e dar a ordem verbal.\n\nPróximo passo: ${prox.titulo}.`,
      botoes: [
        { label: `Ir para a ${prox.titulo}`, cor: 'rgba(92,240,255,.2)', acao: () => { location.href = prox.url; } },
        { label: 'Ver o relatório', acao: () => { fecharPaineis(); mostrarRelatorio(relatorio()); } },
        { label: 'Fazer o treinamento de novo', acao: () => comecar('treino') },
        { label: 'Explorar livremente', acao: () => fecharPaineis() }
      ], longe: 1.35 });
  }

  /* ================= fluxo ================= */
  function reiniciarCena() {
    criarNPCs(); limparOrbes(); mostrarAnel(null); pararAlvos();
    for (const k of Object.keys(portas)) moverPorta(k, 0, .05);
    for (const it of Object.values(itens)) { it.o.visible = true; it.h.visible = true; }
    if (S.armaNaMao) sacarArma(false);
    S.municao = CARREGADOR; S.recarregando = false;
    if (ctx.hotspots) ctx.hotspots.visible = false;
    ctx.fecharMarcador?.();
  }
  async function comecar(modo) {
    fecharPaineis();
    let carregou = false; modelosProntos.then(() => { carregou = true; });
    await espera(0);
    if (!carregou) {
      menu.mostrar({ tag: 'Treinamento', titulo: 'Carregando os instrutores…', texto: 'Aguarde alguns segundos.', botoes: [] });
      await Promise.race([modelosProntos, espera(30000)]);
      menu.esconder();
    }
    F = {};
    Object.assign(S, { ativo: true, concluido: false, inicio: performance.now(), fim: 0, feitos: new Map(), erros: [], graves: [], log: [], modo: 'treino', historia: false });
    document.getElementById('relatorioHTML')?.setAttribute('hidden', '');
    reiniciarCena();
    ctx.irPonto?.('Inicio');
    if (renderer.xr.isPresenting) { rig.rotation.y = 0; }
    iniciarEstacao(0);
  }
  function aviso() {
    fecharPaineis();
    menu.mostrar({
      tag: 'Treinamento · versão ' + (window.__versao || '?'), titulo: 'Fase 00 · Treinamento básico',
      texto: 'Bem-vindo ao pátio de instrução. Em 10 estações curtas você aprende os controles usados em todas as fases: olhar, andar, marcadores, conversar, menu e rádio, portas e objetos, lanterna, arma no estande e ordem verbal.\n\n' +
        'Cada estação explica, pede a ação e só avança quando você consegue. Nada aqui tira pontos. Situação fictícia, sem órgãos ou pessoas reais.\n\n' +
        ({ pc: 'Computador: arraste para olhar · W A S D anda · clique usa · T abre o menu.', quest: 'Quest: aponte e aperte o gatilho para escolher. Y ou B abre o menu.', toque: 'Celular: arraste para olhar · círculo da esquerda anda · toque para usar.' })[dev()],
      botoes: [
        { label: 'Começar o treinamento (10 estações)', cor: 'rgba(92,240,255,.2)', acao: () => comecar('treino') },
        { label: S.voz === false ? 'Voz do instrutor: desligada (só legendas)' : 'Voz do instrutor: ligada', acao: () => { S.voz = S.voz === false; aviso(); } },
        { label: 'Explorar livremente', acao: () => menu.esconder() }
      ]
    });
  }
  function radioCentral() {
    fecharPaineis(); F.radio = true;
    legenda('Você (rádio)', 'Central, aluno no pátio de instrução, iniciando o treinamento básico.', 3.5);
    window.__som?.tocar('radio_bip') || bip(1400, .12, .1);
    setTimeout(() => { window.__som?.tocar('radio_chiado'); legenda('Rádio · Central', 'Recebido. Bom treinamento.', 3); vozSintetica('Recebido. Bom treinamento.', 'f'); }, 2600);
  }
  function abrirMenu() {
    if (!S.ativo) return S.concluido ? telaFinal() : aviso();
    fecharPaineis(); F.menuAberto = true;
    const b = [];
    b.push({ label: 'Repetir a instrução', acao: () => { menu.esconder(); const p = EST[ei]?.passos[pi]; if (p) instruir(por(p.t), ei >= 7 ? 'prado' : 'lima'); } });
    if (ei >= 4) b.push({ label: 'Rádio: informar à central', acao: radioCentral });
    if (ei >= 4) b.push({ label: 'Checklist do treinamento', acao: abrirChecklist });
    if (armaLiberada()) {
      if (S.armaNaMao) b.push({ label: `Recarregar a arma (${S.municao}/${CARREGADOR})`, acao: () => { menu.esconder(); recarregar(); } });
      b.push({ label: S.armaNaMao ? 'Guardar a arma no coldre' : 'Sacar a arma', acao: () => { menu.esconder(); sacar(!S.armaNaMao); } });
    }
    if (F.lanternaPega) b.push({ label: 'Lanterna (liga/desliga)', acao: () => { ctx.setLanterna(!ctx.lanternaLigada(), camera); menu.esconder(); } });
    b.push({ label: 'Encerrar e ver o relatório', cor: 'rgba(240,80,64,.22)', acao: encerrar }, { label: 'Fechar', acao: () => menu.esconder() });
    menu.mostrar({ tag: 'Menu', titulo: 'Fase 00 · Treinamento básico', texto: `Estação ${ei + 1} de 10 · ${EST[ei]?.nome || ''} · tempo ${fmt(tempo())}`, botoes: b });
  }
  function abrirChecklist() {
    if (!S.ativo && !S.concluido) return;
    fecharPaineis(); F.checklist = true;
    const linhas = EST.map((E, i) => `${i < ei || S.concluido ? '✓' : i === ei ? '▸' : '·'} ${i + 1}. ${E.nome}` + (i === ei && !S.concluido ? `  (${pi} de ${E.passos.length})` : '')).join('\n');
    menu.mostrar({ tag: 'Checklist', titulo: 'Checklist do treinamento', texto: linhas + `\n\nTempo: ${fmt(tempo())}`, botoes: [{ label: 'Fechar', acao: () => menu.esconder() }], longe: 1.3 });
  }
  function encerrar() {
    if (!S.ativo) return;
    S.fim = performance.now(); S.ativo = false; calar(); fecharPaineis(); pararAlvos(); mostrarAnel(null); limparOrbes();
    if (S.armaNaMao) sacarArma(false);
    cartao(); mostrarRelatorio(relatorio());
  }
  function relatorio() {
    let possiveis = 0, obtidos = 0, concl = 0; const fases = [];
    CEN.fases.forEach(f => {
      const fr = { nome: f.nome, obtidos: 0, possiveis: 0, itens: [] };
      for (const a of f.acoes || []) { const ok = S.feitos.has(a.id); fr.possiveis += a.pontos; if (ok) fr.obtidos += a.pontos; fr.itens.push({ texto: a.texto, ok, pontos: a.pontos }); }
      if (fr.obtidos === fr.possiveis) concl++;
      possiveis += fr.possiveis; obtidos += fr.obtidos; fases.push(fr);
    });
    const nota = possiveis ? Math.round(obtidos / possiveis * 100) : 0;
    return { cenario: CEN.id, data: new Date().toISOString(), tempo: fmt(tempo()), modo: 'treino', nota, aprovado: concl === CEN.fases.length, obtidos, descontos: 0, possiveis,
      estacoes_concluidas: concl, atendimentos: [{ n: 1, titulo: CEN.titulo, variacao: {} }], fases, erros: S.erros, falhas_graves: [], linha_do_tempo: S.log };
  }
  function mostrarRelatorio(r) {
    const obs = r.erros.map(e => `• ${e.texto}${e.extra ? ' — ' + e.extra : ''} (estação ${e.atendimento})`).join('\n') || 'Nenhuma observação.';
    menu.mostrar({ tag: 'Relatório', titulo: `${r.estacoes_concluidas} de 10 estações · ${r.aprovado ? 'CONCLUÍDO' : 'INCOMPLETO'}`,
      texto: `Tempo: ${r.tempo} · Pontos: ${r.nota}/100\n\n${r.fases.map(f => `${f.obtidos === f.possiveis ? '✓' : '·'} ${f.nome}`).join('\n')}\n\nObservações (não descontam):\n${obs}`,
      botoes: [{ label: 'Fazer o treinamento de novo', acao: () => comecar('treino') }, { label: 'Fechar', acao: () => menu.esconder() }], longe: 1.4 });
    const el = document.getElementById('relatorioHTML');
    if (el && !renderer.xr.isPresenting) {
      const prox = CEN.proxima_fase;
      el.innerHTML = `<h2>${r.aprovado ? 'Treinamento básico concluído' : 'Treinamento básico incompleto'}</h2>
        <p>Tempo ${r.tempo} · ${r.estacoes_concluidas} de 10 estações · pontos ${r.nota}/100</p>
        ${r.fases.map(f => `<h3>${f.nome} <small>${f.obtidos}/${f.possiveis}</small></h3><ul>${f.itens.map(i => `<li class="${i.ok ? 'ok' : 'nao'}">${i.ok ? '✓' : '✗'} ${i.texto}</li>`).join('')}</ul>`).join('')}
        <h3>Observações <small>não descontam pontos</small></h3><ul>${obs.split('\n').map(l => `<li>${l.replace(/^• /, '')}</li>`).join('')}</ul>
        <p>Próximo passo: <a href="${prox.url}">${prox.titulo}</a></p>
        <p><button type="button" id="baixarRel">Baixar relatório (JSON)</button> <button type="button" id="fecharRel">Fechar</button></p>`;
      el.hidden = false;
      document.getElementById('baixarRel').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })); a.download = `relatorio_fase00_${Date.now()}.json`; a.click(); };
      document.getElementById('fecharRel').onclick = () => el.hidden = true;
    }
  }

  /* ================= clique / gatilho ================= */
  function usarItem(k) {
    const it = itens[k];
    if (k === 'radio') { legenda('Objeto', 'Rádio portátil. Nas fases, o rádio fica no menu (T no computador, Y ou B no Quest).', 5); return; }
    if (k === 'prancheta') {
      if (!S.concluido && !(S.ativo && ei === 5 && pi === 1)) { legenda('Objeto', 'Prancheta com a ficha do treinamento.', 3); return; }
      it.o.visible = false; it.h.visible = false; window.__som?.tocar('algemas', null, false, { vol: .15 });
      menu.mostrar({ tag: 'Objeto · prancheta', titulo: 'Ficha de instrução', texto: 'Objetos que você pega mostram o que importa sobre eles, como esta ficha.\n\nPróximas estações: 7 · lanterna · 8 · estande de tiro · 9 · ordem verbal · 10 · conclusão.',
        botoes: [{ label: 'Guardar a prancheta', acao: () => { menu.esconder(); F.prancheta = true; } }] });
      return;
    }
    if (k === 'lanterna') {
      if (!S.concluido && !(S.ativo && ei === 6)) { legenda('Objeto', 'Lanterna tática. Você vai usá-la na estação 7.', 3); return; }
      it.o.visible = false; it.h.visible = false; F.lanternaPega = true; legenda('Objeto', 'Lanterna no cinto.', 2.5); return;
    }
    if (k === 'chave') {
      if (!S.concluido && !(S.ativo && ei === 6 && pi === 2)) { legenda('Objeto', ei < 6 ? 'Quadro de chaves do depósito.' : 'Ligue a lanterna primeiro.', 3); return; }
      if (!ctx.lanternaLigada()) { legenda('Instrutor', 'Está escuro demais para achar a chave. Ligue a lanterna primeiro.', 4); return; }
      it.o.visible = false; it.h.visible = false; F.chave = true; window.__som?.tocar('algemas', null, false, { vol: .25 });
      legenda('Objeto', 'Chave do estande no bolso.', 2.5);
    }
  }
  function usarPorta(k) {
    const p = portas[k];
    if (k === 'sala') {
      if (!S.concluido && !(S.ativo && ei >= 5)) { legenda('Porta', 'Trancada por enquanto. Você abre na estação 6.', 3); return; }
      moverPorta('sala', p.frac > .5 ? 0 : 1); return;
    }
    if (k === 'estande') {
      if (!S.concluido && !F.chave) { legenda('Porta', 'Trancada. A chave fica no depósito da sala de instrução.', 3.5); return; }
      if (S.ativo && ei === 8 && p.frac > .5) return;          // na estacao 9 o instrutor passa pela porta
      moverPorta('estande', p.frac > .5 ? 0 : 1);
    }
  }
  function usar(ray, c) {
    for (const p of paineis) if (p.clique(ray)) return true;
    if (S.armaNaMao && (!c || c.userData.mao !== 'left')) return disparar(ray);
    // luzes da estacao 1: clicar tambem vale
    if (S.ativo && ei === 0) { const ho = ray.intersectObjects(orbes.map(o => o.userData.esf), false)[0]; if (ho) { const o = orbes.find(o => o.userData.esf === ho.object); pegarOrbe(o); return true; } }
    const hn = ray.intersectObjects(Object.values(npcs).filter(n => n.visible).map(n => n.userData.hit), false)[0];
    const hi = ray.intersectObjects([...hitsItem.filter(h => h.visible), ...Object.values(portas).map(p => p.col)], false)[0];
    const hp = ray.intersectObjects(ctx.colisao().filter(o => !o.userData.porta), false)[0];
    if (hn && (!hi || hn.distance < hi.distance) && (!hp || hn.distance < hp.distance + .3)) {
      const n = Object.values(npcs).find(p => p.userData.hit === hn.object), k = n.userData.chave;
      if (k === 'prado' && S.ativo && ei === 8 && pi === 1) {
        if (hn.distance > 9) { legenda('Instrutor', 'Chegue mais perto, a uns três passos.', 3); return true; }
        ordemVerbal(); return true;
      }
      if (hn.distance > 4.5) { legenda('Instrutor', 'Chegue mais perto para conversar (uns dois passos).', 3); return true; }
      if (k === 'lima') conversarLima();
      else diz(n, S.ativo && ei < 7 ? 'Aqui é o estande. Você chega aqui na estação 8.' : S.ativo && ei === 7 ? 'Ocupe a baia do meio e siga as instruções. Arma sempre apontada para os alvos.' : 'Bom trabalho. Pode treinar no estande à vontade.');
      return true;
    }
    if (hi && hi.distance < 3.5 && (!hp || hi.distance < hp.distance + .2)) {
      const u = hi.object.userData;
      if (u.porta) usarPorta(u.porta); else usarItem(u.item);
      return true;
    }
    if (hi && hi.distance < 8) { legenda('Dica', 'Chegue mais perto para usar.', 2); return true; }
    return false;
  }
  function pegarOrbe(o) {
    if (!o || o.userData.ok) return;
    o.userData.ok = true; bip(880 + orbes.filter(x => x.userData.ok).length * 220, .14, .12);
    suave(.35, e => o.scale.setScalar(1 - e)).then(() => { o.visible = false; });
  }
  function botao(mao) { if (mao === 'right' || !renderer.xr.isPresenting) sacar(!S.armaNaMao); }

  /* ================= quadro ================= */
  let ultimo = performance.now();
  function quadro() {
    const agora = performance.now(), dt = Math.min(.1, (agora - ultimo) / 1000); ultimo = agora;
    if (agora > legAte) { leg.visible = false; const hl = document.getElementById('legendaHTML'); if (hl && !hl.hidden) hl.hidden = true; }
    efeitos(dt);
    camera.getWorldPosition(V); camera.getWorldDirection(V2);
    // estacao 1: olhar para cada luz por um instante
    mira.style.display = S.ativo && ei === 0 && !renderer.xr.isPresenting ? 'block' : 'none';
    for (const o of orbes) {
      if (o.userData.ok) continue;
      o.userData.esf.scale.setScalar(1 + .12 * Math.sin(agora / 200));
      V3.copy(o.position).sub(V).normalize();
      if (V3.dot(V2) > Math.cos(THREE.MathUtils.degToRad(7))) { o.userData.foco += dt; if (o.userData.foco > .45) pegarOrbe(o); } else o.userData.foco = 0;
    }
    // estacao 2: giro acumulado da vista
    if (S.ativo && ei === 1 && pi === 2) { const r = rumo(); let d = r - F.rumo; d = Math.atan2(Math.sin(d), Math.cos(d)); F.giro += Math.abs(d); F.rumo = r; }
    if (anel.visible) anel.userData.r.material.opacity = .6 + .3 * Math.sin(agora / 180);
    // alvos: na estacao 8, e depois de concluir, sempre que a pessoa estiver no estande com a arma na mao
    if (S.concluido && !S.ativo) { const quer = noEstande(V) && S.armaNaMao; if (quer && !tiro.ativo) { tiro.ativo = true; tiro.mostrados = 2; tiro.prox = agora + 800; } else if (!quer && tiro.ativo) pararAlvos(); }
    cicloAlvos(agora);
    if (renderer.xr.isPresenting) for (const g of ctx.grips || []) { const q = !(g.userData.mao === 'right' && S.armaNaMao); if (g.visible !== q) g.visible = q; }
    for (const n of Object.values(npcs)) {
      const u = n.userData;
      u.mixer?.update(dt);
      animarRosto(n, dt, agora);
      olhar(n, dt, V);
      moverNPC(n, dt);
      // vira para o aluno quando ele chega perto (o Prado no papel de suspeito tambem encara)
      const encarar = u.real && !u.destino && !u.rota?.length && V.distanceTo(V3.copy(n.position).setY(V.y)) < (u.pose === 'nervoso' ? 9 : 3.5);
      if (encarar) { let d = Math.atan2(V.x - n.position.x, V.z - n.position.z) - n.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); n.rotation.y += d * Math.min(1, dt * 2.5); }
      else if (!u.fala && !u.destino && !u.rota?.length && u.giroBase != null) { let d = u.giroBase - n.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); n.rotation.y += d * Math.min(1, dt * 1.2); }
    }
    conferirPasso();
    if (S.ativo && Math.floor(agora / 1000) !== Math.floor((agora - dt * 1000) / 1000)) cartao();
    if (dev() !== quadro.dev) { quadro.dev = dev(); ultimoCartao = ''; cartao(); }
  }

  /* ================= entradas ================= */
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.repeat) return;
    if (e.code === 'KeyT') abrirMenu();
    if (e.code === 'KeyK') { if (S.ativo && ei === 4 && pi < 2) { legenda('Instrutor', 'Primeiro use o rádio pelo menu (tecla T).', 3); return; } abrirChecklist(); }
    if (e.code === 'KeyQ') sacar(!S.armaNaMao);
    if (e.code === 'KeyR') recarregar();
  });
  const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = 'Iniciar treinamento'; bt.id = 'bTrein';
  bt.onclick = () => (S.ativo ? abrirMenu() : aviso()); document.getElementById('acoes')?.prepend(bt);
  if (ctx.hotspots) ctx.hotspots.visible = false;
  for (const k of Object.keys(portas)) moverPorta(k, 0, .05);      // portas fechadas entram na colisao
  criarNPCs();
  modelosProntos.then(() => { if (!S.ativo) { criarNPCs(); } });
  const espectador = new URLSearchParams(location.search).has('espectador');
  if (!espectador) setTimeout(() => { if (!S.ativo) aviso(); }, 900);

  window.__trein = {
    _mon: { legenda, personagem, animar, menu, dialogo, relatorio, rig, camera, estado: S, portas, sacar: on => sacarArma(on), carregarPapeis: () => modelosProntos,
      ocorrencia: () => S.ativo || S.concluido ? { titulo: `Estação ${Math.min(10, ei + 1)} de 10 · ${EST[ei]?.nome || ''}`, n: ei + 1, fatos: [] } : null },   // so para o monitor.js
    clique: ray => usar(ray), gatilho: (ray, c) => usar(ray, c), botao, recarregar,
    apontar, painelAberto: () => paineis.some(p => p.mesh.visible),
    menu: abrirMenu, quadro, estado: S, relatorio,
    marcador: i => { if (S.ativo && ei === 2) { F.marc.add(i); cartao(); } },
    lanterna: on => { if (on && S.ativo && ei === 6 && !F.lanternaPega) legenda('Instrutor', 'Primeiro pegue a lanterna na mesa.', 3); },
    entrouVR: () => { ultimoCartao = ''; cartao(); if (!S.ativo && !espectador) (S.concluido ? telaFinal() : aviso()); else if (S.ativo) { const p = EST[ei]?.passos[pi]; if (p) instruir(por(p.t), ei >= 7 ? 'prado' : 'lima'); } },
    // acesso para testes automatizados e para o instrutor
    _t: { comecar, encerrar, EST, estacao: () => ei, passo: () => pi, iniciarEstacao, F: () => F, npcs, portas, moverPorta, itens, usarItem, usarPorta, sacar, disparar, recarregar, alvos, tiro, orbes, pegarOrbe,
      conversarLima, ordemVerbal, relatorio, telaFinal, abrirMenu, abrirChecklist, radioCentral, cartao,
      botoes: () => (dialogo.mesh.visible ? dialogo : menu).botoes, painel: () => (dialogo.mesh.visible ? dialogo : menu.mesh.visible ? menu : null) }
  };
  return window.__trein;
}
