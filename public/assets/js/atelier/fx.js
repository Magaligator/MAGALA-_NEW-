// Effets de fin de chaîne : aberration chromatique légère, vignette, grain de film, fondu / flash, ouverture en iris (transitions entre mondes)
import * as THREE from 'three';

export const FinalShader = {
  name: 'MagalaiFinal',
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.92 }, uGrain: { value: 0.045 }, uAb: { value: 0.0006 },
    uFade: { value: 0 }, uFlash: { value: 0 }, uIris: { value: 1 }, uAspect: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain, uAb, uFade, uFlash, uIris, uAspect; uniform vec3 uTint; varying vec2 vUv;
    float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5; float r = length(c * vec2(uAspect, 1.0));
      vec2 off = c * uAb * (0.4 + r * 2.4);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= uTint;
      col *= mix(0.5, 1.0, 1.0 - smoothstep(0.18, 0.98, r * uVig));
      col += (rnd(vUv * 940.0 + uTime) - 0.5) * uGrain;
      if (uIris < 0.999) { float edge = uIris * 1.25; col *= 1.0 - smoothstep(edge - 0.14, edge, r); }
      col = mix(col, vec3(0.0), uFade) + uFlash * vec3(1.0, 0.92, 0.78);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/** Disque dont le bord se fond dans le noir : masque l'horizon net du sol (le centre reste transparent). */
export function horizonFade(radius = 70, inner = 0.3) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 128 * inner, 128, 128, 128); gr.addColorStop(0, 'rgba(8,3,10,0)'); gr.addColorStop(0.45, 'rgba(8,3,10,0.7)'); gr.addColorStop(0.78, 'rgba(8,3,10,1)'); gr.addColorStop(1, 'rgba(8,3,10,1)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.03; m.renderOrder = 0; return m;
}
