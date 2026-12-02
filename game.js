'use strict';
/* =========================================================
   방과후 서바이벌 — 탑다운 자동공격 서바이벌
   ========================================================= */

// ---------- 캔버스 ----------
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
}
addEventListener('resize', resize); resize();

const params = new URLSearchParams(location.search);
const STAGE_TIME = params.has('fast') ? 30 : 600;   // ?fast → 30초 만에 보스 (테스트용)

// ---------- 에셋 (assets/*.png 가 있으면 사용, 없으면 이모지로 대체) ----------
const IMG = {};
const ASSET_KEYS = ['player', 'e_paper', 'e_ghost', 'e_ball', 'e_crow', 'e_pigeon', 'e_shadow',
  'boss1', 'boss2', 'boss3', 'bg1', 'bg2', 'bg3', 'gem', 'coin',
  'w_eraser', 'w_pencil', 'w_book', 'w_plane'];
for (const k of ASSET_KEYS) {
  const im = new Image();
  im.onload = () => { IMG[k] = im; bgPatterns = {}; };
  im.src = 'assets/' + k + '.png';
}
const emojiCache = {};
function emojiCanvas(e, size) {
  const key = e + '|' + size;
  if (emojiCache[key]) return emojiCache[key];
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(size * 1.3);
  const g = c.getContext('2d');
  g.font = `${size}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(e, c.width / 2, c.height / 2 + size * 0.05);
  return (emojiCache[key] = c);
}
// size = 화면상 지름(대략)
function drawSprite(key, emoji, x, y, size, flip = false, rot = 0) {
  const im = IMG[key];
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  if (im) {
    const s = size / Math.max(im.width, im.height);
    const w = im.width * s, h = im.height * s;
    ctx.drawImage(im, -w / 2, -h / 2, w, h);
  } else {
    const c = emojiCanvas(emoji, Math.round(size * 0.8));
    ctx.drawImage(c, -c.width / 2, -c.height / 2);
  }
  ctx.restore();
}

// ---------- 저장 ----------
const SAVE_KEY = 'afterschool_survival_v1';
let save = { coins: 0, up: {}, best: 0, cleared: 0 };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) save = Object.assign(save, s); } catch (e) { }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } }

// ---------- 영구 강화 ----------
const META = [
  { id: 'hp', name: '튼튼한 체력', icon: '❤️', desc: '최대 체력 +10', max: 5, cost: l => 50 + l * 50 },
  { id: 'atk', name: '공부의 힘', icon: '⚔️', desc: '공격력 +8%', max: 5, cost: l => 80 + l * 70 },
  { id: 'spd', name: '새 운동화', icon: '👟', desc: '이동 속도 +5%', max: 5, cost: l => 60 + l * 60 },
  { id: 'cd', name: '빠른 손', icon: '⏱️', desc: '쿨다운 -4%', max: 5, cost: l => 100 + l * 80 },
  { id: 'mag', name: '자석 필통', icon: '🧲', desc: '획득 범위 +15%', max: 5, cost: l => 40 + l * 40 },
  { id: 'xp', name: '예습 복습', icon: '📘', desc: '경험치 획득 +8%', max: 5, cost: l => 70 + l * 60 },
  { id: 'gold', name: '용돈 협상', icon: '💰', desc: '코인 획득 +15%', max: 5, cost: l => 70 + l * 60 },
  { id: 'armor', name: '두꺼운 교복', icon: '🛡️', desc: '받는 피해 -1', max: 3, cost: l => 120 + l * 100 },
  { id: 'rev', name: '보건실 이용권', icon: '🩹', desc: '사망 시 1회 부활 (체력 50%)', max: 1, cost: () => 500 },
];
const ml = id => save.up[id] || 0;

// ---------- 스테이지 ----------
const STAGES = [
  { name: '학교 복도', bg: 'bg1', enemies: ['paper', 'ghost'], hpMul: 1, floor: ['#cdb68e', '#c2aa80'], line: '#a8916a' },
  { name: '운동장', bg: 'bg2', enemies: ['ball', 'crow'], hpMul: 1.9, floor: ['#6fae4e', '#65a246'], line: '#e8f0e0' },
  { name: '옥상', bg: 'bg3', enemies: ['pigeon', 'shadow'], hpMul: 3.2, floor: ['#8c8f96', '#82858c'], line: '#6d7077' },
];
const ENEMY_TYPES = {
  paper: { img: 'e_paper', emoji: '📄', hp: 10, spd: 55, dmg: 6, r: 15, xp: 1 },
  ghost: { img: 'e_ghost', emoji: '👻', hp: 26, spd: 72, dmg: 9, r: 17, xp: 2 },
  ball: { img: 'e_ball', emoji: '⚽', hp: 22, spd: 100, dmg: 9, r: 15, xp: 2 },
  crow: { img: 'e_crow', emoji: '🐦', hp: 40, spd: 80, dmg: 12, r: 18, xp: 3 },
  pigeon: { img: 'e_pigeon', emoji: '🕊️', hp: 40, spd: 95, dmg: 13, r: 17, xp: 3 },
  shadow: { img: 'e_shadow', emoji: '👤', hp: 80, spd: 68, dmg: 18, r: 21, xp: 5 },
};
const BOSSES = [
  { name: '호랑이 선생님', img: 'boss1', emoji: '👨‍🏫', hp: 2000, spd: 80, dmg: 20, r: 46, color: '#ffffff', shots: 14 },
  { name: '철인 체육 선생님', img: 'boss2', emoji: '🏋️', hp: 7000, spd: 95, dmg: 26, r: 50, color: '#ffe066', shots: 18 },
  { name: '옥상의 그림자 교장', img: 'boss3', emoji: '👹', hp: 14000, spd: 90, dmg: 32, r: 56, color: '#c77dff', shots: 24 },
];

// ---------- 무기 ----------
const WEAPONS = {
  eraser: {
    name: '지우개 탄', img: 'w_eraser', emoji: '🧽', max: 6,
    desc: ['가장 가까운 적에게 지우개를 던진다', '투사체 +1', '피해 +30%', '투사체 +1', '쿨다운 -25%', '투사체 +2, 관통 +1'],
    cd: lv => (lv >= 5 ? 0.65 : 0.85),
    fire(lv) {
      const n = 1 + (lv >= 2) + (lv >= 4) + (lv >= 6 ? 2 : 0);
      const ts = nearestEnemies(n, 650);
      if (!ts.length) return false;
      const dmg = 10 * (1 + 0.12 * (lv - 1)) * (lv >= 3 ? 1.3 : 1);
      for (let i = 0; i < n; i++) {
        const t = ts[i % ts.length];
        const a = Math.atan2(t.y - G.p.y, t.x - G.p.x) + (i >= ts.length ? (Math.random() - .5) * .4 : 0);
        addBullet('eraser', a, 430, dmg, lv >= 6 ? 2 : 1, 9, 1.6);
      }
    },
  },
  pencil: {
    name: '연필 창', img: 'w_pencil', emoji: '✏️', max: 6,
    desc: ['바라보는 방향으로 관통하는 연필을 발사', '피해 +25%', '연필 +1', '관통 +3', '쿨다운 -20%', '연필 +1, 피해 +25%'],
    cd: lv => (lv >= 5 ? 1.0 : 1.25),
    fire(lv) {
      const n = 1 + (lv >= 3) + (lv >= 6);
      const base = Math.atan2(G.p.face.y, G.p.face.x);
      const dmg = 16 * (1 + 0.1 * (lv - 1)) * (lv >= 2 ? 1.25 : 1) * (lv >= 6 ? 1.25 : 1);
      for (let i = 0; i < n; i++) addBullet('pencil', base + (i - (n - 1) / 2) * 0.16, 620, dmg, 3 + (lv >= 4 ? 3 : 0), 8, 1.3);
    },
  },
  book: {
    name: '교과서 궤도', img: 'w_book', emoji: '📚', max: 6,
    desc: ['주위를 도는 교과서가 적을 친다', '교과서 +1', '피해 +30%', '교과서 +1', '회전 속도·반경 증가', '교과서 +1, 피해 +30%'],
    always: true,
    count: lv => 1 + (lv >= 2) + (lv >= 4) + (lv >= 6),
  },
  aura: {
    name: '분필 가루', img: null, emoji: '🌫️', max: 6,
    desc: ['주변 적에게 지속 피해를 주는 분필 가루', '범위 +20%', '피해 +40%', '범위 +20%', '적 이동속도 -30%', '피해 +60%'],
    always: true,
    radius: lv => (60 + (lv >= 2 ? 14 : 0) + (lv >= 4 ? 16 : 0) + lv * 4) * G.p.areaMul,
  },
  bell: {
    name: '종소리', img: null, emoji: '🔔', max: 6,
    desc: ['퍼져나가는 종소리로 적을 밀쳐낸다', '피해 +30%', '범위 +25%', '쿨다운 -20%', '피해 +40%', '두 번 울린다'],
    cd: lv => (lv >= 4 ? 3.2 : 4.0),
    fire(lv) {
      const maxR = (150 + (lv >= 3 ? 50 : 0) + lv * 10) * G.p.areaMul;
      const dmg = 18 * (lv >= 2 ? 1.3 : 1) * (lv >= 5 ? 1.4 : 1) * (1 + 0.08 * (lv - 1));
      G.effects.push({ kind: 'ring', r: 10, maxR, dmg, hit: new Set(), delay: 0 });
      if (lv >= 6) G.effects.push({ kind: 'ring', r: 10, maxR, dmg, hit: new Set(), delay: 0.45 });
    },
  },
  plane: {
    name: '종이비행기', img: 'w_plane', emoji: '🛩️', max: 6,
    desc: ['적을 쫓아가는 종이비행기', '비행기 +1', '피해 +30%', '비행기 +1', '쿨다운 -25%', '비행기 +2'],
    cd: lv => (lv >= 5 ? 1.7 : 2.3),
    fire(lv) {
      const n = 1 + (lv >= 2) + (lv >= 4) + (lv >= 6 ? 2 : 0);
      const dmg = 20 * (1 + 0.1 * (lv - 1)) * (lv >= 3 ? 1.3 : 1);
      for (let i = 0; i < n; i++) {
        const b = addBullet('plane', Math.random() * Math.PI * 2, 300, dmg, 1, 10, 3.2);
        b.homing = true;
      }
    },
  },
};
const PASSIVES = {
  maxhp: { name: '급식 우유', emoji: '🥛', desc: '최대 체력 +20 (즉시 회복)', max: 5 },
  speed: { name: '운동화 끈', emoji: '👟', desc: '이동 속도 +8%', max: 5 },
  power: { name: '참고서', emoji: '📕', desc: '공격력 +10%', max: 5 },
  haste: { name: '에너지 음료', emoji: '⚡', desc: '쿨다운 -8%', max: 5 },
  magnet: { name: '말굽 자석', emoji: '🧲', desc: '획득 범위 +30%', max: 5 },
  regen: { name: '도시락', emoji: '🍱', desc: '초당 체력 0.5 재생', max: 5 },
  area: { name: '확성기', emoji: '📢', desc: '공격 범위 +10%', max: 5 },
  luck: { name: '행운의 네잎클로버', emoji: '🍀', desc: '경험치 +10%, 코인 드롭 +20%', max: 5 },
};
const MAX_WEAPONS = 6, MAX_PASSIVES = 6;

// ---------- 입력 ----------
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (state === 'play' && (e.code === 'Escape' || e.code === 'KeyP')) pauseGame();
  else if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP')) resumeGame();
  if (state === 'levelup' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
    const i = +e.code.slice(5) - 1; if (currentOptions[i]) pickOption(currentOptions[i]);
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (state === 'play') pauseGame(); });
const joy = { on: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
cv.addEventListener('pointerdown', e => {
  if (state !== 'play' || e.pointerType === 'mouse') return;
  joy.on = true; joy.id = e.pointerId; joy.ox = joy.x = e.clientX; joy.oy = joy.y = e.clientY;
});
addEventListener('pointermove', e => { if (joy.on && e.pointerId === joy.id) { joy.x = e.clientX; joy.y = e.clientY; } });
addEventListener('pointerup', e => { if (e.pointerId === joy.id) joy.on = false; });
addEventListener('pointercancel', e => { if (e.pointerId === joy.id) joy.on = false; });

// ---------- 상태 ----------
let state = 'title';
let G = null;
let currentOptions = [];

function newRun() {
  G = {
    stage: 0, t: 0, total: 0, kills: 0, coins: 0, level: 1, xp: 0, pendingLevels: 0,
    enemies: [], bullets: [], ebullets: [], pickups: [], texts: [], effects: [], particles: [],
    boss: null, bossSpawned: false, spawnT: 0, eliteT: 60, swarmT: 120, revived: false,
    banner: 3, shake: 0, bossDeadT: -1,
    p: {
      x: 0, y: 0, hp: 1, face: { x: 1, y: 0 }, flip: false, iframe: 0, walk: 0, moving: false,
      weapons: { eraser: 1 }, passives: {}, wt: {}, bookAng: 0, auraT: 0,
    },
  };
  recalc();
  G.p.hp = G.p.maxHp;
}
const pl = id => G.p.passives[id] || 0;
function recalc() {
  const p = G.p;
  p.maxHp = 100 + 10 * ml('hp') + 20 * pl('maxhp');
  p.speed = 160 * (1 + 0.05 * ml('spd')) * (1 + 0.08 * pl('speed'));
  p.dmgMul = (1 + 0.08 * ml('atk')) * (1 + 0.1 * pl('power'));
  p.cdMul = (1 - 0.04 * ml('cd')) * (1 - 0.08 * pl('haste'));
  p.magnet = 70 * (1 + 0.15 * ml('mag')) * (1 + 0.3 * pl('magnet'));
  p.regen = 0.5 * pl('regen');
  p.areaMul = 1 + 0.1 * pl('area');
  p.armor = ml('armor');
  p.xpMul = (1 + 0.08 * ml('xp')) * (1 + 0.1 * pl('luck'));
  p.goldMul = 1 + 0.15 * ml('gold');
  p.luck = 1 + 0.2 * pl('luck');
}
const xpNeed = lv => Math.floor(4 + lv * 7 + lv * lv * 1.3);

// ---------- 유틸 ----------
const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
function nearestEnemies(n, maxD) {
  const p = G.p, md2 = maxD * maxD, arr = [];
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = dist2(e, p);
    if (d < md2) arr.push([d, e]);
  }
  arr.sort((a, b) => a[0] - b[0]);
  const out = arr.slice(0, n).map(a => a[1]);
  // 보스가 사거리 안이면 우선 조준
  if (G.boss && !G.boss.dead && dist2(G.boss, p) < md2 && !out.includes(G.boss)) out[0] = G.boss;
  return out;
}
function addBullet(kind, ang, spd, dmg, pierce, r, life) {
  const b = { kind, x: G.p.x, y: G.p.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, spd,
    dmg: dmg * G.p.dmgMul, pierce, r, life, hit: new Set(), dead: false, rot: ang };
  G.bullets.push(b);
  return b;
}
function addText(x, y, txt, color = '#fff', size = 16) {
  if (G.texts.length > 90) G.texts.shift();
  G.texts.push({ x: x + rand(-6, 6), y, txt, color, size, life: 0.7 });
}
function burst(x, y, color, n = 6) {
  for (let i = 0; i < n && G.particles.length < 300; i++) {
    const a = rand(0, Math.PI * 2), s = rand(40, 160);
    G.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(.25, .5), color });
  }
}

// ---------- 스폰 ----------
function spawnPos(extra = 60) {
  const a = rand(0, Math.PI * 2), d = Math.hypot(W, H) / 2 + extra;
  return { x: G.p.x + Math.cos(a) * d, y: G.p.y + Math.sin(a) * d };
}
function spawnEnemy(typeKey, pos, elite = false) {
  const T = ENEMY_TYPES[typeKey], st = STAGES[G.stage];
  const scale = (1 + G.t / 130) * st.hpMul;
  const e = {
    type: typeKey, img: T.img, emoji: T.emoji, x: pos.x, y: pos.y,
    hp: T.hp * scale * (elite ? 14 : 1), spd: T.spd * (elite ? 0.85 : 1) * rand(.9, 1.1),
    dmg: T.dmg * (1 + G.stage * 0.35) * (elite ? 1.5 : 1), r: T.r * (elite ? 1.8 : 1),
    xp: T.xp * (elite ? 20 : 1), elite, kx: 0, ky: 0, flash: 0, dead: false, bookCd: 0, wob: rand(0, 6),
  };
  e.maxHp = e.hp;
  G.enemies.push(e);
  return e;
}
function spawnBoss() {
  const B = BOSSES[G.stage];
  const pos = spawnPos(20);
  const b = {
    type: 'boss', img: B.img, emoji: B.emoji, name: B.name, x: pos.x, y: pos.y,
    hp: B.hp, spd: B.spd, dmg: B.dmg, r: B.r, xp: 0, boss: true,
    color: B.color, shots: B.shots, kx: 0, ky: 0, flash: 0, dead: false, bookCd: 0, wob: 0,
    ai: 'chase', aiT: 3, dash: { x: 0, y: 0 }, spiral: 0,
  };
  b.maxHp = b.hp;
  // 보스 등장: 일반 적은 흩어진다
  for (const e of G.enemies) if (!e.elite) { e.dead = true; burst(e.x, e.y, '#ffffff88', 2); }
  G.enemies = G.enemies.filter(e => !e.dead);
  G.enemies.push(b);
  G.boss = b; G.bossSpawned = true; G.shake = 0.6;
  G.bannerText = `⚠ BOSS · ${B.name} ⚠`; G.banner = 3;
}
function updateSpawning(dt) {
  const st = STAGES[G.stage], t = G.t;
  if (!G.bossSpawned && t >= STAGE_TIME) spawnBoss();
  const prog = Math.min(1, t / STAGE_TIME);
  const interval = G.bossSpawned ? 1.2 : Math.max(0.12, 1.0 - prog * 0.85);
  G.spawnT -= dt;
  if (G.spawnT <= 0 && G.enemies.length < 380) {
    G.spawnT = interval;
    const n = G.bossSpawned ? 1 + G.stage : 1 + Math.floor(t / 80) + G.stage;
    for (let i = 0; i < n; i++) {
      const pB = Math.min(0.65, prog * 0.9);
      spawnEnemy(Math.random() < pB ? st.enemies[1] : st.enemies[0], spawnPos(rand(30, 120)));
    }
  }
  // 엘리트
  G.eliteT -= dt;
  if (G.eliteT <= 0 && !G.bossSpawned) { G.eliteT = 60; spawnEnemy(st.enemies[1], spawnPos(), true); }
  // 포위 웨이브
  G.swarmT -= dt;
  if (G.swarmT <= 0 && !G.bossSpawned) {
    G.swarmT = 120;
    const n = 26 + G.stage * 8, R = Math.hypot(W, H) / 2 + 30;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      spawnEnemy(st.enemies[0], { x: G.p.x + Math.cos(a) * R, y: G.p.y + Math.sin(a) * R });
    }
    G.bannerText = '포위당했다!'; G.banner = 2;
  }
}

// ---------- 전투 ----------
function hurtEnemy(e, dmg, fx = 0, fy = 0, kb = 0) {
  if (e.dead) return;
  e.hp -= dmg; e.flash = 0.1;
  if (kb && !e.boss) { e.kx += fx * kb; e.ky += fy * kb; }
  addText(e.x, e.y - e.r, Math.max(1, Math.round(dmg)), e.boss ? '#ffd166' : '#fff', e.boss ? 18 : 15);
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.dead = true; G.kills++;
  burst(e.x, e.y, e.boss ? '#ffd166' : '#ffffffaa', e.boss ? 40 : 5);
  if (e.boss) {
    for (let i = 0; i < 30; i++) dropPickup('coin', e.x + rand(-80, 80), e.y + rand(-80, 80), 5);
    dropPickup('gem', e.x, e.y, 50);
    G.boss = null; G.bossDeadT = 2.2; G.shake = 0.8;
    G.bannerText = '보스 격파!'; G.banner = 2;
    return;
  }
  dropPickup('gem', e.x, e.y, e.xp);
  const p = G.p;
  if (e.elite) { for (let i = 0; i < 8; i++) dropPickup('coin', e.x + rand(-30, 30), e.y + rand(-30, 30), 2); dropPickup('heal', e.x + 20, e.y); }
  else if (Math.random() < 0.035 * p.luck) dropPickup('coin', e.x, e.y, 1);
  else if (Math.random() < 0.005) dropPickup('heal', e.x, e.y);
  else if (Math.random() < 0.0015) dropPickup('magnet', e.x, e.y);
}
function dropPickup(kind, x, y, value = 1) {
  if (kind === 'gem' && G.pickups.length > 450) {
    // 너무 많으면 가장 가까운 기존 구슬에 합침
    for (const q of G.pickups) if (q.kind === 'gem' && !q.dead) { q.value += value; return; }
  }
  G.pickups.push({ kind, x, y, value, dead: false, pull: false, bob: rand(0, 6) });
}
function hurtPlayer(dmg) {
  const p = G.p;
  if (p.iframe > 0) return;
  dmg = Math.max(1, dmg - p.armor);
  p.hp -= dmg; p.iframe = 0.45; G.shake = Math.max(G.shake, 0.15);
  addText(p.x, p.y - 30, '-' + Math.round(dmg), '#ff5b5b', 18);
  if (p.hp <= 0) {
    if (ml('rev') && !G.revived) {
      G.revived = true; p.hp = p.maxHp * 0.5; p.iframe = 2.5;
      for (const e of G.enemies) if (!e.boss && dist2(e, p) < 250 * 250) hurtEnemy(e, 9999);
      G.bannerText = '보건실 이용권 사용! 부활!'; G.banner = 2;
    } else endRun(false);
  }
}

// ---------- 업데이트 ----------
function update(dt) {
  const p = G.p;
  G.t += dt; G.total += dt;
  if (G.banner > 0) G.banner -= dt;
  if (G.shake > 0) G.shake -= dt;

  // 이동
  let mx = 0, my = 0;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  if (keys.KeyW || keys.ArrowUp) my -= 1;
  if (keys.KeyS || keys.ArrowDown) my += 1;
  if (joy.on) {
    const dx = joy.x - joy.ox, dy = joy.y - joy.oy, d = Math.hypot(dx, dy);
    if (d > 8) { mx = dx / Math.max(d, 50); my = dy / Math.max(d, 50); }
  }
  const ml_ = Math.hypot(mx, my);
  p.moving = ml_ > 0.01;
  if (p.moving) {
    if (ml_ > 1) { mx /= ml_; my /= ml_; }
    p.x += mx * p.speed * dt; p.y += my * p.speed * dt;
    const fl = Math.hypot(mx, my); p.face = { x: mx / fl, y: my / fl };
    if (Math.abs(mx) > 0.1) p.flip = mx < 0;
    p.walk += dt * 10;
  }
  if (p.iframe > 0) p.iframe -= dt;
  if (p.regen) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);

  updateSpawning(dt);
  updateWeapons(dt);
  updateBullets(dt);
  updateEnemies(dt);
  updateEffects(dt);
  updatePickups(dt);

  for (const t of G.texts) { t.y -= 30 * dt; t.life -= dt; }
  G.texts = G.texts.filter(t => t.life > 0);
  for (const q of G.particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.9; q.vy *= 0.9; q.life -= dt; }
  G.particles = G.particles.filter(q => q.life > 0);

  if (G.bossDeadT > 0) {
    G.bossDeadT -= dt;
    // 남은 경험치/코인 자동 흡수
    for (const q of G.pickups) q.pull = true;
    if (G.bossDeadT <= 0) stageClear();
  }
  if (G.pendingLevels > 0 && state === 'play') openLevelUp();
}

function updateWeapons(dt) {
  const p = G.p;
  for (const k in p.weapons) {
    const lv = p.weapons[k], Wp = WEAPONS[k];
    if (Wp.always) continue;
    p.wt[k] = (p.wt[k] ?? 0.3) - dt;
    if (p.wt[k] <= 0) {
      const r = Wp.fire(lv);
      p.wt[k] = r === false ? 0.2 : Wp.cd(lv) * p.cdMul;
    }
  }
  // 교과서 궤도
  if (p.weapons.book) {
    const lv = p.weapons.book;
    p.bookAng += dt * (2.6 + (lv >= 5 ? 1.2 : 0));
  }
  // 분필 가루 틱
  if (p.weapons.aura) {
    p.auraT -= dt;
    if (p.auraT <= 0) {
      p.auraT = 0.5;
      const lv = p.weapons.aura, R = WEAPONS.aura.radius(lv);
      const dmg = (3 + lv * 2) * (lv >= 3 ? 1.4 : 1) * (lv >= 6 ? 1.6 : 1) * p.dmgMul;
      for (const e of G.enemies) {
        if (!e.dead && dist2(e, p) < (R + e.r) ** 2) hurtEnemy(e, dmg);
      }
    }
  }
}
function bookPositions() {
  const p = G.p, lv = p.weapons.book;
  if (!lv) return [];
  const n = WEAPONS.book.count(lv), R = (80 + (lv >= 5 ? 25 : 0)) * p.areaMul, out = [];
  for (let i = 0; i < n; i++) {
    const a = p.bookAng + i / n * Math.PI * 2;
    out.push({ x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R, a });
  }
  return out;
}

function updateBullets(dt) {
  for (const b of G.bullets) {
    if (b.homing) {
      if (!b.target || b.target.dead) b.target = (G.boss && dist2(G.boss, b) < 600 * 600) ? G.boss : nearestEnemiesFrom(b, 500);
      if (b.target) {
        const want = Math.atan2(b.target.y - b.y, b.target.x - b.x);
        let cur = Math.atan2(b.vy, b.vx), diff = want - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        cur += Math.max(-5 * dt, Math.min(5 * dt, diff));
        b.vx = Math.cos(cur) * b.spd; b.vy = Math.sin(cur) * b.spd;
      }
    }
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    b.rot = b.kind === 'eraser' ? b.rot + dt * 12 : Math.atan2(b.vy, b.vx);
    if (b.life <= 0) { b.dead = true; continue; }
    for (const e of G.enemies) {
      if (e.dead || b.hit.has(e)) continue;
      const rr = e.r + b.r;
      if (Math.abs(e.x - b.x) > rr || Math.abs(e.y - b.y) > rr) continue;
      if (dist2(e, b) < rr * rr) {
        const l = Math.hypot(b.vx, b.vy) || 1;
        hurtEnemy(e, b.dmg, b.vx / l, b.vy / l, 60);
        b.hit.add(e);
        if (--b.pierce <= 0) { b.dead = true; break; }
      }
    }
  }
  G.bullets = G.bullets.filter(b => !b.dead);

  // 적 탄환
  const p = G.p;
  for (const b of G.ebullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.life <= 0) b.dead = true;
    else if (dist2(b, p) < (b.r + 14) ** 2) { hurtPlayer(b.dmg); b.dead = true; }
  }
  G.ebullets = G.ebullets.filter(b => !b.dead);
}
function nearestEnemiesFrom(o, maxD) {
  let best = null, bd = maxD * maxD;
  for (const e of G.enemies) { if (e.dead) continue; const d = dist2(e, o); if (d < bd) { bd = d; best = e; } }
  return best;
}

// 적끼리 겹치지 않게 공간 해시
const CELL = 48;
function updateEnemies(dt) {
  const p = G.p;
  const slow = p.weapons.aura >= 5 ? WEAPONS.aura.radius(p.weapons.aura) : 0;
  const books = bookPositions();
  const bookLv = p.weapons.book || 0;
  const bookDmg = (9 + bookLv * 3) * (bookLv >= 3 ? 1.3 : 1) * (bookLv >= 6 ? 1.3 : 1) * p.dmgMul;
  const grid = new Map();
  for (const e of G.enemies) {
    if (e.dead) continue;
    const k = ((e.x / CELL) | 0) * 73856093 ^ ((e.y / CELL) | 0) * 19349663;
    let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(e);
  }
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (e.flash > 0) e.flash -= dt;
    let dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    let spd = e.spd;
    if (slow && d < slow + e.r && !e.boss) spd *= 0.7;

    if (e.boss) bossAI(e, dt, dx, dy, d);
    else { e.x += dx * spd * dt; e.y += dy * spd * dt; }
    e.x += e.kx * dt; e.y += e.ky * dt; e.kx *= Math.pow(0.02, dt); e.ky *= Math.pow(0.02, dt);
    e.flip = dx < 0;

    // 분리
    if (!e.boss) {
      const cx = (e.x / CELL) | 0, cy = (e.y / CELL) | 0;
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const c = grid.get((cx + ox) * 73856093 ^ (cy + oy) * 19349663);
        if (!c) continue;
        for (const o of c) {
          if (o === e || o.dead) continue;
          const sx = e.x - o.x, sy = e.y - o.y, rr = e.r + o.r - 6;
          const s2 = sx * sx + sy * sy;
          if (s2 < rr * rr && s2 > 0.01) {
            const s = Math.sqrt(s2), push = (rr - s) * 0.5;
            e.x += sx / s * push; e.y += sy / s * push;
          }
        }
      }
    }
    // 플레이어 접촉
    if (d < e.r + 14) hurtPlayer(e.dmg);

    // 교과서
    if (bookLv) {
      e.bookCd -= dt;
      if (e.bookCd <= 0) {
        for (const bk of books) {
          if ((bk.x - e.x) ** 2 + (bk.y - e.y) ** 2 < (e.r + 16) ** 2) {
            hurtEnemy(e, bookDmg, -dx, -dy, 120); e.bookCd = 0.5; break;
          }
        }
      }
    }
    // 너무 멀어진 적은 앞쪽으로 재배치
    if (!e.boss && d > Math.hypot(W, H) * 0.9) { const np = spawnPos(40); e.x = np.x; e.y = np.y; }
  }
  G.enemies = G.enemies.filter(e => !e.dead);
}

function bossAI(b, dt, dx, dy, d) {
  b.aiT -= dt;
  const stage = G.stage;
  switch (b.ai) {
    case 'chase':
      b.x += dx * b.spd * dt; b.y += dy * b.spd * dt;
      if (stage === 2) { // 나선 탄막
        b.spiral += dt;
        if (b.spiral > 0.12) { b.spiral = 0; const a = G.t * 2.2; for (let k = 0; k < 3; k++) bossShot(b, a + k * Math.PI * 2 / 3, 190); }
      }
      if (b.aiT <= 0) { b.ai = 'windup'; b.aiT = 0.7; b.dash = { x: dx, y: dy }; }
      break;
    case 'windup':
      if (b.aiT <= 0) { b.ai = 'dash'; b.aiT = 0.55; }
      break;
    case 'dash':
      b.x += b.dash.x * 520 * dt; b.y += b.dash.y * 520 * dt;
      if (b.aiT <= 0) {
        b.ai = 'chase'; b.aiT = rand(2.5, 3.5);
        const off = rand(0, 1);
        for (let i = 0; i < b.shots; i++) bossShot(b, off + i / b.shots * Math.PI * 2, 210);
        if (stage >= 1) { // 졸개 소환
          const st = STAGES[stage];
          for (let i = 0; i < 6 + stage * 2; i++) spawnEnemy(st.enemies[i % 2], { x: b.x + rand(-90, 90), y: b.y + rand(-90, 90) });
        }
      }
      break;
  }
}
function bossShot(b, a, spd) {
  G.ebullets.push({ x: b.x, y: b.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 8, dmg: b.dmg * 0.6, life: 5, color: b.color });
}

function updateEffects(dt) {
  const p = G.p;
  for (const f of G.effects) {
    if (f.kind === 'ring') {
      if (f.delay > 0) { f.delay -= dt; continue; }
      f.r += 420 * dt;
      for (const e of G.enemies) {
        if (e.dead || f.hit.has(e)) continue;
        const d = Math.sqrt(dist2(e, p));
        if (Math.abs(d - f.r) < e.r + 12) {
          f.hit.add(e);
          hurtEnemy(e, f.dmg * p.dmgMul, (e.x - p.x) / (d || 1), (e.y - p.y) / (d || 1), 320);
        }
      }
      if (f.r >= f.maxR) f.dead = true;
    }
  }
  G.effects = G.effects.filter(f => !f.dead);
}

function updatePickups(dt) {
  const p = G.p, mag2 = p.magnet * p.magnet;
  for (const q of G.pickups) {
    if (q.dead) continue;
    const d2 = dist2(q, p);
    if (!q.pull && d2 < mag2) q.pull = true;
    if (q.pull) {
      const d = Math.sqrt(d2) || 1, s = 520 * dt;
      q.x += (p.x - q.x) / d * Math.min(s, d); q.y += (p.y - q.y) / d * Math.min(s, d);
    }
    if (d2 < 22 * 22) {
      q.dead = true;
      if (q.kind === 'gem') gainXp(q.value);
      else if (q.kind === 'coin') { G.coins += q.value; }
      else if (q.kind === 'heal') { p.hp = Math.min(p.maxHp, p.hp + 30); addText(p.x, p.y - 30, '+30', '#7CFC8A', 18); }
      else if (q.kind === 'magnet') { for (const o of G.pickups) o.pull = true; }
    }
  }
  G.pickups = G.pickups.filter(q => !q.dead);
}
function gainXp(v) {
  G.xp += v * G.p.xpMul;
  while (G.xp >= xpNeed(G.level)) {
    G.xp -= xpNeed(G.level); G.level++; G.pendingLevels++;
  }
}

// ---------- 레벨업 ----------
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; }
function rollOptions() {
  const p = G.p, pool = [];
  const wCount = Object.keys(p.weapons).length, pCount = Object.keys(p.passives).length;
  for (const k in WEAPONS) {
    const lv = p.weapons[k] || 0;
    if (lv >= WEAPONS[k].max) continue;
    if (!lv && wCount >= MAX_WEAPONS) continue;
    pool.push({ type: 'w', k, lv, w: lv ? 1.3 : 1 });
  }
  for (const k in PASSIVES) {
    const lv = p.passives[k] || 0;
    if (lv >= PASSIVES[k].max) continue;
    if (!lv && pCount >= MAX_PASSIVES) continue;
    pool.push({ type: 'p', k, lv, w: 0.8 });
  }
  const out = [];
  while (out.length < 3 && pool.length) {
    let tot = pool.reduce((s, o) => s + o.w, 0), r = Math.random() * tot, i = 0;
    for (; i < pool.length - 1; i++) { r -= pool[i].w; if (r <= 0) break; }
    out.push(pool.splice(i, 1)[0]);
  }
  if (!out.length) out.push({ type: 'heal' }, { type: 'coin' });
  return out;
}
function openLevelUp() {
  G.pendingLevels--;
  state = 'levelup';
  currentOptions = rollOptions();
  const box = document.getElementById('cards');
  box.innerHTML = '';
  currentOptions.forEach((o, i) => {
    const c = document.createElement('div');
    c.className = 'card';
    let icon, name, lvText, desc, isNew = false;
    if (o.type === 'w') {
      const Wp = WEAPONS[o.k]; name = Wp.name; icon = iconHTML(Wp.img, Wp.emoji);
      isNew = o.lv === 0; lvText = isNew ? '새 무기' : `Lv ${o.lv} → ${o.lv + 1}`; desc = Wp.desc[o.lv];
    } else if (o.type === 'p') {
      const P = PASSIVES[o.k]; name = P.name; icon = iconHTML(null, P.emoji);
      isNew = o.lv === 0; lvText = isNew ? '새 아이템' : `Lv ${o.lv} → ${o.lv + 1}`; desc = P.desc;
    } else if (o.type === 'heal') { name = '급식 치킨'; icon = '🍗'; lvText = ''; desc = '체력을 모두 회복'; }
    else { name = '용돈'; icon = '🪙'; lvText = ''; desc = '코인 +25'; }
    c.innerHTML = `<span class="key">${i + 1}</span>${isNew ? '<span class="new">NEW</span>' : ''}
      <div class="ic">${icon}</div><div class="nm">${name}</div><div class="lv">${lvText}</div><div class="ds">${desc}</div>`;
    c.onclick = () => pickOption(o);
    box.appendChild(c);
  });
  show('scr-levelup');
}
function iconHTML(imgKey, emoji) {
  return imgKey && IMG[imgKey] ? `<img src="${IMG[imgKey].src}" alt="">` : emoji;
}
function pickOption(o) {
  if (state !== 'levelup') return;
  const p = G.p;
  if (o.type === 'w') { p.weapons[o.k] = o.lv + 1; }
  else if (o.type === 'p') {
    p.passives[o.k] = o.lv + 1;
    if (o.k === 'maxhp') { recalc(); p.hp = Math.min(p.maxHp, p.hp + 20); }
  } else if (o.type === 'heal') p.hp = p.maxHp;
  else G.coins += 25;
  recalc();
  hideAll();
  state = 'play';
  lastT = performance.now();
}

// ---------- 스테이지 / 종료 ----------
function stageClear() {
  state = 'clear';
  const bonus = 50 * (G.stage + 1);
  G.coins += bonus;
  if (G.stage >= STAGES.length - 1) { endRun(true); return; }
  document.getElementById('clear-title').textContent = `STAGE ${G.stage + 1} · ${STAGES[G.stage].name} 클리어!`;
  document.getElementById('clear-text').textContent =
    `보너스 코인 +${bonus}  ·  다음은 「${STAGES[G.stage + 1].name}」 입니다. 체력이 모두 회복됩니다.`;
  show('scr-clear');
}
function nextStage() {
  G.stage++; G.t = 0; G.bossSpawned = false; G.boss = null; G.bossDeadT = -1;
  G.enemies = []; G.ebullets = []; G.effects = []; G.bullets = [];
  for (const q of G.pickups) { if (q.kind === 'gem') gainXp(q.value); else if (q.kind === 'coin') G.coins += q.value; }
  G.pickups = [];
  G.spawnT = 0; G.eliteT = 60; G.swarmT = 120;
  G.p.hp = G.p.maxHp; G.p.x = 0; G.p.y = 0;
  G.bannerText = null; G.banner = 3;
  hideAll(); state = 'play'; lastT = performance.now();
}
function endRun(victory) {
  state = 'result';
  const earned = Math.floor((G.coins + Math.floor(G.total / 10)) * G.p.goldMul);
  save.coins += earned;
  const score = G.stage * STAGE_TIME + G.t;
  const isBest = score > (save.best || 0);
  if (isBest) save.best = score;
  if (victory) save.cleared = (save.cleared || 0) + 1;
  persist();
  document.getElementById('result-title').textContent = victory ? '🎉 모든 스테이지 클리어! 🎉' : '게임 오버';
  const rows = [
    ['도달 스테이지', `${G.stage + 1} · ${STAGES[G.stage].name}`],
    ['생존 시간', fmtTime(G.total)],
    ['레벨', G.level],
    ['처치 수', G.kills],
    ['획득 코인', `${earned} ${G.p.goldMul > 1 ? `(+${Math.round((G.p.goldMul - 1) * 100)}%)` : ''}`],
    ['보유 코인', save.coins],
  ];
  if (isBest) rows.push(['', '★ 최고 기록 갱신!']);
  document.getElementById('result-table').innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('');
  show('scr-result');
}
const fmtTime = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- 렌더 ----------
let bgPatterns = {};
function drawBackground(camX, camY) {
  const st = STAGES[G.stage];
  const im = IMG[st.bg];
  const x0 = camX - W / 2, y0 = camY - H / 2;
  if (im) {
    let pat = bgPatterns[st.bg];
    if (!pat) {
      pat = bgPatterns[st.bg] = ctx.createPattern(im, 'repeat');
      const s = 384 / im.width;
      pat.setTransform(new DOMMatrix().scale(s));
    }
    ctx.fillStyle = pat;
    ctx.fillRect(x0, y0, W, H);
    return;
  }
  // 절차적 바닥
  const T = 64;
  const sx = Math.floor(x0 / T) * T, sy = Math.floor(y0 / T) * T;
  ctx.fillStyle = st.floor[0]; ctx.fillRect(x0, y0, W, H);
  ctx.fillStyle = st.floor[1];
  for (let x = sx; x < x0 + W + T; x += T) for (let y = sy; y < y0 + H + T; y += T) {
    if (G.stage === 1) { if (((Math.floor(x / T / 3)) & 1) === 0) ctx.fillRect(x, y, T, T); }
    else if (((x / T + y / T) & 1) === 0) ctx.fillRect(x, y, T, T);
  }
  ctx.strokeStyle = st.line; ctx.lineWidth = G.stage === 1 ? 3 : 1;
  ctx.beginPath();
  const LT = G.stage === 1 ? 640 : T;
  for (let x = Math.floor(x0 / LT) * LT; x < x0 + W + LT; x += LT) { ctx.moveTo(x, y0); ctx.lineTo(x, y0 + H); }
  if (G.stage !== 1) for (let y = sy; y < y0 + H + T; y += T) { ctx.moveTo(x0, y); ctx.lineTo(x0 + W, y); }
  ctx.stroke();
}

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!G) { drawTitleBg(); return; }
  const p = G.p;
  let camX = p.x, camY = p.y;
  if (G.shake > 0) { camX += rand(-6, 6); camY += rand(-6, 6); }
  ctx.save();
  ctx.translate(W / 2 - camX, H / 2 - camY);
  drawBackground(camX, camY);

  // 분필 가루
  if (p.weapons.aura) {
    const R = WEAPONS.aura.radius(p.weapons.aura);
    const g = ctx.createRadialGradient(p.x, p.y, R * 0.2, p.x, p.y, R);
    g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(255,255,255,0.28)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
  }
  // 픽업
  const now = performance.now() / 1000;
  for (const q of G.pickups) {
    const bob = Math.sin(now * 4 + q.bob) * 2;
    if (q.kind === 'gem') {
      const big = q.value >= 10, c = q.value >= 10 ? '#ff5bd1' : q.value >= 3 ? '#52b6ff' : '#5bff9c';
      if (IMG.gem) drawSprite('gem', '', q.x, q.y + bob, big ? 26 : 16);
      else { ctx.fillStyle = c; ctx.beginPath(); const s = big ? 9 : 6;
        ctx.moveTo(q.x, q.y - s + bob); ctx.lineTo(q.x + s * .7, q.y + bob); ctx.lineTo(q.x, q.y + s + bob); ctx.lineTo(q.x - s * .7, q.y + bob); ctx.fill(); }
    } else if (q.kind === 'coin') drawSprite('coin', '🪙', q.x, q.y + bob, 20);
    else if (q.kind === 'heal') drawSprite('', '🍗', q.x, q.y + bob, 26);
    else drawSprite('', '🧲', q.x, q.y + bob, 26);
  }
  // 종소리
  for (const f of G.effects) if (f.kind === 'ring' && f.delay <= 0) {
    ctx.strokeStyle = `rgba(255,230,120,${1 - f.r / f.maxR})`; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(p.x, p.y, f.r, 0, Math.PI * 2); ctx.stroke();
  }
  // 적
  for (const e of G.enemies) {
    if (e.x < camX - W / 2 - 80 || e.x > camX + W / 2 + 80 || e.y < camY - H / 2 - 80 || e.y > camY + H / 2 + 80) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.85, e.r * 0.8, e.r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    if (e.elite) { ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 4, 0, Math.PI * 2); ctx.stroke(); }
    if (e.boss && e.ai === 'windup') { ctx.fillStyle = 'rgba(255,40,40,0.35)'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 14, 0, Math.PI * 2); ctx.fill(); }
    const wob = e.boss ? 0 : Math.sin(now * 8 + e.wob) * 2;
    drawSprite(e.img, e.emoji, e.x, e.y + wob, e.r * 2.4, e.flip);
    if (e.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill(); }
    if (e.elite) { const w = e.r * 2; ctx.fillStyle = '#0008'; ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w, 4); ctx.fillStyle = '#ffd166'; ctx.fillRect(e.x - w / 2, e.y - e.r - 12, w * e.hp / e.maxHp, 4); }
  }
  // 플레이어
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 30, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
  if (!(p.iframe > 0 && Math.floor(now * 20) % 2)) {
    const bounce = p.moving ? Math.abs(Math.sin(p.walk)) * -4 : 0;
    drawSprite('player', '🧒', p.x, p.y + bounce, 66, p.flip);
  }
  // HP 바
  ctx.fillStyle = '#0009'; ctx.fillRect(p.x - 22, p.y + 36, 44, 6);
  ctx.fillStyle = p.hp / p.maxHp > 0.3 ? '#4ade80' : '#f43f5e'; ctx.fillRect(p.x - 22, p.y + 36, 44 * Math.max(0, p.hp / p.maxHp), 6);
  // 교과서
  for (const bk of bookPositions()) drawSprite('w_book', '📚', bk.x, bk.y, 30, false, bk.a + Math.PI / 2);
  // 투사체
  for (const b of G.bullets) {
    if (b.kind === 'eraser') drawSprite('w_eraser', '🧽', b.x, b.y, 22, false, b.rot);
    else if (b.kind === 'pencil') drawSprite('w_pencil', '✏️', b.x, b.y, 42, false, b.rot + (IMG.w_pencil ? 0 : Math.PI / 4));
    else drawSprite('w_plane', '🛩️', b.x, b.y, 28, false, b.rot + (IMG.w_plane ? 0 : Math.PI / 4));
  }
  for (const b of G.ebullets) {
    ctx.fillStyle = b.color; ctx.strokeStyle = '#000a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  for (const q of G.particles) { ctx.globalAlpha = Math.min(1, q.life * 3); ctx.fillStyle = q.color; ctx.fillRect(q.x - 2, q.y - 2, 4, 4); }
  ctx.globalAlpha = 1;
  // 데미지 숫자
  ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000';
  for (const t of G.texts) {
    ctx.globalAlpha = Math.min(1, t.life * 2.5);
    ctx.font = `${t.size}px Jua, sans-serif`;
    ctx.strokeText(t.txt, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  drawHUD();
  if (joy.on && state === 'play') {
    ctx.strokeStyle = '#fff6'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(joy.ox, joy.oy, 50, 0, Math.PI * 2); ctx.stroke();
    const dx = joy.x - joy.ox, dy = joy.y - joy.oy, d = Math.hypot(dx, dy), k = d > 50 ? 50 / d : 1;
    ctx.fillStyle = '#fff8'; ctx.beginPath(); ctx.arc(joy.ox + dx * k, joy.oy + dy * k, 22, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHUD() {
  const p = G.p;
  // XP 바
  ctx.fillStyle = '#000a'; ctx.fillRect(0, 0, W, 18);
  ctx.fillStyle = '#4fb3ff'; ctx.fillRect(0, 0, W * Math.min(1, G.xp / xpNeed(G.level)), 18);
  ctx.font = '15px Jua, sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
  ctx.fillText(`Lv ${G.level}`, W - 8, 14);
  // 타이머
  ctx.textAlign = 'center';
  ctx.font = '30px Jua, sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = '#000';
  const remain = Math.max(0, STAGE_TIME - G.t);
  const tt = G.bossSpawned ? 'BOSS!' : fmtTime(G.t);
  ctx.strokeText(tt, W / 2, 52); ctx.fillStyle = G.bossSpawned ? '#ff6b6b' : remain < 30 ? '#ffd166' : '#fff'; ctx.fillText(tt, W / 2, 52);
  ctx.font = '15px Jua, sans-serif';
  const sl = `STAGE ${G.stage + 1} · ${STAGES[G.stage].name}`;
  ctx.strokeText(sl, W / 2, 72); ctx.fillStyle = '#fff'; ctx.fillText(sl, W / 2, 72);
  // 우측 정보
  ctx.textAlign = 'right'; ctx.font = '18px Jua, sans-serif';
  const info = [`처치 ${G.kills}`, `${G.coins}`];
  info.forEach((s, i) => { ctx.strokeText(s, W - 12, 46 + i * 24); ctx.fillStyle = '#fff'; ctx.fillText(s, W - 12, 46 + i * 24); });
  drawSprite('coin', '🪙', W - 24 - ctx.measureText(info[1]).width, 64, 18);
  // 좌측 무기/패시브 아이콘
  let x = 10;
  for (const k in p.weapons) {
    ctx.fillStyle = '#0008'; ctx.fillRect(x, 26, 34, 34);
    drawSprite(WEAPONS[k].img || '', WEAPONS[k].emoji, x + 17, 43, 28);
    ctx.font = '11px Jua, sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = '#ffd166'; ctx.fillText(p.weapons[k], x + 33, 58);
    x += 38;
  }
  x = 10;
  for (const k in p.passives) {
    ctx.fillStyle = '#0006'; ctx.fillRect(x, 64, 26, 26);
    drawSprite('', PASSIVES[k].emoji, x + 13, 77, 22);
    ctx.font = '10px Jua, sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = '#8fd3ff'; ctx.fillText(p.passives[k], x + 25, 88);
    x += 30;
  }
  // 보스 HP
  if (G.boss) {
    const bw = Math.min(520, W - 40), bx = (W - bw) / 2, by = H - 46;
    ctx.fillStyle = '#000b'; ctx.fillRect(bx - 4, by - 22, bw + 8, 40);
    ctx.fillStyle = '#3b0d0d'; ctx.fillRect(bx, by, bw, 12);
    ctx.fillStyle = '#ef4444'; ctx.fillRect(bx, by, bw * Math.max(0, G.boss.hp / G.boss.maxHp), 12);
    ctx.textAlign = 'center'; ctx.font = '16px Jua, sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText(G.boss.name, W / 2, by - 6);
  }
  // 배너
  if (G.banner > 0) {
    const text = G.bannerText || `STAGE ${G.stage + 1} · ${STAGES[G.stage].name}`;
    const sub = G.bannerText ? '' : '10분을 버텨라!';
    ctx.globalAlpha = Math.min(1, G.banner);
    ctx.textAlign = 'center'; ctx.font = '44px Jua, sans-serif'; ctx.lineWidth = 6; ctx.strokeStyle = '#000';
    ctx.strokeText(text, W / 2, H * 0.32); ctx.fillStyle = '#ffd166'; ctx.fillText(text, W / 2, H * 0.32);
    if (sub) { ctx.font = '22px Jua, sans-serif'; ctx.strokeText(sub, W / 2, H * 0.32 + 36); ctx.fillStyle = '#fff'; ctx.fillText(sub, W / 2, H * 0.32 + 36); }
    ctx.globalAlpha = 1;
  }
}

// 타이틀 배경: 천천히 흐르는 바닥
let titleScroll = 0;
function drawTitleBg() {
  titleScroll += 0.5;
  const T = 64;
  ctx.fillStyle = '#cdb68e'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#c2aa80';
  for (let x = -T; x < W + T; x += T) for (let y = -T; y < H + T; y += T) {
    const ox = x + (titleScroll % (T * 2)), oy = y + (titleScroll % (T * 2));
    if ((((x + y) / T) & 1) === 0) ctx.fillRect(ox - T, oy - T, T, T);
  }
  const em = ['📄', '👻', '⚽', '🐦', '🕊️', '👤'];
  for (let i = 0; i < 12; i++) {
    const a = titleScroll / 200 + i / 12 * Math.PI * 2, R = Math.min(W, H) * 0.45;
    const keyName = ['e_paper', 'e_ghost', 'e_ball', 'e_crow', 'e_pigeon', 'e_shadow'][i % 6];
    drawSprite(keyName, em[i % 6], W / 2 + Math.cos(a) * R, H / 2 + Math.sin(a) * R, 46);
  }
}

// ---------- 화면 전환 ----------
const SCREENS = ['scr-title', 'scr-shop', 'scr-help', 'scr-levelup', 'scr-pause', 'scr-clear', 'scr-result'];
function hideAll() { for (const s of SCREENS) document.getElementById(s).classList.add('hidden'); }
function show(id) { hideAll(); document.getElementById(id).classList.remove('hidden'); }
function goTitle() {
  G = null; state = 'title';
  document.getElementById('title-coins').textContent = save.coins;
  document.getElementById('title-best').textContent = save.best ? fmtBest(save.best) : '-';
  show('scr-title');
}
function fmtBest(score) {
  const st = Math.min(STAGES.length - 1, Math.floor(score / STAGE_TIME));
  return `스테이지 ${st + 1} · ${fmtTime(score - st * STAGE_TIME)}`;
}
function startGame() { newRun(); hideAll(); state = 'play'; lastT = performance.now(); }
function pauseGame() {
  state = 'pause';
  const p = G.p, parts = [];
  for (const k in p.weapons) parts.push(`<span>${WEAPONS[k].emoji} ${WEAPONS[k].name} Lv${p.weapons[k]}</span>`);
  for (const k in p.passives) parts.push(`<span>${PASSIVES[k].emoji} ${PASSIVES[k].name} Lv${p.passives[k]}</span>`);
  document.getElementById('pause-build').innerHTML = parts.join('');
  show('scr-pause');
}
function resumeGame() { hideAll(); state = 'play'; lastT = performance.now(); }
let shopReturn = 'title';
function openShop(from) {
  shopReturn = from;
  renderShop();
  show('scr-shop');
}
function renderShop() {
  document.getElementById('shop-coins').textContent = save.coins;
  const list = document.getElementById('shop-list');
  list.innerHTML = '';
  for (const m of META) {
    const lv = ml(m.id), maxed = lv >= m.max, cost = m.cost(lv);
    const d = document.createElement('div');
    d.className = 'shop-item';
    d.innerHTML = `<div class="t">${m.icon} ${m.name}</div><div class="d">${m.desc}</div>
      <div class="pips">${'●'.repeat(lv)}${'○'.repeat(m.max - lv)}</div>`;
    const b = document.createElement('button');
    b.textContent = maxed ? 'MAX' : `🪙 ${cost}`;
    b.disabled = maxed || save.coins < cost;
    b.onclick = () => { if (save.coins >= cost && !maxed) { save.coins -= cost; save.up[m.id] = lv + 1; persist(); renderShop(); } };
    d.appendChild(b);
    list.appendChild(d);
  }
}

document.getElementById('btn-start').onclick = startGame;
document.getElementById('btn-shop').onclick = () => openShop('title');
document.getElementById('btn-help').onclick = () => show('scr-help');
document.getElementById('btn-help-back').onclick = goTitle;
document.getElementById('btn-shop-back').onclick = () => shopReturn === 'result' ? show('scr-result') : goTitle();
document.getElementById('btn-resume').onclick = resumeGame;
document.getElementById('btn-quit').onclick = () => endRun(false);
document.getElementById('btn-next').onclick = nextStage;
document.getElementById('btn-retry').onclick = startGame;
document.getElementById('btn-result-shop').onclick = () => openShop('result');
document.getElementById('btn-home').onclick = goTitle;

// ---------- 루프 ----------
let lastT = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (state === 'play' && G) update(dt);
  render();
  requestAnimationFrame(loop);
}
goTitle();
requestAnimationFrame(loop);

// 디버그용 (콘솔): __dbg.lv(5), __dbg.boss()
window.__dbg = {
  lv(n = 1) { if (G) G.pendingLevels += n; },
  boss() { if (G && !G.bossSpawned) G.t = STAGE_TIME; },
  coins(n = 1000) { save.coins += n; persist(); },
  state: () => ({ state, t: G && G.t, enemies: G && G.enemies.length, hp: G && G.p.hp }),
};
