import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutName, missingLetters, availableLetters, nameSvg } from '../server/brown-sugar.mjs';

test('le logo MAGALAÏ se dessine avec les vrais contours Brown Sugar', () => { const r = layoutName('MAGALAÏ'); assert.ok(r.d.length > 2000); assert.deepEqual(r.missing, []); assert.ok(r.w > r.h * 3); });
test('lettres disponibles : A B C D E G I L M N O P R S T U É Ï', () => { const a = availableLetters(); for (const c of 'ABCDEGILMNOPRSTUÉÏ') assert.ok(a.includes(c), c); });
test('les lettres manquantes sont signalées (repli typographique côté site)', () => { assert.deepEqual(missingLetters('Victoria'), ['V']); assert.deepEqual(missingLetters('Aaliyah').sort(), ['H', 'Y']); assert.deepEqual(missingLetters('Naïma'), []); });
test('minuscules = majuscules (police en capitales)', () => { assert.equal(layoutName('nala').d, layoutName('NALA').d); });
test('SVG autonome valide', () => { assert.match(nameSvg('Nala'), /^<svg [^>]*viewBox="0 0 \d+ \d+"[^>]*><path fill="#6E1423" d="M/); });
