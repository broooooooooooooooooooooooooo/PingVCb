import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { canvas: c, ctx: c.getContext('2d') };
}

export function createTableTopTexture() {
  const { canvas, ctx } = makeCanvas(1024, 2048);

  // Deep ITTF tournament blue gradient
  const grad = ctx.createLinearGradient(0, 0, 1024, 2048);
  grad.addColorStop(0, '#0c2c59');
  grad.addColorStop(0.5, '#103b75');
  grad.addColorStop(1, '#0c2c59');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 2048);

  // Subtle matte micro-grain
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 2048;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle center watermark emblem
  ctx.save();
  ctx.translate(512, 1024);
  ctx.strokeStyle = 'rgba(34, 230, 255, 0.08)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 190, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Outer white perimeter lines (ITTF 20mm scaled)
  const border = 26;
  ctx.strokeStyle = '#f2f6ff';
  ctx.lineWidth = border;
  ctx.strokeRect(border / 2 + 8, border / 2 + 8, 1024 - border - 16, 2048 - border - 16);

  // Center service line (ITTF 3mm scaled)
  ctx.fillStyle = 'rgba(242, 246, 255, 0.92)';
  ctx.fillRect(512 - 5, 16, 10, 2048 - 32);

  // Subtle net shadow line across center
  const netGrad = ctx.createLinearGradient(0, 994, 0, 1054);
  netGrad.addColorStop(0, 'rgba(0,0,0,0)');
  netGrad.addColorStop(0.5, 'rgba(0,0,0,0.28)');
  netGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = netGrad;
  ctx.fillRect(0, 994, 1024, 60);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createTableApronTexture() {
  const { canvas, ctx } = makeCanvas(1024, 128);
  ctx.fillStyle = '#091224';
  ctx.fillRect(0, 0, 1024, 128);

  // Top & bottom metallic cyan accent lines
  ctx.fillStyle = '#22e6ff';
  ctx.fillRect(0, 0, 1024, 6);
  ctx.fillStyle = '#ff2e55';
  ctx.fillRect(0, 122, 1024, 6);

  // Branding text
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eaf4ff';
  ctx.fillText('PINGVCB   ·   PRO TOURNAMENT   ·   PINGVCB', 512, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createRubberTexture(side = 'red') {
  const { canvas, ctx } = makeCanvas(512, 512);
  const isRed = side === 'red';

  const grad = ctx.createRadialGradient(256, 220, 20, 256, 256, 280);
  if (isRed) {
    grad.addColorStop(0, '#e82942');
    grad.addColorStop(1, '#a91026');
  } else {
    grad.addColorStop(0, '#272c38');
    grad.addColorStop(1, '#11141b');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Micro dimple / carbon weave pattern
  ctx.fillStyle = isRed ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.045)';
  for (let y = 0; y < 512; y += 8) {
    for (let x = (y % 16 === 0 ? 0 : 4); x < 512; x += 8) {
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bottom pro stamp badge
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(106, 396, 300, 62);
  ctx.strokeStyle = isRed ? 'rgba(255,255,255,0.35)' : 'rgba(34,230,255,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(106, 396, 300, 62);

  ctx.font = '900 26px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText('PINGVCb', 256, 424);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = isRed ? '#ffd166' : '#22e6ff';
  ctx.fillText('ITTF PRO · MAX SPIN', 256, 446);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createWoodHandleTexture() {
  const { canvas, ctx } = makeCanvas(256, 512);
  ctx.fillStyle = '#b9824f';
  ctx.fillRect(0, 0, 256, 512);

  // Wood grain lines
  for (let x = 0; x < 256; x += 3) {
    const shade = 140 + Math.sin(x * 0.14) * 24 + (Math.random() - 0.5) * 18;
    ctx.fillStyle = `rgb(${shade + 35}, ${shade - 10}, ${shade - 55})`;
    ctx.fillRect(x, 0, 3, 512);
  }

  // Sporty center carbon/cyan & crimson stripes
  ctx.fillStyle = '#141a26';
  ctx.fillRect(96, 0, 64, 512);
  ctx.fillStyle = '#22e6ff';
  ctx.fillRect(104, 0, 8, 512);
  ctx.fillStyle = '#ff2e55';
  ctx.fillRect(144, 0, 8, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNetTexture() {
  const { canvas, ctx } = makeCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);

  // Top white woven cotton tape
  ctx.fillStyle = '#f6f9ff';
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 17, 512, 2);

  // Woven nylon mesh grid
  ctx.strokeStyle = 'rgba(225, 238, 255, 0.72)';
  ctx.lineWidth = 1.6;
  const step = 10;
  for (let x = 0; x <= 512; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  for (let y = 18; y <= 128; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

export function createBallTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  ctx.fillStyle = '#fcfdff';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle equator seam
  ctx.strokeStyle = 'rgba(180, 195, 220, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(512, 128);
  ctx.stroke();

  // Printed 3-star stamp on both hemispheres so spin is clearly visible!
  for (const cx of [128, 384]) {
    ctx.fillStyle = '#ff2e55';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PINGVCb', cx, 114);
    ctx.fillStyle = '#0c2c59';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.fillText('★★★ 40+', cx, 146);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFloorTexture() {
  const { canvas, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = '#151c2e';
  ctx.fillRect(0, 0, 512, 512);

  // Sports court tiles / planks subtle texture
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = y % 128 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, y, 512, 64);
    ctx.strokeStyle = 'rgba(34, 230, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, y, 512, 64);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 4;
  return tex;
}

export function createBarrierTexture() {
  const { canvas, ctx } = makeCanvas(1024, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0d1a34');
  grad.addColorStop(1, '#060c1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // Top cyan LED strip
  ctx.fillStyle = '#22e6ff';
  ctx.fillRect(0, 0, 1024, 14);
  // Bottom crimson strip
  ctx.fillStyle = '#ff2e55';
  ctx.fillRect(0, 242, 1024, 14);

  ctx.font = '900 50px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PINGVCb  ·  VR × CHROMEOS', 512, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function createJumbotronController() {
  const { canvas, ctx } = makeCanvas(1024, 384);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  function update({
    p1Name = 'TÚ',
    p2Name = 'IA PRO',
    p1Score = 0,
    p2Score = 0,
    p1Platform = 'CB',
    p2Platform = 'AI',
    server = 1,
    speedKmh = 0,
    rally = 0,
    banner = 'PINGVCb ARENA'
  }) {
    // Background panel
    const grad = ctx.createLinearGradient(0, 0, 1024, 384);
    grad.addColorStop(0, '#060d1f');
    grad.addColorStop(0.5, '#0c1b3a');
    grad.addColorStop(1, '#060d1f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 384);

    // Neon border
    ctx.strokeStyle = '#22e6ff';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 1008, 368);

    // Header banner
    ctx.fillStyle = 'rgba(34, 230, 255, 0.14)';
    ctx.fillRect(16, 16, 992, 62);
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillStyle = '#22e6ff';
    ctx.textAlign = 'center';
    ctx.fillText(banner.toUpperCase(), 512, 58);

    // Player 1 (Left)
    ctx.fillStyle = '#22e6ff';
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText(`[${p1Platform}] ${p1Name}`, 240, 134);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 132px system-ui, sans-serif';
    ctx.fillText(String(p1Score), 240, 266);

    // Player 2 (Right)
    ctx.fillStyle = '#ff4d6d';
    ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText(`[${p2Platform}] ${p2Name}`, 784, 134);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 132px system-ui, sans-serif';
    ctx.fillText(String(p2Score), 784, 266);

    // Serve indicator ball
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(server === 1 ? 102 : 922, 224, 14, 0, Math.PI * 2);
    ctx.fill();

    // Center divider & live telemetry
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(510, 102, 4, 180);

    ctx.fillStyle = '#93a7cc';
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillText('VS', 512, 168);

    // Bottom stats bar
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(16, 306, 992, 62);
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`⚡ ${Math.round(speedKmh)} KM/H     ·     🏓 RALLY ${rally}     ·     FIRST TO 11`, 512, 346);

    texture.needsUpdate = true;
  }

  update({});
  return { texture, update };
}
