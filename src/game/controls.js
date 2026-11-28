import * as THREE from 'three';
import { TABLE } from './models.js';

export class InputController {
  constructor({ renderer, camera, playerRig, onServeOrSmash, onToggleCamera, onVRSessionChange }) {
    this.renderer = renderer;
    this.camera = camera;
    this.playerRig = playerRig;
    this.onServeOrSmash = onServeOrSmash;
    this.onToggleCamera = onToggleCamera;
    this.onVRSessionChange = onVRSessionChange;

    // Virtual paddle state in local player space (+Z side)
    this.position = new THREE.Vector3(0, TABLE.HEIGHT + 0.25, TABLE.LENGTH / 2 + 0.22);
    this.prevPosition = this.position.clone();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();

    this.targetX = 0;
    this.targetY = TABLE.HEIGHT + 0.25;
    this.targetZ = TABLE.LENGTH / 2 + 0.22;
    this.spinTilt = 0;
    this.topspinBoost = false;
    this.smashTimer = 0;
    this.smashActive = false;

    this.keys = new Set();
    this.isTouchDevice = false;
    this.isVR = false;
    this.vrSupported = false;
    this.dominantHand = 'right'; // 'right' | 'left'
    this.vrControllers = [];
    this.vrSwapCooldown = 0;
    this.vrTriggerWasPressed = false;
    this.cameraMode = 0; // 0 = Pro Behind, 1 = Close Dynamic

    // Grip offset quaternion for natural shakehand ping-pong grip on Quest Touch controllers
    this.vrGripOffsetQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-Math.PI * 0.34, 0, 0)
    );

    this._initDesktopAndTouch();
    this._initWebXR();
  }

  _initDesktopAndTouch() {
    const canvas = this.renderer.domElement;

    // Mouse control (Chromebook / Desktop)
    window.addEventListener('pointermove', (e) => {
      if (this.isVR) return;
      if (e.pointerType === 'touch') {
        this._markTouch();
      }
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;

      // Map screen pointer to comfortable 3D table-tennis strike zone
      this.targetX = THREE.MathUtils.clamp(nx * 1.15, -1.05, 1.05);
      const yOffset = e.pointerType === 'touch' ? 0.12 : 0; // Lift slightly above finger on touch
      this.targetY = THREE.MathUtils.clamp(
        TABLE.HEIGHT + 0.32 - ny * 0.48 + yOffset,
        TABLE.HEIGHT + 0.04,
        TABLE.HEIGHT + 0.78
      );
      this.targetZ = THREE.MathUtils.clamp(
        TABLE.LENGTH / 2 + 0.16 + Math.abs(nx) * 0.12 + ny * 0.14,
        TABLE.LENGTH / 2 - 0.12,
        TABLE.LENGTH / 2 + 0.45
      );
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (this.isVR) return;
      if (e.pointerType === 'touch') this._markTouch();
      if (e.button === 0 || e.pointerType === 'touch') {
        this.triggerSmashOrServe();
      }
    });

    // Mouse wheel adjusts spin tilt
    window.addEventListener('wheel', (e) => {
      if (this.isVR) return;
      this.spinTilt = THREE.MathUtils.clamp(this.spinTilt + Math.sign(e.deltaY) * 0.18, -1, 1);
    }, { passive: true });

    // Keyboard controls (Chromebook keyboard-only & hybrid)
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerSmashOrServe();
      } else if (e.code === 'KeyC') {
        this.toggleCamera();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _markTouch() {
    if (!this.isTouchDevice) {
      this.isTouchDevice = true;
      const tc = document.getElementById('touch-controls');
      if (tc) tc.classList.remove('hidden');
    }
  }

  async _initWebXR() {
    if (!navigator.xr) return;
    try {
      this.vrSupported = await navigator.xr.isSessionSupported('immersive-vr');
    } catch {
      this.vrSupported = false;
    }

    if (this.vrSupported) {
      const btnMenu = document.getElementById('btn-enter-vr');
      const btnHud = document.getElementById('btn-vr-hud');
      btnMenu?.classList.remove('hidden');
      btnHud?.classList.remove('hidden');
    }

    // Prepare both Quest Touch controllers
    for (let i = 0; i < 2; i++) {
      const ctrl = this.renderer.xr.getController(i);
      const entry = { controller: ctrl, handedness: i === 0 ? 'right' : 'left', gamepad: null };
      ctrl.addEventListener('connected', (event) => {
        entry.handedness = event.data?.handedness || entry.handedness;
        entry.gamepad = event.data?.gamepad || null;
      });
      ctrl.addEventListener('disconnected', () => {
        entry.gamepad = null;
      });
      this.playerRig.add(ctrl);
      this.vrControllers.push(entry);
    }

    this.renderer.xr.addEventListener('sessionstart', () => {
      this.isVR = true;
      // Stand right behind player's end of the table in real-world floor space
      this.playerRig.position.set(0, 0, TABLE.LENGTH / 2 + 0.65);
      this.onVRSessionChange?.(true);
    });

    this.renderer.xr.addEventListener('sessionend', () => {
      this.isVR = false;
      this.playerRig.position.set(0, 0, 0);
      this.onVRSessionChange?.(false);
    });
  }

  async enterVR() {
    if (!navigator.xr) return false;
    try {
      const session = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking']
      });
      await this.renderer.xr.setSession(session);
      return true;
    } catch (err) {
      console.warn('WebXR session failed:', err);
      return false;
    }
  }

  triggerSmashOrServe() {
    this.smashTimer = 0.24;
    this.onServeOrSmash?.();
  }

  setTopspinBoost(active) {
    this.topspinBoost = active;
  }

  toggleCamera() {
    this.cameraMode = (this.cameraMode + 1) % 2;
    this.onToggleCamera?.(this.cameraMode);
  }

  pulseHaptics(intensity = 0.6, durationMs = 45) {
    if (!this.isVR) return;
    const dom = this.vrControllers.find((c) => c.handedness === this.dominantHand) || this.vrControllers[0];
    const gp = dom?.gamepad;
    if (gp && gp.hapticActuators && gp.hapticActuators.length > 0) {
      try {
        gp.hapticActuators[0].pulse(Math.min(1, Math.max(0.15, intensity)), durationMs);
      } catch {
        // Ignore unsupported haptic actuator errors
      }
    }
  }

  getHeadPose() {
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    if (this.isVR) {
      const xrCam = this.renderer.xr.getCamera();
      xrCam.getWorldPosition(pos);
      xrCam.getWorldQuaternion(quat);
    } else {
      pos.copy(this.camera.position);
      quat.copy(this.camera.quaternion);
    }
    return { pos, quat };
  }

  update(dt) {
    this.prevPosition.copy(this.position);
    this.smashTimer = Math.max(0, this.smashTimer - dt);
    this.smashActive = this.smashTimer > 0;
    this.vrSwapCooldown = Math.max(0, this.vrSwapCooldown - dt);

    if (this.isVR) {
      this._updateVR(dt);
    } else {
      this._updateFlatScreen(dt);
    }

    if (dt > 0.0001) {
      const instantVel = this.position.clone().sub(this.prevPosition).divideScalar(dt);
      this.velocity.lerp(instantVel, 0.55);
    }
  }

  _updateFlatScreen(dt) {
    // Keyboard movement (WASD / Arrow keys)
    const moveSpeed = 2.15 * dt;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.targetX -= moveSpeed;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.targetX += moveSpeed;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.targetY += moveSpeed * 0.85;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.targetY -= moveSpeed * 0.85;
    if (this.keys.has('KeyQ')) this.spinTilt = THREE.MathUtils.clamp(this.spinTilt - dt * 2.5, -1, 1);
    if (this.keys.has('KeyE')) this.spinTilt = THREE.MathUtils.clamp(this.spinTilt + dt * 2.5, -1, 1);
    this.topspinBoost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.topspinBoost;

    this.targetX = THREE.MathUtils.clamp(this.targetX, -1.05, 1.05);
    this.targetY = THREE.MathUtils.clamp(this.targetY, TABLE.HEIGHT + 0.04, TABLE.HEIGHT + 0.78);

    const smooth = Math.min(1, dt * 24);
    this.position.x = THREE.MathUtils.lerp(this.position.x, this.targetX, smooth);
    this.position.y = THREE.MathUtils.lerp(this.position.y, this.targetY, smooth);

    // Forward swing lunge during smash
    const smashLunge = this.smashActive ? -0.14 * (this.smashTimer / 0.24) : 0;
    this.position.z = THREE.MathUtils.lerp(this.position.z, this.targetZ + smashLunge, smooth);

    // Natural ergonomic forehand / backhand wrist tilt
    const tiltZ = THREE.MathUtils.clamp(-this.position.x * 0.42, -0.58, 0.58);
    const pitchX = -0.18 - (this.smashActive ? 0.35 : 0) - (this.topspinBoost ? 0.2 : 0);
    const yawY = THREE.MathUtils.clamp(-this.position.x * 0.28 + this.spinTilt * 0.35, -0.55, 0.55);
    const euler = new THREE.Euler(pitchX, yawY, tiltZ, 'YXZ');
    this.quaternion.setFromEuler(euler);

    // Smooth camera positioning (Pro Behind vs Close Dynamic)
    const desiredCamPos = this.cameraMode === 0
      ? new THREE.Vector3(this.position.x * 0.22, TABLE.HEIGHT + 0.92, TABLE.LENGTH / 2 + 1.48)
      : new THREE.Vector3(this.position.x * 0.38, TABLE.HEIGHT + 0.66, TABLE.LENGTH / 2 + 0.92);

    this.camera.position.lerp(desiredCamPos, Math.min(1, dt * 7));
    this.camera.lookAt(this.position.x * 0.14, TABLE.HEIGHT + 0.08, -0.25);
  }

  _updateVR(dt) {
    const dom = this.vrControllers.find((c) => c.handedness === this.dominantHand) || this.vrControllers[0];
    const off = this.vrControllers.find((c) => c !== dom);

    if (dom) {
      dom.controller.getWorldPosition(this.position);
      dom.controller.getWorldQuaternion(this.quaternion);
      this.quaternion.multiply(this.vrGripOffsetQuat);

      const gp = dom.gamepad;
      if (gp) {
        // Trigger (button 0) or A/X (button 4) -> quick serve / toss
        const triggerPressed = Boolean(gp.buttons[0]?.pressed || gp.buttons[4]?.pressed);
        if (triggerPressed && !this.vrTriggerWasPressed) {
          this.onServeOrSmash?.();
        }
        this.vrTriggerWasPressed = triggerPressed;

        // B/Y button (button 5) -> switch dominant hand (Right / Left)
        if (gp.buttons[5]?.pressed && this.vrSwapCooldown <= 0) {
          this.dominantHand = this.dominantHand === 'right' ? 'left' : 'right';
          this.vrSwapCooldown = 0.6;
        }

        // Thumbstick adjusts standing distance & height relative to table
        if (gp.axes && gp.axes.length >= 4) {
          const stickX = gp.axes[2] || 0;
          const stickY = gp.axes[3] || 0;
          if (Math.abs(stickY) > 0.25) {
            this.playerRig.position.z = THREE.MathUtils.clamp(
              this.playerRig.position.z + stickY * dt * 0.85,
              TABLE.LENGTH / 2 + 0.2,
              TABLE.LENGTH / 2 + 1.45
            );
          }
          if (Math.abs(stickX) > 0.25) {
            this.playerRig.position.x = THREE.MathUtils.clamp(
              this.playerRig.position.x + stickX * dt * 0.85,
              -0.9,
              0.9
            );
          }
        }
      }
    }

    // Off-hand trigger also serves / tosses ball for two-handed VR realism!
    if (off?.gamepad?.buttons[0]?.pressed && !this.vrTriggerWasPressed) {
      this.onServeOrSmash?.();
      this.vrTriggerWasPressed = true;
    }
  }
}
