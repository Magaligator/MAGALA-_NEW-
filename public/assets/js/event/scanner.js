// Lecteur de QR par la caméra (BarcodeDetector, sinon jsQR) — partagé par la caisse et l'écran des vendeuses
// ------------------------------------------------------------------ caméra
export const scanner = (() => {
  let stream = null; let active = false; let starting = false; let detector = null; let video = null; const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
  async function start(el, onCode, onError) {
    video = el;
    if (starting) return;
    if (active && stream) { video.srcObject = stream; video.muted = true; await video.play().catch(() => {}); return; }   // l'écran a été redessiné : on rebranche le flux sur le nouvel élément
    starting = true;
    try { await begin(onCode, onError); } finally { starting = false; }
  }
  async function begin(onCode, onError) {
    if (!window.isSecureContext) return onError('La caméra exige une connexion sécurisée (HTTPS). Utilisez la recherche manuelle ci-dessous.');
    if (!navigator.mediaDevices?.getUserMedia) return onError('Ce navigateur ne donne pas accès à la caméra. Utilisez la recherche manuelle ci-dessous.');
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
    catch (e) { return onError(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'L’accès à la caméra a été refusé. Autorisez-le dans les réglages du navigateur pour ce site, ou utilisez la recherche manuelle.' : `Caméra indisponible (${e.name}). Utilisez la recherche manuelle.`); }
    video.srcObject = stream; video.setAttribute('playsinline', ''); video.muted = true; await video.play().catch(() => {});
    if ('BarcodeDetector' in window) { try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch { detector = null; } }
    if (!detector && !window.jsQR) return onError('Aucun lecteur de QR disponible sur cet appareil. Utilisez la recherche manuelle.');
    active = true; loop(onCode);
  }
  async function loop(onCode) {
    if (!active) return;
    try {
      let text = null;
      if (detector) { const c = await detector.detect(video); if (c.length) text = c[0].rawValue; }
      else if (video.videoWidth) {
        const w = Math.min(720, video.videoWidth); const h = Math.round(video.videoHeight * w / video.videoWidth); canvas.width = w; canvas.height = h; ctx.drawImage(video, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h); const c = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' }); if (c?.data) text = c.data;
      }
      if (text) { onCode(text); return; }
    } catch { if (detector && window.jsQR) detector = null; /* BarcodeDetector présent mais défaillant (ex. service de lecture absent sur certains Android) : repli définitif sur jsQR ; sinon image pas prête → on réessaie */ }
    setTimeout(() => active && requestAnimationFrame(() => loop(onCode)), 110);
  }
  function stop() { active = false; stream?.getTracks().forEach((t) => t.stop()); stream = null; if (video) video.srcObject = null; }
  return { start, stop };
})();

