import * as THREE from 'three';
import { TABLE } from './models.js';

const GRAVITY = -9.81;
const AIR_DRAG = 0.14;
const MAGNUS_COEFF = 0.0024;
const TABLE_RESTITUTION = 0.87;
const NET_RESTITUTION = 0.25;

export class PingPongPhysics {
  constructor({ onTableBounce, onPaddleHit, onNetHit, onPointScored }) {
    this.onTableBounce = onTableBounce;
    this.onPaddleHit = onPaddleHit;
    this.onNetHit = onNetHit;
    this.onPointScored = onPointScored;

    this.ballPos = new THREE.Vector3(0, TABLE.HEIGHT + 0.35, TABLE.LENGTH / 2 - 0.15);
    this.ballVel = new THREE.Vector3();
    this.ballSpin = new THREE.Vector3(); // rad/s

    // Match state
    this.phase = 'IDLE'; // 'IDLE' | 'SERVE_WAIT' | 'SERVE_TOSS' | 'PLAYING' | 'POINT_PAUSE' | 'GAMEOVER'
    this.scores = { p1: 0, p2: 0 };
    this.server = 1; // 1 = local/host (+Z side), 2 = opponent/guest (-Z side)
    this.lastHitter = 0; // 1 or 2
    this.bouncesOnP1 = 0;
    this.bouncesOnP2 = 0;
    this.rally = 0;
    this.speedKmh = 0;
    this.hitCooldownP1 = 0;
    this.hitCooldownP2 = 0;
    this.pauseTimer = 0;
    this.isServeShot = false;
    this.winner = 0;
  }

  resetMatch(startingServer = 1) {
    this.scores = { p1: 0, p2: 0 };
    this.server = startingServer;
    this.winner = 0;
    this.prepareServe(startingServer);
  }

  prepareServe(server) {
    this.server = server;
    this.phase = 'SERVE_WAIT';
    this.lastHitter = 0;
    this.bouncesOnP1 = 0;
    this.bouncesOnP2 = 0;
    this.rally = 0;
    this.speedKmh = 0;
    this.isServeShot = true;
    this.ballVel.set(0, 0, 0);
    this.ballSpin.set(0, 0, 0);

    // Place ball ready on server's side
    const z = server === 1 ? TABLE.LENGTH / 2 + 0.08 : -(TABLE.LENGTH / 2 + 0.08);
    this.ballPos.set(server === 1 ? -0.14 : 0.14, TABLE.HEIGHT + 0.24, z);
  }

  tossServe(server, originPos = null) {
    if (this.phase !== 'SERVE_WAIT' || this.server !== server) return false;
    this.phase = 'SERVE_TOSS';
    if (originPos) {
      this.ballPos.copy(originPos);
    } else {
      const z = server === 1 ? TABLE.LENGTH / 2 + 0.06 : -(TABLE.LENGTH / 2 + 0.06);
      this.ballPos.set(0, TABLE.HEIGHT + 0.18, z);
    }
    this.ballVel.set(0, 2.35, 0);
    this.ballSpin.set(0, 0, 0);
    return true;
  }

  // Quick serve for Chromebook click/tap/Space or AI
  launchQuickServe(server, targetX = 0) {
    if (this.phase !== 'SERVE_WAIT' && this.phase !== 'SERVE_TOSS') return false;
    if (this.server !== server) return false;

    const dirZ = server === 1 ? -1 : 1;
    const startZ = server === 1 ? TABLE.LENGTH / 2 + 0.05 : -(TABLE.LENGTH / 2 + 0.05);
    this.ballPos.set(
      THREE.MathUtils.clamp(targetX * 0.4, -0.45, 0.45),
      TABLE.HEIGHT + 0.28,
      startZ
    );

    // Authentic table tennis serve: bounces once on server side, clears net, lands on receiver side
    const aimX = THREE.MathUtils.clamp(targetX * 0.65 + (Math.random() - 0.5) * 0.25, -0.55, 0.55);
    this.ballVel.set(
      (aimX - this.ballPos.x) * 1.15,
      -1.25,
      dirZ * 3.85
    );
    this.ballSpin.set(dirZ * 28, (Math.random() - 0.5) * 14, 0);

    this.phase = 'PLAYING';
    this.lastHitter = server;
    this.bouncesOnP1 = 0;
    this.bouncesOnP2 = 0;
    this.isServeShot = true;
    this.rally = 1;
    this.hitCooldownP1 = server === 1 ? 0.22 : 0;
    this.hitCooldownP2 = server === 2 ? 0.22 : 0;
    this.speedKmh = this.ballVel.length() * 3.6;

    this.onPaddleHit?.(server, this.ballPos.clone(), new THREE.Vector3(0, 0, dirZ), 0.55, false);
    return true;
  }

  step(dt, p1Paddle, p2Paddle, authoritative = true) {
    const clampedDt = Math.min(dt, 0.04);
    this.hitCooldownP1 = Math.max(0, this.hitCooldownP1 - clampedDt);
    this.hitCooldownP2 = Math.max(0, this.hitCooldownP2 - clampedDt);

    if (this.phase === 'POINT_PAUSE') {
      this.pauseTimer -= clampedDt;
      if (this.pauseTimer <= 0 && authoritative) {
        if (this.winner) {
          this.phase = 'GAMEOVER';
        } else {
          this.prepareServe(this.nextServer());
        }
      }
      return;
    }

    if (this.phase === 'IDLE' || this.phase === 'GAMEOVER') return;

    if (this.phase === 'SERVE_WAIT') {
      // Gentle hover animation on server side
      const t = performance.now() * 0.004;
      const z = this.server === 1 ? TABLE.LENGTH / 2 + 0.08 : -(TABLE.LENGTH / 2 + 0.08);
      this.ballPos.y = TABLE.HEIGHT + 0.24 + Math.sin(t) * 0.018;
      this.ballPos.z = z;
      return;
    }

    // Sub-stepped physics for zero tunneling
    const subSteps = 8;
    const subDt = clampedDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this._subStep(subDt, p1Paddle, p2Paddle, authoritative);
      if (this.phase !== 'PLAYING' && this.phase !== 'SERVE_TOSS') break;
    }

    this.speedKmh = this.ballVel.length() * 3.6;
  }

  _subStep(dt, p1Paddle, p2Paddle, authoritative) {
    // 1. Forces: gravity + air drag + Magnus spin force
    const speed = this.ballVel.length();
    const drag = this.ballVel.clone().multiplyScalar(-AIR_DRAG * speed);
    const magnus = new THREE.Vector3().crossVectors(this.ballSpin, this.ballVel).multiplyScalar(MAGNUS_COEFF);

    this.ballVel.x += (drag.x + magnus.x) * dt;
    this.ballVel.y += (GRAVITY + drag.y + magnus.y) * dt;
    this.ballVel.z += (drag.z + magnus.z) * dt;

    // Spin decay
    this.ballSpin.multiplyScalar(1 - 0.35 * dt);

    const prevPos = this.ballPos.clone();
    this.ballPos.addScaledVector(this.ballVel, dt);

    // 2. Paddle collisions
    if (p1Paddle && this.hitCooldownP1 <= 0) {
      if (this._checkPaddleHit(1, p1Paddle, prevPos)) {
        this.hitCooldownP1 = 0.16;
      }
    }
    if (p2Paddle && this.hitCooldownP2 <= 0) {
      if (this._checkPaddleHit(2, p2Paddle, prevPos)) {
        this.hitCooldownP2 = 0.16;
      }
    }

    // 3. Net collision (at z = 0)
    const netHalfW = TABLE.WIDTH / 2 + TABLE.NET_OVERHANG;
    const netTopY = TABLE.HEIGHT + TABLE.NET_HEIGHT + TABLE.BALL_RADIUS;
    if (
      Math.abs(this.ballPos.x) <= netHalfW &&
      this.ballPos.y >= TABLE.HEIGHT &&
      this.ballPos.y <= netTopY &&
      ((prevPos.z >= 0 && this.ballPos.z < TABLE.BALL_RADIUS) ||
        (prevPos.z <= 0 && this.ballPos.z > -TABLE.BALL_RADIUS))
    ) {
      // Clip top cord vs hit mesh
      if (this.ballPos.y > netTopY - 0.025) {
        // Clips top tape — deflects slightly upward and slows down!
        this.ballVel.z *= 0.62;
        this.ballVel.y = Math.max(this.ballVel.y, 1.35);
      } else {
        this.ballVel.z *= -NET_RESTITUTION;
        this.ballVel.y *= 0.55;
        this.ballPos.z = prevPos.z >= 0 ? TABLE.BALL_RADIUS + 0.002 : -(TABLE.BALL_RADIUS + 0.002);
      }
      this.onNetHit?.(Math.min(1.5, speed * 0.25));
    }

    // 4. Table top collision
    const tableY = TABLE.HEIGHT + TABLE.BALL_RADIUS;
    const onTableX = Math.abs(this.ballPos.x) <= TABLE.WIDTH / 2 + TABLE.BALL_RADIUS * 0.6;
    const onTableZ = Math.abs(this.ballPos.z) <= TABLE.LENGTH / 2 + TABLE.BALL_RADIUS * 0.6;

    if (onTableX && onTableZ && prevPos.y >= tableY - 0.02 && this.ballPos.y <= tableY && this.ballVel.y < 0) {
      this.ballPos.y = tableY;
      const impactSpeed = Math.abs(this.ballVel.y);
      this.ballVel.y = impactSpeed * TABLE_RESTITUTION;

      // Spin interacts with table friction
      this.ballVel.z += this.ballSpin.x * 0.0045;
      this.ballVel.x -= this.ballSpin.z * 0.0045;

      this.onTableBounce?.(Math.min(1, impactSpeed / 5.5), this.ballPos.clone());

      if (authoritative && this.phase === 'PLAYING') {
        const landedOnP1 = this.ballPos.z > 0;
        if (landedOnP1) {
          this.bouncesOnP1++;
          // Check double bounce on P1 side or P1 hitting own side (non-serve)
          if (this.lastHitter === 1 && !this.isServeShot) {
            this._awardPoint(2, '¡Falta en tu campo!');
          } else if (this.bouncesOnP1 >= 2) {
            this._awardPoint(2, '¡Doble bote!');
          }
        } else {
          this.bouncesOnP2++;
          if (this.lastHitter === 2 && !this.isServeShot) {
            this._awardPoint(1, '¡Falta del rival!');
          } else if (this.bouncesOnP2 >= 2) {
            this._awardPoint(1, '¡Punto!');
          }
        }
      }
    }

    // 5. Floor / Out of bounds detection
    if (this.ballPos.y <= TABLE.BALL_RADIUS) {
      this.ballPos.y = TABLE.BALL_RADIUS;
      this.ballVel.y = Math.abs(this.ballVel.y) * 0.6;
      if (authoritative) {
        if (this.phase === 'SERVE_TOSS') {
          this.prepareServe(this.server);
        } else if (this.phase === 'PLAYING') {
          this._resolveOutPoint();
        }
      }
    } else if (
      authoritative &&
      this.phase === 'PLAYING' &&
      (Math.abs(this.ballPos.z) > 3.9 || Math.abs(this.ballPos.x) > 3.2 || this.ballPos.y > 4.2)
    ) {
      this._resolveOutPoint();
    }
  }

  _checkPaddleHit(playerNum, paddle, prevPos) {
    // Paddle center is slightly above handle origin (+0.085 local Y)
    const bladeCenter = new THREE.Vector3(0, 0.085, 0)
      .applyQuaternion(paddle.quaternion)
      .add(paddle.position);

    const toBall = this.ballPos.clone().sub(bladeCenter);
    const localPos = toBall.clone().applyQuaternion(paddle.quaternion.clone().invert());

    // Generous sweet-spot radius (10.5cm on flat screen, 9.8cm in VR)
    const hitRadius = paddle.isVR ? 0.105 : 0.118;
    const hitDepth = 0.055;

    const radialDist = Math.hypot(localPos.x, localPos.y);
    if (radialDist > hitRadius || Math.abs(localPos.z) > hitDepth) {
      return false;
    }

    // Determine shot direction toward opponent's side
    const targetDirZ = playerNum === 1 ? -1 : 1;
    const paddleVel = paddle.velocity || new THREE.Vector3();
    const swingSpeed = paddleVel.length();
    const isSmash = Boolean(paddle.smashActive) || swingSpeed > 4.2;

    if (this.phase === 'SERVE_TOSS' && this.server === playerNum) {
      this.phase = 'PLAYING';
      this.isServeShot = true;
    } else {
      this.isServeShot = false;
    }

    // Compute realistic yet super playable return velocity
    let outVel = new THREE.Vector3();

    if (paddle.isVR) {
      // True 6DoF VR physics: reflect relative velocity off paddle face + gentle court assist
      const normal = new THREE.Vector3(0, 0, targetDirZ).applyQuaternion(paddle.quaternion).normalize();
      if (normal.z * targetDirZ < 0) normal.negate();

      const relVel = this.ballVel.clone().sub(paddleVel);
      const vn = relVel.dot(normal);
      const reflected = relVel.clone().addScaledVector(normal, -1.85 * Math.min(vn, -1.2));
      outVel.copy(reflected).add(paddleVel);

      // Gentle VR net-clearance assist so rallies feel crisp & rewarding
      const minZSpeed = isSmash ? 6.2 : 3.6;
      if (Math.abs(outVel.z) < minZSpeed) outVel.z = targetDirZ * minZSpeed;
      outVel.z = THREE.MathUtils.clamp(outVel.z, -10.5, 10.5);
      outVel.y = THREE.MathUtils.clamp(outVel.y + 0.65, 1.3, 4.4);
      outVel.x = THREE.MathUtils.clamp(outVel.x, -3.2, 3.2);
    } else {
      // Chromebook Mouse / Touch / Keyboard: responsive, skill-based directional aiming
      const aimX = THREE.MathUtils.clamp(
        paddleVel.x * 0.55 + (paddle.position.x * -0.55) + (paddle.spinTilt || 0) * 1.4,
        -2.4,
        2.4
      );
      const baseForward = isSmash ? 7.4 : THREE.MathUtils.clamp(4.4 + swingSpeed * 0.55, 4.2, 6.8);
      // Higher smash = lower flatter arc with heavy topspin so it dips onto opponent's table!
      const arcY = isSmash ? 1.55 : THREE.MathUtils.clamp(2.35 - (baseForward - 4.2) * 0.22, 1.65, 2.75);

      outVel.set(aimX, arcY, targetDirZ * baseForward);
    }

    this.ballVel.copy(outVel);

    // Apply topspin / sidespin based on paddle upward/lateral sweep
    const topspin = (isSmash ? 68 : 26) + Math.max(0, paddleVel.y * 14) + (paddle.topspinBoost ? 35 : 0);
    this.ballSpin.set(targetDirZ * topspin, -paddleVel.x * 12, 0);

    // Push ball cleanly outside paddle plane
    this.ballPos.z += targetDirZ * 0.04;

    this.lastHitter = playerNum;
    this.bouncesOnP1 = 0;
    this.bouncesOnP2 = 0;
    this.rally++;

    this.onPaddleHit?.(
      playerNum,
      this.ballPos.clone(),
      new THREE.Vector3(0, 0, targetDirZ),
      Math.min(1, outVel.length() / 8.5),
      isSmash
    );
    return true;
  }

  _resolveOutPoint() {
    // If last hitter was P1: did it bounce on P2's side? If yes -> P1 scores; else -> P2 scores!
    if (this.lastHitter === 1) {
      if (this.bouncesOnP2 >= 1) {
        this._awardPoint(1, '¡Punto para ti!');
      } else {
        this._awardPoint(2, '¡Fuera!');
      }
    } else if (this.lastHitter === 2) {
      if (this.bouncesOnP1 >= 1) {
        this._awardPoint(2, '¡Punto del rival!');
      } else {
        this._awardPoint(1, '¡Rival fuera!');
      }
    } else {
      this.prepareServe(this.server);
    }
  }

  _awardPoint(scorer, reason) {
    if (this.phase === 'POINT_PAUSE' || this.phase === 'GAMEOVER') return;
    if (scorer === 1) this.scores.p1++;
    else this.scores.p2++;

    // Check ITTF win condition (11 points, win by 2)
    const { p1, p2 } = this.scores;
    if ((p1 >= 11 || p2 >= 11) && Math.abs(p1 - p2) >= 2) {
      this.winner = p1 > p2 ? 1 : 2;
    }

    this.phase = 'POINT_PAUSE';
    this.pauseTimer = 1.45;
    this.onPointScored?.(scorer, reason, { ...this.scores }, this.winner);
  }

  nextServer() {
    const total = this.scores.p1 + this.scores.p2;
    if (this.scores.p1 >= 10 && this.scores.p2 >= 10) {
      // Deuce: alternate every 1 point
      return total % 2 === 0 ? 1 : 2;
    }
    // Standard: alternate every 2 points
    return Math.floor(total / 2) % 2 === 0 ? 1 : 2;
  }

  applyNetworkState(state) {
    this.ballPos.set(state.bx, state.by, state.bz);
    this.ballVel.set(state.vx, state.vy, state.vz);
    this.ballSpin.set(state.sx, state.sy, state.sz);
    this.phase = state.phase;
    this.scores.p1 = state.p1;
    this.scores.p2 = state.p2;
    this.server = state.server;
    this.rally = state.rally;
    this.speedKmh = this.ballVel.length() * 3.6;
  }
}
