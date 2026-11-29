// Le son : entièrement synthétisé (aucun fichier). Il est coupé par défaut ; il ne démarre qu'à la demande de la visiteuse (bouton « Son »).
// Il accompagne les gestes : cloche d'entrée dans une alcôve, froissement de soie en changeant de pièce, carillon à l'ajout au panier.
const CHORDS = {
  hall: [146.83, 220, 277.18, 440],           // ré majeur, large
  essentielles: [196, 293.66, 392, 493.88],   // sol : clair
  eclatantes: [220, 329.63, 440, 659.25],     // la : cristallin
  precieuses: [174.61, 261.63, 349.23, 523.25], // fa : chaud
  audacieuses: [130.81, 196, 233.08, 392],    // do mineur : sombre
  nomades: [164.81, 246.94, 329.63, 415.3],   // mi : ouvert
};

export function createAudio() {
  let ctx = null; let master = null; let padGain = null; let oscs = []; let on = false; let noiseBuf = null; let filter = null;
  function ensure() {
    if (ctx) return true; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; master.connect(comp); comp.connect(ctx.destination);
    // réverbération simple : trois retards en rétroaction
    const wet = ctx.createGain(); wet.gain.value = 0.28; const fb = ctx.createGain(); fb.gain.value = 0.42; const dl = ctx.createDelay(1); dl.delayTime.value = 0.23; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    master.connect(wet); wet.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(comp);
    // nappe : quatre oscillateurs doux, filtre qui respire
    padGain = ctx.createGain(); padGain.gain.value = 0.0; filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 760; filter.Q.value = 0.6;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lfoG = ctx.createGain(); lfoG.gain.value = 320; lfo.connect(lfoG); lfoG.connect(filter.frequency); lfo.start();
    oscs = CHORDS.hall.map((f, i) => { const o = ctx.createOscillator(); o.type = i === 3 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = (i - 1.5) * 4; const g = ctx.createGain(); g.gain.value = i === 3 ? 0.35 : 0.5; o.connect(g); g.connect(filter); o.start(); return o; });
    filter.connect(padGain); padGain.connect(master);
    const len = ctx.sampleRate * 1.5; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  const now = () => ctx.currentTime;
  function chime(freq = 880, vol = 0.22, dur = 1.8) {
    if (!on || !ctx) return; const t = now();
    for (const [mul, v, d] of [[1, 1, 1], [2.756, 0.45, 0.6], [5.404, 0.2, 0.35]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * mul; const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur * d); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur * d + 0.1);
    }
  }
  function noise(freqFrom, freqTo, dur, vol, q = 1.2, type = 'bandpass') {
    if (!on || !ctx) return; const t = now(); const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freqFrom, t); f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.25); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.05);
  }
  const api = {
    get on() { return on; },
    toggle() {
      if (!ensure()) return false; on = !on; if (ctx.state === 'suspended') ctx.resume();
      master.gain.cancelScheduledValues(now()); master.gain.linearRampToValueAtTime(on ? 0.55 : 0, now() + 0.6); padGain.gain.linearRampToValueAtTime(on ? 0.09 : 0, now() + 1.6);
      if (on) { chime(587.33, 0.16, 2.4); } try { sessionStorage.setItem('mg.son', on ? '1' : '0'); } catch { /* */ } return on;
    },
    mood(id) { if (!ctx) return; const ch = CHORDS[id] || CHORDS.hall; oscs.forEach((o, i) => o.frequency.linearRampToValueAtTime(ch[i], now() + 2.2)); filter.frequency.linearRampToValueAtTime(id === 'audacieuses' ? 520 : id === 'eclatantes' ? 1100 : 760, now() + 2.4); },
    enter() { chime(392, 0.2, 2.6); chime(587.33, 0.1, 2.2); noise(260, 2200, 1.1, 0.12); },
    leave() { noise(2000, 260, 0.9, 0.1); },
    tick() { noise(3200, 2400, 0.09, 0.07, 4, 'highpass'); },
    swish() { noise(500, 3400, 0.5, 0.1); },
    add() { chime(783.99, 0.18, 1.4); setTimeout(() => chime(1174.66, 0.12, 1.4), 90); setTimeout(() => chime(1567.98, 0.08, 1.6), 190); },
    sparkle() { [0, 70, 150, 240, 340].forEach((d, i) => setTimeout(() => chime(1046.5 * [1, 1.5, 1.25, 2, 1.68][i], 0.07, 1.2), d)); },
    open() { noise(300, 1800, 1.4, 0.1); chime(523.25, 0.12, 2.8); chime(783.99, 0.08, 3); },
    hover() { chime(1318.5, 0.025, 0.5); },
  };
  return api;
}
