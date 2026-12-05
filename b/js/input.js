// Unified input: keyboard + mouse (desktop) and on-screen touch controls (phone).
//
// Look convention (NOT inverted): drag/swipe up = look up, down = down,
// left = left, right = right. The same holds for mouse movement.
import { clamp } from './util.js';

const TOUCH_LOOK = 0.0052;   // radians per CSS pixel of finger travel (x sensitivity setting)
const MOUSE_LOOK = 0.0022;   // radians per mouse count

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.touchMode = window.matchMedia('(pointer: coarse)').matches;
    this.sensitivity = 1;

    // accumulated look deltas (radians), consumed by the game each frame
    this.yawDelta = 0;
    this.pitchDelta = 0;

    this.fireHeld = false;        // physical fire input (mouse button or fire button)
    this.reloadPressed = false;
    this.pausePressed = false;

    this.stick = { x: 0, y: 0 }; // x: right, y: forward
    this.locked = false;         // desktop pointer lock

    this._bindKeyboard();
    this._bindMouse();
    this._bindTouch();
    this._applyMode();
  }

  _applyMode() {
    document.body.classList.toggle('touch', this.touchMode);
  }

  // ---- look ------------------------------------------------------------
  addLook(dx, dy, scale) {
    // dx > 0 (finger/mouse right) -> turn right (yaw decreases in three.js)
    // dy < 0 (finger/mouse up)    -> look up   (pitch increases)
    this.yawDelta -= dx * scale * this.sensitivity;
    this.pitchDelta -= dy * scale * this.sensitivity;
  }

  consumeLook() {
    const r = { yaw: this.yawDelta, pitch: this.pitchDelta };
    this.yawDelta = 0;
    this.pitchDelta = 0;
    return r;
  }

  // ---- keyboard --------------------------------------------------------
  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyR') this.reloadPressed = true;
      if (e.code === 'KeyP' || e.code === 'Escape') this.pausePressed = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.fireHeld = false; });
  }

  // ---- mouse -----------------------------------------------------------
  _bindMouse() {
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) this.fireHeld = false;
      this.onLockChange && this.onLockChange(this.locked);
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.addLook(e.movementX, e.movementY, MOUSE_LOOK);
    });
    window.addEventListener('mousedown', (e) => {
      if (this.touchMode || !this.locked) return;
      if (e.button === 0) this.fireHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fireHeld = false;
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  requestLock() {
    if (this.touchMode) return;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock(); } catch (e) { /* ignore */ } });
    } catch (e) {
      try { this.canvas.requestPointerLock(); } catch (e2) { /* ignore */ }
    }
  }

  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---- touch -----------------------------------------------------------
  _bindTouch() {
    const $ = (id) => document.getElementById(id);
    const stickZone = $('stickZone'), stickBase = $('stickBase'), stickKnob = $('stickKnob');
    const lookZone = $('lookZone'), fireBtn = $('fireBtn'), reloadBtn = $('reloadBtn'), pauseBtn = $('pauseBtn');

    // Switch to touch mode the moment a real finger touches the screen.
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !this.touchMode) { this.touchMode = true; this._applyMode(); }
    }, { capture: true });

    // Block page scrolling / pinch-zoom / long-press menus while playing.
    const stop = (e) => { if (e.cancelable) e.preventDefault(); };
    document.addEventListener('touchmove', stop, { passive: false });
    document.addEventListener('gesturestart', stop);
    document.addEventListener('dblclick', stop);

    // Floating move stick: appears wherever the left thumb lands.
    let stickId = null, ox = 0, oy = 0;
    const R = () => stickBase.offsetWidth * 0.5;
    const home = () => {
      stickBase.classList.remove('active');
      stickBase.style.transform = '';
      stickKnob.style.transform = 'translate(-50%, -50%)';
      this.stick.x = 0; this.stick.y = 0;
    };
    stickZone.addEventListener('pointerdown', (e) => {
      if (stickId !== null) return;
      stickId = e.pointerId;
      try { stickZone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const zr = stickZone.getBoundingClientRect();
      ox = e.clientX; oy = e.clientY;
      stickBase.classList.add('active');
      stickBase.style.transform = `translate(${ox - zr.left - R()}px, ${oy - zr.top - R()}px)`;
      stickBase.style.left = '0'; stickBase.style.top = '0'; stickBase.style.bottom = 'auto';
      e.preventDefault();
    });
    stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickId) return;
      let dx = e.clientX - ox, dy = e.clientY - oy;
      const r = R();
      const len = Math.hypot(dx, dy);
      if (len > r) { dx = dx / len * r; dy = dy / len * r; }
      stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      // small dead-zone, then rescale so full deflection still reaches 1.0
      let nx = dx / r, ny = dy / r;
      const m = Math.hypot(nx, ny);
      const dz = 0.12;
      if (m < dz) { nx = 0; ny = 0; } else { const k = (m - dz) / (1 - dz) / m; nx *= k; ny *= k; }
      this.stick.x = clamp(nx, -1, 1);
      this.stick.y = clamp(-ny, -1, 1); // screen-up = forward
    });
    const stickEnd = (e) => {
      if (e.pointerId !== stickId) return;
      stickId = null;
      home();
      stickBase.style.left = ''; stickBase.style.top = ''; stickBase.style.bottom = '';
    };
    stickZone.addEventListener('pointerup', stickEnd);
    stickZone.addEventListener('pointercancel', stickEnd);
    this._resetStick = () => { stickId = null; home(); stickBase.style.left = ''; stickBase.style.top = ''; stickBase.style.bottom = ''; };

    // Look: drag anywhere on the right side. Also usable while holding the fire button.
    const makeLooker = (el, onDown, onUp) => {
      let id = null, lx = 0, ly = 0;
      el.addEventListener('pointerdown', (e) => {
        if (id !== null) return;
        id = e.pointerId;
        lx = e.clientX; ly = e.clientY;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        onDown && onDown();
        e.preventDefault();
      });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== id) return;
        const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
        const evs = list && list.length ? list : [e];
        for (const ev of evs) {
          this.addLook(ev.clientX - lx, ev.clientY - ly, TOUCH_LOOK);
          lx = ev.clientX; ly = ev.clientY;
        }
      });
      const end = (e) => {
        if (e.pointerId !== id) return;
        id = null;
        onUp && onUp();
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      return () => { id = null; onUp && onUp(); };
    };

    const resetLook = makeLooker(lookZone);
    const resetFire = makeLooker(fireBtn,
      () => { this.fireHeld = true; fireBtn.classList.add('down'); },
      () => { this.fireHeld = false; fireBtn.classList.remove('down'); });

    const press = (el, fn) => {
      el.addEventListener('pointerdown', (e) => { fn(); el.classList.add('down'); e.preventDefault(); e.stopPropagation(); });
      const up = () => el.classList.remove('down');
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    };
    press(reloadBtn, () => { this.reloadPressed = true; });
    pauseBtn.addEventListener('pointerdown', (e) => { this.pausePressed = true; e.preventDefault(); e.stopPropagation(); });

    this.resetTouch = () => { this._resetStick(); resetLook(); resetFire(); this.fireHeld = false; };
  }

  // ---- queries ---------------------------------------------------------
  getMove() {
    let x = this.stick.x, y = this.stick.y;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y, len: Math.min(1, len) };
  }

  get sprint() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }

  takeReload() { const r = this.reloadPressed; this.reloadPressed = false; return r; }
  takePause() { const r = this.pausePressed; this.pausePressed = false; return r; }
}
