// Playable Candy Pocket Console & Interactive Workbench for MochiJS Landing Page
const canvas = document.getElementById('hero-game-canvas');
const ctx = canvas ? canvas.getContext('2d') : null;

const fpsLabel = document.getElementById('sig-fps');
const starCountLabel = document.getElementById('sig-star-count');
const hudJsxLine = document.getElementById('hud-jsx-line');
const hudShaderState = document.getElementById('hud-shader-state');

const swCrt = document.getElementById('sw-crt');
const swGlow = document.getElementById('sw-glow');
const swWave = document.getElementById('sw-wave');
const swSfx = document.getElementById('sw-sfx');
const jumpBtn = document.getElementById('btn-jump');

const state = {
  x: 320,
  y: 210,
  z: 0,
  vz: 0,
  speed: 180,
  facingX: 0,
  facingY: 1,
  crt: true,
  glow: true,
  wave: true,
  sfx: false,
  pointerX: 320,
  pointerY: 210,
  pointerActive: false,
  keys: new Set(),
  particles: [],
  stars: 0,
  coin: { x: 460, y: 150 },
  squashX: 1,
  squashY: 1,
  time: 0,
  fps: 60,
};

let audioCtx = null;
function playBleep(freq, duration = 0.08, type = 'triangle', gainVal = 0.08) {
  if (!state.sfx) return;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === 'suspended') void audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.45, audioCtx.currentTime + duration);
  gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function spawnCandyParticles(cx, cy, count = 12) {
  const palette = ['#e11d48', '#f472b6', '#fbcfe8', '#fbbf24', '#38bdf8'];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const speed = 55 + Math.random() * 110;
    state.particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 30,
      life: 0.55 + Math.random() * 0.35,
      maxLife: 0.9,
      size: 3 + Math.random() * 4,
      color: palette[i % palette.length],
    });
  }
}

function relocateCoin() {
  const candidates = [
    { x: 140, y: 120 },
    { x: 490, y: 120 },
    { x: 150, y: 270 },
    { x: 480, y: 265 },
    { x: 320, y: 130 },
  ];
  let pick = candidates[Math.floor(Math.random() * candidates.length)];
  if (Math.hypot(pick.x - state.x, pick.y - state.y) < 110) {
    pick = candidates[(candidates.indexOf(pick) + 2) % candidates.length];
  }
  state.coin = { ...pick };
}

function triggerJump() {
  if (state.z <= 2) {
    state.vz = 230;
    state.squashX = 0.8;
    state.squashY = 1.24;
    spawnCandyParticles(state.x, state.y + 16, 14);
    playBleep(380, 0.11, 'square', 0.06);
  }
}

function updateToggleUi() {
  if (swCrt) swCrt.setAttribute('aria-pressed', String(state.crt));
  if (swGlow) swGlow.setAttribute('aria-pressed', String(state.glow));
  if (swWave) swWave.setAttribute('aria-pressed', String(state.wave));
  if (swSfx) swSfx.setAttribute('aria-pressed', String(state.sfx));
  if (hudShaderState) {
    hudShaderState.textContent = `${state.crt ? 'CRT ON' : 'CRT OFF'} · ${state.glow ? 'GLOW ON' : 'GLOW OFF'}`;
  }
}

if (swCrt) {
  swCrt.addEventListener('click', () => {
    state.crt = !state.crt;
    updateToggleUi();
    playBleep(state.crt ? 520 : 280, 0.06);
  });
}
if (swGlow) {
  swGlow.addEventListener('click', () => {
    state.glow = !state.glow;
    updateToggleUi();
    playBleep(state.glow ? 600 : 320, 0.06);
  });
}
if (swWave) {
  swWave.addEventListener('click', () => {
    state.wave = !state.wave;
    updateToggleUi();
    playBleep(state.wave ? 660 : 340, 0.06);
  });
}
if (swSfx) {
  swSfx.addEventListener('click', () => {
    state.sfx = !state.sfx;
    updateToggleUi();
    if (state.sfx) playBleep(680, 0.09, 'triangle', 0.08);
  });
}
if (jumpBtn) {
  jumpBtn.addEventListener('click', triggerJump);
}

// Hardware D-Pad hold buttons
document.querySelectorAll('.hw-key[data-move]').forEach((btn) => {
  const dir = btn.getAttribute('data-move');
  const start = () => {
    btn.classList.add('is-pressed');
    state.keys.add(`pad-${dir}`);
  };
  const end = () => {
    btn.classList.remove('is-pressed');
    state.keys.delete(`pad-${dir}`);
  };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointerleave', end);
  btn.addEventListener('pointercancel', end);
});

window.addEventListener('keydown', (ev) => {
  if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
  const code = ev.code;
  if (
    ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
      code,
    )
  ) {
    state.keys.add(code);
    if (code.startsWith('Arrow')) ev.preventDefault();
  }
  if (code === 'Space' && document.activeElement === canvas) {
    ev.preventDefault();
    triggerJump();
  }
});
window.addEventListener('keyup', (ev) => {
  state.keys.delete(ev.code);
});

if (canvas) {
  canvas.addEventListener('pointermove', (ev) => {
    const rect = canvas.getBoundingClientRect();
    state.pointerX = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    state.pointerY = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    state.pointerActive = true;
  });
  canvas.addEventListener('pointerleave', () => {
    state.pointerActive = false;
  });
  canvas.addEventListener('click', () => {
    canvas.focus();
    triggerJump();
  });
}

function drawCandyStar(cx, cy, t) {
  const bob = Math.sin(t * 4.5) * 4;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.rotate(Math.sin(t * 2.2) * 0.14);
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = '#171126';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 12 : 5.5;
    const a = (Math.PI * i) / 5 - Math.PI / 2;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMochiCharacter(cx, cy, jumpZ) {
  const shadowScale = Math.max(0.55, 1 - jumpZ / 160);
  ctx.save();
  ctx.fillStyle = 'rgba(11, 8, 20, 0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 29, 31 * shadowScale, 9 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(cx, cy - jumpZ);
  ctx.scale(state.squashX * 1.32, state.squashY * 1.32);

  const grad = ctx.createRadialGradient(-8, -10, 4, 0, 0, 34);
  grad.addColorStop(0, '#fdf2f8');
  grad.addColorStop(0.65, '#fbcfe8');
  grad.addColorStop(1, '#f472b6');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#fff7fa';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-22, 6);
  ctx.bezierCurveTo(-22, -14, -12, -26, 0, -26);
  ctx.bezierCurveTo(12, -26, 22, -14, 22, 6);
  ctx.bezierCurveTo(22, 17, 13, 21, 0, 21);
  ctx.bezierCurveTo(-13, 21, -22, 17, -22, 6);
  ctx.fill();
  ctx.stroke();

  const lookX = Math.max(-3, Math.min(3, state.facingX * 2.5));
  const lookY = Math.max(-2, Math.min(2, state.facingY * 2));
  ctx.fillStyle = '#171126';
  ctx.beginPath();
  ctx.arc(-9 + lookX, -1 + lookY, 3.4, 0, Math.PI * 2);
  ctx.arc(9 + lookX, -1 + lookY, 3.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-10.2 + lookX, -2.2 + lookY, 1.1, 0, Math.PI * 2);
  ctx.arc(7.8 + lookX, -2.2 + lookY, 1.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(225, 29, 72, 0.55)';
  ctx.beginPath();
  ctx.arc(-14 + lookX * 0.5, 4 + lookY * 0.5, 3.2, 0, Math.PI * 2);
  ctx.arc(14 + lookX * 0.5, 4 + lookY * 0.5, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#171126';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4 + lookX, 5 + lookY);
  ctx.quadraticCurveTo(lookX, 9 + lookY, 4 + lookX, 5 + lookY);
  ctx.stroke();
  ctx.restore();
}

let lastTs = performance.now();
let fpsFrames = 0;
let fpsAccum = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;
  state.time += dt;

  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.45) {
    state.fps = Math.round(fpsFrames / fpsAccum);
    if (fpsLabel) fpsLabel.textContent = `${state.fps} FPS`;
    fpsFrames = 0;
    fpsAccum = 0;
  }

  let ix = 0;
  let iy = 0;
  if (state.keys.has('KeyA') || state.keys.has('ArrowLeft') || state.keys.has('pad-left')) ix -= 1;
  if (state.keys.has('KeyD') || state.keys.has('ArrowRight') || state.keys.has('pad-right'))
    ix += 1;
  if (state.keys.has('KeyW') || state.keys.has('ArrowUp') || state.keys.has('pad-up')) iy -= 1;
  if (state.keys.has('KeyS') || state.keys.has('ArrowDown') || state.keys.has('pad-down')) iy += 1;

  if (ix !== 0 && iy !== 0) {
    const inv = 1 / Math.SQRT2;
    ix *= inv;
    iy *= inv;
  }

  state.x = Math.max(48, Math.min(592, state.x + ix * state.speed * dt));
  state.y = Math.max(76, Math.min(315, state.y + iy * state.speed * dt));

  if (ix !== 0 || iy !== 0) {
    state.facingX = ix;
    state.facingY = iy;
  } else if (state.pointerActive) {
    state.facingX = Math.max(-1, Math.min(1, (state.pointerX - state.x) / 90));
    state.facingY = Math.max(-1, Math.min(1, (state.pointerY - state.y) / 90));
  }

  // Collect spinning candy star
  if (Math.hypot(state.x - state.coin.x, state.y - state.coin.y) < 42) {
    state.stars += 1;
    if (starCountLabel) starCountLabel.textContent = String(state.stars);
    spawnCandyParticles(state.coin.x, state.coin.y, 18);
    playBleep(780, 0.12, 'triangle', 0.08);
    relocateCoin();
  }

  if (state.z > 0 || state.vz > 0) {
    state.z += state.vz * dt;
    state.vz -= 640 * dt;
    if (state.z <= 0) {
      state.z = 0;
      state.vz = 0;
      state.squashX = 1.24;
      state.squashY = 0.78;
      playBleep(220, 0.05, 'triangle', 0.04);
    }
  }
  state.squashX += (1 - state.squashX) * Math.min(1, dt * 14);
  state.squashY += (1 - state.squashY) * Math.min(1, dt * 14);

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 180 * dt;
    p.life -= dt;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  if (ctx && canvas) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const tile = 40;
    for (let row = 0; row < canvas.height / tile; row++) {
      for (let col = 0; col < canvas.width / tile; col++) {
        const even = (row + col) % 2 === 0;
        const centerPath = row === 5 || col === 8;
        ctx.fillStyle = centerPath ? (even ? '#2d2549' : '#251e3d') : even ? '#1d1732' : '#171229';
        ctx.fillRect(col * tile, row * tile, tile, tile);
      }
    }

    if (state.glow) {
      const lx = state.pointerActive ? state.pointerX : state.x;
      const ly = state.pointerActive ? state.pointerY : state.y - state.z;
      const glow = ctx.createRadialGradient(lx, ly, 8, lx, ly, 170);
      glow.addColorStop(0, 'rgba(244, 114, 182, 0.42)');
      glow.addColorStop(0.55, 'rgba(225, 29, 72, 0.14)');
      glow.addColorStop(1, 'rgba(23, 17, 38, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    drawCandyStar(state.coin.x, state.coin.y, state.time);

    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (state.wave) {
      const label = 'BOUNCE TIME!';
      ctx.font = '800 18px "Bricolage Grotesque", sans-serif';
      const spacing = 14;
      const totalW = label.length * spacing;
      const startX = 320 - totalW / 2;
      const colors = ['#fbcfe8', '#f472b6', '#fb7185', '#fbbf24', '#38bdf8'];
      for (let i = 0; i < label.length; i++) {
        const ch = label[i];
        const wy = 46 + Math.sin(state.time * 5 + i * 0.55) * 6;
        ctx.fillStyle = colors[i % colors.length];
        ctx.fillText(ch, startX + i * spacing, wy);
      }
    }

    drawMochiCharacter(state.x, state.y, state.z);

    if (hudJsxLine) {
      hudJsxLine.textContent = `<Mochi x={${Math.round(state.x)}} y={${Math.round(state.y)}} />`;
    }

    if (state.crt) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      for (let y = 0; y < canvas.height; y += 4) {
        ctx.fillRect(0, y, canvas.width, 1);
      }
    }
  }

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);

// Cartridge Switcher & AnimatedText Wave Toy (formatted concisely to never clip!)
const CARTRIDGES = {
  signals: `<span class="kw">const</span> x = <span class="tag">useSignal</span>(0);
<span class="kw">const</span> input = <span class="tag">useInput</span>();

<span class="cmt">// 60-120 FPS with 0 React commits</span>
<span class="tag">useFrame</span>((dt) =&gt; {
  <span class="kw">const</span> ax = input.getAxis(<span class="str">'A'</span>, <span class="str">'D'</span>);
  x.value += ax * speed * dt;
});

<span class="kw">return</span> (
  &lt;<span class="tag">Entity</span> x={x}&gt;
    &lt;<span class="tag">Sprite</span> src={Sprites.Mochi} /&gt;
  &lt;/<span class="tag">Entity</span>&gt;
);`,
  grid: `<span class="kw">const</span> grid = <span class="tag">useGridMovement</span>({
  tileSize: 32,
  tilesPerSecond: 4.5,
  turnDelaySeconds: 0.08,
  canEnterTile: (tx, ty) =&gt;
    !isBlocked(tx, ty),
  onStepComplete: () =&gt;
    void audio.playSfx(Audio.Step),
});`,
  plugin: `<span class="cmt">// npx mochi add @community/mochi-animated-text</span>
<span class="kw">import</span> { AnimatedText }
  <span class="kw">from</span> <span class="str">'@community/mochi-animated-text'</span>;

&lt;<span class="tag">AnimatedText</span>
  text=<span class="str">"MOCHI LIVE!"</span>
  effect=<span class="str">"wave"</span>
  speed={4}
/&gt;`,
};

const codePlate = document.getElementById('cartridge-code');
if (codePlate) codePlate.innerHTML = CARTRIDGES.signals;

document.querySelectorAll('.cartridge-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const key = tab.getAttribute('data-cart');
    document.querySelectorAll('.cartridge-tab').forEach((el) => {
      el.setAttribute('aria-selected', String(el === tab));
    });
    if (codePlate && key && CARTRIDGES[key]) {
      codePlate.innerHTML = CARTRIDGES[key];
    }
    playBleep(540, 0.06);
  });
});

const speedSlider = document.getElementById('speed-slider');
const speedVal = document.getElementById('speed-val');
if (speedSlider && speedVal) {
  speedSlider.addEventListener('input', () => {
    state.speed = Number(speedSlider.value);
    speedVal.textContent = `${state.speed} px/s`;
  });
}

const waveInput = document.getElementById('wave-text-input');
const waveStage = document.getElementById('wave-playground');
let waveTextValue = waveInput ? waveInput.value : 'MOCHI LIVE!';

function renderWaveText(nowSec) {
  if (!waveStage) return;
  const text = waveTextValue || 'MochiJS!';
  const colors = ['#fbcfe8', '#f472b6', '#fb7185', '#fbbf24', '#38bdf8'];
  if (waveStage.childElementCount !== text.length) {
    waveStage.innerHTML = '';
    for (let i = 0; i < text.length; i++) {
      const span = document.createElement('span');
      span.className = 'wave-char';
      span.textContent = text[i] === ' ' ? '\u00A0' : text[i];
      span.style.color = colors[i % colors.length];
      waveStage.appendChild(span);
    }
  }
  for (let i = 0; i < waveStage.children.length; i++) {
    const child = waveStage.children[i];
    const dy = Math.sin(nowSec * 5.2 + i * 0.5) * 6;
    child.style.transform = `translateY(${dy.toFixed(1)}px)`;
  }
  requestAnimationFrame((t) => renderWaveText(t / 1000));
}
if (waveInput) {
  waveInput.addEventListener('input', () => {
    waveTextValue = waveInput.value;
    if (waveStage) waveStage.innerHTML = '';
  });
}
requestAnimationFrame((t) => renderWaveText(t / 1000));

// Studio Hierarchy Inspector simulation
const NODE_DATA = {
  camera: {
    title: 'Camera2D',
    loc: 'src/scenes/MainScene.tsx:L124',
    props: [
      ['x', 'camX (Signal)'],
      ['y', 'camY (Signal)'],
      ['zoom', '1.2'],
    ],
  },
  shader: {
    title: 'ShaderPass',
    loc: 'src/scenes/MainScene.tsx:L127',
    props: [
      ['preset', '"crt-retro"'],
      ['intensity', '0.18'],
      ['backend', 'WebGL2 FBO'],
    ],
  },
  light: {
    title: 'PointLight',
    loc: 'src/scenes/MainScene.tsx:L147',
    props: [
      ['color', '"#fbbf24"'],
      ['radius', '165'],
      ['flicker', '0.08'],
    ],
  },
  audio: {
    title: 'AudioSource',
    loc: 'src/scenes/MainScene.tsx:L131',
    props: [
      ['src', 'Audio.AmbientTheme'],
      ['loop', 'true'],
      ['volume', '0.35'],
    ],
  },
};

const inspTitle = document.getElementById('insp-title');
const inspLoc = document.getElementById('insp-loc');
const inspProps = document.getElementById('insp-props');
const vsCodeSimBtn = document.getElementById('btn-vscode-sim');
const vsCodeSimStatus = document.getElementById('vscode-sim-status');
let currentNodeKey = 'camera';

function renderInspector(key) {
  const item = NODE_DATA[key];
  if (!item) return;
  currentNodeKey = key;
  if (inspTitle) inspTitle.textContent = item.title;
  if (inspLoc) inspLoc.textContent = item.loc;
  if (inspProps) {
    inspProps.innerHTML = item.props
      .map(
        ([k, v]) =>
          `<div class="prop-row"><span>${k}</span><span style="color:#fbcfe8">${v}</span></div>`,
      )
      .join('');
  }
  if (vsCodeSimStatus) vsCodeSimStatus.textContent = '';
}
renderInspector('camera');

document.querySelectorAll('.node-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    const key = pill.getAttribute('data-node');
    document.querySelectorAll('.node-pill').forEach((el) => {
      el.setAttribute('aria-selected', String(el === pill));
    });
    if (key) renderInspector(key);
    playBleep(460, 0.05);
  });
});

if (vsCodeSimBtn && vsCodeSimStatus) {
  vsCodeSimBtn.addEventListener('click', () => {
    const item = NODE_DATA[currentNodeKey];
    vsCodeSimStatus.textContent = `code . -g ${item.loc}`;
    playBleep(620, 0.07);
  });
}

// Starter Template Switcher + Copy feedback
const TEMPLATES = {
  blank: {
    desc: 'Minimal Hello World workspace with <World>, <Camera2D>, Mochi sprite, VS Code IntelliSense, and zero clutter.',
    cmd: 'npx create-mochi-app hello-mochi --template blank',
  },
  'grid-4dir': {
    desc: 'Pokémon-style tile movement with turn delay, CRT shader, warm lantern light, .wav audio & Menu\u00A0HUD.',
    cmd: 'npx create-mochi-app my-rpg --template grid-4dir',
  },
  '8dir': {
    desc: 'Normalized diagonal continuous movement, atmospheric post-FX, procedural audio tracks, and responsive Menu HUD.',
    cmd: 'npx create-mochi-app my-action --template 8dir',
  },
};

const tplSummary = document.getElementById('tpl-summary');
const tplCmdText = document.getElementById('tpl-cmd-text');
let activeTplCmd = TEMPLATES['grid-4dir'].cmd;

document.querySelectorAll('.tpl-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.getAttribute('data-tpl');
    document.querySelectorAll('.tpl-tab').forEach((el) => {
      el.setAttribute('aria-selected', String(el === btn));
    });
    if (key && TEMPLATES[key]) {
      activeTplCmd = TEMPLATES[key].cmd;
      const parts = activeTplCmd.split(' --template ');
      if (tplSummary) tplSummary.textContent = TEMPLATES[key].desc;
      if (tplCmdText) {
        tplCmdText.innerHTML = `$ ${parts[0]} <span class="nowrap-arg">--template ${parts[1]}</span>`;
      }
    }
    playBleep(500, 0.05);
  });
});

function wireCopyButton(btnId, badgeId, getTextFn) {
  const btn = document.getElementById(btnId);
  const badge = document.getElementById(badgeId);
  if (!btn || !badge) return;
  btn.addEventListener('click', () => {
    const text = getTextFn();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      void navigator.clipboard.writeText(text);
    }
    badge.textContent = 'Copied!';
    playBleep(740, 0.08);
    setTimeout(() => {
      badge.textContent = 'Copy';
    }, 1600);
  });
}

wireCopyButton(
  'hero-cli-copy',
  'hero-copy-badge',
  () => 'npx create-mochi-app my-game --template grid-4dir',
);
wireCopyButton('tpl-copy-btn', 'tpl-copy-badge', () => activeTplCmd);
