// Le logo MAGALAÏ en or massif : le tracé du logo (Brown Sugar) est extrudé en volume, biseauté, et reçoit les reflets de la scène.
import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { LOGO } from '../brand.js';

/** Fabrique un groupe 3D du logo, centré, de largeur `width` (en unités du monde). */
export function createLogo3D({ width = 9, depth = 0.55, material } = {}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LOGO.w} ${LOGO.h}"><path d="${LOGO.d}"/></svg>`;
  const data = new SVGLoader().parse(svg);
  const shapes = []; for (const p of data.paths) shapes.push(...SVGLoader.createShapes(p));
  const geo = new THREE.ExtrudeGeometry(shapes, { depth: depth * (LOGO.w / width), bevelEnabled: true, bevelThickness: 14, bevelSize: 9, bevelSegments: 3, curveSegments: 10 });
  geo.computeBoundingBox(); const bb = geo.boundingBox; const s = width / (bb.max.x - bb.min.x);
  geo.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, -(bb.max.z + bb.min.z) / 2);
  geo.scale(s, -s, s);                                   // l'axe Y du SVG est inversé…
  const pos = geo.attributes.position; const tmp = [0, 0, 0];   // …ce qui retourne le sens des triangles : on le rétablit, sinon les normales (et donc les reflets) pointent vers l'intérieur
  for (let i = 0; i < pos.count; i += 3) { tmp[0] = pos.getX(i + 1); tmp[1] = pos.getY(i + 1); tmp[2] = pos.getZ(i + 1); pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)); pos.setXYZ(i + 2, tmp[0], tmp[1], tmp[2]); }
  geo.computeVertexNormals();
  const mat = material || new THREE.MeshPhysicalMaterial({ color: 0xe8c36a, metalness: 1, roughness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 1.8 });
  const mesh = new THREE.Mesh(geo, mat);
  const group = new THREE.Group(); group.add(mesh);
  const h = (bb.max.y - bb.min.y) * s;
  return { group, mesh, width, height: h };
}
