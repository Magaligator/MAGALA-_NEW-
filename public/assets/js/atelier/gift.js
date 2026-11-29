// L'écrin : un coffret de velours bordeaux au cœur du hall. En défilant, le ruban se dénoue, le couvercle s'ouvre, une paire d'étoiles s'élève dans la lumière.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function velvetTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#6e1423'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,170,180' : '20,0,6'},${Math.random() * 0.09})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 2.4); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.anisotropy = 4; return t;
}

export function createGift(M) {
  const group = new THREE.Group();
  const velvet = new THREE.MeshPhysicalMaterial({ map: velvetTexture(), color: 0xb8b8b8, roughness: 0.85, metalness: 0, sheen: 0.6, sheenColor: new THREE.Color(0xb02a46), sheenRoughness: 0.5, envMapIntensity: 0.25 });
  const satin = new THREE.MeshPhysicalMaterial({ color: 0xf1d682, metalness: 0.9, roughness: 0.28, clearcoat: 0.6, envMapIntensity: 1.6 });
  const inner = new THREE.MeshStandardMaterial({ color: 0xf2e8da, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  const W = 2.3, D = 1.7, H = 0.85;

  // socle cylindrique, anneau d'or
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.28, 72), new THREE.MeshStandardMaterial({ color: 0x14070b, roughness: 0.3, metalness: 0.9, envMapIntensity: 0.8 })); pedestal.position.y = 0.14; group.add(pedestal);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.14, 0.025, 8, 120), satin); ring.rotation.x = Math.PI / 2; ring.position.y = 0.28; group.add(ring);

  const box = new THREE.Group(); box.position.y = 0.28; group.add(box);
  const base = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 4, 0.06), velvet); base.position.y = H / 2; box.add(base);
  const lining = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.16, D - 0.16), inner); lining.rotation.x = -Math.PI / 2; lining.position.y = H - 0.035; box.add(lining);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, 0.05, 0.14), new THREE.MeshStandardMaterial({ color: 0x3a0a17, roughness: 0.9 })); slot.position.y = H - 0.06; box.add(slot);
  // lumière qui s'échappe de l'écrin
  const lightCore = new THREE.PointLight(0xffe0a0, 0, 9, 2); lightCore.position.set(0, H + 0.3, 0.2); box.add(lightCore);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.3, 4.6, 40, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uA: { value: 0 }, uColor: { value: new THREE.Color(0xffe2a8) } },
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main() { vY = position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uA; uniform vec3 uColor; varying float vY; varying vec3 vN; varying vec3 vV; void main() { float t = clamp(0.5 - vY / 4.6, 0.0, 1.0); float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(uColor, pow(1.0 - t, 1.4) * 0.38 * uA * f); }',
  })); beam.position.y = H + 2.3; beam.rotation.x = Math.PI; box.add(beam);

  // couvercle (charnière à l'arrière)
  const lidPivot = new THREE.Group(); lidPivot.position.set(0, H, -D / 2); box.add(lidPivot);
  const lid = new THREE.Mesh(new RoundedBoxGeometry(W + 0.08, 0.34, D + 0.08, 4, 0.06), velvet); lid.position.set(0, 0.17, D / 2); lidPivot.add(lid);
  const lidBand = new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, 0.05, 0.06), satin); lidBand.position.set(0, 0.34, D / 2); lidPivot.add(lidBand);

  // ruban d'or (deux bandes + nœud)
  const ribbon = new THREE.Group(); box.add(ribbon);
  const bandA = new THREE.Mesh(new THREE.BoxGeometry(0.26, H + 0.02, D + 0.1), satin); bandA.position.set(0, H / 2, 0); ribbon.add(bandA);
  const lidBandX = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.37, D + 0.12), satin); lidBandX.position.set(0, 0.17, D / 2); lidPivot.add(lidBandX);
  const knot = new THREE.Group(); knot.position.set(0, 0.36, D / 2); lidPivot.add(knot);
  for (const s of [-1, 1]) { const loop = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 14, 36), satin); loop.position.set(s * 0.3, 0.12, 0); loop.rotation.set(0.2, 0, s * 0.5); knot.add(loop); }
  const knotC = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), satin); knotC.position.y = 0.1; knot.add(knotC);
  const tails = [-1, 1].map((s) => { const t = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.7, 0.025), satin); t.position.set(s * 0.12, -0.2, 0.06); t.rotation.z = s * 0.3; knot.add(t); return t; });

  // la paire d'étoiles qui s'élève (cristal)
  const stars = new THREE.Group(); box.add(stars); stars.position.y = H;
  const n = 8; const shape = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) { const a = (i * Math.PI) / n - Math.PI / 2; const rr = i % 2 === 0 ? 1 : 0.36; i === 0 ? shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) : shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  shape.closePath(); let sg = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.08, bevelSegments: 2 }); sg.center(); sg = sg.toNonIndexed(); sg.computeVertexNormals();
  const earrings = [-1, 1].map((s) => { const e = new THREE.Group(); const star = new THREE.Mesh(sg, M.crystal); star.scale.setScalar(0.36); e.add(star); const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 12, 40), M.silver); hoop.position.y = 0.4; e.add(hoop); e.position.set(s * 0.55, 0.1, 0.1); stars.add(e); return e; });
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), new THREE.MeshStandardMaterial({ color: 0xf6efe6, roughness: 0.7, side: THREE.DoubleSide })); tag.position.set(1.0, H + 0.01, 0.46); tag.rotation.set(-Math.PI / 2, 0, 0.35); box.add(tag);

  // état animé par `set(p)` (p ∈ [0,1], piloté par le défilement)
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function set(p, t = 0) {
    const untie = sm(0.1, 0.34, p); const open = sm(0.3, 0.62, p); const rise = sm(0.5, 0.92, p);
    knot.scale.setScalar(1 - untie * 0.95); knot.position.y = 0.36 + untie * 0.6; knot.rotation.z = untie * 1.1; tails.forEach((x, i) => { x.rotation.z = (i ? 1 : -1) * (0.3 + untie * 1.1); });
    ribbon.scale.set(1 - untie, 1, 1); lidBandX.scale.x = 1 - untie; lidBandX.visible = untie < 0.98; bandA.visible = untie < 0.98;
    lidPivot.rotation.x = -open * 1.9;
    lightCore.intensity = open * 26 + rise * 14; beam.material.uniforms.uA.value = open * (0.5 + rise * 0.5);
    stars.visible = open > 0.12;
    stars.position.y = H + rise * 1.9 + Math.sin(t * 1.4) * 0.05 * rise; stars.rotation.y = rise * Math.PI * 2 + t * 0.4 * rise; stars.scale.setScalar(0.4 + rise * 0.6);
    earrings.forEach((e, i) => { e.position.x = (i ? 1 : -1) * (0.45 + rise * 0.55); e.rotation.z = Math.sin(t * 1.1 + i) * 0.08 * rise; });
    box.rotation.y = -0.25 + p * 0.5;
  }
  set(0);
  return { group, box, set, stars };
}
