let ctx = null;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function blip(freq, dur, type, gain) {
  const audio = ac();
  if (!audio) return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const g = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(audio.destination);
  osc.start(t);
  osc.stop(t + dur);
}

export function placeSound() {
  blip(420 + Math.random() * 80, 0.07, "triangle", 0.045);
}

export function tipSound() {
  blip(140, 0.16, "sine", 0.08);
  blip(90, 0.22, "square", 0.03);
}

export function clearSound() {
  blip(220, 0.12, "sine", 0.04);
}

export function collectSound() {
  blip(720, 0.1, "sine", 0.07);
  blip(980, 0.16, "triangle", 0.05);
}

export function winSound() {
  blip(523, 0.12, "sine", 0.06);
  blip(659, 0.16, "triangle", 0.05);
  blip(784, 0.22, "sine", 0.07);
}

export function buttonSound() {
  blip(72, 0.28, "sine", 0.11);
  blip(160, 0.18, "triangle", 0.06);
}

export function fireworkSound() {
  blip(740 + Math.random() * 220, 0.1, "square", 0.035);
  blip(1100 + Math.random() * 280, 0.14, "sine", 0.03);
}

export function trapSound() {
  blip(180, 0.22, "sawtooth", 0.05);
  blip(120, 0.34, "square", 0.04);
}

export function switchSound() {
  blip(520, 0.08, "triangle", 0.05);
  blip(780, 0.14, "triangle", 0.04);
}
