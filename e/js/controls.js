// First-class Multi-Touch Mobile FPS Controls + Seamless Desktop Mouse/Keyboard Support
// STRICT NON-INVERTED AIMING:
//   Swipe UP    -> lookUp > 0    -> camera tilts UP
//   Swipe DOWN  -> lookUp < 0    -> camera tilts DOWN
//   Swipe LEFT  -> lookRight < 0 -> camera turns LEFT
//   Swipe RIGHT -> lookRight > 0 -> camera turns RIGHT

import { clamp } from './math.js';

export class FPSControls {
  constructor(dom) {
    this.dom = dom; // { canvas, moveZone, aimZone, stickBase, stickKnob, btnFire, btnReload, btnDash, btnJump }

    // Outputs consumed each frame by Game
    this.moveX = 0;       // -1 (left) .. +1 (right)
    this.moveForward = 0; // -1 (back) .. +1 (forward)
    this.lookRight = 0;   // accumulated radians to turn right (+yaw)
    this.lookUp = 0;      // accumulated radians to tilt up (+pitch)
    this.firing = false;
    this.reloadQueued = false;
    this.dashQueued = false;
    this.jumpQueued = false;

    // Settings
    this.sensitivity = 1.0; // User multiplier (0.4 .. 2.2)
    this.enabled = false;
    this.isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

    // Multi-touch pointer tracking
    this._movePointerId = null;
    this._moveOriginX = 0;
    this._moveOriginY = 0;
    this._touchMoveX = 0;
    this._touchMoveFwd = 0;

    this._aimPointerId = null;
    this._aimLastX = 0;
    this._aimLastY = 0;

    this._firePointerId = null;
    this._fireLastX = 0;
    this._fireLastY = 0;
    this._touchFiring = false;
    this._mouseFiring = false;

    // Desktop keyboard & mouse drag fallback
    this._keys = new Set();
    this._mouseDragActive = false;
    this._mouseLastX = 0;
    this._mouseLastY = 0;

    this._bindEvents();
  }

  setEnabled(flag) {
    this.enabled = !!flag;
    if (!this.enabled) {
      this.resetInputs();
    }
  }

  resetInputs() {
    this._movePointerId = null;
    this._aimPointerId = null;
    this._firePointerId = null;
    this._touchMoveX = 0;
    this._touchMoveFwd = 0;
    this._touchFiring = false;
    this._mouseFiring = false;
    this._mouseDragActive = false;
    this._keys.clear();
    this.moveX = 0;
    this.moveForward = 0;
    this.lookRight = 0;
    this.lookUp = 0;
    this.firing = false;
    this.reloadQueued = false;
    this.dashQueued = false;
    this.jumpQueued = false;
    this._updateStickVisual(0, 0, false);
    this.dom.btnFire?.classList.remove('active');
  }

  consumeLook() {
    const r = this.lookRight;
    const u = this.lookUp;
    this.lookRight = 0;
    this.lookUp = 0;
    return { lookRight: r, lookUp: u };
  }

  update() {
    if (!this.enabled) {
      this.moveX = 0;
      this.moveForward = 0;
      this.firing = false;
      return;
    }

    // Combine keyboard + touch joystick seamlessly
    let kx = 0;
    let kf = 0;
    if (this._keys.has('KeyA') || this._keys.has('ArrowLeft')) kx -= 1;
    if (this._keys.has('KeyD') || this._keys.has('ArrowRight')) kx += 1;
    if (this._keys.has('KeyW') || this._keys.has('ArrowUp')) kf += 1;
    if (this._keys.has('KeyS') || this._keys.has('ArrowDown')) kf -= 1;
    if (kx !== 0 && kf !== 0) {
      kx *= 0.7071;
      kf *= 0.7071;
    }

    this.moveX = clamp(this._touchMoveX + kx, -1, 1);
    this.moveForward = clamp(this._touchMoveFwd + kf, -1, 1);
    this.firing = this._touchFiring || this._mouseFiring;
  }

  _haptic(ms = 10) {
    if (navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (_) {}
    }
  }

  _updateStickVisual(nx, ny, active) {
    const { stickBase, stickKnob } = this.dom;
    if (!stickBase || !stickKnob) return;
    stickBase.classList.toggle('active', active);
    const maxTravel = stickBase.clientWidth * 0.34 || 44;
    stickKnob.style.transform = `translate3d(${(nx * maxTravel).toFixed(1)}px, ${(ny * maxTravel).toFixed(1)}px, 0)`;
  }

  _applyAimDelta(dx, dy, scale) {
    // Non-inverted aiming:
    //   dx > 0 (swipe RIGHT) => lookRight > 0 (turn right)
    //   dy < 0 (swipe UP)    => -dy > 0 => lookUp > 0 (look UP!)
    //   dy > 0 (swipe DOWN)  => -dy < 0 => lookUp < 0 (look DOWN!)
    this.lookRight += dx * scale;
    this.lookUp += (-dy) * scale;
  }

  _bindEvents() {
    const { canvas, moveZone, aimZone, stickBase, btnFire, btnReload, btnDash, btnJump } = this.dom;
    const TOUCH_BASE_SENS = 0.0052;
    const MOUSE_BASE_SENS = 0.0026;

    // ---- 1. Left Movement Virtual Joystick ----
    if (moveZone) {
      moveZone.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        if (this._movePointerId !== null) return;
        // Ignore mouse clicks on desktop so desktop users can use Pointer Lock
        if (e.pointerType === 'mouse' && !this.isTouchDevice) return;
        e.preventDefault();
        this._movePointerId = e.pointerId;
        moveZone.setPointerCapture?.(e.pointerId);

        // Anchor origin to the visible stick center if tapped near it, else floating anchor at touch point
        const rect = stickBase.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const distToBase = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (distToBase < rect.width * 0.65) {
          this._moveOriginX = cx;
          this._moveOriginY = cy;
        } else {
          this._moveOriginX = e.clientX;
          this._moveOriginY = e.clientY;
        }
        this._handleMoveStick(e.clientX, e.clientY);
      }, { passive: false });

      moveZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this._movePointerId) return;
        e.preventDefault();
        this._handleMoveStick(e.clientX, e.clientY);
      }, { passive: false });

      const endMove = (e) => {
        if (e.pointerId !== this._movePointerId) return;
        this._movePointerId = null;
        this._touchMoveX = 0;
        this._touchMoveFwd = 0;
        this._updateStickVisual(0, 0, false);
      };
      moveZone.addEventListener('pointerup', endMove);
      moveZone.addEventListener('pointercancel', endMove);
    }

    // ---- 2. Right Screen Direct Touch Aiming ----
    if (aimZone) {
      aimZone.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        if (e.pointerType === 'mouse' && !this.isTouchDevice) {
          // On desktop, clicking aimZone requests pointer lock (safely catching iframe restrictions)
          if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
            try {
              const p = canvas.requestPointerLock();
              if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch (_) {}
          }
          this._mouseDragActive = true;
          this._mouseLastX = e.clientX;
          this._mouseLastY = e.clientY;
          return;
        }
        if (this._aimPointerId !== null) return;
        e.preventDefault();
        this._aimPointerId = e.pointerId;
        this._aimLastX = e.clientX;
        this._aimLastY = e.clientY;
        aimZone.setPointerCapture?.(e.pointerId);
      }, { passive: false });

      aimZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this._aimPointerId) return;
        e.preventDefault();
        const dx = e.clientX - this._aimLastX;
        const dy = e.clientY - this._aimLastY;
        this._aimLastX = e.clientX;
        this._aimLastY = e.clientY;
        this._applyAimDelta(dx, dy, TOUCH_BASE_SENS * this.sensitivity);
      }, { passive: false });

      const endAim = (e) => {
        if (e.pointerId === this._aimPointerId) {
          this._aimPointerId = null;
        }
      };
      aimZone.addEventListener('pointerup', endAim);
      aimZone.addEventListener('pointercancel', endAim);
    }

    // ---- 3. Fire Button (Hold to Fire + Drag to Aim Simultaneously!) ----
    if (btnFire) {
      btnFire.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this._firePointerId = e.pointerId;
        this._fireLastX = e.clientX;
        this._fireLastY = e.clientY;
        this._touchFiring = true;
        btnFire.classList.add('active');
        btnFire.setPointerCapture?.(e.pointerId);
        this._haptic(8);
      }, { passive: false });

      btnFire.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this._firePointerId) return;
        e.preventDefault();
        const dx = e.clientX - this._fireLastX;
        const dy = e.clientY - this._fireLastY;
        this._fireLastX = e.clientX;
        this._fireLastY = e.clientY;
        // Same non-inverted aiming while holding fire!
        this._applyAimDelta(dx, dy, TOUCH_BASE_SENS * this.sensitivity);
      }, { passive: false });

      const endFire = (e) => {
        if (e.pointerId !== this._firePointerId) return;
        this._firePointerId = null;
        this._touchFiring = false;
        btnFire.classList.remove('active');
      };
      btnFire.addEventListener('pointerup', endFire);
      btnFire.addEventListener('pointercancel', endFire);
    }

    // ---- 4. Reload / Dash / Jump Action Buttons ----
    if (btnReload) {
      btnReload.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this.reloadQueued = true;
        this._haptic(12);
      }, { passive: false });
    }
    if (btnDash) {
      btnDash.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this.dashQueued = true;
        this._haptic(14);
      }, { passive: false });
    }
    if (btnJump) {
      btnJump.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        this.jumpQueued = true;
        this._haptic(10);
      }, { passive: false });
    }

    // ---- 5. Desktop Mouse + Keyboard Controls ----
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      this._keys.add(e.code);
      if (e.code === 'KeyR') this.reloadQueued = true;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.dashQueued = true;
      if (e.code === 'Space') {
        e.preventDefault();
        this.jumpQueued = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      this._keys.delete(e.code);
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === canvas) {
        this._applyAimDelta(e.movementX, e.movementY, MOUSE_BASE_SENS * this.sensitivity);
      } else if (this._mouseDragActive && (e.buttons & 1)) {
        const dx = e.clientX - this._mouseLastX;
        const dy = e.clientY - this._mouseLastY;
        this._mouseLastX = e.clientX;
        this._mouseLastY = e.clientY;
        this._applyAimDelta(dx, dy, MOUSE_BASE_SENS * 1.45 * this.sensitivity);
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0 && (document.pointerLockElement === canvas || e.target === canvas || e.target === aimZone)) {
        this._mouseFiring = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this._mouseFiring = false;
        this._mouseDragActive = false;
      }
    });

    window.addEventListener('blur', () => this.resetInputs());
  }

  _handleMoveStick(clientX, clientY) {
    const baseSize = this.dom.stickBase?.clientWidth || 140;
    const maxRadius = Math.max(44, baseSize * 0.38);
    let dx = clientX - this._moveOriginX;
    let dy = clientY - this._moveOriginY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    let nx = dx / maxRadius;
    let ny = dy / maxRadius; // +1 is downward on screen => backward!
    const mag = Math.hypot(nx, ny);
    const deadzone = 0.08;
    if (mag < deadzone) {
      this._touchMoveX = 0;
      this._touchMoveFwd = 0;
      this._updateStickVisual(0, 0, true);
    } else {
      const scaled = (mag - deadzone) / (1 - deadzone);
      this._touchMoveX = (nx / mag) * scaled;
      // Pushing thumb UP on joystick (dy < 0 => ny < 0) moves FORWARD (+1)!
      this._touchMoveFwd = -(ny / mag) * scaled;
      this._updateStickVisual(nx, ny, true);
    }
  }
}
