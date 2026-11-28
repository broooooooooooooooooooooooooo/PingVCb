import * as THREE from 'three';
import { TABLE } from './models.js';

const DIFFICULTIES = {
  easy: { speed: 2.8, reactZ: 0.25, error: 0.14, smashChance: 0.08 },
  pro: { speed: 4.9, reactZ: 0.85, error: 0.06, smashChance: 0.26 },
  legend: { speed: 7.4, reactZ: 1.35, error: 0.02, smashChance: 0.45 }
};

export class TableTennisAI {
  constructor() {
    this.difficulty = 'pro';
    this.position = new THREE.Vector3(0, TABLE.HEIGHT + 0.24, -(TABLE.LENGTH / 2 + 0.22));
    this.prevPosition = this.position.clone();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.smashActive = false;
    this.serveTimer = 0;
    this.errorOffset = 0;
  }

  setDifficulty(diff) {
    if (DIFFICULTIES[diff]) this.difficulty = diff;
  }

  update(dt, physics) {
    const cfg = DIFFICULTIES[this.difficulty];
    this.prevPosition.copy(this.position);
    this.smashActive = false;

    // Handle AI serving
    if (physics.phase === 'SERVE_WAIT' && physics.server === 2) {
      this.serveTimer += dt;
      if (this.serveTimer >= 0.95) {
        this.serveTimer = 0;
        const aimX = (Math.random() - 0.5) * 0.9;
        physics.launchQuickServe(2, aimX);
      }
    } else {
      this.serveTimer = 0;
    }

    const ball = physics.ballPos;
    const vel = physics.ballVel;

    let targetX = 0;
    let targetY = TABLE.HEIGHT + 0.22;
    let targetZ = -(TABLE.LENGTH / 2 + 0.24);

    // Track incoming ball heading toward AI (-Z)
    if (physics.phase === 'PLAYING' && vel.z < -0.2 && ball.z < cfg.reactZ) {
      // Predict approximate X when ball reaches AI baseline
      const distZ = Math.abs(targetZ - ball.z);
      const timeToReach = Math.min(0.65, distZ / Math.max(1.5, Math.abs(vel.z)));
      const predX = ball.x + vel.x * timeToReach * 0.82 + this.errorOffset;
      targetX = THREE.MathUtils.clamp(predX, -TABLE.WIDTH * 0.62, TABLE.WIDTH * 0.62);
      targetY = THREE.MathUtils.clamp(ball.y - 0.04, TABLE.HEIGHT + 0.08, TABLE.HEIGHT + 0.62);

      // Step in to strike when ball is close
      if (ball.z < -TABLE.LENGTH * 0.28) {
        targetZ = THREE.MathUtils.clamp(ball.z - 0.05, -(TABLE.LENGTH / 2 + 0.45), -(TABLE.LENGTH / 2 - 0.1));
        if (Math.random() < cfg.smashChance * dt * 6 && ball.y > TABLE.HEIGHT + 0.28) {
          this.smashActive = true;
        }
      }
    } else {
      // Slowly return to center ready stance & refresh slight human error
      if (Math.random() < dt * 1.5) {
        this.errorOffset = (Math.random() - 0.5) * 2 * cfg.error;
      }
    }

    const lerpRate = Math.min(1, cfg.speed * dt);
    this.position.x = THREE.MathUtils.lerp(this.position.x, targetX, lerpRate);
    this.position.y = THREE.MathUtils.lerp(this.position.y, targetY, lerpRate * 1.1);
    this.position.z = THREE.MathUtils.lerp(this.position.z, targetZ, lerpRate);

    if (dt > 0.0001) {
      this.velocity.subVectors(this.position, this.prevPosition).divideScalar(dt);
    }

    // Natural wrist orientation facing +Z (toward player 1)
    const tiltZ = THREE.MathUtils.clamp(-this.position.x * 0.45, -0.5, 0.5);
    const euler = new THREE.Euler(0.18, Math.PI, tiltZ);
    this.quaternion.setFromEuler(euler);
  }
}
