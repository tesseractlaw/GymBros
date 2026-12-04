/* =====================================================
   GYM BROS: the game
   1. Setup, assets, sound
   2. Arenas (drawn once per size)
   3. Fighters: moves, physics, drawing
   4. Computer opponent
   5. Match flow, scoring, HUD, effects
   6. Screens, input, main loop
   ===================================================== */

(() => {
/* ---------- 1. SETUP ---------- */
const VW = 960, VH = 540, GROUND = 468;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let DPR = 1;
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
document.title = GAME_TITLE;
document.getElementById('logo').textContent = GAME_TITLE;

function fit() {
  DPR = Math.min(devicePixelRatio || 1, 1.5);
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * DPR)), h = Math.max(1, Math.round(r.height * DPR));
  if (w === canvas.width && h === canvas.height) return;
  canvas.width = w; canvas.height = h;
  arenaCache = {};
}
let arenaCache = {};
addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 250));
document.addEventListener('fullscreenchange', () => setTimeout(fit, 100));

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(Math.random() * a.length)];

// Faces: the photo if there is one, otherwise a coloured initials badge
const faces = {};
function initials(name) { return name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(); }
function placeholderFace(f) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 256, 256);
  grd.addColorStop(0, f.color); grd.addColorStop(1, '#120c2b');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff'; g.font = '120px Bangers, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(initials(f.name), 128, 138);
  return c;
}
function loadFaces() {
  return Promise.all(FIGHTERS.map(f => new Promise(res => {
    faces[f.id] = placeholderFace(f);
    if (!f.photo) return res();
    const img = new Image();
    img.onload = () => { faces[f.id] = img; res(); };
    img.onerror = () => res();
    img.src = f.photo;
  })));
}
function faceHTML(f) {
  return f.photo
    ? `<div class="head" style="border-color:${f.color}"><img src="${f.photo}" alt=""></div>`
    : `<div class="head" style="border-color:${f.color};background:linear-gradient(135deg,${f.color},#120c2b)">${initials(f.name)}</div>`;
}

// Sound: tiny synthesised effects, no files needed.
// Phones only allow sound after a tap, so the first touch "unlocks" it.
// On iPhones a short silent clip is also played, which lets the game's
// sound play even when the ringer's silent switch is on.
let audio = null, muted = false, silentClip = null;
try { muted = localStorage.getItem('ff-muted') === '1'; } catch (e) {}
function silentWavURL() {
  const n = 800, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true);
  v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
function unlockAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume();
    const s = audio.createBufferSource(); s.buffer = audio.createBuffer(1, 1, 22050); s.connect(audio.destination); s.start(0);
  } catch (e) {}
  try {
    if (!silentClip) { silentClip = new Audio(silentWavURL()); silentClip.setAttribute('playsinline', ''); }
    if (silentClip.paused) silentClip.play().catch(() => {});
  } catch (e) {}
}
['pointerdown', 'touchend', 'keydown', 'click'].forEach(ev => addEventListener(ev, unlockAudio, { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden && audio && audio.state !== 'running') audio.resume().catch(() => {}); });
window.__ffAudio = () => audio ? audio.state : 'not started';
function sfx(type) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume().catch(() => {});
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    o.connect(g); g.connect(audio.destination);
    const set = { punch: [180, 60, .09, 'square', .18], kick: [120, 40, .14, 'square', .2], block: [900, 600, .05, 'triangle', .12],
      special: [80, 400, .35, 'sawtooth', .16], ko: [400, 50, .9, 'sawtooth', .2], select: [600, 900, .08, 'sine', .12],
      round: [440, 880, .25, 'triangle', .14], whoosh: [300, 150, .08, 'sine', .06] }[type];
    if (!set) return;
    o.type = set[3]; o.frequency.setValueAtTime(set[0], t); o.frequency.exponentialRampToValueAtTime(set[1], t + set[2]);
    g.gain.setValueAtTime(set[4] * 1.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + set[2]);
    o.start(t); o.stop(t + set[2] + .02);
  } catch (e) {}
}

/* ---------- 2. ARENAS ---------- */
const ARENAS = ['gym', 'rooftop', 'moon', 'stadium'];
function arenaLayer(name) {
  if (arenaCache[name]) return arenaCache[name];
  const c = document.createElement('canvas');
  c.width = Math.round(VW * (canvas.width / VW)); c.height = Math.round(VH * (canvas.height / VH));
  const g = c.getContext('2d'); g.scale(c.width / VW, c.height / VH);
  ({ gym: drawGym, rooftop: drawRooftop, moon: drawMoonBase, stadium: drawStadium })[name](g);
  return (arenaCache[name] = c);
}
function stars(g, n, h) { g.fillStyle = '#fff'; for (let i = 0; i < n; i++) { g.globalAlpha = Math.random() * .8 + .2; g.fillRect(Math.random() * VW, Math.random() * h, 1.6, 1.6); } g.globalAlpha = 1; }
function drawGym(g) {
  // back wall, mirrors, weight racks and a rubber floor
  const w = g.createLinearGradient(0, 0, 0, GROUND);
  w.addColorStop(0, '#2b2f3e'); w.addColorStop(1, '#3d4257');
  g.fillStyle = w; g.fillRect(0, 0, VW, VH);
  g.fillStyle = 'rgba(255,255,255,.05)'; for (let x = 0; x < VW; x += 80) g.fillRect(x, 0, 2, GROUND);
  g.fillStyle = '#ffd166'; g.fillRect(0, 150, VW, 10);
  g.font = '30px Bangers, Impact, sans-serif'; g.fillStyle = 'rgba(255,209,102,.35)'; g.textAlign = 'center';
  g.fillText('NO PAIN  ·  NO GAIN', VW / 2, 182);
  // mirrors
  for (const x of [120, 400, 680]) {
    const m = g.createLinearGradient(x, 200, x + 160, 380);
    m.addColorStop(0, 'rgba(190,220,255,.35)'); m.addColorStop(.5, 'rgba(120,150,200,.18)'); m.addColorStop(1, 'rgba(190,220,255,.3)');
    g.fillStyle = m; g.fillRect(x, 200, 160, 180);
    g.strokeStyle = '#9aa3b8'; g.lineWidth = 4; g.strokeRect(x, 200, 160, 180);
  }
  // dumbbell rack
  g.fillStyle = '#1b1e29'; g.fillRect(40, GROUND - 60, 260, 12); g.fillRect(40, GROUND - 20, 260, 12);
  for (let i = 0; i < 6; i++) for (const yy of [GROUND - 70, GROUND - 30]) {
    const x = 60 + i * 40; g.fillStyle = '#5c6378'; g.fillRect(x, yy + 2, 22, 5);
    g.fillStyle = '#20232f'; g.fillRect(x - 4, yy - 2, 7, 14); g.fillRect(x + 19, yy - 2, 7, 14);
  }
  // barbell on a squat rack
  g.fillStyle = '#1b1e29'; g.fillRect(720, GROUND - 170, 10, 170); g.fillRect(880, GROUND - 170, 10, 170);
  g.fillStyle = '#c9ced9'; g.fillRect(690, GROUND - 150, 230, 6);
  g.fillStyle = '#e94b3c'; g.fillRect(700, GROUND - 175, 14, 56); g.fillRect(896, GROUND - 175, 14, 56);
  // floor
  g.fillStyle = '#1a1c25'; g.fillRect(0, GROUND, VW, VH - GROUND);
  g.fillStyle = '#ffd166'; g.fillRect(0, GROUND, VW, 5);
  g.fillStyle = 'rgba(255,255,255,.04)'; for (let x = 0; x < VW; x += 96) g.fillRect(x, GROUND + 5, 2, VH);
}
function drawRooftop(g) {
  const s = g.createLinearGradient(0, 0, 0, GROUND);
  s.addColorStop(0, '#2b1b5a'); s.addColorStop(.55, '#c2477a'); s.addColorStop(1, '#ffb36b');
  g.fillStyle = s; g.fillRect(0, 0, VW, VH);
  g.fillStyle = '#ffd88a'; g.beginPath(); g.arc(700, 330, 70, 0, 7); g.fill();
  for (let layer = 0; layer < 2; layer++) {
    g.fillStyle = layer ? '#2a1640' : '#55285e';
    let x = -20;
    while (x < VW) {
      const w = rand(40, 90), h = rand(80, 220) + (layer ? 0 : 60);
      g.fillRect(x, GROUND - 30 - h, w, h + 30);
      if (layer) { g.fillStyle = 'rgba(255,214,120,.55)'; for (let wy = GROUND - 20 - h; wy < GROUND - 40; wy += 18) for (let wx = x + 6; wx < x + w - 8; wx += 14) if (Math.random() < .35) g.fillRect(wx, wy, 6, 8); g.fillStyle = '#2a1640'; }
      x += w + rand(4, 18);
    }
  }
  g.fillStyle = '#3a2a4f'; g.fillRect(0, GROUND, VW, VH - GROUND);
  g.fillStyle = '#4b3963'; g.fillRect(0, GROUND, VW, 8);
  g.fillStyle = '#1e1530'; g.fillRect(60, GROUND - 70, 70, 70); g.fillRect(70, GROUND - 120, 50, 50);   // water tank
  g.strokeStyle = '#1e1530'; g.lineWidth = 4; g.beginPath(); g.moveTo(820, GROUND); g.lineTo(840, GROUND - 90); g.lineTo(860, GROUND); g.stroke();
}
function drawMoonBase(g) {
  g.fillStyle = '#05061a'; g.fillRect(0, 0, VW, VH); stars(g, 220, GROUND - 40);
  const e = g.createRadialGradient(170, 120, 10, 190, 140, 70);
  e.addColorStop(0, '#7fb7ff'); e.addColorStop(.6, '#2a62c9'); e.addColorStop(1, '#0d2a66');
  g.fillStyle = e; g.beginPath(); g.arc(190, 140, 62, 0, 7); g.fill();
  g.fillStyle = 'rgba(70,170,110,.8)'; g.beginPath(); g.ellipse(175, 130, 22, 14, .4, 0, 7); g.fill();
  g.fillStyle = '#8c8c98'; g.beginPath(); g.moveTo(0, GROUND - 40); for (let x = 0; x <= VW; x += 60) g.lineTo(x, GROUND - 40 - Math.sin(x * .013) * 18 - 10); g.lineTo(VW, VH); g.lineTo(0, VH); g.fill();
  g.fillStyle = '#b4b2ba'; g.fillRect(0, GROUND, VW, VH - GROUND);
  g.fillStyle = 'rgba(80,78,90,.35)'; [[120, 500, 50], [480, 510, 70], [800, 495, 40]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, r, r * .22, 0, 0, 7); g.fill(); });
  g.fillStyle = '#dfe4ef'; g.beginPath(); g.arc(760, GROUND - 40, 70, Math.PI, 0); g.fill();
  g.fillStyle = '#9fb4d9'; g.fillRect(740, GROUND - 70, 40, 30);
  g.strokeStyle = '#dfe4ef'; g.lineWidth = 3; g.beginPath(); g.moveTo(640, GROUND - 40); g.lineTo(640, GROUND - 130); g.stroke();
  g.fillStyle = '#ff6b5a'; g.fillRect(640, GROUND - 130, 26, 16);
}
function drawStadium(g) {
  const s = g.createLinearGradient(0, 0, 0, GROUND);
  s.addColorStop(0, '#0b1233'); s.addColorStop(1, '#1d2f6b');
  g.fillStyle = s; g.fillRect(0, 0, VW, VH); stars(g, 60, 160);
  g.fillStyle = '#141c3f'; g.fillRect(0, GROUND - 190, VW, 150);
  for (let row = 0; row < 7; row++) for (let x = 6; x < VW; x += 12) { g.fillStyle = `hsl(${(x * 7 + row * 40) % 360},55%,${45 + Math.random() * 20}%)`; g.globalAlpha = .55; g.beginPath(); g.arc(x + (row % 2) * 6, GROUND - 180 + row * 20, 4, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  for (const x of [80, 880]) {
    g.fillStyle = '#2b345e'; g.fillRect(x - 4, 60, 8, GROUND - 250);
    g.fillStyle = '#fff8d6'; g.fillRect(x - 34, 40, 68, 26);
    const gl = g.createRadialGradient(x, 52, 4, x, 52, 160); gl.addColorStop(0, 'rgba(255,248,214,.45)'); gl.addColorStop(1, 'rgba(255,248,214,0)');
    g.fillStyle = gl; g.fillRect(x - 160, 0, 320, 220);
  }
  const f = g.createLinearGradient(0, GROUND - 40, 0, VH); f.addColorStop(0, '#2f8f4e'); f.addColorStop(1, '#1d6b37');
  g.fillStyle = f; g.fillRect(0, GROUND - 40, VW, VH - GROUND + 40);
  g.fillStyle = 'rgba(255,255,255,.08)'; for (let x = 0; x < VW; x += 120) g.fillRect(x, GROUND - 40, 60, VH);
  g.fillStyle = '#e8d9a8'; g.fillRect(380, GROUND - 6, 200, 12);
}

/* ---------- 3. FIGHTERS ---------- */
const MOVES = {
  punch: { start: .07, active: .09, recover: .15, dmg: 6, reach: 64, knock: 140, sfx: 'punch' },
  kick:  { start: .12, active: .1,  recover: .24, dmg: 9, reach: 86, knock: 210, sfx: 'kick' },
  headbutt: { start: .14, active: .32, recover: .3, dmg: 16, reach: 48, knock: 460, sfx: 'special', special: true },
  spin:     { start: .1,  active: .42, recover: .3, dmg: 15, reach: 96, knock: 360, sfx: 'special', special: true, both: true },
  pound:    { start: .1,  active: 1,   recover: .3, dmg: 16, reach: 170, knock: 300, sfx: 'special', special: true }
};
const SPEED = 250, JUMP = 760, GRAV = 2100, HALF = 26;

class Fighter {
  constructor(def, x, facing, cpu) {
    Object.assign(this, { def, x, y: GROUND, vx: 0, vy: 0, facing, cpu, hp: 100, meter: 0, state: 'idle', t: 0, move: null, moveT: 0, hit: false,
      stun: 0, blocking: false, flash: 0, anim: Math.random() * 6, rounds: 0, koSpin: 0, won: false });
  }
  get grounded() { return this.y >= GROUND - .5; }
  get busy() { return !!this.move || this.stun > 0 || this.state === 'ko'; }
  reset(x, facing) { Object.assign(this, { x, y: GROUND, vx: 0, vy: 0, facing, hp: 100, state: 'idle', move: null, stun: 0, blocking: false, flash: 0, koSpin: 0, won: false }); }

  attack(kind) {
    if (this.busy || this.state === 'ko') return;
    if (kind === 'special') {
      if (this.meter < 100) return;
      this.meter = 0; kind = this.def.special;
      if (kind === 'pound') { this.vy = -JUMP * 1.05; this.y -= 1; }
    }
    this.move = MOVES[kind]; this.moveKind = kind; this.moveT = 0; this.hit = false; this.blocking = false;
    sfx(this.move.special ? 'special' : 'whoosh');
  }

  update(dt, input, foe) {
    this.anim += dt;
    if (this.flash > 0) this.flash -= dt;
    if (this.state === 'ko') {
      this.vy += GRAV * dt; this.y += this.vy * dt; this.x += this.vx * dt; this.koSpin += dt * 8 * Math.sign(this.vx || 1);
      if (this.y >= GROUND) { this.y = GROUND; this.vy = 0; this.vx *= .85; this.koSpin = Math.PI / 2 * Math.sign(this.koSpin || 1); }
      this.x = clamp(this.x, 40, VW - 40);
      return;
    }
    if (this.won) { this.state = 'win'; this.vx = 0; this.blocking = false; }
    // face the opponent unless mid-move
    if (!this.move && this.stun <= 0) this.facing = foe.x >= this.x ? 1 : -1;

    if (this.stun > 0) {
      this.stun -= dt; this.state = 'hit'; this.vx *= .9;
    } else if (this.move) {
      this.moveT += dt;
      const m = this.move, k = this.moveKind;
      const inActive = this.moveT >= m.start && this.moveT < m.start + m.active;
      if (k === 'headbutt' && inActive) this.vx = this.facing * 620;
      else if (k === 'pound') { this.vx = this.facing * 120; }
      else if (this.grounded) this.vx *= .8;
      if (k === 'pound') {
        if (this.moveT > m.start && this.grounded && !this.hit && this.vy >= 0) { this.hit = true; this.landPound(foe); this.moveT = m.start + m.active; }
      } else if (inActive && !this.hit) this.tryHit(foe);
      if (this.moveT >= m.start + m.active + m.recover && (k !== 'pound' || this.grounded)) { this.move = null; this.vx = 0; }
      this.state = k;
    } else if (!this.won) {
      this.blocking = !!input.block && this.grounded;
      let dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (this.blocking) dir = 0;
      this.vx = dir * SPEED * (this.grounded ? 1 : .85);
      if (input.up && this.grounded && !this.blocking) { this.vy = -JUMP; this.y -= 1; }
      this.state = this.blocking ? 'block' : !this.grounded ? 'jump' : dir ? 'walk' : 'idle';
    }

    this.vy += GRAV * dt; this.y += this.vy * dt;
    if (this.y >= GROUND) { this.y = GROUND; this.vy = 0; }
    this.x += this.vx * dt;
    this.x = clamp(this.x, 40, VW - 40);
  }

  tryHit(foe) {
    const m = this.move;
    const dx = (foe.x - this.x) * this.facing, adx = Math.abs(foe.x - this.x);
    const inReach = m.both ? adx <= m.reach + HALF : dx > -10 && dx <= m.reach + HALF;
    if (inReach && Math.abs(foe.y - this.y) < 110 && foe.state !== 'ko') { this.hit = true; game.landHit(this, foe, m, Math.sign(foe.x - this.x) || this.facing); }
  }
  landPound(foe) {
    game.shake(14); game.burst(this.x, GROUND, '#e8e0c8', 24);
    game.waves.push({ x: this.x, r: 10, life: .45 });
    if (Math.abs(foe.x - this.x) <= this.move.reach && foe.grounded && foe.state !== 'ko') game.landHit(this, foe, this.move, Math.sign(foe.x - this.x) || this.facing);
  }
  takeHit(dmg, knock, dir, attacker) {
    const facingAttacker = Math.sign(attacker.x - this.x) === this.facing || Math.abs(attacker.x - this.x) < 4;
    if (this.blocking && facingAttacker) {
      this.hp = Math.max(1, this.hp - dmg * .15); this.vx = dir * knock * .5; this.stun = .08;
      this.meter = Math.min(100, this.meter + 4); return false;
    }
    this.hp = Math.max(0, this.hp - dmg);
    this.move = null; this.blocking = false; this.flash = .18;
    this.meter = Math.min(100, this.meter + 8);
    if (this.hp <= 0) { this.state = 'ko'; this.vx = dir * 340; this.vy = -560; this.y -= 1; this.stun = 0; }
    else { this.stun = .3; this.vx = dir * knock; if (knock > 300) this.vy = -320; }
    return true;
  }

  draw(g) {
    const { x, y, facing: f } = this;
    const bob = this.state === 'idle' ? Math.sin(this.anim * 4) * 2 : 0;
    const walk = this.state === 'walk' ? Math.sin(this.anim * 14) : 0;
    const k = this.moveKind, m = this.move;
    const prog = m ? clamp((this.moveT - m.start) / m.active, 0, 1) : 0;
    const ext = m && this.moveT >= m.start ? (this.moveT < m.start + m.active ? 1 : Math.max(0, 1 - (this.moveT - m.start - m.active) / m.recover)) : (m ? this.moveT / m.start : 0);

    // shadow
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.beginPath(); g.ellipse(x, GROUND + 4, 34 * clamp(1 - (GROUND - y) / 400, .4, 1), 8, 0, 0, 7); g.fill();

    g.save(); g.translate(x, y);
    if (this.state === 'ko') { g.translate(0, -40); g.rotate(this.koSpin); g.translate(0, 40); }
    if (k === 'spin' && m) g.scale(Math.cos(this.moveT * 26), 1);
    if (k === 'headbutt' && m && this.moveT >= m.start) g.rotate(f * .45);
    if (this.state === 'hit') g.rotate(-f * .12);
    if (this.state === 'win') g.translate(0, -Math.abs(Math.sin(this.anim * 7)) * 18);
    g.translate(0, bob);
    g.scale(f, 1);

    const col = this.def.color, glove = this.def.glove;
    g.lineCap = 'round'; g.lineJoin = 'round';
    // legs
    g.strokeStyle = '#1d1b33'; g.lineWidth = 13;
    g.beginPath();
    if (this.state === 'jump' || (k === 'pound' && !this.grounded)) {
      g.moveTo(-8, -58); g.lineTo(-16, -34); g.lineTo(-6, -22);
      g.moveTo(8, -58); g.lineTo(18, -36); g.lineTo(10, -24);
    } else if (k === 'kick' && m) {
      g.moveTo(-8, -58); g.lineTo(-14, 0);
      g.moveTo(8, -58); g.lineTo(8 + 70 * ext, -58 + 10 * (1 - ext) + 6);
    } else {
      g.moveTo(-8, -58); g.lineTo(-10 - walk * 14, 0);
      g.moveTo(8, -58); g.lineTo(10 + walk * 14, 0);
    }
    g.stroke();
    // shoes
    g.fillStyle = '#f4f1ea';
    if (!(this.state === 'jump' || (k === 'pound' && !this.grounded))) {
      if (k === 'kick' && m) { g.beginPath(); g.ellipse(-14, -2, 11, 6, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(14 + 70 * ext, -52 + 10 * (1 - ext), 10, 7, 0, 0, 7); g.fill(); }
      else { g.beginPath(); g.ellipse(-10 - walk * 14, -2, 11, 6, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(14 + walk * 14, -2, 11, 6, 0, 0, 7); g.fill(); }
    }
    // shorts and torso
    g.fillStyle = '#1d1b33'; roundRect(g, -20, -70, 40, 18, 6); g.fill();
    g.fillStyle = col; roundRect(g, -22, -118, 44, 54, 14); g.fill();
    g.fillStyle = 'rgba(255,255,255,.22)'; roundRect(g, -12, -112, 10, 40, 5); g.fill();
    g.fillStyle = glove; g.fillRect(-22, -72, 44, 6);
    // arms + gloves
    let back = [6, -96], front = [24, -104];
    if (this.state === 'block') { back = [24, -96]; front = [26, -122]; }
    else if (k === 'punch' && m) front = [24 + 50 * ext, -104];
    else if (this.state === 'hit') { back = [-18, -112]; front = [-6, -124]; }
    else if (this.state === 'win') { back = [-18, -150]; front = [20, -152]; }
    else if (k === 'headbutt' && m) { back = [-20, -92]; front = [-14, -88]; }
    else if (k === 'pound' && m) { back = [-16, -140]; front = [18, -140]; if (this.grounded) { back = [-26, -70]; front = [30, -70]; } }
    else if (this.state === 'ko') { back = [-30, -100]; front = [30, -100]; }
    else { back[1] += Math.sin(this.anim * 4) * 2; front[1] += Math.sin(this.anim * 4 + 1) * 2; }
    g.strokeStyle = col; g.lineWidth = 11;
    g.beginPath(); g.moveTo(-6, -108); g.lineTo(back[0], back[1]); g.moveTo(8, -108); g.lineTo(front[0], front[1]); g.stroke();
    g.fillStyle = glove; g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2;
    for (const p of [back, front]) { g.beginPath(); g.arc(p[0], p[1], 11, 0, 7); g.fill(); g.stroke(); }
    g.restore();

    // head (drawn unflipped so the photo is never mirrored)
    g.save();
    let hx = x, hy = y - 150 + bob;
    if (this.state === 'win') hy -= Math.abs(Math.sin(this.anim * 7)) * 18;
    if (this.state === 'ko') { const a = this.koSpin; hx = x + Math.sin(a) * 110; hy = y - 40 - Math.cos(a) * 110; }
    if (k === 'headbutt' && m && this.moveT >= m.start) { hx += f * 34; hy += 18; }
    if (k === 'spin' && m) hx += Math.sin(this.moveT * 26) * 6;
    if (this.state === 'hit') hx -= f * 8;
    const R = 38;
    const squash = this.flash > 0 ? 1 + Math.sin(this.flash * 60) * .08 : 1;
    g.translate(hx, hy); g.scale(squash, 2 - squash);
    g.fillStyle = this.def.color; g.beginPath(); g.arc(0, 0, R + 4, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(0, 0, R, 0, 7); g.clip();
    const img = faces[this.def.id];
    if (this.state === 'ko') g.rotate(this.koSpin * .6);
    g.drawImage(img, -R, -R, R * 2, R * 2);
    if (this.flash > 0) { g.fillStyle = `rgba(255,40,40,${this.flash * 2.4})`; g.fillRect(-R, -R, R * 2, R * 2); }
    g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, R + 1.5, 0, 7); g.stroke();
    g.restore();
    // dizzy stars when knocked out
    if (this.state === 'ko' && this.grounded) {
      for (let i = 0; i < 3; i++) {
        const a = this.anim * 4 + i * 2.1;
        star(g, hx + Math.cos(a) * 46, hy - 30 + Math.sin(a) * 10, 7, '#ffd166');
      }
    }
  }
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function star(g, x, y, r, c) {
  g.fillStyle = c; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}

/* ---------- 4. COMPUTER OPPONENT ---------- */
const AI = {
  easy:   { react: .42, block: .12, aggr: .35, special: .25, mult: 1 },
  normal: { react: .27, block: .32, aggr: .55, special: .5,  mult: 1.25 },
  hard:   { react: .14, block: .58, aggr: .78, special: .8,  mult: 1.6 }
};
function cpuThink(me, foe, dt, brain, level) {
  brain.t -= dt; brain.hold -= dt;
  if (brain.hold > 0) return brain.input;
  const inp = { left: false, right: false, up: false, block: false };
  if (brain.t > 0) return brain.input;
  brain.t = level.react * rand(.7, 1.3);
  const d = Math.abs(foe.x - me.x), toward = foe.x > me.x ? 'right' : 'left', away = toward === 'right' ? 'left' : 'right';
  const threatened = foe.move && d < 130 && foe.moveT < foe.move.start + foe.move.active;
  if (threatened && Math.random() < level.block) { inp.block = true; brain.hold = .35; }
  else if (me.meter >= 100 && d < (me.def.special === 'pound' ? 160 : 210) && Math.random() < level.special) { me.attack('special'); }
  else if (d > 100) { inp[toward] = true; if (Math.random() < .08) inp.up = true; }
  else if (Math.random() < level.aggr) { me.attack(d < 75 && Math.random() < .55 ? 'punch' : 'kick'); }
  else if (Math.random() < .5) { inp[away] = true; brain.hold = .2; }
  else { inp.block = true; brain.hold = .25; }
  brain.input = inp;
  return inp;
}

/* ---------- 5. MATCH FLOW ---------- */
const game = {
  phase: 'menu', player: null, cpu: null, brain: null, level: AI.normal, difficulty: 'normal',
  playerDef: null, ladder: [], fightIndex: 0, round: 1, timer: 60, phaseT: 0, banner: null,
  score: 0, fightsWon: 0, combo: 0, comboT: 0, arena: 'rooftop', particles: [], texts: [], waves: [], shakeT: 0, shakeAmt: 0, freeze: 0,
  roundPerfect: true,

  startRun(def, difficulty) {
    this.playerDef = def; this.difficulty = difficulty; this.level = AI[difficulty];
    this.ladder = FIGHTERS.filter(f => f.id !== def.id).sort(() => Math.random() - .5);
    this.fightIndex = 0; this.score = 0; this.fightsWon = 0;
    this.startFight();
  },
  startFight() {
    const foe = this.ladder[this.fightIndex];
    this.player = new Fighter(this.playerDef, 260, 1, false);
    this.cpu = new Fighter(foe, 700, -1, true);
    this.brain = { t: .6, hold: 0, input: {} };
    this.arena = this.fightIndex === 0 ? 'gym' : pick(ARENAS.slice(1));   // first fight is always in the gym
    this.round = 1; this.startRound();
  },
  startRound() {
    this.player.reset(260, 1); this.cpu.reset(700, -1);
    this.timer = 60; this.particles = []; this.texts = []; this.waves = []; this.roundPerfect = true;
    for (const k in input) input[k] = false;
    this.phase = 'intro'; this.phaseT = 0; this.banner = null;
    sfx('round');
  },
  landHit(att, def, move, dir) {
    const dmg = move.dmg * (att.cpu ? (.85 + this.level.mult * .12) : 1);
    const landed = def.takeHit(dmg, move.knock, dir, att);
    const px = def.x - dir * 10, py = def.y - (move === MOVES.kick ? 80 : 120);
    if (!landed) { sfx('block'); this.burst(px, py, '#9fd3ff', 6); return; }
    sfx(move.sfx); att.meter = Math.min(100, att.meter + (move.special ? 0 : 14));
    this.burst(px, py, '#ffd166', move.special ? 22 : 10);
    this.texts.push({ x: px, y: py - 30, s: pick(['POW!', 'BAM!', 'WHAM!', 'BONK!', 'THWACK!', 'OOF!']), life: .7, rot: rand(-.3, .3), big: move.special });
    this.freeze = move.special ? .12 : .05;
    if (move.special || move === MOVES.kick) this.shake(move.special ? 12 : 5);
    if (!att.cpu) {
      this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = .9;
      const pts = Math.round((move.special ? 300 : move === MOVES.kick ? 90 : 60) * Math.min(this.combo, 5) * this.level.mult);
      this.score += pts;
      if (this.combo >= 3) this.texts.push({ x: att.x, y: att.y - 230, s: this.combo + ' HIT COMBO!', life: .9, rot: 0, small: true });
    } else this.roundPerfect = false;
    if (def.hp <= 0) { sfx('ko'); this.freeze = .35; this.shake(16); }
  },
  burst(x, y, c, n) { for (let i = 0; i < n; i++) this.particles.push({ x, y, vx: rand(-260, 260), vy: rand(-320, 60), life: rand(.3, .6), c, r: rand(2, 5) }); },
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); this.shakeT = .25; },

  endRound(winner) {
    this.phase = 'roundEnd'; this.phaseT = 0;
    winner.rounds++; winner.won = true;
    const p = this.player;
    if (winner === p) {
      const bonus = Math.round((1000 + p.hp * 10 + Math.ceil(this.timer) * 10 + (this.roundPerfect && p.hp >= 100 ? 1500 : 0)) * this.level.mult);
      this.score += bonus;
      this.banner = { t: this.roundPerfect && p.hp >= 100 ? 'PERFECT!' : this.cpu.hp <= 0 ? 'K.O.!' : 'TIME!', sub: `${p.def.name} wins the round  +${bonus}` };
    } else if (winner === this.cpu) {
      this.banner = { t: p.hp <= 0 ? 'K.O.!' : 'TIME!', sub: `${this.cpu.def.name} wins the round` };
    }
  },
  afterRound() {
    const p = this.player, c = this.cpu;
    if (p.rounds >= 2 || c.rounds >= 2) {
      if (p.rounds >= 2) {
        this.fightsWon++; this.score += Math.round(2000 * this.level.mult);
        if (this.fightIndex + 1 < this.ladder.length) {
          this.phase = 'between'; this.phaseT = 0;
          this.banner = { t: `${p.def.name} wins!`, sub: `Next up: ${this.ladder[this.fightIndex + 1].name}` };
        } else { this.score += Math.round(3000 * this.level.mult); this.finish(true); }
      } else this.finish(false);
      return;
    }
    this.round++; this.startRound();
  },
  finish(champion) {
    this.phase = 'over';
    const run = { fighter: this.playerDef.id, score: clamp(Math.round(this.score), 0, 59999), fights_won: this.fightsWon, champion, difficulty: this.difficulty };
    UI.showResult(run, this.playerDef, this.ladder[this.fightIndex]);
  },

  update(dt) {
    for (const p of this.particles) { p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    this.particles = this.particles.filter(p => p.life > 0);
    for (const t of this.texts) { t.life -= dt; t.y -= 30 * dt; }
    this.texts = this.texts.filter(t => t.life > 0);
    for (const w of this.waves) { w.r += 700 * dt; w.life -= dt; }
    this.waves = this.waves.filter(w => w.life > 0);
    if (this.shakeT > 0) { this.shakeT -= dt; if (this.shakeT <= 0) this.shakeAmt = 0; }
    if (this.comboT > 0) this.comboT -= dt;
    if (this.freeze > 0) { this.freeze -= dt; return; }

    this.phaseT += dt;
    const p = this.player, c = this.cpu;
    const none = {};
    if (this.phase === 'intro') {
      p.update(dt, none, c); c.update(dt, none, p);
      if (this.phaseT > 1.9) { this.phase = 'fight'; this.phaseT = 0; }
    } else if (this.phase === 'fight') {
      this.timer -= dt;
      p.update(dt, input, c);
      c.update(dt, cpuThink(c, p, dt, this.brain, this.level), p);
      if (input.punch) { p.attack('punch'); input.punch = false; }
      if (input.kick) { p.attack('kick'); input.kick = false; }
      if (input.special) { p.attack('special'); input.special = false; }
      separate(p, c);
      if (p.hp <= 0 || c.hp <= 0) this.endRound(p.hp > 0 ? p : c);
      else if (this.timer <= 0) { this.timer = 0; this.endRound(p.hp >= c.hp ? p : c); }
    } else if (this.phase === 'roundEnd' || this.phase === 'between') {
      p.update(dt, none, c); c.update(dt, none, p);
      if (this.phase === 'roundEnd' && this.phaseT > 2.6) this.afterRound();
      else if (this.phase === 'between' && this.phaseT > 2.6) { this.fightIndex++; this.startFight(); }
    }
  },

  draw() {
    const sx = canvas.width / VW, sy = canvas.height / VH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const shake = this.shakeAmt ? [rand(-1, 1) * this.shakeAmt * sx, rand(-1, 1) * this.shakeAmt * sy] : [0, 0];
    ctx.drawImage(arenaLayer(this.arena), shake[0] - 8 * sx, shake[1] - 8 * sy, canvas.width + 16 * sx, canvas.height + 16 * sy);
    ctx.setTransform(sx, 0, 0, sy, shake[0], shake[1]);
    if (!this.player) return;
    for (const w of this.waves) { ctx.strokeStyle = `rgba(255,240,200,${w.life * 2})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(w.x, GROUND, w.r, w.r * .18, 0, 0, 7); ctx.stroke(); }
    const order = this.player.move ? [this.cpu, this.player] : [this.player, this.cpu];
    order.forEach(f => f.draw(ctx));
    for (const p of this.particles) { ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    for (const t of this.texts) {
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.rot);
      const sc = t.life > .55 ? 1 + (t.life - .55) * 3 : 1;
      ctx.scale(sc, sc); ctx.globalAlpha = clamp(t.life * 3, 0, 1);
      ctx.font = `${t.small ? 26 : t.big ? 54 : 40}px Bangers, Impact, sans-serif`; ctx.textAlign = 'center';
      ctx.lineWidth = 6; ctx.strokeStyle = '#120c2b'; ctx.strokeText(t.s, 0, 0);
      ctx.fillStyle = t.small ? '#7fe0ff' : '#ffd166'; ctx.fillText(t.s, 0, 0);
      ctx.restore();
    }
    this.drawHUD();
  },

  drawHUD() {
    const g = ctx, p = this.player, c = this.cpu;
    g.setTransform(canvas.width / VW, 0, 0, canvas.height / VH, 0, 0);
    bar(g, 24, 22, 370, p, false); bar(g, VW - 24 - 370, 22, 370, c, true);
    // timer
    g.fillStyle = 'rgba(18,12,43,.85)'; roundRect(g, VW / 2 - 40, 16, 80, 52, 12); g.fill();
    g.fillStyle = this.timer < 10 ? '#ff4d6d' : '#fff'; g.font = '42px Bangers, Impact, sans-serif'; g.textAlign = 'center';
    g.fillText(Math.ceil(this.timer), VW / 2, 58);
    // score
    g.font = '20px Bangers, Impact, sans-serif'; g.fillStyle = '#ffd166'; g.textAlign = 'center';
    g.fillText(`SCORE ${Math.round(this.score).toLocaleString('en-IN')}   ·   FIGHT ${this.fightIndex + 1} OF ${this.ladder.length}`, VW / 2, 96);

    // banners
    let big = null, sub = null;
    if (this.phase === 'intro') { big = this.phaseT < 1.2 ? `ROUND ${this.round}` : 'FIGHT!'; sub = this.phaseT < 1.2 ? `${p.def.name} vs ${c.def.name}` : null; }
    else if (this.banner && (this.phase === 'roundEnd' || this.phase === 'between')) { big = this.banner.t; sub = this.banner.sub; }
    if (big) {
      const pop = Math.min(1, this.phaseT * 5);
      g.save(); g.translate(VW / 2, 250); g.scale(.6 + pop * .4, .6 + pop * .4);
      g.font = '92px Bangers, Impact, sans-serif'; g.textAlign = 'center';
      g.lineWidth = 10; g.strokeStyle = '#120c2b'; g.strokeText(big, 0, 0);
      g.fillStyle = big === 'FIGHT!' || big.endsWith('!') ? '#ffd166' : '#fff'; g.fillText(big, 0, 0);
      if (sub) { g.font = '28px Bangers, Impact, sans-serif'; g.lineWidth = 6; g.strokeText(sub, 0, 46); g.fillStyle = '#fff'; g.fillText(sub, 0, 46); }
      g.restore();
    }
  }
};
function bar(g, x, y, w, f, right) {
  // portrait
  const px = right ? x + w - 22 : x + 22;
  g.fillStyle = f.def.color; g.beginPath(); g.arc(px, y + 22, 26, 0, 7); g.fill();
  g.save(); g.beginPath(); g.arc(px, y + 22, 23, 0, 7); g.clip(); g.drawImage(faces[f.def.id], px - 23, y - 1, 46, 46); g.restore();
  const bx = right ? x : x + 54, bw = w - 54;
  g.fillStyle = 'rgba(18,12,43,.85)'; roundRect(g, bx, y + 4, bw, 22, 8); g.fill();
  const hw = (bw - 6) * f.hp / 100;
  g.fillStyle = f.hp > 50 ? '#3ddc84' : f.hp > 25 ? '#ffd166' : '#ff4d6d';
  roundRect(g, right ? bx + 3 + (bw - 6 - hw) : bx + 3, y + 7, Math.max(hw, 0.1), 16, 6); g.fill();
  // meter
  const mx = right ? bx + bw * .4 : bx, mwFull = bw * .6;
  g.fillStyle = 'rgba(18,12,43,.85)'; roundRect(g, mx, y + 30, mwFull, 10, 5); g.fill();
  g.fillStyle = f.meter >= 100 ? `hsl(${(performance.now() / 4) % 360},90%,65%)` : '#ffd166';
  const mw = (mwFull - 4) * f.meter / 100;
  roundRect(g, right ? mx + 2 + (mwFull - 4 - mw) : mx + 2, y + 32, Math.max(mw, 0.1), 6, 3); g.fill();
  // name + round pips
  g.font = '22px Bangers, Impact, sans-serif'; g.fillStyle = '#fff'; g.textAlign = right ? 'right' : 'left';
  g.lineWidth = 4; g.strokeStyle = '#120c2b';
  const nx = right ? bx + bw : bx;
  g.strokeText(f.def.name, nx, y + 62); g.fillText(f.def.name, nx, y + 62);
  for (let i = 0; i < 2; i++) {
    const cx = right ? mx - 14 - i * 18 : mx + mwFull + 14 + i * 18;
    g.fillStyle = i < f.rounds ? '#ffd166' : 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(cx, y + 35, 6, 0, 7); g.fill();
  }
  if (f.meter >= 100 && !f.cpu) {
    g.font = '16px Bangers, Impact, sans-serif'; g.fillStyle = '#ffd166'; g.textAlign = right ? 'right' : 'left';
    g.fillText('SPECIAL READY: ' + f.def.specialName.toUpperCase(), right ? bx + bw : bx, y + 82);
  }
}
function separate(a, b) {
  const d = b.x - a.x, min = HALF * 2;
  if (Math.abs(d) < min && Math.abs(a.y - b.y) < 90) {
    const push = (min - Math.abs(d)) / 2 * (Math.sign(d) || 1);
    a.x = clamp(a.x - push, 40, VW - 40); b.x = clamp(b.x + push, 40, VW - 40);
  }
}

/* ---------- 6. SCREENS, INPUT, LOOP ---------- */
const input = { left: false, right: false, up: false, block: false, punch: false, kick: false, special: false };
const KEYMAP = { a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right', w: 'up', arrowup: 'up', ' ': 'up', s: 'block', arrowdown: 'block', j: 'punch', k: 'kick', l: 'special' };
const PRESS = { punch: 1, kick: 1, special: 1 };
addEventListener('keydown', e => {
  const k = KEYMAP[e.key.toLowerCase()];
  if (e.key.toLowerCase() === 'p' || e.key === 'Escape') { if (game.phase !== 'menu' && game.phase !== 'over') UI.togglePause(); return; }
  if (!k) return;
  e.preventDefault();
  if (PRESS[k]) { if (!e.repeat) input[k] = true; } else input[k] = true;
});
addEventListener('keyup', e => { const k = KEYMAP[e.key.toLowerCase()]; if (k && !PRESS[k]) input[k] = false; });
addEventListener('blur', () => { for (const k in input) input[k] = false; });

document.querySelectorAll('#pad button').forEach(b => {
  const k = b.dataset.key;
  const down = e => { e.preventDefault(); b.classList.add('down'); input[k] = true; try { b.setPointerCapture(e.pointerId); } catch (_) {} };
  const up = e => { e.preventDefault(); b.classList.remove('down'); if (!PRESS[k]) input[k] = false; };
  b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  b.addEventListener('contextmenu', e => e.preventDefault());
});

const UI = {
  chosen: null, difficulty: 'normal', paused: false,
  show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('hidden', s.id !== 'screen-' + id));
    const inFight = id === 'fight';
    document.body.classList.toggle('fighting', inFight);
    document.getElementById('pad').classList.toggle('hidden', !(inFight && isTouch));
    document.getElementById('btn-pause').classList.toggle('hidden', !inFight);
    if (id === 'board') this.fillBoard();
    if (id === 'title' || id === 'select' || id === 'help') game.phase = 'menu';
    requestAnimationFrame(fit);
  },
  renderFaces() {
    document.getElementById('title-heads').innerHTML = FIGHTERS.map(faceHTML).join('');
    const cards = document.getElementById('cards');
    cards.innerHTML = FIGHTERS.map(f => `<button class="card" data-id="${f.id}">${faceHTML(f)}<strong>${f.name}</strong><span>Special: ${f.specialName}</span></button>`).join('');
    cards.querySelectorAll('.card').forEach(c => c.addEventListener('click', () => {
      cards.querySelectorAll('.card').forEach(x => x.classList.toggle('on', x === c));
      this.chosen = FIGHTERS.find(f => f.id === c.dataset.id); sfx('select');
      document.getElementById('btn-fight').disabled = false;
    }));
    if (this.chosen) cards.querySelector(`[data-id="${this.chosen.id}"]`)?.classList.add('on');
  },
  bind() {
    document.querySelectorAll('[data-diff]').forEach(b => b.addEventListener('click', () => {
      document.querySelectorAll('[data-diff]').forEach(x => x.classList.toggle('on', x === b));
      this.difficulty = b.dataset.diff; sfx('select');
    }));
    document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { sfx('select'); this.show(b.dataset.go); }));
    document.getElementById('btn-fight').addEventListener('click', () => {
      if (!this.chosen) return;
      if (isTouch) {
        const el = document.documentElement;
        const fs = el.requestFullscreen || el.webkitRequestFullscreen;
        try { const r = fs && !document.fullscreenElement && fs.call(el, { navigationUI: 'hide' }); r && r.catch && r.catch(() => {}); } catch (e) {}
        try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (e) {}
      }
      this.show('fight'); game.startRun(this.chosen, this.difficulty);
    });
    document.getElementById('btn-pause').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-resume').addEventListener('click', () => this.togglePause());
    document.getElementById('btn-quit').addEventListener('click', () => { this.paused = false; game.player = null; this.show('title'); });
    const snd = document.getElementById('btn-sound');
    const paint = () => snd.textContent = muted ? '🔇' : '🔊';
    paint();
    snd.addEventListener('click', () => { muted = !muted; try { localStorage.setItem('ff-muted', muted ? '1' : '0'); } catch (e) {} paint(); sfx('select'); });
  },
  togglePause() {
    this.paused = !this.paused;
    document.getElementById('screen-pause').classList.toggle('hidden', !this.paused);
    for (const k in input) input[k] = false;
  },
  async showResult(run, def, lastFoe) {
    this.show('result');
    document.getElementById('result-title').textContent = run.champion ? 'Champion!' : 'Knocked out!';
    document.getElementById('result-face').innerHTML = faceHTML(def);
    document.getElementById('result-score').textContent = run.score.toLocaleString('en-IN');
    document.getElementById('result-detail').textContent = run.champion
      ? `${def.name} beat both opponents on ${run.difficulty}.`
      : `${def.name} won ${run.fights_won} of 2 fights before ${lastFoe.name} landed the final blow.`;
    const saved = document.getElementById('result-saved');
    saved.textContent = 'Saving score…';
    const where = await Scores.save(run);
    saved.textContent = where === 'online' ? 'Score added to the shared scoreboard.' : 'Score saved on this device (the shared scoreboard could not be reached).';
  },
  async fillBoard() {
    const where = document.getElementById('board-where'), fl = document.getElementById('board-fighters'), top = document.getElementById('board-top');
    where.textContent = 'Loading…'; fl.innerHTML = ''; top.innerHTML = '';
    const { runs, where: w, error } = await Scores.list();
    where.textContent = w === 'online' ? 'Shared scoreboard: everyone sees the same table.' : error ? 'Shared scoreboard unavailable right now. Showing scores from this device.' : 'Scores from this device.';
    const sum = Scores.summarise(runs);
    fl.innerHTML = sum.map((s, i) => `<div class="bf"><span class="rank">${i + 1}</span>${faceHTML(s.fighter)}<div><b>${s.fighter.name}</b><small>${s.titles} title${s.titles === 1 ? '' : 's'} · ${s.fightsWon} fights won · ${s.runs} played<br>Best: ${s.best.toLocaleString('en-IN')}</small></div></div>`).join('');
    const best = [...runs].sort((a, b) => b.score - a.score).slice(0, 10);
    top.innerHTML = best.length ? best.map(r => {
      const f = FIGHTERS.find(x => x.id === r.fighter) || { name: r.fighter };
      const d = new Date(r.created_at);
      return `<li><span>${f.name}${r.champion ? ' 🏆' : ''}</span><span>${(r.score || 0).toLocaleString('en-IN')}</span><em>${r.difficulty} · ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</em></li>`;
    }).join('') : '<li><span>No fights yet. Be the first!</span></li>';
  }
};

// Main loop. While on menus, the arena idles behind them.
let last = 0;
function loop(now) {
  const dt = Math.min((now - (last || now)) / 1000, 1 / 30); last = now;
  if (game.player && !UI.paused && game.phase !== 'menu' && game.phase !== 'over') game.update(dt);
  if (game.player && game.phase !== 'menu') game.draw();
  else drawIdle(now / 1000);
  requestAnimationFrame(loop);
}
// menu background: arena with the three fighters bouncing
const idleFighters = FIGHTERS.map((f, i) => new Fighter(f, 240 + i * 240, i === 2 ? -1 : 1, true));
function drawIdle(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(arenaLayer('gym'), 0, 0, canvas.width, canvas.height);
  ctx.setTransform(canvas.width / VW, 0, 0, canvas.height / VH, 0, 0);
  idleFighters.forEach((f, i) => { f.anim = t + i; f.state = 'idle'; f.draw(ctx); });
}

fit();
UI.bind();
UI.renderFaces();
loadFaces().then(() => UI.renderFaces());
// placeholder faces use the comic font, so redraw them once it has loaded
document.fonts && document.fonts.ready.then(() => loadFaces());
requestAnimationFrame(loop);

// small hook for automated tests
window.__ff = { game, input, UI, FIGHTERS };
})();
