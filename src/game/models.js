import * as THREE from 'three';
import {
  createTableTopTexture,
  createTableApronTexture,
  createRubberTexture,
  createWoodHandleTexture,
  createNetTexture,
  createBallTexture,
  createFloorTexture,
  createBarrierTexture,
  createJumbotronController
} from './textures.js';

export const TABLE = {
  WIDTH: 1.525,
  LENGTH: 2.74,
  HEIGHT: 0.76,
  THICKNESS: 0.032,
  NET_HEIGHT: 0.1525,
  NET_OVERHANG: 0.1525,
  BALL_RADIUS: 0.02
};

export function createTableModel() {
  const group = new THREE.Group();
  group.name = 'PingPongTable';

  const topY = TABLE.HEIGHT;
  const topTex = createTableTopTexture();
  const apronTex = createTableApronTexture();

  // 1. Main ITTF Tabletop (top surface uses crisp tournament texture)
  const sideMat = new THREE.MeshStandardMaterial({
    color: 0x0c162b,
    roughness: 0.35,
    metalness: 0.5
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex,
    roughness: 0.38,
    metalness: 0.08
  });
  const underMat = new THREE.MeshStandardMaterial({
    color: 0x0a101d,
    roughness: 0.7,
    metalness: 0.2
  });

  const tableTopGeo = new THREE.BoxGeometry(TABLE.WIDTH, TABLE.THICKNESS, TABLE.LENGTH);
  const tableTop = new THREE.Mesh(tableTopGeo, [
    sideMat, sideMat, topMat, underMat, sideMat, sideMat
  ]);
  tableTop.position.y = topY - TABLE.THICKNESS / 2;
  tableTop.receiveShadow = true;
  tableTop.castShadow = true;
  group.add(tableTop);

  // 2. Brushed Aluminum Bezel Trim around Tabletop
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xc8d6e8,
    roughness: 0.25,
    metalness: 0.85
  });
  const trimH = TABLE.THICKNESS + 0.004;
  const trimT = 0.008;
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(trimT, trimH, TABLE.LENGTH + trimT * 2), trimMat);
    rail.position.set(sx * (TABLE.WIDTH / 2 + trimT / 2), topY - TABLE.THICKNESS / 2, 0);
    group.add(rail);
  }
  for (const sz of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(TABLE.WIDTH + trimT * 2, trimH, trimT), trimMat);
    rail.position.set(0, topY - TABLE.THICKNESS / 2, sz * (TABLE.LENGTH / 2 + trimT / 2));
    group.add(rail);
  }

  // 3. Branded Side Aprons (PINGVCB PRO TOURNAMENT)
  const apronMat = new THREE.MeshStandardMaterial({
    map: apronTex,
    roughness: 0.35,
    metalness: 0.45
  });
  const apronH = 0.075;
  for (const sx of [-1, 1]) {
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.018, apronH, TABLE.LENGTH - 0.06), apronMat);
    apron.position.set(sx * (TABLE.WIDTH / 2 - 0.035), topY - TABLE.THICKNESS - apronH / 2, 0);
    apron.castShadow = true;
    group.add(apron);
  }
  for (const sz of [-1, 1]) {
    const apron = new THREE.Mesh(new THREE.BoxGeometry(TABLE.WIDTH - 0.07, apronH, 0.018), sideMat);
    apron.position.set(0, topY - TABLE.THICKNESS - apronH / 2, sz * (TABLE.LENGTH / 2 - 0.035));
    group.add(apron);
  }

  // Subtle cyan underglow strip beneath table apron
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x22e6ff });
  for (const sx of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, TABLE.LENGTH - 0.3), glowMat);
    strip.position.set(sx * (TABLE.WIDTH / 2 - 0.05), topY - TABLE.THICKNESS - apronH - 0.006, 0);
    group.add(strip);
  }

  // 4. Heavy-Duty Articulated Steel Undercarriage & Legs
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1b2232,
    roughness: 0.38,
    metalness: 0.78
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe6f5,
    roughness: 0.2,
    metalness: 0.9
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.9,
    metalness: 0.05
  });

  const legH = topY - TABLE.THICKNESS - apronH;
  const legPositions = [
    [-TABLE.WIDTH * 0.42, -TABLE.LENGTH * 0.36],
    [TABLE.WIDTH * 0.42, -TABLE.LENGTH * 0.36],
    [-TABLE.WIDTH * 0.42, TABLE.LENGTH * 0.36],
    [TABLE.WIDTH * 0.42, TABLE.LENGTH * 0.36]
  ];

  for (const [lx, lz] of legPositions) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.052, legH, 0.052), steelMat);
    leg.position.set(lx, legH / 2 + 0.02, lz);
    leg.castShadow = true;
    group.add(leg);

    // Leveling rubber foot pad
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.024, 16), rubberMat);
    foot.position.set(lx, 0.012, lz);
    group.add(foot);
  }

  // Cross-braces connecting legs on each end
  for (const sz of [-1, 1]) {
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(TABLE.WIDTH * 0.84, 0.04, 0.04), steelMat);
    crossBar.position.set(0, 0.22, sz * TABLE.LENGTH * 0.36);
    crossBar.castShadow = true;
    group.add(crossBar);

    // Diagonal V-struts from outer legs toward center chassis
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.92), steelMat);
      strut.position.set(sx * TABLE.WIDTH * 0.32, 0.34, sz * 0.5);
      strut.rotation.x = sz * 0.36;
      strut.castShadow = true;
      group.add(strut);
    }
  }

  // Central Folding Carriage + 4 Swivel Caster Wheels
  const centerChassis = new THREE.Mesh(new THREE.BoxGeometry(TABLE.WIDTH * 0.72, 0.06, 0.24), steelMat);
  centerChassis.position.set(0, 0.14, 0);
  centerChassis.castShadow = true;
  group.add(centerChassis);

  for (const sx of [-1, 1]) {
    const verticalPost = new THREE.Mesh(new THREE.BoxGeometry(0.045, legH - 0.12, 0.055), steelMat);
    verticalPost.position.set(sx * TABLE.WIDTH * 0.32, (legH + 0.12) / 2, 0);
    group.add(verticalPost);

    for (const sz of [-1, 1]) {
      const wx = sx * TABLE.WIDTH * 0.32;
      const wz = sz * 0.14;
      // Caster fork
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.07, 0.034), chromeMat);
      fork.position.set(wx, 0.095, wz);
      group.add(fork);

      // Rubber wheel tire
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.026, 20), rubberMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.048, wz);
      wheel.castShadow = true;
      group.add(wheel);

      // Wheel hubcap
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 14), chromeMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, 0.048, wz);
      group.add(hub);
    }
  }

  // 5. Detailed Net Assembly (Steel C-Clamps, Tension Screws, Posts, Woven Net)
  const netSpan = TABLE.WIDTH + TABLE.NET_OVERHANG * 2;
  const clampMat = new THREE.MeshStandardMaterial({ color: 0x20293d, roughness: 0.35, metalness: 0.85 });

  for (const sx of [-1, 1]) {
    const postX = sx * (TABLE.WIDTH / 2 + TABLE.NET_OVERHANG);
    const clampX = sx * (TABLE.WIDTH / 2 + 0.02);

    // Clamp bracket gripping table edge
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, 0.045), clampMat);
    bracket.position.set(clampX, topY - 0.025, 0);
    group.add(bracket);

    // Horizontal arm extending to net post
    const arm = new THREE.Mesh(new THREE.BoxGeometry(TABLE.NET_OVERHANG, 0.022, 0.024), clampMat);
    arm.position.set(sx * (TABLE.WIDTH / 2 + TABLE.NET_OVERHANG / 2), topY + 0.008, 0);
    group.add(arm);

    // Tension screw knob underneath clamp
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.06, 12), chromeMat);
    screw.position.set(clampX, topY - 0.08, 0);
    group.add(screw);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 14), rubberMat);
    knob.position.set(clampX, topY - 0.11, 0);
    group.add(knob);

    // Vertical net post
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, TABLE.NET_HEIGHT + 0.012, 16), chromeMat);
    post.position.set(postX, topY + TABLE.NET_HEIGHT / 2 + 0.006, 0);
    post.castShadow = true;
    group.add(post);

    // Post cap
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 12), clampMat);
    cap.position.set(postX, topY + TABLE.NET_HEIGHT + 0.012, 0);
    group.add(cap);
  }

  // Woven translucent net mesh
  const netTex = createNetTexture();
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    side: THREE.DoubleSide,
    roughness: 0.85,
    alphaTest: 0.08
  });
  const netGeo = new THREE.PlaneGeometry(netSpan, TABLE.NET_HEIGHT, 24, 4);
  const netMesh = new THREE.Mesh(netGeo, netMat);
  netMesh.position.set(0, topY + TABLE.NET_HEIGHT / 2 + 0.002, 0);
  netMesh.name = 'NetMesh';
  group.add(netMesh);

  // Subtle net vibration controller
  let netShake = 0;
  function triggerNetShake(strength = 1) {
    netShake = Math.min(1.5, strength);
  }
  function updateNet(dt) {
    if (netShake > 0.001) {
      netShake = Math.max(0, netShake - dt * 4.5);
      const t = performance.now() * 0.045;
      netMesh.position.z = Math.sin(t) * 0.012 * netShake;
    } else {
      netMesh.position.z = 0;
    }
  }

  return { group, triggerNetShake, updateNet };
}

export function createPaddleModel({ accentColor = 0x22e6ff } = {}) {
  const group = new THREE.Group();
  group.name = 'ProPaddle';

  // Sculpted teardrop / ITTF pro blade profile (width ~15cm, height ~15.8cm)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.022, -0.075);
  bladeShape.bezierCurveTo(-0.068, -0.065, -0.078, -0.012, -0.075, 0.025);
  bladeShape.bezierCurveTo(-0.070, 0.068, -0.036, 0.086, 0.0, 0.086);
  bladeShape.bezierCurveTo(0.036, 0.086, 0.070, 0.068, 0.075, 0.025);
  bladeShape.bezierCurveTo(0.078, -0.012, 0.068, -0.065, 0.022, -0.075);
  bladeShape.lineTo(-0.022, -0.075);

  const bladeDepth = 0.007;
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: bladeDepth,
    bevelEnabled: true,
    bevelThickness: 0.0016,
    bevelSize: 0.0014,
    bevelSegments: 3,
    curveSegments: 28
  });
  bladeGeo.translate(0, 0.075, -bladeDepth / 2);

  // 5-ply laminated wood blade core
  const woodCoreMat = new THREE.MeshStandardMaterial({
    color: 0xd4a46a,
    roughness: 0.5,
    metalness: 0.05
  });
  const bladeCore = new THREE.Mesh(bladeGeo, woodCoreMat);
  bladeCore.castShadow = true;
  bladeCore.receiveShadow = true;
  group.add(bladeCore);

  // Protective edge tape with glowing accent
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x151a24,
    emissive: accentColor,
    emissiveIntensity: 0.18,
    roughness: 0.4,
    metalness: 0.4
  });
  const edgeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: bladeDepth + 0.0038,
    bevelEnabled: false,
    curveSegments: 28
  });
  edgeGeo.translate(0, 0.075, -(bladeDepth + 0.0038) / 2);
  const edgeRim = new THREE.Mesh(edgeGeo, edgeMat);
  edgeRim.scale.set(1.012, 1.008, 1);
  group.add(edgeRim);

  // High-grip Crimson Red Forehand Rubber + Jet Black Backhand Rubber
  const rubberShapeGeo = new THREE.ShapeGeometry(bladeShape, 28);
  // Normalize UVs to 0..1 across blade
  const posAttr = rubberShapeGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    uvArr[i * 2] = (x + 0.078) / 0.156;
    uvArr[i * 2 + 1] = (y + 0.075) / 0.162;
  }
  rubberShapeGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  rubberShapeGeo.translate(0, 0.075, 0);

  const redRubberMat = new THREE.MeshStandardMaterial({
    map: createRubberTexture('red'),
    roughness: 0.42,
    metalness: 0.06
  });
  const blackRubberMat = new THREE.MeshStandardMaterial({
    map: createRubberTexture('black'),
    roughness: 0.46,
    metalness: 0.08
  });

  // Forehand faces -Z (toward opponent when held by player 1)
  const forehand = new THREE.Mesh(rubberShapeGeo, redRubberMat);
  forehand.position.z = -(bladeDepth / 2 + 0.0024);
  forehand.rotation.y = Math.PI;
  group.add(forehand);

  // Backhand faces +Z
  const backhand = new THREE.Mesh(rubberShapeGeo, blackRubberMat);
  backhand.position.z = bladeDepth / 2 + 0.0024;
  group.add(backhand);

  // Sculpted Flared Ergonomic Handle (LatheGeometry flattened slightly)
  const handleProfile = [
    new THREE.Vector2(0.001, -0.105),
    new THREE.Vector2(0.0175, -0.103),
    new THREE.Vector2(0.016, -0.078),
    new THREE.Vector2(0.013, -0.042),
    new THREE.Vector2(0.0138, -0.012),
    new THREE.Vector2(0.0165, 0.005),
    new THREE.Vector2(0.001, 0.008)
  ];
  const handleGeo = new THREE.LatheGeometry(handleProfile, 22);
  handleGeo.scale(1.0, 1.0, 0.72);
  const handleMat = new THREE.MeshStandardMaterial({
    map: createWoodHandleTexture(),
    roughness: 0.48,
    metalness: 0.08
  });
  const handle = new THREE.Mesh(handleGeo, handleMat);
  handle.castShadow = true;
  group.add(handle);

  // Chrome collar & butt-cap medallion
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xdbe6f5,
    roughness: 0.2,
    metalness: 0.9
  });
  const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.006, 20), collarMat);
  endCap.scale.set(1, 1, 0.72);
  endCap.position.y = -0.104;
  group.add(endCap);

  // Subtle glowing accent ring on handle neck
  const accentRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.014, 0.0018, 10, 24),
    new THREE.MeshBasicMaterial({ color: accentColor })
  );
  accentRing.rotation.x = Math.PI / 2;
  accentRing.scale.set(1, 0.72, 1);
  accentRing.position.y = -0.005;
  group.add(accentRing);

  return group;
}

export function createBallModel() {
  const group = new THREE.Group();

  const ballGeo = new THREE.SphereGeometry(TABLE.BALL_RADIUS, 28, 28);
  const ballMat = new THREE.MeshStandardMaterial({
    map: createBallTexture(),
    roughness: 0.28,
    metalness: 0.04,
    emissive: 0xffffff,
    emissiveIntensity: 0.08
  });
  const mesh = new THREE.Mesh(ballGeo, ballMat);
  mesh.castShadow = true;
  group.add(mesh);

  // Crisp table/floor contact shadow disc directly beneath ball for perfect depth perception
  const shadowGeo = new THREE.CircleGeometry(TABLE.BALL_RADIUS * 1.15, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.42,
    depthWrite: false
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);

  // Dynamic glowing velocity trail (16 fading trail dots)
  const trailCount = 16;
  const trailGroup = new THREE.Group();
  const trailDots = [];
  const trailHistory = [];
  for (let i = 0; i < trailCount; i++) {
    const t = 1 - i / trailCount;
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(TABLE.BALL_RADIUS * 0.72 * t, 10, 10),
      new THREE.MeshBasicMaterial({
        color: 0x22e6ff,
        transparent: true,
        opacity: t * 0.42,
        depthWrite: false
      })
    );
    dot.visible = false;
    trailGroup.add(dot);
    trailDots.push(dot);
  }

  function updateTrail(pos, speed) {
    trailHistory.unshift(pos.clone());
    if (trailHistory.length > trailCount) trailHistory.pop();

    const isSmash = speed > 7.2;
    for (let i = 0; i < trailDots.length; i++) {
      const dot = trailDots[i];
      if (i < trailHistory.length && speed > 1.2) {
        dot.visible = true;
        dot.position.copy(trailHistory[i]);
        dot.material.color.setHex(isSmash ? 0xff2e55 : 0x22e6ff);
      } else {
        dot.visible = false;
      }
    }
  }

  function clearTrail() {
    trailHistory.length = 0;
    trailDots.forEach((d) => { d.visible = false; });
  }

  return { group, mesh, shadow, trailGroup, updateTrail, clearTrail };
}

export function createOpponentAvatar(platform = 'AI') {
  const root = new THREE.Group();
  root.name = 'OpponentAvatar';

  // Stylized futuristic VR / Cyber-Athlete head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.56, -TABLE.LENGTH / 2 - 0.55);

  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xe6eefc,
    roughness: 0.25,
    metalness: 0.35
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x101726,
    roughness: 0.3,
    metalness: 0.7
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: platform === 'VR' ? 0x22e6ff : 0xff2e55
  });

  // Head silhouette
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 24), darkMat);
  cranium.scale.set(0.92, 1.08, 1.0);
  headGroup.add(cranium);

  // Meta Quest 3-style VR Headset Visor
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.095, 0.085), shellMat);
  visor.position.set(0, 0.01, 0.092);
  headGroup.add(visor);

  // Front glossy visor face + 3 passthrough camera pills (Quest 3 signature!)
  const visorFront = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.082, 0.01), darkMat);
  visorFront.position.set(0, 0.01, 0.134);
  headGroup.add(visorFront);

  for (const cx of [-0.052, 0, 0.052]) {
    const camPill = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.018, 6, 12), shellMat);
    camPill.position.set(cx, 0.01, 0.14);
    headGroup.add(camPill);
  }

  // Glowing LED accent strip on visor
  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.008, 0.008), glowMat);
  ledStrip.position.set(0, 0.055, 0.135);
  headGroup.add(ledStrip);

  // Headstrap
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.014, 10, 28), shellMat);
  strap.rotation.x = Math.PI / 2;
  strap.position.y = 0.01;
  headGroup.add(strap);

  // Subtle floating cyber-torso collar
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.34, 20), darkMat);
  torso.position.set(0, -0.34, -0.02);
  headGroup.add(torso);
  const torsoRing = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.008, 8, 24), glowMat);
  torsoRing.rotation.x = Math.PI / 2;
  torsoRing.position.set(0, -0.18, -0.02);
  headGroup.add(torsoRing);

  root.add(headGroup);

  function setPlatformBadge(plat) {
    glowMat.color.setHex(plat === 'VR' ? 0x22e6ff : plat === 'CB' ? 0x00ffc3 : 0xff2e55);
  }

  return { root, headGroup, setPlatformBadge };
}

export function createArenaModel() {
  const group = new THREE.Group();
  group.name = 'ChampionshipArena';

  // 1. Sports Court Floor
  const floorTex = createFloorTexture();
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.42,
    metalness: 0.18
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 22), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Court perimeter glowing lines on floor
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x22e6ff, transparent: true, opacity: 0.35 });
  const courtW = 6.4;
  const courtL = 9.2;
  const lineW = 0.04;
  for (const sx of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(lineW, courtL), lineMat);
    l.rotation.x = -Math.PI / 2;
    l.position.set(sx * courtW / 2, 0.003, 0);
    group.add(l);
  }
  for (const sz of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(courtW, lineW), lineMat);
    l.rotation.x = -Math.PI / 2;
    l.position.set(0, 0.003, sz * courtL / 2);
    group.add(l);
  }

  // 2. Championship Arena Surround Barriers
  const barrierTex = createBarrierTexture();
  const barrierMat = new THREE.MeshStandardMaterial({
    map: barrierTex,
    roughness: 0.4,
    metalness: 0.35
  });
  const barrierH = 0.82;
  const bBack = new THREE.Mesh(new THREE.BoxGeometry(7.2, barrierH, 0.12), barrierMat);
  bBack.position.set(0, barrierH / 2, -4.9);
  group.add(bBack);

  const bFront = new THREE.Mesh(new THREE.BoxGeometry(7.2, barrierH, 0.12), barrierMat);
  bFront.position.set(0, barrierH / 2, 4.9);
  group.add(bFront);

  for (const sx of [-1, 1]) {
    const bSide = new THREE.Mesh(new THREE.BoxGeometry(0.12, barrierH, 9.8), barrierMat);
    bSide.position.set(sx * 3.6, barrierH / 2, 0);
    group.add(bSide);
  }

  // 3. Architectural Stadium Pillars with Vertical LED Strips
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0e172a, roughness: 0.5, metalness: 0.6 });
  const ledCyan = new THREE.MeshBasicMaterial({ color: 0x22e6ff });
  const ledCrimson = new THREE.MeshBasicMaterial({ color: 0xff2e55 });

  for (const sx of [-1, 1]) {
    for (const pz of [-5.2, -1.8, 1.8, 5.2]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 5.8, 0.36), pillarMat);
      pillar.position.set(sx * 4.8, 2.9, pz);
      group.add(pillar);

      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 4.8, 0.05),
        pz < 0 ? ledCyan : ledCrimson
      );
      led.position.set(sx * 4.6, 2.7, pz);
      group.add(led);
    }
  }

  // 4. Overhead Stadium Lighting Truss & Glowing Light Panels
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x1b2538, roughness: 0.4, metalness: 0.8 });
  const lightPanelMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });

  for (const lz of [-1.4, 1.4]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.14, 0.18), trussMat);
    beam.position.set(0, 4.4, lz);
    group.add(beam);

    for (const lx of [-1.2, 0, 1.2]) {
      const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.32), trussMat);
      fixture.position.set(lx, 4.3, lz);
      group.add(fixture);

      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.24), lightPanelMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(lx, 4.265, lz);
      group.add(panel);
    }
  }

  // 5. Suspended Live 3D Jumbotron Scoreboard
  const jumbotron = createJumbotronController();
  const jumboFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.72, 1.08, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x0b1222, roughness: 0.3, metalness: 0.8 })
  );
  jumboFrame.position.set(0, 2.55, -4.65);
  jumboFrame.rotation.x = 0.14;
  group.add(jumboFrame);

  const jumboScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(2.58, 0.96),
    new THREE.MeshBasicMaterial({ map: jumbotron.texture })
  );
  jumboScreen.position.set(0, 0, 0.075);
  jumboFrame.add(jumboScreen);

  // Suspension cables for Jumbotron
  for (const cx of [-1.1, 1.1]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.0, 8), trussMat);
    cable.position.set(cx, 3.85, -4.65);
    group.add(cable);
  }

  // 6. Subtle Ambient Arena Dust / Energy Particles
  const pCount = 90;
  const pPos = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 9;
    pPos[i * 3 + 1] = 0.5 + Math.random() * 4.2;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 11;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({ color: 0x6ce8ff, size: 0.03, transparent: true, opacity: 0.45 })
  );
  group.add(particles);

  function updateArena(dt) {
    particles.rotation.y += dt * 0.02;
  }

  return { group, jumbotron, updateArena };
}

export function createImpactRing() {
  const geo = new THREE.RingGeometry(0.015, 0.045, 24);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x22e6ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0
  });
  const mesh = new THREE.Mesh(geo, mat);
  let life = 0;

  function trigger(pos, normal, isSmash = false) {
    mesh.position.copy(pos);
    mesh.lookAt(pos.clone().add(normal));
    mat.color.setHex(isSmash ? 0xff2e55 : 0x22e6ff);
    life = 1.0;
    mesh.scale.setScalar(0.5);
  }

  function update(dt) {
    if (life > 0) {
      life = Math.max(0, life - dt * 4.2);
      mat.opacity = life * 0.85;
      mesh.scale.setScalar(0.5 + (1 - life) * 2.4);
    } else {
      mat.opacity = 0;
    }
  }

  return { mesh, trigger, update };
}
