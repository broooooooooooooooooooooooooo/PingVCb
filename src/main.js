import './styles.css';
import * as THREE from 'three';
import {
  TABLE,
  createTableModel,
  createPaddleModel,
  createBallModel,
  createOpponentAvatar,
  createArenaModel,
  createImpactRing
} from './game/models.js';
import { PingPongPhysics } from './game/physics.js';
import { TableTennisAI } from './game/ai.js';
import { InputController } from './game/controls.js';
import { CrossPlayNetwork } from './game/network.js';
import { SoundEngine } from './game/audio.js';

// --- Platform Detection ---
function detectPlatform() {
  const ua = navigator.userAgent || '';
  const params = new URLSearchParams(window.location.search);
  const isQuest = /OculusBrowser|Quest/i.test(ua) || params.get('platform') === 'quest';
  const isIWA = window.location.protocol === 'isolated-app:';
  const isChromeOS = /CrOS/i.test(ua);

  if (isQuest) {
    return { code: 'VR', label: '🥽 Meta Quest VR (3 / 3S / 2 / Pro)' };
  }
  if (isIWA) {
    return { code: 'CB', label: '💻 ChromeOS / Chrome IWA (.swbn)' };
  }
  if (isChromeOS) {
    return { code: 'CB', label: '💻 Chromebook (ChromeOS · Ratón / Táctil)' };
  }
  return { code: 'WEB', label: '🌐 Chrome / Web (Ratón · Teclado · Táctil)' };
}

const localPlatform = detectPlatform();
const detectedEl = document.getElementById('detected-platform');
if (detectedEl) detectedEl.textContent = localPlatform.label;

// --- Scene & Renderer Setup ---
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.xr.enabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060b18);
scene.fog = new THREE.FogExp2(0x060b18, 0.048);

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.05, 60);
camera.position.set(0, TABLE.HEIGHT + 0.92, TABLE.LENGTH / 2 + 1.48);

// Player rig (moves in VR to stand behind table)
const playerRig = new THREE.Group();
playerRig.add(camera);
scene.add(playerRig);

// --- Championship Lighting ---
const hemiLight = new THREE.HemisphereLight(0xd9eeff, 0x101830, 0.95);
scene.add(hemiLight);

const mainSpot = new THREE.DirectionalLight(0xffffff, 1.85);
mainSpot.position.set(1.2, 5.2, 2.2);
mainSpot.castShadow = true;
mainSpot.shadow.mapSize.set(2048, 2048);
mainSpot.shadow.camera.near = 0.5;
mainSpot.shadow.camera.far = 14;
const d = 3.2;
mainSpot.shadow.camera.left = -d;
mainSpot.shadow.camera.right = d;
mainSpot.shadow.camera.top = d;
mainSpot.shadow.camera.bottom = -d;
mainSpot.shadow.bias = -0.0005;
scene.add(mainSpot);

const cyanRim = new THREE.PointLight(0x22e6ff, 2.4, 9);
cyanRim.position.set(-2.6, 2.2, -2.2);
scene.add(cyanRim);

const crimsonRim = new THREE.PointLight(0xff2e55, 2.2, 9);
crimsonRim.position.set(2.6, 2.2, 2.2);
scene.add(crimsonRim);

// --- Crafted 3D Models ---
const arena = createArenaModel();
scene.add(arena.group);

const tableObj = createTableModel();
scene.add(tableObj.group);

const p1PaddleMesh = createPaddleModel({ accentColor: 0x22e6ff });
scene.add(p1PaddleMesh);

const p2PaddleMesh = createPaddleModel({ accentColor: 0xff2e55 });
scene.add(p2PaddleMesh);

const ballObj = createBallModel();
scene.add(ballObj.group);
scene.add(ballObj.shadow);
scene.add(ballObj.trailGroup);

const opponentAvatar = createOpponentAvatar('AI');
scene.add(opponentAvatar.root);

const impactRing = createImpactRing();
scene.add(impactRing.mesh);

// --- Audio & Game State ---
const sound = new SoundEngine();
const ai = new TableTennisAI();

let gameMode = 'MENU'; // 'MENU' | 'AI' | 'MP_HOST' | 'MP_GUEST'
let calloutTimer = 0;
let lastJumbotronUpdate = 0;
let lastHostBroadcast = 0;
let remoteOpponentName = 'IA PRO';
let remoteOpponentPlatform = 'AI';

// Remote paddle & head interpolation targets (always mirrored into local -Z space)
const remotePaddle = {
  position: new THREE.Vector3(0, TABLE.HEIGHT + 0.24, -(TABLE.LENGTH / 2 + 0.24)),
  targetPos: new THREE.Vector3(0, TABLE.HEIGHT + 0.24, -(TABLE.LENGTH / 2 + 0.24)),
  quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, Math.PI, 0)),
  targetQuat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, Math.PI, 0)),
  velocity: new THREE.Vector3(),
  headTarget: new THREE.Vector3(0, 1.56, -(TABLE.LENGTH / 2 + 0.55)),
  isVR: false
};

// --- DOM References ---
const hudEl = document.getElementById('hud');
const menuOverlay = document.getElementById('menu-overlay');
const mpModal = document.getElementById('mp-modal');
const mpHostView = document.getElementById('mp-host-view');
const mpJoinView = document.getElementById('mp-join-view');
const gameoverModal = document.getElementById('gameover-modal');
const calloutEl = document.getElementById('callout');
const calloutTitle = document.getElementById('callout-title');
const calloutSub = document.getElementById('callout-sub');

const p1ScoreEl = document.getElementById('p1-score');
const p2ScoreEl = document.getElementById('p2-score');
const p1NameEl = document.getElementById('p1-name');
const p2NameEl = document.getElementById('p2-name');
const p1PlatEl = document.getElementById('p1-platform');
const p2PlatEl = document.getElementById('p2-platform');
const p1ServeEl = document.getElementById('p1-serve');
const p2ServeEl = document.getElementById('p2-serve');
const statSpeedEl = document.getElementById('stat-speed');
const statRallyEl = document.getElementById('stat-rally');
const statPingChip = document.getElementById('stat-ping-chip');
const statPingEl = document.getElementById('stat-ping');

function showCallout(title, sub = '', duration = 1.6) {
  calloutTitle.textContent = title;
  calloutSub.textContent = sub;
  calloutSub.classList.toggle('hidden', !sub);
  calloutEl.classList.remove('hidden');
  calloutTimer = duration;
}

function updateHUD() {
  const localP = input.isVR ? 'VR' : localPlatform.code;
  p1PlatEl.textContent = localP;
  p2PlatEl.textContent = remoteOpponentPlatform;
  p1NameEl.textContent = 'TÚ';
  p2NameEl.textContent = remoteOpponentName;

  const myScore = gameMode === 'MP_GUEST' ? physics.scores.p2 : physics.scores.p1;
  const oppScore = gameMode === 'MP_GUEST' ? physics.scores.p1 : physics.scores.p2;
  const myTurnServe = gameMode === 'MP_GUEST' ? physics.server === 2 : physics.server === 1;

  p1ScoreEl.textContent = String(myScore);
  p2ScoreEl.textContent = String(oppScore);
  p1ServeEl.classList.toggle('active', myTurnServe);
  p2ServeEl.classList.toggle('active', !myTurnServe);

  statSpeedEl.textContent = String(Math.round(physics.speedKmh));
  statRallyEl.textContent = String(physics.rally);
}

function syncJumbotron(banner = 'PINGVCb CROSS-PLAY ARENA') {
  const localP = input.isVR ? 'VR' : localPlatform.code;
  const myScore = gameMode === 'MP_GUEST' ? physics.scores.p2 : physics.scores.p1;
  const oppScore = gameMode === 'MP_GUEST' ? physics.scores.p1 : physics.scores.p2;
  const myServe = gameMode === 'MP_GUEST' ? (physics.server === 2 ? 1 : 2) : physics.server;

  arena.jumbotron.update({
    p1Name: 'TÚ',
    p2Name: remoteOpponentName,
    p1Score: myScore,
    p2Score: oppScore,
    p1Platform: localP,
    p2Platform: remoteOpponentPlatform,
    server: myServe,
    speedKmh: physics.speedKmh,
    rally: physics.rally,
    banner
  });
}

function showGameOver(didWin, myScore, oppScore) {
  document.getElementById('gameover-icon').textContent = didWin ? '🏆' : '🏓';
  document.getElementById('gameover-title').textContent = didWin ? '¡VICTORIA!' : 'PARTIDO FINALIZADO';
  document.getElementById('gameover-score').textContent = `${myScore} - ${oppScore}`;
  gameoverModal.classList.remove('hidden');
  document.body.classList.add('menu-open');
  if (didWin) sound.playVictory();
}

// --- Physics Engine ---
const physics = new PingPongPhysics({
  onTableBounce: (intensity) => {
    sound.playTableBounce(intensity);
  },
  onPaddleHit: (playerNum, pos, normal, intensity, isSmash) => {
    sound.playPaddleHit(intensity, isSmash);
    impactRing.trigger(pos, normal, isSmash);
    if (playerNum === 1) {
      input.pulseHaptics(isSmash ? 1.0 : intensity, isSmash ? 75 : 40);
      if (isSmash) showCallout('⚡ ¡SMASH!', `${Math.round(physics.speedKmh)} km/h`, 0.9);
    }
  },
  onNetHit: (strength) => {
    sound.playNetHit();
    tableObj.triggerNetShake(strength);
  },
  onPointScored: (scorer, reason, scores, winner) => {
    const localWonPoint = gameMode === 'MP_GUEST' ? scorer === 2 : scorer === 1;
    sound.playPoint(localWonPoint);
    showCallout(localWonPoint ? '✨ ¡PUNTO!' : reason, `${scores.p1} - ${scores.p2}`, 1.4);
    updateHUD();
    syncJumbotron(localWonPoint ? '¡PUNTO!' : reason);

    if (winner) {
      const didWin = gameMode === 'MP_GUEST' ? winner === 2 : winner === 1;
      const myScore = gameMode === 'MP_GUEST' ? scores.p2 : scores.p1;
      const oppScore = gameMode === 'MP_GUEST' ? scores.p1 : scores.p2;
      setTimeout(() => showGameOver(didWin, myScore, oppScore), 1200);
    }
  }
});

// --- Input Controller (Chromebook Mouse/Keyboard/Touch + Meta Quest WebXR) ---
const input = new InputController({
  renderer,
  camera,
  playerRig,
  onServeOrSmash: () => {
    sound.unlock();
    if (gameMode === 'MENU') return;

    if (gameMode === 'MP_GUEST') {
      if (physics.phase === 'SERVE_WAIT' && physics.server === 2) {
        network.sendGuestServe(-input.position.x);
      }
      return;
    }

    // Host or AI mode: local player is P1
    if (physics.phase === 'SERVE_WAIT' && physics.server === 1) {
      if (input.isVR) {
        // In VR: toss ball slightly in front of player to hit OR instant serve
        physics.launchQuickServe(1, input.position.x);
      } else {
        physics.launchQuickServe(1, input.position.x);
      }
      ballObj.clearTrail();
    }
  },
  onToggleCamera: (mode) => {
    showCallout(mode === 0 ? '🎥 CÁMARA PRO' : '🎥 CÁMARA DINÁMICA', '', 0.9);
  },
  onVRSessionChange: (inVR) => {
    if (inVR) {
      // Automatically start vs AI if player jumped straight into VR from menu
      if (gameMode === 'MENU') {
        startAIMatch();
      }
      menuOverlay.classList.add('hidden');
      showCallout('🥽 MODO VR ACTIVO', 'Gatillo para sacar · Botón B cambia mano', 2.4);
    }
    updateHUD();
    syncJumbotron();
  }
});

// --- Cross-Play Network ---
const network = new CrossPlayNetwork({
  onStatus: (msg, code) => {
    if (code) document.getElementById('room-code-display').textContent = code;
    document.getElementById('mp-host-status').textContent = msg;
    document.getElementById('mp-join-status').textContent = msg;
  },
  onConnected: ({ role, remotePlatform, roomCode }) => {
    mpModal.classList.add('hidden');
    menuOverlay.classList.add('hidden');
    gameoverModal.classList.add('hidden');
    hudEl.classList.remove('hidden');
    statPingChip.classList.remove('hidden');
    document.body.classList.remove('menu-open');

    remoteOpponentPlatform = remotePlatform;
    remoteOpponentName = remotePlatform === 'VR' ? 'QUEST VR' : 'CHROMEBOOK';
    opponentAvatar.setPlatformBadge(remotePlatform);
    remotePaddle.isVR = remotePlatform === 'VR';

    gameMode = role === 'host' ? 'MP_HOST' : 'MP_GUEST';
    physics.resetMatch(1);
    ballObj.clearTrail();
    updateHUD();
    syncJumbotron(`CROSS-PLAY · SALA ${roomCode}`);
    showCallout(
      '🌐 ¡CONECTADO!',
      role === 'host' ? 'Tu saque · Clic / Espacio / Gatillo' : 'Saque del rival · ¡Prepárate!',
      2.2
    );
  },
  onDisconnected: () => {
    if (gameMode === 'MP_HOST' || gameMode === 'MP_GUEST') {
      showCallout('⚠️ RIVAL DESCONECTADO', 'Volviendo al menú...', 2.2);
      statPingChip.classList.add('hidden');
      setTimeout(() => openMenu(), 1800);
    }
  },
  onRemotePose: (msg) => {
    // Mirror remote player's (+Z) coordinates onto our opponent (-Z) side!
    remotePaddle.targetPos.set(-msg.px, msg.py, -msg.pz);
    remotePaddle.velocity.set(-msg.vx, msg.vy, -msg.vz);

    const q = new THREE.Quaternion(msg.qx, msg.qy, msg.qz, msg.qw);
    const flipY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    remotePaddle.targetQuat.copy(flipY).multiply(q);

    remotePaddle.headTarget.set(-msg.hx, Math.max(1.25, msg.hy), -msg.hz);
  },
  onHostState: (msg) => {
    if (gameMode !== 'MP_GUEST') return;
    const prevP1 = physics.scores.p1;
    const prevP2 = physics.scores.p2;
    const prevPhase = physics.phase;

    physics.applyNetworkState(msg);

    if (msg.p1 !== prevP1 || msg.p2 !== prevP2) {
      const guestScored = msg.p2 > prevP2;
      sound.playPoint(guestScored);
      showCallout(guestScored ? '✨ ¡PUNTO!' : 'PUNTO DEL RIVAL', `${msg.p2} - ${msg.p1}`, 1.3);
      updateHUD();
      syncJumbotron();
    }
    if (msg.winner && prevPhase !== 'GAMEOVER') {
      showGameOver(msg.winner === 2, msg.p2, msg.p1);
    }
  },
  onGuestServe: (msg) => {
    if (gameMode === 'MP_HOST' && physics.phase === 'SERVE_WAIT' && physics.server === 2) {
      physics.launchQuickServe(2, msg.targetX || 0);
    }
  },
  onRematch: () => {
    gameoverModal.classList.add('hidden');
    document.body.classList.remove('menu-open');
    physics.resetMatch(1);
    ballObj.clearTrail();
    updateHUD();
    syncJumbotron('¡REVANCHA!');
    showCallout('🔄 ¡REVANCHA!', '', 1.4);
  },
  onPing: (ms) => {
    statPingEl.textContent = String(ms);
  }
});

// --- UI Actions & Wiring ---
function openMenu() {
  gameMode = 'MENU';
  network.disconnect();
  hudEl.classList.add('hidden');
  gameoverModal.classList.add('hidden');
  mpModal.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  statPingChip.classList.add('hidden');
  document.body.classList.add('menu-open');
}

function startAIMatch() {
  sound.unlock();
  network.disconnect();
  gameMode = 'AI';
  remoteOpponentPlatform = 'AI';
  remoteOpponentName = `IA ${ai.difficulty.toUpperCase()}`;
  opponentAvatar.setPlatformBadge('AI');
  menuOverlay.classList.add('hidden');
  gameoverModal.classList.add('hidden');
  hudEl.classList.remove('hidden');
  statPingChip.classList.add('hidden');
  document.body.classList.remove('menu-open');

  physics.resetMatch(1);
  ballObj.clearTrail();
  updateHUD();
  syncJumbotron('PINGVCb · SOLO VS IA');
  showCallout('🏓 ¡TU SAQUE!', 'Clic, toca o pulsa ESPACIO para sacar', 2.0);
}

document.getElementById('btn-play-ai').addEventListener('click', startAIMatch);

document.getElementById('btn-host-mp').addEventListener('click', () => {
  sound.unlock();
  menuOverlay.classList.add('hidden');
  mpModal.classList.remove('hidden');
  mpHostView.classList.remove('hidden');
  mpJoinView.classList.add('hidden');
  document.getElementById('mp-title').textContent = '🌐 Crear Sala Cross-Play';
  network.hostRoom(input.isVR ? 'VR' : localPlatform.code);
});

document.getElementById('btn-join-mp').addEventListener('click', () => {
  sound.unlock();
  menuOverlay.classList.add('hidden');
  mpModal.classList.remove('hidden');
  mpHostView.classList.add('hidden');
  mpJoinView.classList.remove('hidden');
  document.getElementById('mp-title').textContent = '🔗 Unirse a Sala Cross-Play';
  document.getElementById('room-code-input').value = '';
  document.getElementById('mp-join-status').textContent = 'Introduce el código de 4 letras/números';
});

document.getElementById('btn-mp-close').addEventListener('click', openMenu);
document.getElementById('btn-cancel-host').addEventListener('click', openMenu);

document.getElementById('btn-copy-code').addEventListener('click', () => {
  const code = document.getElementById('room-code-display').textContent;
  navigator.clipboard?.writeText(code).catch(() => {});
  document.getElementById('mp-host-status').textContent = `¡Código ${code} copiado! Esperando rival...`;
});

document.getElementById('btn-connect-room').addEventListener('click', () => {
  const code = document.getElementById('room-code-input').value.trim().toUpperCase();
  if (code.length < 4) {
    document.getElementById('mp-join-status').textContent = 'Introduce los 4 caracteres del código';
    return;
  }
  network.joinRoom(code, input.isVR ? 'VR' : localPlatform.code);
});

// Build VR / Touch-friendly Keypad
const keypadEl = document.getElementById('vr-keypad');
const codeInput = document.getElementById('room-code-input');
const keypadKeys = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.split('');
keypadKeys.push('⌫');
keypadKeys.forEach((k) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = k;
  btn.addEventListener('click', () => {
    if (k === '⌫') {
      codeInput.value = codeInput.value.slice(0, -1);
    } else if (codeInput.value.length < 4) {
      codeInput.value += k;
    }
  });
  keypadEl.appendChild(btn);
});

// Difficulty selector
document.querySelectorAll('#ai-diff-group button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#ai-diff-group button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    ai.setDifficulty(btn.dataset.diff);
  });
});

// VR buttons
document.getElementById('btn-enter-vr').addEventListener('click', () => input.enterVR());
document.getElementById('btn-vr-hud').addEventListener('click', () => input.enterVR());

// HUD buttons
document.getElementById('btn-camera').addEventListener('click', () => input.toggleCamera());
document.getElementById('btn-sound').addEventListener('click', (e) => {
  const on = sound.toggle();
  e.currentTarget.textContent = on ? '🔊' : '🔇';
});
document.getElementById('btn-menu').addEventListener('click', openMenu);

// Touch quick-action buttons
document.getElementById('btn-serve-action').addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  input.triggerSmashOrServe();
});
const spinBtn = document.getElementById('btn-spin-action');
spinBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  input.setTopspinBoost(true);
  spinBtn.classList.add('primary');
});
spinBtn.addEventListener('pointerup', () => {
  input.setTopspinBoost(false);
  spinBtn.classList.remove('primary');
});

// Game Over actions
document.getElementById('btn-rematch').addEventListener('click', () => {
  if (gameMode === 'AI') {
    startAIMatch();
  } else if (gameMode === 'MP_HOST' || gameMode === 'MP_GUEST') {
    network.sendRematch();
    gameoverModal.classList.add('hidden');
    document.body.classList.remove('menu-open');
    physics.resetMatch(1);
    ballObj.clearTrail();
    updateHUD();
  }
});
document.getElementById('btn-back-menu').addEventListener('click', openMenu);

// Resize handling
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

document.body.classList.add('menu-open');

// --- Main Animation Loop (Supports both 60/120Hz Flat Screen & Meta Quest WebXR!) ---
const clock = new THREE.Clock();

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const now = performance.now();

  // 1. Update local controls & paddle
  input.update(dt);
  p1PaddleMesh.position.copy(input.position);
  p1PaddleMesh.quaternion.copy(input.quaternion);

  // 2. Update opponent (AI or Network Cross-Play)
  if (gameMode === 'AI') {
    ai.update(dt, physics);
    p2PaddleMesh.position.copy(ai.position);
    p2PaddleMesh.quaternion.copy(ai.quaternion);
    opponentAvatar.headGroup.position.x = THREE.MathUtils.lerp(
      opponentAvatar.headGroup.position.x,
      ai.position.x * 0.55,
      dt * 4
    );
    opponentAvatar.headGroup.lookAt(physics.ballPos.x, physics.ballPos.y, physics.ballPos.z);

    physics.step(dt, input, ai, true);
  } else if (gameMode === 'MP_HOST') {
    remotePaddle.position.lerp(remotePaddle.targetPos, Math.min(1, dt * 22));
    remotePaddle.quaternion.slerp(remotePaddle.targetQuat, Math.min(1, dt * 22));
    p2PaddleMesh.position.copy(remotePaddle.position);
    p2PaddleMesh.quaternion.copy(remotePaddle.quaternion);
    opponentAvatar.headGroup.position.lerp(remotePaddle.headTarget, Math.min(1, dt * 10));
    opponentAvatar.headGroup.lookAt(physics.ballPos.x, physics.ballPos.y, physics.ballPos.z);

    physics.step(dt, input, remotePaddle, true);

    const head = input.getHeadPose();
    network.sendPose(input.position, input.quaternion, input.velocity, head.pos);

    if (now - lastHostBroadcast >= 16) {
      lastHostBroadcast = now;
      network.sendHostState(physics);
    }
  } else if (gameMode === 'MP_GUEST') {
    remotePaddle.position.lerp(remotePaddle.targetPos, Math.min(1, dt * 22));
    remotePaddle.quaternion.slerp(remotePaddle.targetQuat, Math.min(1, dt * 22));
    p2PaddleMesh.position.copy(remotePaddle.position);
    p2PaddleMesh.quaternion.copy(remotePaddle.quaternion);
    opponentAvatar.headGroup.position.lerp(remotePaddle.headTarget, Math.min(1, dt * 10));
    opponentAvatar.headGroup.lookAt(-physics.ballPos.x, physics.ballPos.y, -physics.ballPos.z);

    // Smoothly extrapolate ball between host packets
    physics.step(dt, null, null, false);

    const head = input.getHeadPose();
    network.sendPose(input.position, input.quaternion, input.velocity, head.pos);
  } else {
    // Menu attract camera orbit showcasing the crafted 3D arena & table!
    const t = now * 0.00035;
    camera.position.set(Math.sin(t) * 2.5, TABLE.HEIGHT + 1.15, Math.cos(t) * 2.7);
    camera.lookAt(0, TABLE.HEIGHT + 0.1, 0);
    p2PaddleMesh.position.set(Math.sin(t * 2) * 0.35, TABLE.HEIGHT + 0.28, -(TABLE.LENGTH / 2 + 0.22));
    p2PaddleMesh.rotation.set(0.18, Math.PI, 0);
  }

  // 3. Render Ball (Mirrored for Guest so Guest always plays from +Z!)
  const renderBallPos = gameMode === 'MP_GUEST'
    ? new THREE.Vector3(-physics.ballPos.x, physics.ballPos.y, -physics.ballPos.z)
    : physics.ballPos;

  ballObj.group.position.copy(renderBallPos);

  // Spin visual rotation on 3-star ball
  ballObj.mesh.rotation.x += physics.ballSpin.x * dt * 0.15;
  ballObj.mesh.rotation.y += physics.ballSpin.y * dt * 0.15;
  ballObj.mesh.rotation.z += physics.ballSpin.z * dt * 0.15;

  // Dynamic contact shadow on table or floor
  const overTable =
    Math.abs(renderBallPos.x) <= TABLE.WIDTH / 2 &&
    Math.abs(renderBallPos.z) <= TABLE.LENGTH / 2;
  const shadowY = overTable ? TABLE.HEIGHT + 0.002 : 0.004;
  ballObj.shadow.position.set(renderBallPos.x, shadowY, renderBallPos.z);
  const heightAbove = Math.max(0, renderBallPos.y - shadowY);
  const shadowScale = THREE.MathUtils.clamp(1.15 - heightAbove * 0.55, 0.35, 1.15);
  ballObj.shadow.scale.setScalar(shadowScale);
  ballObj.shadow.material.opacity = THREE.MathUtils.clamp(0.45 - heightAbove * 0.22, 0.08, 0.45);

  // Ball velocity trail
  if (physics.phase === 'PLAYING') {
    ballObj.updateTrail(renderBallPos, physics.ballVel.length());
  } else {
    ballObj.clearTrail();
  }

  // 4. Update VFX, Net, Arena, Callout, HUD & Jumbotron
  tableObj.updateNet(dt);
  arena.updateArena(dt);
  impactRing.update(dt);

  if (calloutTimer > 0) {
    calloutTimer -= dt;
    if (calloutTimer <= 0) calloutEl.classList.add('hidden');
  }

  if (gameMode !== 'MENU' && now - lastJumbotronUpdate > 160) {
    lastJumbotronUpdate = now;
    updateHUD();
    syncJumbotron();
  }

  renderer.render(scene, camera);
});
