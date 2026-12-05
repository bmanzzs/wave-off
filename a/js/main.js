// Bootstrapping, HUD / Radar Controller, Settings Persistence & Animation Loop for WAVE-FPS-NEON

import { NeonRenderer } from './renderer.js';
import { ModelLibrary } from './models.js';
import { SoundEngine } from './audio.js';
import { FPSControls } from './controls.js';
import { WaveFPSGame } from './game.js';

const STORAGE_KEY = 'wave_fps_neon_v1';

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore private-mode storage errors
  }
}

class UIController {
  constructor(dom) {
    this.dom = dom;
    this.radarCtx = dom.radarCanvas.getContext('2d');
    this._bannerTimeout = null;
    this._hitTimeout = null;
    this._lastHud = {};
    this.prefs = Object.assign({
      sensitivity: 1.0,
      uiScale: 1.0,
      quality: 'high',
      autoFire: false,
      sound: true,
      bestScore: 0,
      bestWave: 0,
    }, loadPrefs());

    this._applyBestBadge();
  }

  _applyBestBadge() {
    if (this.prefs.bestScore > 0) {
      this.dom.bestPill.classList.remove('hidden');
      this.dom.bestScoreVal.textContent = this.prefs.bestScore.toLocaleString();
      this.dom.bestWaveVal.textContent = String(this.prefs.bestWave).padStart(2, '0');
    }
  }

  onGameStateChange(state) {
    const d = this.dom;
    d.screenTitle.classList.toggle('hidden', state !== 'title');
    d.hud.classList.toggle('hidden', state === 'title');
    d.screenGameover.classList.toggle('hidden', state !== 'gameover');

    if (state === 'paused') {
      d.settingsTitle.textContent = 'PAUSED';
      d.btnResume.classList.remove('hidden');
      d.btnQuit.classList.remove('hidden');
      d.screenSettings.classList.remove('hidden');
    } else {
      d.screenSettings.classList.add('hidden');
    }
  }

  openTitleSettings() {
    const d = this.dom;
    d.settingsTitle.textContent = 'TACTICAL SETTINGS';
    d.btnResume.classList.add('hidden');
    d.btnQuit.classList.add('hidden');
    d.screenSettings.classList.remove('hidden');
  }

  closeSettings() {
    this.dom.screenSettings.classList.add('hidden');
  }

  showBanner(title, sub, tone = 'cyan') {
    const d = this.dom;
    d.bannerTitle.textContent = title;
    d.bannerSub.textContent = sub;
    d.waveBanner.classList.remove('hidden', 'gold');
    if (tone === 'gold') d.waveBanner.classList.add('gold');
    // Restart entrance animation cleanly
    d.waveBanner.style.animation = 'none';
    void d.waveBanner.offsetWidth;
    d.waveBanner.style.animation = '';

    clearTimeout(this._bannerTimeout);
    this._bannerTimeout = setTimeout(() => {
      d.waveBanner.classList.add('hidden');
    }, 2500);
  }

  triggerHitmarker(isCrit, isKill) {
    const hm = this.dom.hitmarker;
    hm.classList.remove('show', 'crit', 'kill');
    void hm.offsetWidth;
    hm.classList.add('show');
    if (isKill) hm.classList.add('kill');
    else if (isCrit) hm.classList.add('crit');

    clearTimeout(this._hitTimeout);
    this._hitTimeout = setTimeout(() => {
      hm.classList.remove('show');
    }, isKill ? 210 : 130);
  }

  createFloatingNumber(dmg, isCrit) {
    const el = document.createElement('div');
    el.className = isCrit ? 'dmg-num crit' : 'dmg-num';
    el.textContent = isCrit ? `${dmg} CRIT!` : `${dmg}`;
    el.style.display = 'none';
    this.dom.floatingLayer.appendChild(el);
    return el;
  }

  clearFloatingNumbers() {
    this.dom.floatingLayer.innerHTML = '';
  }

  showGameOver({ wave, score, kills, headshots }) {
    const d = this.dom;
    d.goWave.textContent = String(wave).padStart(2, '0');
    d.goScore.textContent = score.toLocaleString();
    d.goKills.textContent = String(kills);
    d.goHeadshots.textContent = String(headshots);

    if (score > this.prefs.bestScore) this.prefs.bestScore = score;
    if (wave > this.prefs.bestWave) this.prefs.bestWave = wave;
    savePrefs(this.prefs);
    this._applyBestBadge();

    this.onGameStateChange('gameover');
  }

  updateHUD(data) {
    const d = this.dom;
    const prev = this._lastHud;

    if (prev.hp !== data.hp) {
      prev.hp = data.hp;
      d.hpVal.textContent = data.hp;
      d.hpBar.style.width = `${(data.hp / data.maxHp) * 100}%`;
    }
    if (prev.shield !== data.shield) {
      prev.shield = data.shield;
      d.shieldVal.textContent = data.shield;
      d.shieldBar.style.width = `${(data.shield / data.maxShield) * 100}%`;
    }
    if (prev.wave !== data.wave) {
      prev.wave = data.wave;
      d.waveNum.textContent = String(data.wave).padStart(2, '0');
    }
    if (prev.enemiesRemaining !== data.enemiesRemaining) {
      prev.enemiesRemaining = data.enemiesRemaining;
      d.enemiesLeft.textContent = String(data.enemiesRemaining).padStart(2, '0');
    }
    if (prev.score !== data.score) {
      prev.score = data.score;
      d.scoreVal.textContent = data.score.toLocaleString();
    }
    if (prev.combo !== data.combo) {
      prev.combo = data.combo;
      if (data.combo >= 2) {
        d.comboBadge.classList.remove('hidden');
        d.comboBadge.textContent = `x${data.combo} STREAK`;
      } else {
        d.comboBadge.classList.add('hidden');
      }
    }

    // Ammo & Reload bar
    if (data.reloading) {
      d.ammoCur.textContent = '--';
      d.ammoCur.classList.remove('low');
      d.ammoBar.classList.add('reloading');
      d.ammoBar.style.width = `${(data.reloadProgress * 100).toFixed(1)}%`;
      d.ammoStatus.textContent = 'RELOADING...';
    } else {
      if (prev.ammo !== data.ammo || prev.reloading !== data.reloading) {
        d.ammoCur.textContent = String(data.ammo).padStart(2, '0');
        d.ammoMax.textContent = String(data.maxAmmo).padStart(2, '0');
        d.ammoCur.classList.toggle('low', data.ammo <= 7);
        d.ammoBar.classList.remove('reloading');
        d.ammoBar.style.width = `${(data.ammo / data.maxAmmo) * 100}%`;
        d.ammoStatus.textContent = data.ammo <= 7 ? 'LOW CELL' : 'VX-9 PULSE';
      }
    }
    prev.ammo = data.ammo;
    prev.reloading = data.reloading;

    // Dash cooldown overlay
    d.dashCd.style.transform = `scaleY(${(1 - data.dashProgress).toFixed(3)})`;

    // Crosshair recoil spread
    d.crosshair.style.setProperty('--spread', `${(data.crosshairSpread * 16).toFixed(1)}px`);

    // Directional red damage arcs
    const arcLayer = d.damageArcLayer;
    if (data.damageIndicators.length === 0) {
      if (arcLayer.childElementCount > 0) arcLayer.innerHTML = '';
    } else {
      let html = '';
      for (const ind of data.damageIndicators) {
        const deg = (ind.angle * 180) / Math.PI;
        html += `<div class="dmg-arc" style="transform: rotate(${deg.toFixed(1)}deg); opacity: ${ind.alpha.toFixed(2)}"></div>`;
      }
      arcLayer.innerHTML = html;
    }

    // Render live circular neon radar
    this._drawRadar(data);
  }

  _drawRadar(data) {
    const ctx = this.radarCtx;
    const w = this.dom.radarCanvas.width;
    const h = this.dom.radarCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rad = w * 0.45;
    const range = 26; // meters visible on radar

    ctx.clearRect(0, 0, w, h);

    // Concentric range rings & cross lines
    ctx.strokeStyle = 'rgba(0, 242, 255, 0.22)';
    ctx.lineWidth = 1.5;
    for (const f of [0.45, 0.92]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rad * f, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy);
    ctx.moveTo(cx, cy - rad); ctx.lineTo(cx, cy + rad);
    ctx.stroke();

    // Player forward FOV cone (always pointing UP on radar)
    ctx.fillStyle = 'rgba(0, 242, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, rad * 0.92, -Math.PI * 0.5 - 0.55, -Math.PI * 0.5 + 0.55);
    ctx.closePath();
    ctx.fill();

    // Rotate world enemy offsets into player's local frame (ahead = -Y on canvas)
    const cosY = Math.cos(data.playerYaw);
    const sinY = Math.sin(data.playerYaw);

    for (const e of data.enemies) {
      const dx = e.x - data.playerX;
      const dz = e.z - data.playerZ;
      // Local right = dx*cosY + dz*sinY ; Local forward = dx*sinY - dz*cosY
      const localRight = dx * cosY + dz * sinY;
      const localFwd = dx * sinY - dz * cosY;

      let rx = (localRight / range) * rad;
      let ry = (-localFwd / range) * rad;
      const d = Math.hypot(rx, ry);
      if (d > rad * 0.88) {
        rx = (rx / d) * rad * 0.88;
        ry = (ry / d) * rad * 0.88;
      }

      const col = e.type === 'drone' ? '#ffaa22' : e.type === 'juggernaut' ? '#c25cff' : '#ff2a85';
      const dotR = e.type === 'juggernaut' ? 6.5 : 4.8;
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(cx + rx, cy + ry, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    // Player center chevron arrow
    ctx.fillStyle = '#00f6ff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.lineTo(cx, cy + 2);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.closePath();
    ctx.fill();
  }
}

// =========================================================================
// INITIALIZATION
// =========================================================================
function boot() {
  const $ = (id) => document.getElementById(id);

  const dom = {
    canvas: $('game-canvas'),
    floatingLayer: $('floating-layer'),
    hud: $('hud'),
    moveZone: $('move-zone'),
    aimZone: $('aim-zone'),
    stickBase: $('stick-base'),
    stickKnob: $('stick-knob'),
    btnFire: $('btn-fire'),
    btnReload: $('btn-reload'),
    btnDash: $('btn-dash'),
    btnJump: $('btn-jump'),
    btnPause: $('btn-pause'),
    dashCd: $('dash-cd'),
    radarCanvas: $('radar-canvas'),
    hpBar: $('hp-bar'),
    hpVal: $('hp-val'),
    shieldBar: $('shield-bar'),
    shieldVal: $('shield-val'),
    waveNum: $('wave-num'),
    enemiesLeft: $('enemies-left'),
    scoreVal: $('score-val'),
    comboBadge: $('combo-badge'),
    ammoCur: $('ammo-cur'),
    ammoMax: $('ammo-max'),
    ammoBar: $('ammo-bar'),
    ammoStatus: $('ammo-status'),
    crosshair: $('crosshair'),
    hitmarker: $('hitmarker'),
    damageArcLayer: $('damage-arc-layer'),
    waveBanner: $('wave-banner'),
    bannerTitle: $('banner-title'),
    bannerSub: $('banner-sub'),
    screenTitle: $('screen-title'),
    screenSettings: $('screen-settings'),
    screenGameover: $('screen-gameover'),
    settingsTitle: $('settings-title'),
    bestPill: $('best-score-pill'),
    bestScoreVal: $('best-score-val'),
    bestWaveVal: $('best-wave-val'),
    goWave: $('go-wave'),
    goScore: $('go-score'),
    goKills: $('go-kills'),
    goHeadshots: $('go-headshots'),
    btnPlay: $('btn-play'),
    btnOpenSettings: $('btn-open-settings'),
    btnCloseSettings: $('btn-close-settings'),
    btnResume: $('btn-resume'),
    btnQuit: $('btn-quit'),
    btnRetry: $('btn-retry'),
    btnGoMenu: $('btn-go-menu'),
    btnFullscreenTitle: $('btn-fullscreen-title'),
    btnFullscreenModal: $('btn-fullscreen-modal'),
    optSens: $('opt-sens'),
    optSensVal: $('opt-sens-val'),
    optUiScale: $('opt-uiscale'),
    optQuality: $('opt-quality'),
    optAutofire: $('opt-autofire'),
    optSound: $('opt-sound'),
  };

  let renderer;
  try {
    renderer = new NeonRenderer(dom.canvas);
  } catch (err) {
    document.body.innerHTML = `<div style="padding:32px;color:#fff;font-family:sans-serif"><h1>WebGL2 Required</h1><p>${err.message}</p></div>`;
    return;
  }

  const models = new ModelLibrary(renderer);
  const audio = new SoundEngine();
  const controls = new FPSControls(dom);
  const ui = new UIController(dom);
  const game = new WaveFPSGame({ renderer, models, audio, controls, ui });

  // Apply persisted preferences
  const applyPrefs = () => {
    const p = ui.prefs;
    controls.sensitivity = p.sensitivity;
    dom.optSens.value = String(p.sensitivity);
    dom.optSensVal.textContent = `${Number(p.sensitivity).toFixed(1)}x`;

    document.documentElement.style.setProperty('--ui-scale', String(p.uiScale));
    dom.optUiScale.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('selected', Math.abs(parseFloat(b.dataset.val) - p.uiScale) < 0.02);
    });

    renderer.setQuality(p.quality);
    dom.optQuality.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('selected', b.dataset.val === p.quality);
    });

    game.autoFire = !!p.autoFire;
    dom.optAutofire.checked = !!p.autoFire;

    audio.setMuted(!p.sound);
    dom.optSound.checked = !!p.sound;
  };
  applyPrefs();

  // Resize handler
  const onResize = () => {
    renderer.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
  onResize();

  // Fullscreen helper (great on Galaxy S24+ Chrome!)
  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore browsers that restrict fullscreen
    }
  };

  // Wire buttons
  dom.btnPlay.addEventListener('click', () => game.startNewGame());
  dom.btnRetry.addEventListener('click', () => game.startNewGame());
  dom.btnGoMenu.addEventListener('click', () => game.returnToTitle());
  dom.btnPause.addEventListener('click', () => game.pauseGame());
  dom.btnResume.addEventListener('click', () => game.resumeGame());
  dom.btnQuit.addEventListener('click', () => game.returnToTitle());
  dom.btnOpenSettings.addEventListener('click', () => ui.openTitleSettings());
  dom.btnCloseSettings.addEventListener('click', () => {
    if (game.state === 'paused') game.resumeGame();
    else ui.closeSettings();
  });
  dom.btnFullscreenTitle.addEventListener('click', toggleFullscreen);
  dom.btnFullscreenModal.addEventListener('click', toggleFullscreen);

  // Settings controls
  dom.optSens.addEventListener('input', () => {
    ui.prefs.sensitivity = parseFloat(dom.optSens.value);
    savePrefs(ui.prefs);
    applyPrefs();
  });

  dom.optUiScale.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-val]');
    if (!btn) return;
    ui.prefs.uiScale = parseFloat(btn.dataset.val);
    savePrefs(ui.prefs);
    applyPrefs();
  });

  dom.optQuality.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-val]');
    if (!btn) return;
    ui.prefs.quality = btn.dataset.val;
    savePrefs(ui.prefs);
    applyPrefs();
  });

  dom.optAutofire.addEventListener('change', () => {
    ui.prefs.autoFire = dom.optAutofire.checked;
    savePrefs(ui.prefs);
    applyPrefs();
  });

  dom.optSound.addEventListener('change', () => {
    ui.prefs.sound = dom.optSound.checked;
    savePrefs(ui.prefs);
    applyPrefs();
  });

  // Escape key toggles pause on desktop
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      if (game.state === 'playing') game.pauseGame();
      else if (game.state === 'paused') game.resumeGame();
    }
  });

  // Pause automatically if phone switches apps or screen locks
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state === 'playing') {
      game.pauseGame();
    }
  });

  // Main smooth animation loop
  let lastTs = performance.now();
  function frame(ts) {
    const dt = (ts - lastTs) * 0.001;
    lastTs = ts;
    game.update(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Expose light debug hook on window for automated verification
  window.__WAVE_FPS__ = { game, controls, renderer, ui };
}

boot();
