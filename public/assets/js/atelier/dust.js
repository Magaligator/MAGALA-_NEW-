// Poussière d'or : des particules qui dérivent, scintillent et se laissent attirer par la lumière du curseur.
import * as THREE from 'three';

export function createDust({ count = 2000, radius = 14, height = 9, color = '#f1d682', size = 1 } = {}) {
  const pos = new Float32Array(count * 3); const seed = new Float32Array(count); const sz = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2; const r = Math.sqrt(Math.random()) * radius;
    pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = (Math.random() - 0.35) * height; pos[i * 3 + 2] = Math.sin(a) * r;
    seed[i] = Math.random() * 100; sz[i] = 0.4 + Math.pow(Math.random(), 3) * 2.2;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uSize: { value: size }, uPx: { value: 1 }, uLight: { value: new THREE.Vector3(0, 0, 0) }, uPull: { value: 1 }, uSpeed: { value: 1 }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */`
      attribute float aSeed; attribute float aSize; uniform float uTime, uSize, uPx, uPull, uSpeed; uniform vec3 uLight; varying float vA;
      void main() {
        vec3 p = position; float t = uTime * 0.12 * uSpeed + aSeed;
        p.x += sin(t * 1.3 + aSeed) * 0.9; p.y += mod(t * 0.9 + aSeed * 3.0, 9.0) - 3.0 + sin(t * 2.1) * 0.25; p.z += cos(t * 1.1 + aSeed * 2.0) * 0.9;
        vec3 d = uLight - p; float dist = length(d); p += normalize(d + 1e-4) * smoothstep(5.0, 0.0, dist) * 0.9 * uPull;   // attirée par la lumière du curseur
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float tw = 0.55 + 0.45 * sin(uTime * (1.2 + aSeed * 0.07) + aSeed * 11.0);
        vA = tw * (0.35 + 0.65 * smoothstep(8.0, 0.0, dist) * uPull + 0.2);
        gl_PointSize = aSize * uSize * uPx * (60.0 / max(0.6, -mv.z)) * (0.7 + tw * 0.6);
      }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uAlpha; varying float vA; void main() { vec2 q = gl_PointCoord - 0.5; float d = length(q); float a = smoothstep(0.5, 0.0, d); a *= a; float cross = max(0.0, 1.0 - abs(q.x) * 26.0) * max(0.0, 0.5 - abs(q.y)) + max(0.0, 1.0 - abs(q.y) * 26.0) * max(0.0, 0.5 - abs(q.x)); gl_FragColor = vec4(uColor * (a + cross * 0.5), (a + cross * 0.3) * vA * 0.85 * uAlpha); }`,
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 5;
  return {
    object: points, material: mat,
    update(t, light, px) { mat.uniforms.uTime.value = t; mat.uniforms.uPx.value = px; if (light) mat.uniforms.uLight.value.copy(light); },
    setColor(c) { mat.uniforms.uColor.value.set(c); },
  };
}
