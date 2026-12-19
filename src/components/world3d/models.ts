import * as THREE from 'three';
import { DOGS } from '../../data/catalog';
import type { AtmLockStatus, WorldPlayerState } from '../../types/game';
import { drawRunnerCharacter } from '../../utils/drawCharacter';
import {
  createCasinoFloorTexture,
  createCoinFaceTexture,
  createContactShadowTexture,
  createDiceFaceTexture,
  createFeltBaizeTexture,
  createFloorBumpMap,
  createFloorRoughnessMap,
  createLeatherTexture,
  createMarbleTexture,
  createMarketFloorTexture,
  createRouletteDialTexture,
  createSignTexture,
  createSlotReelTexture,
  createWallBumpTexture,
  createWallPanelTexture,
  createWheelDialTexture,
  createWoodGrainTexture,
  paintAtmScreenCanvas,
  paintBallRaceBoardCanvas,
  paintPlayerBadgeCanvas,
  paintSlotDisplayCanvas,
  paintWheelStatusCanvas,
} from './textures';

export type StationKind =
  | 'wheel'
  | 'slots'
  | 'bar'
  | 'minirace'
  | 'dice'
  | 'roulette';

export type InteractTarget =
  | { kind: 'station'; station: StationKind; label: string; wx: number; wz: number }
  | { kind: 'bank'; label: string; wx: number; wz: number }
  | { kind: 'seat'; seatId: string; x: number; y: number; tableId: string; label: string; wx: number; wz: number }
  | { kind: 'coinflip'; tableId: string; side: 'heads' | 'tails'; x: number; y: number; label: string; wx: number; wz: number }
  | { kind: 'player'; playerId: string; label: string; wx: number; wz: number };

export interface WorldSeatDef {
  id: string;
  x: number;
  y: number;
  tableId: string;
  label: string;
  isBar?: boolean;
}

export interface WorldCoinFlipSpot {
  tableId: string;
  x: number;
  y: number;
  headsX: number;
  headsY: number;
  tailsX: number;
  tailsY: number;
}

export type WorldCollider =
  | { kind: 'circle'; x: number; z: number; r: number; tag?: string }
  | { kind: 'box'; x: number; z: number; hw: number; hd: number; tag?: string };

export function resolveWorldCollision(
  nx: number,
  nz: number,
  colliders: WorldCollider[],
  playerRadius = 0.36,
  ignoreTag?: string,
): { x: number; z: number } {
  let rx = nx;
  let rz = nz;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) {
      if (ignoreTag && c.tag === ignoreTag) continue;
      if (c.kind === 'circle') {
        const dx = rx - c.x;
        const dz = rz - c.z;
        const minD = c.r + playerRadius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          if (d > 0.0001) {
            const push = minD - d;
            rx += (dx / d) * push;
            rz += (dz / d) * push;
          } else {
            rz += minD;
          }
        }
      } else {
        const ex = c.hw + playerRadius;
        const ez = c.hd + playerRadius;
        const dx = rx - c.x;
        const dz = rz - c.z;
        if (Math.abs(dx) < ex && Math.abs(dz) < ez) {
          const penX = ex - Math.abs(dx);
          const penZ = ez - Math.abs(dz);
          if (penX < penZ) {
            rx += dx >= 0 ? penX : -penX;
          } else {
            rz += dz >= 0 ? penZ : -penZ;
          }
        }
      }
    }
  }
  return { x: rx, z: rz };
}

export interface BartenderRig3D {
  root: THREE.Group;
  mesh: THREE.Mesh;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  homeX: number;
  barZ: number;
  currentX: number;
  targetX: number;
  servingUntilMs: number;
  lastDrawMs: number;
  facingSide: 1 | -1;
}

export interface AnimatedWorldRig {
  wheelDiscs: THREE.Object3D[];
  wheelSpinButtons: THREE.Object3D[];
  wheelStatusScreens: Array<{ canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; lastPaintMs: number; key: string }>;
  slotReels: THREE.Object3D[];
  slotLevers: THREE.Group[];
  slotScreens: Array<{ canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; lastPaintMs: number; key: string }>;
  raceBalls: Array<{
    mesh: THREE.Object3D;
    color: 'Red' | 'Blue' | 'Lime' | 'Gold';
    startX: number;
    finishX: number;
    laneZ: number;
    phase: number;
    laneOffset: number;
  }>;
  raceScreens: Array<{ canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; lastPaintMs: number; key: string }>;
  diceMeshes: THREE.Object3D[];
  rouletteRotors: THREE.Object3D[];
  coinFlipNodes: Array<{
    tableId: string;
    coin: THREE.Object3D;
    headsMat: THREE.MeshStandardMaterial;
    tailsMat: THREE.MeshStandardMaterial;
  }>;
  fountainOrbs: THREE.Object3D[];
  fountainRings: THREE.Object3D[];
  fountainDroplets: Array<{
    instanced: THREE.InstancedMesh;
    count: number;
    phases: Float32Array;
    angles: Float32Array;
    speeds: Float32Array;
  }>;
  bartenders: BartenderRig3D[];
  atmScreens: Array<{ canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; lastPaintMs: number }>;
  colliders: WorldCollider[];
  interactables: Array<{ target: InteractTarget; root: THREE.Object3D }>;
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse(child => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function tagInteract(root: THREE.Object3D, target: InteractTarget) {
  root.userData.interact = target;
  root.traverse(child => {
    child.userData.interact = target;
  });
}

function addContactShadow(group: THREE.Group, radius: number, shadowTex: THREE.Texture) {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  mesh.renderOrder = 1;
  group.add(mesh);
}

function makeSignBoard(
  title: string,
  subtitle: string,
  accentHex: string,
  bgHex: string,
  width: number,
  height: number,
  anisotropy: number,
): THREE.Group {
  const g = new THREE.Group();
  const tex = createSignTexture(title, subtitle, accentHex, bgHex, anisotropy);

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.16, height + 0.16, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.34, metalness: 0.82 }),
  );
  g.add(frame);

  const brassEdge = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.1, height + 0.1, 0.13),
    new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.26, metalness: 0.88 }),
  );
  g.add(brassEdge);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: 0.36,
      roughness: 0.25,
      metalness: 0.12,
    }),
  );
  face.position.z = 0.068;
  g.add(face);

  const backFace = face.clone();
  backFace.position.z = -0.068;
  backFace.rotation.y = Math.PI;
  g.add(backFace);

  return g;
}

function buildChandelier(accentColor: number): THREE.Group {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.24, metalness: 0.88 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff7ed,
    emissive: accentColor,
    emissiveIntensity: 1.25,
    roughness: 0.18,
  });

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.85, 8), brass);
  rod.position.y = 0.42;
  g.add(rod);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.18, 12), brass);
  hub.position.y = 0;
  g.add(hub);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.035, 8, 28), brass);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.08;
  g.add(ring);

  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6;
    const gx = Math.cos(a) * 0.68;
    const gz = Math.sin(a) * 0.68;
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), bulbMat);
    globe.position.set(gx, -0.02, gz);
    g.add(globe);
  }

  return g;
}

export function buildRoomShell3D(
  cols: number,
  rows: number,
  theme: 'market' | 'bank' | 'casino',
  anisotropy: number,
): THREE.Group {
  const root = new THREE.Group();

  // Floor with paired roughness + bump maps for lifelike specular reflection contrast
  const floorTex =
    theme === 'casino'
      ? createCasinoFloorTexture(cols, rows, anisotropy)
      : createMarketFloorTexture(cols, rows, theme, anisotropy);
  const floorRoughTex = createFloorRoughnessMap(cols, rows, theme, anisotropy);
  const floorBumpTex = createFloorBumpMap(cols, rows, theme, anisotropy);

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughnessMap: floorRoughTex,
    bumpMap: floorBumpTex,
    bumpScale: 0.015,
    roughness: 1.0,
    metalness: theme === 'casino' ? 0.04 : 0.1,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(cols, rows), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cols / 2, 0, rows / 2);
  floor.receiveShadow = true;
  floor.userData.isFloor = true;
  root.add(floor);

  // Exterior skirt
  const skirtMat = new THREE.MeshStandardMaterial({
    color: theme === 'casino' ? 0x120409 : 0x09111c,
    roughness: 0.92,
    metalness: 0.04,
  });
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(cols + 38, rows + 38), skirtMat);
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.set(cols / 2, -0.03, rows / 2);
  root.add(skirt);

  // Architectural perimeter walls with bump-mapped wainscoting + brushed metallic cornice
  const wallH = 3.85;
  const wallT = 0.48;
  const wallTex = createWallPanelTexture(theme, anisotropy);
  const wallBumpTex = createWallBumpTexture(anisotropy);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    bumpMap: wallBumpTex,
    bumpScale: 0.028,
    roughness: 0.56,
    metalness: 0.12,
  });
  const corniceMat = new THREE.MeshStandardMaterial({
    color: theme === 'casino' ? 0xc9a24d : 0x64748b,
    roughness: 0.28,
    metalness: 0.82,
  });

  const wallSpecs = [
    { w: cols + wallT * 2, d: wallT, x: cols / 2, z: -wallT / 2 },
    { w: cols + wallT * 2, d: wallT, x: cols / 2, z: rows + wallT / 2 },
    { w: wallT, d: rows, x: -wallT / 2, z: rows / 2 },
    { w: wallT, d: rows, x: cols + wallT / 2, z: rows / 2 },
  ];

  for (const ws of wallSpecs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(ws.w, wallH, ws.d), wallMat);
    wall.position.set(ws.x, wallH / 2, ws.z);
    wall.receiveShadow = true;
    root.add(wall);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(ws.w + 0.08, 0.16, ws.d + 0.08), corniceMat);
    trim.position.set(ws.x, wallH + 0.08, ws.z);
    root.add(trim);
  }

  // Structural architectural pilasters + warm wall sconces evenly spaced along perimeter
  const colMat = new THREE.MeshStandardMaterial({
    color: theme === 'casino' ? 0x2b0b15 : 0x162231,
    roughness: 0.42,
    metalness: 0.35,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.38,
    metalness: 0.45,
  });
  const sconceMat = new THREE.MeshStandardMaterial({
    color: 0xfff7ed,
    emissive: theme === 'casino' ? 0xf59e0b : 0xbae6fd,
    emissiveIntensity: 1.05,
    roughness: 0.2,
  });

  const pilasterPositions: Array<[number, number, boolean]> = [];
  for (let x = 0; x <= cols; x += 6) {
    // Skip north wall pilasters behind the central architectural title banner
    if (Math.abs(x - cols / 2) >= 4.8) {
      pilasterPositions.push([x, 0, true]);
    }
    pilasterPositions.push([x, rows, false]);
  }
  for (let z = 6; z < rows; z += 6) {
    pilasterPositions.push([0, z, false]);
    pilasterPositions.push([cols, z, false]);
  }
  for (const [px, pz, withSconce] of pilasterPositions) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.56, wallH + 0.25, 0.56), colMat);
    pillar.position.set(px, (wallH + 0.25) / 2, pz);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    root.add(pillar);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.68), plinthMat);
    plinth.position.set(px, 0.17, pz);
    root.add(plinth);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.66), corniceMat);
    cap.position.set(px, wallH + 0.05, pz);
    root.add(cap);

    if (withSconce && px > 1 && px < cols - 1) {
      const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.26, 8), sconceMat);
      fixture.position.set(px, 2.35, pz + 0.34);
      root.add(fixture);
    }
  }

  // Overhead warm brass chandeliers (emissive aesthetic fixtures, zero extra lights)
  const chandAccent = theme === 'casino' ? 0xf59e0b : 0xfde68a;
  const chandCoords =
    theme === 'casino'
      ? [
          [cols * 0.5, rows * 0.5],
          [cols * 0.24, rows * 0.32],
          [cols * 0.76, rows * 0.68],
        ]
      : [
          [cols * 0.32, rows * 0.5],
          [cols * 0.72, rows * 0.5],
        ];
  for (const [cx, cz] of chandCoords) {
    const ch = buildChandelier(chandAccent);
    ch.position.set(cx, 3.85, cz);
    root.add(ch);
  }

  // Architectural Title Banner on North Wall (flush in front of wall & clear of pilasters)
  const bannerTitle =
    theme === 'casino' ? 'GRAND CASINO PLAZA' : theme === 'bank' ? 'CENTRAL BANK VAULT' : 'BALL RUN MARKETROOMS';
  const bannerSub =
    theme === 'casino'
      ? 'COINFLIP · ROULETTE · SLOTS · DICE'
      : 'TRADE · BANK ATM · HAPPY HOUR BAR · VIP STAGE';
  const northBanner = makeSignBoard(
    bannerTitle,
    bannerSub,
    theme === 'casino' ? '#e5c158' : '#7dd3fc',
    theme === 'casino' ? '#290710' : '#0f172a',
    7.2,
    1.45,
    anisotropy,
  );
  northBanner.position.set(cols / 2, 3.08, 0.34);
  root.add(northBanner);

  return root;
}

export function buildLuckyWheel3D(
  wx: number,
  wz: number,
  anisotropy: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 1.55, shadowTex);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.24, metalness: 0.88 });
  const walnutTex = createWoodGrainTexture('#291309', '#4a2310', anisotropy);
  const darkMat = new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.44, metalness: 0.18 });
  const dialTex = createWheelDialTexture(anisotropy);

  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.26, 0.16, 20), darkMat);
  base1.position.y = 0.08;
  g.add(base1);

  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.0, 0.12, 20), brassMat);
  base2.position.y = 0.22;
  g.add(base2);

  for (const sx of [-0.68, 0.68]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 1.85, 12), brassMat);
    leg.position.set(sx, 1.15, 0);
    g.add(leg);
  }

  const wheelHolder = new THREE.Group();
  wheelHolder.position.set(0, 1.72, 0.04);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.075, 14, 36), brassMat);
  wheelHolder.add(rim);

  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.88, 0.88, 0.12, 36),
    [
      darkMat,
      new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.34, metalness: 0.18 }),
      new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.34, metalness: 0.18 }),
    ],
  );
  disc.rotation.x = Math.PI / 2;
  wheelHolder.add(disc);

  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), brassMat);
  hub.position.z = 0.08;
  wheelHolder.add(hub);

  g.add(wheelHolder);
  rig.wheelDiscs.push(wheelHolder);

  const pointer = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.28, 8),
    brassMat,
  );
  pointer.rotation.x = Math.PI;
  pointer.position.set(0, 2.7, 0.15);
  g.add(pointer);

  const counterBox = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.64, 0.62), darkMat);
  counterBox.position.set(0, 0.32, 0.68);
  g.add(counterBox);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.08, 0.72), brassMat);
  counterTop.position.set(0, 0.66, 0.68);
  g.add(counterTop);

  const btnRing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.08, 18), brassMat);
  btnRing.position.set(0, 0.72, 0.68);
  g.add(btnRing);

  const spinBtn = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 14, 12),
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.45,
      roughness: 0.18,
    }),
  );
  spinBtn.position.set(0, 0.78, 0.68);
  g.add(spinBtn);
  rig.wheelSpinButtons.push(spinBtn);

  const wCanvas = document.createElement('canvas');
  wCanvas.width = 384;
  wCanvas.height = 128;
  paintWheelStatusCanvas(wCanvas, {});
  const wTex = new THREE.CanvasTexture(wCanvas);
  wTex.colorSpace = THREE.SRGBColorSpace;
  wTex.anisotropy = Math.max(1, anisotropy);

  const statusPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(1.56, 0.48),
    new THREE.MeshBasicMaterial({ map: wTex }),
  );
  statusPanel.position.set(0, 0.34, 1.0);
  g.add(statusPanel);
  rig.wheelStatusScreens.push({ canvas: wCanvas, texture: wTex, lastPaintMs: 0, key: '' });

  enableShadows(g);
  rig.colliders.push({ kind: 'box', x: wx, z: wz + 0.34, hw: 1.15, hd: 0.92 });
  const target: InteractTarget = { kind: 'station', station: 'wheel', label: 'Spin Lucky Wheel', wx, wz: wz + 0.6 };
  tagInteract(g, target);
  rig.interactables.push({ target, root: g });
  return g;
}

export function buildRareSlotMachine3D(
  wx: number,
  wz: number,
  anisotropy: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 1.9, shadowTex);

  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.52 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x064e3b, roughness: 0.3, metalness: 0.62 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.22, metalness: 0.88 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.18, metalness: 0.92 });
  const reelTex = createSlotReelTexture(anisotropy);
  const reelMat = new THREE.MeshStandardMaterial({ map: reelTex, roughness: 0.28, metalness: 0.14 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.18, 1.38), plinthMat);
  plinth.position.y = 0.09;
  g.add(plinth);

  [-1.08, 0, 1.08].forEach(ox => {
    const cab = new THREE.Group();
    cab.position.set(ox, 0.18, 0);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.45, 0.8), bodyMat);
    lower.position.y = 0.725;
    cab.add(lower);

    const trimBand = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.84), brassMat);
    trimBand.position.y = 0.78;
    cab.add(trimBand);

    const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.54, 0.08), chromeMat);
    screenBezel.position.set(0, 1.12, 0.41);
    cab.add(screenBezel);

    for (let r = -1; r <= 1; r++) {
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 18), reelMat);
      reel.rotation.z = Math.PI / 2;
      reel.position.set(r * 0.21, 1.12, 0.39);
      cab.add(reel);
      rig.slotReels.push(reel);
    }

    const leverPivot = new THREE.Group();
    leverPivot.position.set(0.49, 0.94, 0.05);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10), chromeMat);
    hub.rotation.z = Math.PI / 2;
    leverPivot.add(hub);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.54, 8), chromeMat);
    arm.position.set(0, 0.27, 0);
    leverPivot.add(arm);

    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.18, metalness: 0.25 }),
    );
    knob.position.set(0, 0.55, 0);
    leverPivot.add(knob);

    cab.add(leverPivot);
    rig.slotLevers.push(leverPivot);

    g.add(cab);
  });

  const sCanvas = document.createElement('canvas');
  sCanvas.width = 384;
  sCanvas.height = 176;
  paintSlotDisplayCanvas(sCanvas, { nowMs: Date.now() });
  const sTex = new THREE.CanvasTexture(sCanvas);
  sTex.colorSpace = THREE.SRGBColorSpace;
  sTex.anisotropy = Math.max(1, anisotropy);

  const marqueeFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.98, 0.94, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.8 }),
  );
  marqueeFrame.position.set(0, 2.28, 0);
  g.add(marqueeFrame);

  const marqueeFace = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 0.78),
    new THREE.MeshBasicMaterial({ map: sTex }),
  );
  marqueeFace.position.set(0, 2.28, 0.075);
  g.add(marqueeFace);
  rig.slotScreens.push({ canvas: sCanvas, texture: sTex, lastPaintMs: 0, key: '' });

  enableShadows(g);
  rig.colliders.push({ kind: 'box', x: wx, z: wz, hw: 1.82, hd: 0.72 });
  const target: InteractTarget = { kind: 'station', station: 'slots', label: 'Play Rare Slots', wx, wz };
  tagInteract(g, target);
  rig.interactables.push({ target, root: g });
  return g;
}

export function buildWallAtm3D(
  wx: number,
  wz: number,
  anisotropy: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 1.35, shadowTex);

  const slateMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.82 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.24, metalness: 0.88 });
  const emeraldLedMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.85,
  });

  const recess = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.75, 0.48), slateMat);
  recess.position.set(0, 1.375, -0.02);
  g.add(recess);

  for (const px of [-0.92, 0.92]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.78, 0.56), goldMat);
    pil.position.set(px, 1.39, 0.02);
    g.add(pil);
  }

  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.05, 0.64), steelMat);
  consoleBox.position.set(0, 0.525, 0.16);
  g.add(consoleBox);

  const keypad = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 0.34), slateMat);
  keypad.position.set(-0.22, 1.06, 0.34);
  keypad.rotation.x = 0.25;
  g.add(keypad);

  const cardSlot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.12), emeraldLedMat);
  cardSlot.position.set(0.45, 1.12, 0.42);
  g.add(cardSlot);

  const cashTray = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.08), slateMat);
  cashTray.position.set(0, 0.72, 0.48);
  g.add(cashTray);

  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 320;
  screenCanvas.height = 192;
  paintAtmScreenCanvas(screenCanvas, {
    occupiedBy: null,
    busy: false,
    pulseTs: Date.now(),
    nowMs: Date.now(),
  });
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = Math.max(1, anisotropy);

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.84, 0.08), goldMat);
  bezel.position.set(0, 1.66, 0.22);
  g.add(bezel);

  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 0.72),
    new THREE.MeshBasicMaterial({ map: screenTex }),
  );
  screenMesh.position.set(0, 1.66, 0.27);
  g.add(screenMesh);

  rig.atmScreens.push({ canvas: screenCanvas, texture: screenTex, lastPaintMs: 0 });

  const sign = makeSignBoard('BALLRUN ATM', '+5% DAILY INTEREST', '#e5c158', '#082f49', 1.72, 0.48, anisotropy);
  sign.position.set(0, 2.48, 0.26);
  g.add(sign);

  enableShadows(g);
  rig.colliders.push({ kind: 'box', x: wx, z: wz + 0.14, hw: 1.0, hd: 0.44 });
  const target: InteractTarget = { kind: 'bank', label: 'Use Bank ATM', wx, wz: wz + 0.85 };
  tagInteract(g, target);
  rig.interactables.push({ target, root: g });
  return g;
}

export function syncAtmScreens3D(rig: AnimatedWorldRig, status: AtmLockStatus, nowMs: number) {
  for (const scr of rig.atmScreens) {
    if (nowMs - scr.lastPaintMs < (status.busy ? 180 : 450)) continue;
    scr.lastPaintMs = nowMs;
    paintAtmScreenCanvas(scr.canvas, {
      occupiedBy: status.occupiedBy,
      busy: status.busy,
      state: status.state,
      pulseTs: status.pulseTs,
      nowMs,
    });
    scr.texture.needsUpdate = true;
  }
}

export function buildTableDrink3D(kind: string): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'coffee') {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.06, 0.15, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22 }),
    );
    cup.position.y = 0.075;
    g.add(cup);
    const espresso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.02, 14),
      new THREE.MeshStandardMaterial({ color: 0x3b1806, roughness: 0.28 }),
    );
    espresso.position.y = 0.152;
    g.add(espresso);
  } else if (kind === 'mojito') {
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.065, 0.22, 14),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x059669,
        emissiveIntensity: 0.2,
        roughness: 0.12,
        transparent: true,
        opacity: 0.84,
      }),
    );
    glass.position.y = 0.11;
    g.add(glass);
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.18, 6),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e }),
    );
    straw.position.set(0.03, 0.22, 0);
    straw.rotation.z = -0.3;
    g.add(straw);
  } else {
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.075, 0.2, 14),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.18, transparent: true, opacity: 0.9 }),
    );
    mug.position.y = 0.1;
    g.add(mug);
    const foam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.05, 14),
      new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.72 }),
    );
    foam.position.y = 0.21;
    g.add(foam);
  }
  return g;
}

const BARTENDER_EQ = {
  head: 'none',
  eyes: 'none',
  mouth: 'none',
  neck: 'none',
  hands: 'none',
  shoes: 'none',
  wings: 'none',
};

function paintBartenderBillboard(
  cv: HTMLCanvasElement,
  animTicks: number,
  isMoving: boolean,
  isBusy: boolean,
  facing: 1 | -1,
) {
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, cv.width, cv.height);
  drawRunnerCharacter(ctx, cv.width / 2, cv.height - 26, {
    skinId: 'default',
    equipped: BARTENDER_EQ,
    scale: 1.85,
    animTime: animTicks,
    running: isMoving,
    facing,
    bartenderSuit: true,
    bartenderBusy: isBusy,
  });
}

export function buildHappyHourBar3D(
  wx: number,
  wz: number,
  label: string,
  anisotropy: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 2.35, shadowTex);

  const woodTex = createWoodGrainTexture('#2a1208', '#4f2412', anisotropy);
  const marbleTopTex = createMarbleTexture([24, 30, 38], [180, 152, 92], anisotropy);
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.45, metalness: 0.12 });
  const topMat = new THREE.MeshStandardMaterial({ map: marbleTopTex, roughness: 0.18, metalness: 0.14 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.22, metalness: 0.88 });

  const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.86, 0.9), woodMat);
  counter.position.set(0, 0.43, 0.36);
  g.add(counter);

  // Behind-bar riser platform so the bartender stands tall & clearly visible above counter top
  const riser = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.28, 0.78), woodMat);
  riser.position.set(0, 0.14, -0.28);
  g.add(riser);

  // Fluted vertical mahogany pilasters along bar front
  for (const px of [-1.95, -0.65, 0.65, 1.95]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.96), woodMat);
    pil.position.set(px, 0.425, 0.36);
    g.add(pil);
  }

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(4.42, 0.1, 1.12), topMat);
  counterTop.position.set(0, 0.9, 0.36);
  g.add(counterTop);

  // Warm under-lip glow accent under bar slab
  const underLed = new THREE.Mesh(
    new THREE.BoxGeometry(4.15, 0.03, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xd97706, emissiveIntensity: 0.95 }),
  );
  underLed.position.set(0, 0.84, 0.84);
  g.add(underLed);

  // Brass foot rail
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 4.15, 12), brassMat);
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, 0.18, 0.92);
  g.add(rail);

  // Back bar liquor cabinet + backlit display shelves
  const backRack = new THREE.Mesh(new THREE.BoxGeometry(3.85, 1.95, 0.42), woodMat);
  backRack.position.set(0, 0.975, -0.88);
  g.add(backRack);

  const shelfGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.45, 0.9),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0xb45309,
      emissiveIntensity: 0.25,
      roughness: 0.4,
    }),
  );
  shelfGlow.position.set(0, 1.48, -0.66);
  g.add(shelfGlow);

  const bottleColors = [0x0284c7, 0x15803d, 0xd97706, 0xbe123c, 0x7e22ce, 0xb45309];
  for (let i = 0; i < 6; i++) {
    const bMat = new THREE.MeshStandardMaterial({
      color: bottleColors[i],
      emissive: bottleColors[i],
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.86,
    });
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.34, 10), bMat);
    bottle.position.set(-1.35 + i * 0.54, 1.38, -0.72);
    g.add(bottle);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.12, 8), bMat);
    neck.position.set(-1.35 + i * 0.54, 1.6, -0.72);
    g.add(neck);
  }

  // Twin brass draft tap towers positioned cleanly on left edge (off-center so bartender stays visible)
  for (const tx of [-1.65, -1.35]) {
    const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.06, 0.36, 10), brassMat);
    tap.position.set(tx, 1.13, 0.34);
    g.add(tap);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.016, 0.14, 8), woodMat);
    handle.position.set(tx, 1.35, 0.36);
    handle.rotation.x = 0.25;
    g.add(handle);
  }

  const espressoBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.36, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.22, metalness: 0.85 }),
  );
  espressoBox.position.set(1.48, 1.13, 0.36);
  g.add(espressoBox);

  const sign = makeSignBoard(label, 'SIT AT BAR TO ORDER', '#7dd3fc', '#0f172a', 3.0, 0.62, anisotropy);
  sign.position.set(0, 2.48, -0.68);
  g.add(sign);

  // Animated Black-Suit Stickman Bartender NPC elevated onto riser platform (y = 0.28)
  const bRoot = new THREE.Group();
  bRoot.position.set(0, 0.28, -0.28);
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 280;
  bCanvas.height = 300;
  paintBartenderBillboard(bCanvas, 0, false, false, 1);
  const bTex = new THREE.CanvasTexture(bCanvas);
  bTex.colorSpace = THREE.SRGBColorSpace;
  const bGeo = new THREE.PlaneGeometry(1.65, 1.78);
  bGeo.translate(0, 0.89, 0);
  const bMesh = new THREE.Mesh(
    bGeo,
    new THREE.MeshBasicMaterial({ map: bTex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide }),
  );
  bMesh.renderOrder = 4;
  bRoot.add(bMesh);
  g.add(bRoot);

  rig.bartenders.push({
    root: bRoot,
    mesh: bMesh,
    canvas: bCanvas,
    texture: bTex,
    homeX: wx,
    barZ: wz - 0.28,
    currentX: wx,
    targetX: wx,
    servingUntilMs: 0,
    lastDrawMs: 0,
    facingSide: 1,
  });

  enableShadows(g);
  rig.colliders.push({ kind: 'box', x: wx, z: wz - 0.08, hw: 2.25, hd: 1.02 });
  const target: InteractTarget = { kind: 'station', station: 'bar', label: `Order at ${label}`, wx, wz: wz + 0.85 };
  tagInteract(g, target);
  rig.interactables.push({ target, root: g });
  return g;
}

function createCheckeredLineTexture(anisotropy: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 256;
  const ctx = cv.getContext('2d')!;
  const sq = 16;
  for (let y = 0; y < cv.height; y += sq) {
    for (let x = 0; x < cv.width; x += sq) {
      const dark = ((x / sq + y / sq) % 2) === 0;
      ctx.fillStyle = dark ? '#0f172a' : '#f8fafc';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  return tex;
}

export function buildBallRaceTrack3D(
  wx: number,
  wz: number,
  anisotropy: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 2.8, shadowTex);

  const trackW = 5.35;
  const trackD = 2.95;
  const startX = -1.98;
  const finishX = 1.98;

  const obsidianMat = new THREE.MeshStandardMaterial({ color: 0x070b14, roughness: 0.28, metalness: 0.88 });
  const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.22, metalness: 0.9 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.12, metalness: 0.96 });
  const neonTrimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.05,
    roughness: 0.15,
    metalness: 0.85,
  });
  const glassCanopyMat = new THREE.MeshStandardMaterial({
    color: 0x0c4a6e,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
  });

  // Multi-tier cyber-stadium base plinth & recessed track floor
  const lowerSkirt = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.42, 0.16, trackD + 0.42), obsidianMat);
  lowerSkirt.position.y = 0.08;
  g.add(lowerSkirt);

  const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.24, 0.2, trackD + 0.24), titaniumMat);
  basePlinth.position.y = 0.26;
  g.add(basePlinth);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.05, trackD), obsidianMat);
  deck.position.y = 0.37;
  g.add(deck);

  // Glowing side edge rails & corner beacon pillars
  for (const rz of [-trackD / 2 - 0.04, trackD / 2 + 0.04]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.12, 0.14, 0.07), chromeMat);
    rail.position.set(0, 0.42, rz);
    g.add(rail);

    const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.04, 0.03), neonTrimMat);
    lightStrip.position.set(0, 0.5, rz);
    g.add(lightStrip);
  }
  for (const [cx, cz] of [
    [-trackW / 2 - 0.05, -trackD / 2 - 0.05],
    [trackW / 2 + 0.05, -trackD / 2 - 0.05],
    [-trackW / 2 - 0.05, trackD / 2 + 0.05],
    [trackW / 2 + 0.05, trackD / 2 + 0.05],
  ]) {
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.62, 10), chromeMat);
    pylon.position.set(cx, 0.31, cz);
    g.add(pylon);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), neonTrimMat);
    tip.position.set(cx, 0.64, cz);
    g.add(tip);
  }

  // 4 Neon Racing Channels + Brushed Chrome Lane Dividers
  const laneZCoords = [-0.81, -0.27, 0.27, 0.81];
  const ballDefs: Array<{ colorName: 'Red' | 'Blue' | 'Lime' | 'Gold'; hex: number; laneOffset: number }> = [
    { colorName: 'Red', hex: 0xef4444, laneOffset: 0 },
    { colorName: 'Blue', hex: 0x38bdf8, laneOffset: 1 },
    { colorName: 'Lime', hex: 0x22c55e, laneOffset: 2 },
    { colorName: 'Gold', hex: 0xfacc15, laneOffset: 3 },
  ];

  ballDefs.forEach((def, idx) => {
    const lz = laneZCoords[idx];
    const laneFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(finishX - startX + 0.45, 0.38),
      new THREE.MeshStandardMaterial({
        color: 0x090f1d,
        emissive: def.hex,
        emissiveIntensity: 0.22,
        roughness: 0.25,
        metalness: 0.75,
      }),
    );
    laneFloor.rotation.x = -Math.PI / 2;
    laneFloor.position.set(0, 0.398, lz);
    g.add(laneFloor);

    // Dual neon guide strips along each lane
    for (const sz of [-0.17, 0.17]) {
      const guide = new THREE.Mesh(
        new THREE.BoxGeometry(finishX - startX + 0.42, 0.015, 0.02),
        new THREE.MeshStandardMaterial({ color: def.hex, emissive: def.hex, emissiveIntensity: 0.95 }),
      );
      guide.position.set(0, 0.404, lz + sz);
      g.add(guide);
    }
  });

  // Metallic lane dividers + glowing telemetry track ticks
  for (const dz of [-0.54, 0, 0.54]) {
    const divider = new THREE.Mesh(new THREE.BoxGeometry(finishX - startX + 0.35, 0.045, 0.045), titaniumMat);
    divider.position.set(0, 0.415, dz);
    g.add(divider);
  }
  for (let tx = -1.2; tx <= 1.2; tx += 0.8) {
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.006, 2.18),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 }),
    );
    tick.position.set(tx, 0.402, 0);
    g.add(tick);
  }

  // Transparent Curved Cyber Canopy Ribs over Mid-Track
  for (const ax of [-0.85, 0, 0.85]) {
    const archRib = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.025, 8, 28, Math.PI),
      chromeMat,
    );
    archRib.rotation.y = Math.PI / 2;
    archRib.position.set(ax, 0.44, 0);
    g.add(archRib);
  }
  const glassTunnel = new THREE.Mesh(
    new THREE.CylinderGeometry(1.16, 1.16, 2.0, 24, 1, true, 0, Math.PI),
    glassCanopyMat,
  );
  glassTunnel.rotation.z = Math.PI / 2;
  glassTunnel.position.set(0, 0.44, 0);
  g.add(glassTunnel);

  // Sleek Start Gate Portal Arch
  for (const pz of [-1.22, 1.22]) {
    const pMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 1.15, 12), titaniumMat);
    pMesh.position.set(startX, 0.94, pz);
    g.add(pMesh);
  }
  const startArchTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 2.58), neonTrimMat);
  startArchTop.position.set(startX, 1.54, 0);
  g.add(startArchTop);

  const startBanner = makeSignBoard('CYBER', 'LAUNCH', '#38bdf8', '#020617', 2.2, 0.32, anisotropy);
  startBanner.rotation.y = Math.PI / 2;
  startBanner.position.set(startX, 1.54, 0);
  g.add(startBanner);

  // Sleek Holographic Finish Portal Arch + Checker Laser Line
  const finishCheckerTex = createCheckeredLineTexture(anisotropy);
  const finishLinePad = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 2.26),
    new THREE.MeshBasicMaterial({ map: finishCheckerTex }),
  );
  finishLinePad.rotation.x = -Math.PI / 2;
  finishLinePad.position.set(finishX, 0.405, 0);
  g.add(finishLinePad);

  const finishGlowMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 1.05,
    metalness: 0.85,
  });
  for (const pz of [-1.22, 1.22]) {
    const pMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.25, 12), titaniumMat);
    pMesh.position.set(finishX, 0.99, pz);
    g.add(pMesh);
  }
  const finishArchTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 2.58), finishGlowMat);
  finishArchTop.position.set(finishX, 1.64, 0);
  g.add(finishArchTop);

  const finishBanner = makeSignBoard('FINISH', 'CHAMPS', '#4ade80', '#022c22', 2.2, 0.32, anisotropy);
  finishBanner.rotation.y = Math.PI / 2;
  finishBanner.position.set(finishX, 1.64, 0);
  g.add(finishBanner);

  // Futuristic Chrome Racing Spheres with Glowing Equatorial Gyro Ring & Inner Core
  ballDefs.forEach((def, i) => {
    const lz = laneZCoords[i];
    const ballGroup = new THREE.Group();
    ballGroup.position.set(startX, 0.57, lz);

    const outerGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.165, 24, 24),
      new THREE.MeshStandardMaterial({
        color: def.hex,
        emissive: def.hex,
        emissiveIntensity: 0.42,
        roughness: 0.06,
        metalness: 0.92,
      }),
    );
    ballGroup.add(outerGlass);

    const gyroRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.172, 0.022, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    gyroRing.rotation.y = Math.PI / 2;
    ballGroup.add(gyroRing);

    const eqRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.016, 8, 24),
      new THREE.MeshStandardMaterial({ color: def.hex, emissive: def.hex, emissiveIntensity: 1.2 }),
    );
    ballGroup.add(eqRing);

    g.add(ballGroup);

    rig.raceBalls.push({
      mesh: ballGroup,
      color: def.colorName,
      startX,
      finishX,
      laneZ: lz,
      phase: i * 1.3,
      laneOffset: lz,
    });
  });

  // Brushed Chrome Scoreboard Columns + Floating Digital Stadium Display
  for (const sx of [-1.15, 1.15]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.78, 12), chromeMat);
    post.position.set(sx, 1.18, -1.32);
    g.add(post);
  }

  const rCanvas = document.createElement('canvas');
  rCanvas.width = 480;
  rCanvas.height = 168;
  paintBallRaceBoardCanvas(rCanvas, {
    status: 'idle',
    secondsLeft: 0,
    leader: null,
    betCount: 0,
    readyCount: 0,
    totalBlue: 0,
    multiplier: 4,
    winner: null,
  });
  const rTex = new THREE.CanvasTexture(rCanvas);
  rTex.colorSpace = THREE.SRGBColorSpace;
  rTex.anisotropy = Math.max(1, anisotropy);

  const boardFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.82, 0.98, 0.14),
    titaniumMat,
  );
  boardFrame.position.set(0, 2.08, -1.32);
  g.add(boardFrame);

  const boardTrim = new THREE.Mesh(
    new THREE.BoxGeometry(2.88, 1.04, 0.08),
    neonTrimMat,
  );
  boardTrim.position.set(0, 2.08, -1.32);
  g.add(boardTrim);

  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(2.68, 0.88), new THREE.MeshBasicMaterial({ map: rTex }));
  boardFace.position.set(0, 2.08, -1.245);
  g.add(boardFace);
  const backFace = boardFace.clone();
  backFace.position.z = -1.395;
  backFace.rotation.y = Math.PI;
  g.add(backFace);

  rig.raceScreens.push({ canvas: rCanvas, texture: rTex, lastPaintMs: 0, key: '' });

  enableShadows(g);
  rig.colliders.push({ kind: 'box', x: wx, z: wz, hw: 2.58, hd: 1.48 });
  const target: InteractTarget = {
    kind: 'station',
    station: 'minirace',
    label: 'Cyber Ball Race Arena (Min 100 💎)',
    wx,
    wz,
  };
  tagInteract(g, target);
  rig.interactables.push({ target, root: g });
  return g;
}

export function buildDiceTable3D(
  wx: number,
  wz: number,
  anisotropy: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 1.85, shadowTex);

  const woodTex = createWoodGrainTexture('#2e1307', '#542611', anisotropy);
  const feltTex = createFeltBaizeTexture('#14532d', '#d4af37', anisotropy);
  const leatherTex = createLeatherTexture('#1e1510', '#3d2a1f', anisotropy);

  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.42, metalness: 0.15 });
  const feltMat = new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.9, metalness: 0.02 });
  const bumperMat = new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.56, metalness: 0.08 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.24, metalness: 0.86 });

  const diceMats = [1, 2, 3, 4, 5, 6].map(
    p => new THREE.MeshStandardMaterial({ map: createDiceFaceTexture(p, anisotropy), roughness: 0.22, metalness: 0.08 }),
  );

  // Turned pedestal + brass collar
  const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 0.16, 20), woodMat);
  pedBase.position.y = 0.08;
  g.add(pedBase);

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.64, 0.72, 20), woodMat);
  ped.position.y = 0.48;
  g.add(ped);

  const rail = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.62, 0.22, 28), woodMat);
  rail.scale.set(1.25, 1, 0.82);
  rail.position.y = 0.9;
  g.add(rail);

  const padRail = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.11, 12, 32), bumperMat);
  padRail.rotation.x = Math.PI / 2;
  padRail.scale.set(1.25, 0.82, 1);
  padRail.position.y = 1.03;
  g.add(padRail);

  const felt = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 0.24, 28), feltMat);
  felt.scale.set(1.25, 1, 0.82);
  felt.position.y = 0.92;
  g.add(felt);

  // Brass inlay ring
  const inlay = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.02, 8, 32), brassMat);
  inlay.rotation.x = Math.PI / 2;
  inlay.scale.set(1.25, 0.82, 1);
  inlay.position.y = 1.05;
  g.add(inlay);

  // 2 Realistic 6-pip ivory dice
  [-0.36, 0.36].forEach((ox, idx) => {
    const die = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), diceMats);
    die.position.set(ox, 1.38, 0);
    die.rotation.set(idx * 0.6, idx * 0.9, 0.4);
    g.add(die);
    rig.diceMeshes.push(die);
  });

  const sign = makeSignBoard('CASINO DICE', 'HIGH · LOW · LUCKY 7', '#f472b6', '#2e1065', 2.4, 0.56, anisotropy);
  sign.position.set(0, 2.25, 0);
  g.add(sign);

  enableShadows(g);
  rig.colliders.push({ kind: 'box', x: wx, z: wz, hw: 1.95, hd: 1.32 });
  const target: InteractTarget = { kind: 'station', station: 'dice', label: 'Play Casino Dice', wx, wz };
  tagInteract(g, target);
  rig.interactables.push({ target, root: g });
  return g;
}

export function buildRouletteTable3D(
  wx: number,
  wz: number,
  anisotropy: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 1.85, shadowTex);

  const woodTex = createWoodGrainTexture('#290910', '#4f1722', anisotropy);
  const feltTex = createFeltBaizeTexture('#7f1d1d', '#d4af37', anisotropy);
  const leatherTex = createLeatherTexture('#1a0a0e', '#38151d', anisotropy);

  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.38, metalness: 0.16 });
  const feltMat = new THREE.MeshStandardMaterial({ map: feltTex, roughness: 0.88, metalness: 0.03 });
  const bumperMat = new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.54, metalness: 0.08 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.22, metalness: 0.88 });
  const dialTex = createRouletteDialTexture(anisotropy);

  const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.84, 0.16, 20), woodMat);
  pedBase.position.y = 0.08;
  g.add(pedBase);

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.64, 0.7, 20), woodMat);
  ped.position.y = 0.46;
  g.add(ped);

  const tableBase = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.56, 0.2, 28), woodMat);
  tableBase.scale.set(1.22, 1, 0.88);
  tableBase.position.y = 0.88;
  g.add(tableBase);

  const padRail = new THREE.Mesh(new THREE.TorusGeometry(1.46, 0.11, 12, 32), bumperMat);
  padRail.rotation.x = Math.PI / 2;
  padRail.scale.set(1.22, 0.88, 1);
  padRail.position.y = 1.0;
  g.add(padRail);

  const felt = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.36, 0.22, 28), feltMat);
  felt.scale.set(1.22, 1, 0.88);
  felt.position.y = 0.9;
  g.add(felt);

  // Recessed walnut roulette bowl + spinning rotor
  const bowlRim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.075, 12, 32), woodMat);
  bowlRim.rotation.x = Math.PI / 2;
  bowlRim.position.y = 1.06;
  g.add(bowlRim);

  const rotor = new THREE.Group();
  rotor.position.set(0, 1.05, 0);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.055, 10, 32), brassMat);
  rim.rotation.x = Math.PI / 2;
  rotor.add(rim);

  const wheelPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.73, 0.73, 0.08, 32),
    new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.3, metalness: 0.16 }),
  );
  rotor.add(wheelPlate);

  const turret = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.32, 12), brassMat);
  turret.position.y = 0.18;
  rotor.add(turret);

  // Crossed brass turret handles
  for (const rotY of [0, Math.PI / 2]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.32, 8), brassMat);
    bar.rotation.z = Math.PI / 2;
    bar.rotation.y = rotY;
    bar.position.y = 0.26;
    rotor.add(bar);
  }

  g.add(rotor);
  rig.rouletteRotors.push(rotor);

  const sign = makeSignBoard('ROULETTE', 'RED · BLACK · ZERO', '#fb7185', '#3b0716', 2.2, 0.56, anisotropy);
  sign.position.set(0, 2.25, 0);
  g.add(sign);

  enableShadows(g);
  rig.colliders.push({ kind: 'box', x: wx, z: wz, hw: 1.88, hd: 1.38 });
  const target: InteractTarget = { kind: 'station', station: 'roulette', label: 'Play Roulette', wx, wz };
  tagInteract(g, target);
  rig.interactables.push({ target, root: g });
  return g;
}


export function buildCoinFlipTable3D(
  spot: WorldCoinFlipSpot,
  anisotropy: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();

  const tableBase = new THREE.Group();
  tableBase.position.set(spot.x, 0, spot.y);
  addContactShadow(tableBase, 0.95, shadowTex);

  const woodTex = createWoodGrainTexture('#1e130c', '#3d2518', anisotropy);
  const marbleTopTex = createMarbleTexture([28, 34, 46], [190, 165, 105], anisotropy);
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.4, metalness: 0.22 });
  const marbleMat = new THREE.MeshStandardMaterial({ map: marbleTopTex, roughness: 0.22, metalness: 0.14 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.22, metalness: 0.88 });

  const pedFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.08, 16), brassMat);
  pedFoot.position.y = 0.04;
  tableBase.add(pedFoot);

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.68, 14), woodMat);
  ped.position.y = 0.38;
  tableBase.add(ped);

  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.1, 24), marbleMat);
  top.position.y = 0.76;
  tableBase.add(top);

  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.04, 8, 28), brassMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.78;
  tableBase.add(trim);

  const hTex = createCoinFaceTexture('H', anisotropy);
  const tTex = createCoinFaceTexture('T', anisotropy);
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 24), [
    brassMat,
    new THREE.MeshStandardMaterial({ map: hTex, roughness: 0.24, metalness: 0.48 }),
    new THREE.MeshStandardMaterial({ map: tTex, roughness: 0.24, metalness: 0.48 }),
  ]);
  coin.rotation.x = Math.PI / 2;
  coin.position.y = 1.25;
  tableBase.add(coin);
  g.add(tableBase);

  const headsMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0x78350f,
    emissiveIntensity: 0.28,
    roughness: 0.44,
    metalness: 0.18,
  });
  const tailsMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x075985,
    emissiveIntensity: 0.28,
    roughness: 0.44,
    metalness: 0.18,
  });

  const buildFlipStool = (sx: number, sy: number, side: 'heads' | 'tails', mat: THREE.MeshStandardMaterial) => {
    const sg = new THREE.Group();
    sg.position.set(sx, 0, sy);
    addContactShadow(sg, 0.45, shadowTex);

    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.05, 16), brassMat);
    basePlate.position.y = 0.025;
    sg.add(basePlate);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.44, 12), brassMat);
    pole.position.y = 0.24;
    sg.add(pole);

    const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 8, 20), brassMat);
    footRing.rotation.x = Math.PI / 2;
    footRing.position.y = 0.18;
    sg.add(footRing);

    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.12, 18), mat);
    cushion.position.y = 0.48;
    sg.add(cushion);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.025, 8, 22), mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    sg.add(ring);

    const target: InteractTarget = {
      kind: 'coinflip',
      tableId: spot.tableId,
      side,
      x: sx,
      y: sy,
      label: `Sit ${spot.tableId.toUpperCase()} (${side.toUpperCase()})`,
      wx: sx,
      wz: sy,
    };
    tagInteract(sg, target);
    rig.interactables.push({ target, root: sg });
    rig.colliders.push({ kind: 'circle', x: sx, z: sy, r: 0.34, tag: `coinflip:${spot.tableId}:${side}` });
    g.add(sg);
  };

  rig.colliders.push({ kind: 'circle', x: spot.x, z: spot.y, r: 0.72 });
  buildFlipStool(spot.headsX, spot.headsY, 'heads', headsMat);
  buildFlipStool(spot.tailsX, spot.tailsY, 'tails', tailsMat);

  rig.coinFlipNodes.push({ tableId: spot.tableId, coin, headsMat, tailsMat });
  enableShadows(g);
  return g;
}

export function buildSeat3D(
  seat: WorldSeatDef,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(seat.x, 0, seat.y);
  addContactShadow(g, 0.48, shadowTex);

  if (seat.isBar) {
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.2, metalness: 0.88 });
    const leatherTex = createLeatherTexture('#1e3a5f', '#0f233d', 2);
    const leather = new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.56, metalness: 0.06 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.05, 16), chrome);
    base.position.y = 0.025;
    g.add(base);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.56, 12), chrome);
    stem.position.y = 0.3;
    g.add(stem);

    const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 8, 18), chrome);
    footRing.rotation.x = Math.PI / 2;
    footRing.position.y = 0.22;
    g.add(footRing);

    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.12, 18), leather);
    top.position.y = 0.6;
    g.add(top);
  } else {
    const wood = new THREE.MeshStandardMaterial({ color: 0x261710, roughness: 0.45, metalness: 0.15 });
    const isPrem = seat.tableId === 'premium';
    const leatherTex = createLeatherTexture(isPrem ? '#7c2d12' : '#1e3a5f', '#0f172a', 2);
    const cushion = new THREE.MeshStandardMaterial({
      map: leatherTex,
      roughness: 0.62,
      metalness: 0.06,
    });

    // 4 tapered walnut legs
    for (const [lx, lz] of [[-0.27, -0.25], [0.27, -0.25], [-0.27, 0.25], [0.27, 0.25]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.022, 0.18, 8), wood);
      leg.position.set(lx, 0.09, lz);
      g.add(leg);
    }

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 0.66), wood);
    base.position.y = 0.2;
    g.add(base);

    const seatPad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.6), cushion);
    seatPad.position.y = 0.31;
    g.add(seatPad);

    const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.52, 0.14), cushion);
    backRest.position.set(0, 0.58, -0.25);
    backRest.rotation.x = -0.08;
    g.add(backRest);

    [-0.31, 0.31].forEach(ax => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.34, 0.62), cushion);
      arm.position.set(ax, 0.44, 0);
      g.add(arm);
    });
  }

  enableShadows(g);
  rig.colliders.push({ kind: 'circle', x: seat.x, z: seat.y, r: seat.isBar ? 0.32 : 0.38, tag: `seat:${seat.id}` });
  const target: InteractTarget = {
    kind: 'seat',
    seatId: seat.id,
    x: seat.x,
    y: seat.y,
    tableId: seat.tableId,
    label: `Sit (${seat.label})`,
    wx: seat.x,
    wz: seat.y,
  };
  tagInteract(g, target);
  rig.interactables.push({ target, root: g });
  return g;
}

export function buildTealGlassTable3D(
  wx: number,
  wz: number,
  shadowTex: THREE.Texture,
  rig?: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 0.9, shadowTex);

  const brass = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.88 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.64,
  });

  [
    [-0.55, -0.35],
    [0.55, -0.35],
    [-0.55, 0.35],
    [0.55, 0.35],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.028, 0.55, 10), brass);
    leg.position.set(lx, 0.275, lz);
    g.add(leg);
  });

  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 1.0), glass);
  slab.position.y = 0.58;
  g.add(slab);

  const lampBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.09, 0.06, 12),
    new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.24, metalness: 0.86 }),
  );
  lampBase.position.y = 0.64;
  g.add(lampBase);

  const lamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.11, 0.19, 12),
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.35,
    }),
  );
  lamp.position.y = 0.76;
  g.add(lamp);

  enableShadows(g);
  if (rig) {
    rig.colliders.push({ kind: 'box', x: wx, z: wz, hw: 0.78, hd: 0.52 });
  }
  return g;
}

export function buildCasinoFountain3D(
  wx: number,
  wz: number,
  shadowTex: THREE.Texture,
  rig: AnimatedWorldRig,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);
  addContactShadow(g, 2.55, shadowTex);

  const marbleTex = createMarbleTexture([234, 238, 242], [148, 163, 184], 2, true);
  const marble = new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.24, metalness: 0.1 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.22, metalness: 0.88 });
  const aqua = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x075985,
    emissiveIntensity: 0.26,
    roughness: 0.09,
    metalness: 0.28,
    transparent: true,
    opacity: 0.82,
  });
  const streamMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.08,
    transparent: true,
    opacity: 0.68,
  });
  const glowBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.25,
    roughness: 0.15,
  });

  const outerSkirt = new THREE.Mesh(new THREE.CylinderGeometry(2.02, 2.14, 0.32, 36), marble);
  outerSkirt.position.y = 0.16;
  g.add(outerSkirt);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.16, 14, 40), marble);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.33;
  g.add(rim);

  const goldBand = new THREE.Mesh(new THREE.TorusGeometry(1.96, 0.04, 10, 40), gold);
  goldBand.rotation.x = Math.PI / 2;
  goldBand.position.y = 0.43;
  g.add(goldBand);

  const pool = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.82, 0.2, 36), aqua);
  pool.position.y = 0.21;
  g.add(pool);

  const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.34, 20), marble);
  pedBase.position.y = 0.35;
  g.add(pedBase);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 0.95, 18), marble);
  spire.position.y = 0.86;
  g.add(spire);

  const midCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.14, 18), gold);
  midCollar.position.y = 0.72;
  g.add(midCollar);

  const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.28, 0.24, 28), marble);
  upperBowl.position.y = 1.32;
  g.add(upperBowl);

  const upperGoldRim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.05, 10, 32), gold);
  upperGoldRim.rotation.x = Math.PI / 2;
  upperGoldRim.position.y = 1.44;
  g.add(upperGoldRim);

  const upperWater = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.06, 28), aqua);
  upperWater.position.y = 1.42;
  g.add(upperWater);

  const candStem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.56, 14), gold);
  candStem.position.y = 1.72;
  g.add(candStem);

  const topOrb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 16), glowBulbMat);
  topOrb.position.y = 2.08;
  g.add(topOrb);
  rig.fountainOrbs.push(topOrb);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.42, 8), gold);
    arm.position.set(Math.cos(a) * 0.16, 1.84, Math.sin(a) * 0.16);
    arm.rotation.z = -Math.cos(a) * 0.85;
    arm.rotation.x = Math.sin(a) * 0.85;
    g.add(arm);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 14), glowBulbMat);
    bulb.position.set(Math.cos(a) * 0.34, 1.94, Math.sin(a) * 0.34);
    g.add(bulb);
  }

  const streamCount = 12;
  for (let i = 0; i < streamCount; i++) {
    const a = (i * Math.PI * 2) / streamCount;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(ca * 0.78, 1.43, sa * 0.78),
      new THREE.Vector3(ca * 1.18, 1.24, sa * 1.18),
      new THREE.Vector3(ca * 1.32, 0.32, sa * 1.32),
    );
    const arcGeo = new THREE.TubeGeometry(curve, 12, 0.024, 6, false);
    const arcMesh = new THREE.Mesh(arcGeo, streamMat);
    g.add(arcMesh);
  }

  [0.95, 1.35].forEach((radius, idx) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.025, 8, 36),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: idx === 0 ? 0.76 : 0.48,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.33;
    g.add(ring);
    rig.fountainRings.push(ring);
  });

  const dropCount = 36;
  const dropGeo = new THREE.SphereGeometry(0.034, 6, 6);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.88 });
  const dropInstanced = new THREE.InstancedMesh(dropGeo, dropMat, dropCount);
  dropInstanced.frustumCulled = false;
  const phases = new Float32Array(dropCount);
  const angles = new Float32Array(dropCount);
  const speeds = new Float32Array(dropCount);
  for (let i = 0; i < dropCount; i++) {
    phases[i] = i / dropCount;
    angles[i] = ((i % streamCount) * Math.PI * 2) / streamCount;
    speeds[i] = 0.75 + (i % 5) * 0.11;
  }
  g.add(dropInstanced);
  rig.fountainDroplets.push({ instanced: dropInstanced, count: dropCount, phases, angles, speeds });

  // 4 Sculpted Interior Palms with multi-segment arched fronds in marble/brass planters
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.86 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.56, metalness: 0.04 });
  [
    [-2.4, -2.2],
    [2.4, -2.2],
    [-2.4, 2.2],
    [2.4, 2.2],
  ].forEach(([px, pz]) => {
    const palm = new THREE.Group();
    palm.position.set(px, 0, pz);

    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.38, 14), marble);
    pot.position.y = 0.19;
    palm.add(pot);

    const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 8, 18), gold);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.y = 0.38;
    palm.add(potRim);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 1.85, 10), trunkMat);
    trunk.position.y = 1.1;
    palm.add(trunk);

    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI * 2) / 6;
      const frondCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 2.02, 0),
        new THREE.Vector3(Math.cos(a) * 0.45, 2.22, Math.sin(a) * 0.45),
        new THREE.Vector3(Math.cos(a) * 0.82, 1.72, Math.sin(a) * 0.82),
      );
      const frondGeo = new THREE.TubeGeometry(frondCurve, 8, 0.06, 5, false);
      const frond = new THREE.Mesh(frondGeo, leafMat);
      frond.scale.set(1, 0.45, 1);
      palm.add(frond);
    }
    g.add(palm);
    rig.colliders.push({ kind: 'circle', x: wx + px, z: wz + pz, r: 0.38 });
  });

  rig.colliders.push({ kind: 'circle', x: wx, z: wz, r: 2.08 });
  enableShadows(g);
  return g;
}

export function buildVipStage3D(wx: number, wz: number, anisotropy: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(wx, 0, wz);

  const stageTex = createWoodGrainTexture('#6e4811', '#9c681c', anisotropy);
  const stageMat = new THREE.MeshStandardMaterial({ map: stageTex, roughness: 0.34, metalness: 0.32 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.24, metalness: 0.88 });

  const platform = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 3.6), stageMat);
  platform.position.y = 0.07;
  platform.receiveShadow = true;
  g.add(platform);

  // Brass corner stanchion posts framing front stage edge
  for (const sx of [-1.8, 1.8]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.72, 10), brassMat);
    post.position.set(sx, 0.42, 1.72);
    g.add(post);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), brassMat);
    finial.position.set(sx, 0.8, 1.72);
    g.add(finial);
  }

  // Slim brass rear stanchion posts supporting VIP STAGE sign well below North Wall Banner
  for (const sx of [-0.88, 0.88]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, 1.85, 10), brassMat);
    post.position.set(sx, 0.95, -1.68);
    g.add(post);
  }

  const sign = makeSignBoard('VIP STAGE', 'EXCLUSIVE LOUNGE', '#e5c158', '#451a03', 2.2, 0.54, anisotropy);
  sign.position.set(0, 2.05, -1.68);
  g.add(sign);

  return g;
}

export function buildWalkMarker3D(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.36, 24), mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);

  const pillar = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.32, 10),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 }),
  );
  pillar.rotation.x = Math.PI;
  pillar.position.y = 0.42;
  g.add(pillar);
  g.visible = false;
  return g;
}

// ================= COMPOSITE 3D DRESSED STICKMAN & PET RIG =================
export interface AvatarRig3D {
  root: THREE.Group;
  stickmanMesh: THREE.Mesh;
  stickmanCanvas: HTMLCanvasElement;
  stickmanTexture: THREE.CanvasTexture;
  petGroup: THREE.Group | null;
  petTail: THREE.Mesh | null;
  petLegs: THREE.Mesh[];
  petEars: THREE.Mesh[];
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeTexture: THREE.CanvasTexture;
  badgeKey: string;
  appearanceKey: string;
  lastStickDrawMs: number;
  lastX: number;
  lastZ: number;
  facingSide: 1 | -1;
}

function buildAppearanceKey(p: WorldPlayerState): string {
  const eq = p.equipped || {
    head: 'none',
    eyes: 'none',
    mouth: 'none',
    neck: 'none',
    hands: 'none',
    shoes: 'none',
    wings: 'none',
  };
  return `${p.skin}|${p.dog || 'none'}|${eq.head}|${eq.eyes}|${eq.mouth}|${eq.neck}|${eq.hands}|${eq.shoes}|${eq.wings}`;
}

function paintStickmanBillboard(
  cv: HTMLCanvasElement,
  p: WorldPlayerState,
  animTicks: number,
  isMoving: boolean,
  isSeated: boolean,
  facing: 1 | -1,
  drinkCup: { id: string; lift: number } | undefined,
  drunkLevel: number,
) {
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, cv.width, cv.height);
  drawRunnerCharacter(ctx, cv.width / 2, cv.height - 26, {
    skinId: p.skin,
    equipped: p.equipped,
    scale: 1.85,
    animTime: animTicks,
    running: isMoving && !isSeated,
    seated: isSeated,
    drinkCup,
    drunkLevel,
    facing,
  });
}

export function createAvatar3D(
  p: WorldPlayerState,
  isSelf: boolean,
  shadowTex: THREE.Texture,
): AvatarRig3D {
  const root = new THREE.Group();
  root.position.set(p.x, 0, p.y);
  addContactShadow(root, 0.48, shadowTex);

  const stickmanCanvas = document.createElement('canvas');
  stickmanCanvas.width = 280;
  stickmanCanvas.height = 300;
  paintStickmanBillboard(stickmanCanvas, p, 0, false, Boolean(p.sittingAt), 1, undefined, p.drunkLevel || 0);

  const stickmanTexture = new THREE.CanvasTexture(stickmanCanvas);
  stickmanTexture.colorSpace = THREE.SRGBColorSpace;
  stickmanTexture.needsUpdate = true;

  const stickMat = new THREE.MeshBasicMaterial({
    map: stickmanTexture,
    transparent: true,
    alphaTest: 0.04,
    side: THREE.DoubleSide,
  });
  const stickGeo = new THREE.PlaneGeometry(1.65, 1.78);
  stickGeo.translate(0, 0.89, 0);
  const stickmanMesh = new THREE.Mesh(stickGeo, stickMat);
  stickmanMesh.renderOrder = 4;
  root.add(stickmanMesh);

  // Companion 3D Dog Pet with sculpted legs, snout, collar & wagging tail
  let petGroup: THREE.Group | null = null;
  let petTail: THREE.Mesh | null = null;
  const petLegs: THREE.Mesh[] = [];
  const petEars: THREE.Mesh[] = [];
  const dogId = p.dog || 'none';
  if (dogId !== 'none') {
    const dogDef = DOGS.find(d => d.id === dogId) || DOGS[1];
    petGroup = new THREE.Group();
    petGroup.position.set(-0.62, 0, -0.32);
    addContactShadow(petGroup, 0.26, shadowTex);

    const dogBodyMat = new THREE.MeshStandardMaterial({ color: dogDef.color, roughness: 0.55 });
    const dogAccentMat = new THREE.MeshStandardMaterial({ color: dogDef.accent, roughness: 0.4 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4, metalness: 0.25 });

    const pBody = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.36), dogBodyMat);
    pBody.position.y = 0.22;
    petGroup.add(pBody);

    for (const [lx, lz] of [[-0.07, 0.12], [0.07, 0.12], [-0.07, -0.12], [0.07, -0.12]]) {
      const legGeo = new THREE.CylinderGeometry(0.028, 0.024, 0.14, 6);
      legGeo.translate(0, -0.07, 0);
      const leg = new THREE.Mesh(legGeo, dogBodyMat);
      leg.position.set(lx, 0.14, lz);
      petGroup.add(leg);
      petLegs.push(leg);
    }

    const pHead = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), dogBodyMat);
    pHead.position.set(0, 0.34, 0.19);
    petGroup.add(pHead);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.1), dogAccentMat);
    snout.position.set(0, 0.3, 0.31);
    petGroup.add(snout);

    const noseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.03), noseMat);
    nose.position.set(0, 0.325, 0.365);
    petGroup.add(nose);

    for (const ex of [-0.05, 0.05]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.02), noseMat);
      eye.position.set(ex, 0.37, 0.295);
      petGroup.add(eye);
    }

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 12), collarMat);
    collar.rotation.x = Math.PI / 2.4;
    collar.position.set(0, 0.27, 0.14);
    petGroup.add(collar);

    const tagMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.65, roughness: 0.25 });
    const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 8), tagMat);
    tag.rotation.x = Math.PI / 2;
    tag.position.set(0, 0.22, 0.22);
    petGroup.add(tag);

    for (const ex of [-0.08, 0.08]) {
      const earGeo = new THREE.BoxGeometry(0.05, 0.1, 0.05);
      earGeo.translate(0, 0.04, 0);
      const ear = new THREE.Mesh(earGeo, dogAccentMat);
      ear.position.set(ex, 0.43, 0.17);
      petGroup.add(ear);
      petEars.push(ear);
    }

    const tailGeo = new THREE.BoxGeometry(0.042, 0.18, 0.042);
    tailGeo.translate(0, 0.08, 0);
    petTail = new THREE.Mesh(tailGeo, dogAccentMat);
    petTail.position.set(0, 0.26, -0.18);
    petTail.rotation.x = -0.55;
    petGroup.add(petTail);

    root.add(petGroup);
  }

  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, 1.75, 10),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  hitProxy.position.y = 0.9;
  root.add(hitProxy);

  enableShadows(root, false, false);

  const badgeCanvas = document.createElement('canvas');
  badgeCanvas.width = 512;
  badgeCanvas.height = 140;
  paintPlayerBadgeCanvas(badgeCanvas, {
    username: p.username,
    isSelf,
    rank: p.rank,
    showingItemName: p.showingItem?.name,
  });
  const badgeTexture = new THREE.CanvasTexture(badgeCanvas);
  badgeTexture.colorSpace = THREE.SRGBColorSpace;
  const badgeSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: badgeTexture, transparent: true, depthTest: false }),
  );
  badgeSprite.scale.set(2.55, 0.72, 1);
  badgeSprite.position.set(0, 1.98, 0);
  badgeSprite.renderOrder = 20;
  root.add(badgeSprite);

  const target: InteractTarget = { kind: 'player', playerId: p.id, label: p.username, wx: p.x, wz: p.y };
  tagInteract(root, target);

  return {
    root,
    stickmanMesh,
    stickmanCanvas,
    stickmanTexture,
    petGroup,
    petTail,
    petLegs,
    petEars,
    badgeSprite,
    badgeCanvas,
    badgeTexture,
    badgeKey: `${p.username}|${p.rank}|${p.showingItem?.name || ''}|`,
    appearanceKey: buildAppearanceKey(p),
    lastStickDrawMs: 0,
    lastX: p.x,
    lastZ: p.y,
    facingSide: 1,
  };
}

export function isAvatarAppearanceChanged(rig: AvatarRig3D, p: WorldPlayerState): boolean {
  return rig.appearanceKey !== buildAppearanceKey(p);
}

export function syncAvatarBadge3D(
  rig: AvatarRig3D,
  p: WorldPlayerState,
  isSelf: boolean,
  chatText?: string,
  emote?: string,
) {
  const key = `${p.username}|${p.rank}|${p.showingItem?.name || ''}|${chatText || ''}|${emote || ''}`;
  if (rig.badgeKey === key) return;
  rig.badgeKey = key;
  paintPlayerBadgeCanvas(rig.badgeCanvas, {
    username: p.username,
    isSelf,
    rank: p.rank,
    chatText,
    showingItemName: p.showingItem?.name,
    emote,
  });
  rig.badgeTexture.needsUpdate = true;
}

export function getSeatCameraYaw(seatId?: string | null): number {
  const sid = String(seatId || '');
  if (!sid) return 0;
  // CoinFlip tables: heads sits West of table looking East (+X => camYaw = -PI/2); tails sits East looking West (-X => camYaw = +PI/2)
  if (sid.startsWith('cf-')) {
    return sid.endsWith(':heads') ? -Math.PI / 2 : Math.PI / 2;
  }
  // Bar stools face North (-Z) toward bartender & bar counter => camera sits South (+Z) => camYaw = 0
  if (sid.includes('bar')) return 0;
  // South lounge chairs face North (-Z) toward glass table => camYaw = 0
  if (sid === 'c4' || sid === 'c5' || sid === 'c8' || sid === 'c9') return 0;
  // North lounge chairs & casino lounge chairs face South (+Z) toward glass table => camYaw = PI
  if (
    sid === 'c1' ||
    sid === 'c2' ||
    sid === 'c3' ||
    sid === 'c6' ||
    sid === 'c7' ||
    sid === 'cl1' ||
    sid === 'cl2'
  ) {
    return Math.PI;
  }
  return 0;
}

export function animateAvatar3D(
  rig: AvatarRig3D,
  p: WorldPlayerState,
  camYaw: number,
  nowMs: number,
  nowSec: number,
  isMoving: boolean,
  isSeated: boolean,
  drinkState?: { id: string; untilMs: number; expiresPropMs?: number } | null,
  drunkLevel = 0,
  dateNowMs = Date.now(),
) {
  const seatId = p.sittingAt || '';
  if (isSeated) {
    rig.facingSide = seatId.startsWith('cf-') && seatId.endsWith(':tails') ? -1 : 1;
  } else {
    const dx = rig.root.position.x - rig.lastX;
    const dz = rig.root.position.z - rig.lastZ;
    if (Math.hypot(dx, dz) > 0.016) {
      const camRightDot = dx * Math.cos(camYaw) - dz * Math.sin(camYaw);
      if (Math.abs(camRightDot) > 0.01) {
        rig.facingSide = camRightDot >= 0 ? 1 : -1;
      }
    }
  }
  rig.lastX = rig.root.position.x;
  rig.lastZ = rig.root.position.z;

  rig.stickmanMesh.rotation.y = camYaw;
  const seatLift = !isSeated
    ? 0
    : seatId.includes('bar')
      ? 0.12
      : seatId.startsWith('cf-')
        ? -0.05
        : -0.10;
  rig.stickmanMesh.position.y = seatLift;
  rig.badgeSprite.position.y = 1.98 + seatLift;

  let activeDrinkCup: { id: string; lift: number } | undefined;
  if (drinkState) {
    if (drinkState.untilMs > dateNowMs) {
      const remaining = drinkState.untilMs - dateNowMs;
      const total = 4400;
      const elapsed = Math.max(0, total - remaining);
      const prog = Math.min(1, elapsed / total);
      // Smooth 2-sip curve: raise -> sip 1 -> pause -> sip 2 -> rest
      const envelope = prog < 0.12 ? prog / 0.12 : prog > 0.88 ? Math.max(0, (1 - prog) / 0.12) : 1;
      const twoSip = 0.25 + 0.75 * Math.pow(Math.abs(Math.sin(prog * Math.PI * 2)), 0.7);
      const lift = Math.max(0.12, Math.min(1, envelope * twoSip));
      activeDrinkCup = { id: drinkState.id, lift };
    } else if (drinkState.expiresPropMs && drinkState.expiresPropMs > dateNowMs) {
      // Casual held drink cup between sips after finishing main sip animation
      activeDrinkCup = { id: drinkState.id, lift: 0.12 };
    }
  }

  const redrawInterval = isMoving || (drinkState && drinkState.untilMs > dateNowMs) || drunkLevel >= 3 ? 42 : 95;
  if (nowMs - rig.lastStickDrawMs >= redrawInterval) {
    rig.lastStickDrawMs = nowMs;
    paintStickmanBillboard(
      rig.stickmanCanvas,
      p,
      nowSec * 60,
      isMoving,
      isSeated,
      rig.facingSide,
      activeDrinkCup,
      drunkLevel,
    );
    rig.stickmanTexture.needsUpdate = true;
  }

  if (rig.petGroup) {
    const isFlying = Boolean(p.flying);
    const baseYaw = isMoving
      ? camYaw + (rig.facingSide === 1 ? 0.55 : -0.55)
      : camYaw + Math.sin(nowSec * 1.1) * 0.28;
    rig.petGroup.rotation.y = baseYaw;
    if (isFlying) {
      rig.petGroup.position.y = 0.24 + Math.sin(nowSec * 5.2) * 0.14;
      rig.petGroup.rotation.x = Math.sin(nowSec * 3.8) * 0.1;
      rig.petGroup.rotation.z = Math.cos(nowSec * 3.2) * 0.08;
    } else if (isMoving) {
      rig.petGroup.position.y = Math.abs(Math.sin(nowSec * 14)) * 0.1;
      rig.petGroup.rotation.x = Math.sin(nowSec * 14) * 0.08;
      rig.petGroup.rotation.z = Math.cos(nowSec * 7) * 0.06;
    } else {
      const idleHop = Math.max(0, Math.sin(nowSec * 2.2) - 0.88) * 0.65;
      rig.petGroup.position.y = Math.sin(nowSec * 3.6) * 0.018 + idleHop;
      rig.petGroup.rotation.x = 0;
      rig.petGroup.rotation.z = Math.sin(nowSec * 2.4) * 0.03;
    }

    const legFreq = isFlying ? 19 : isMoving ? 16 : 0;
    if (rig.petLegs.length === 4) {
      if (legFreq > 0) {
        const swing = Math.sin(nowSec * legFreq) * (isFlying ? 0.72 : 0.65);
        rig.petLegs[0].rotation.x = swing;
        rig.petLegs[1].rotation.x = -swing;
        rig.petLegs[2].rotation.x = -swing;
        rig.petLegs[3].rotation.x = swing;
      } else {
        const breathe = Math.sin(nowSec * 2.8) * 0.04;
        rig.petLegs[0].rotation.x = breathe;
        rig.petLegs[1].rotation.x = -breathe;
        rig.petLegs[2].rotation.x = -breathe;
        rig.petLegs[3].rotation.x = breathe;
      }
    }

    if (rig.petEars.length === 2) {
      const earBase = isMoving || isFlying ? 0.25 : 0.08;
      const earTwitch = Math.sin(nowSec * (isMoving || isFlying ? 14 : 4.2)) * (isMoving || isFlying ? 0.28 : 0.08);
      rig.petEars[0].rotation.z = -(earBase + earTwitch);
      rig.petEars[1].rotation.z = earBase + earTwitch;
    }

    if (rig.petTail) {
      rig.petTail.rotation.z = Math.sin(nowSec * (isMoving || isFlying ? 20 : 12)) * (isMoving || isFlying ? 0.72 : 0.52);
      rig.petTail.rotation.x = -0.55 + Math.cos(nowSec * (isMoving || isFlying ? 14 : 6)) * 0.14;
    }
  }
}

const _dropDummy = new THREE.Object3D();

export function animateFountainDroplets(rig: AnimatedWorldRig, nowSec: number) {
  for (const fd of rig.fountainDroplets) {
    for (let i = 0; i < fd.count; i++) {
      const t = (nowSec * fd.speeds[i] + fd.phases[i]) % 1;
      const a = fd.angles[i];
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const omt = 1 - t;
      const x = ca * (omt * omt * 0.78 + 2 * omt * t * 1.18 + t * t * 1.32);
      const y = omt * omt * 1.43 + 2 * omt * t * 1.24 + t * t * 0.32;
      const z = sa * (omt * omt * 0.78 + 2 * omt * t * 1.18 + t * t * 1.32);
      const scale = t > 0.88 ? 1.55 : 0.85 + Math.sin(t * Math.PI) * 0.45;
      _dropDummy.position.set(x, y, z);
      _dropDummy.scale.setScalar(scale);
      _dropDummy.updateMatrix();
      fd.instanced.setMatrixAt(i, _dropDummy.matrix);
    }
    fd.instanced.instanceMatrix.needsUpdate = true;
  }
}

export function animateBartenders(
  rig: AnimatedWorldRig,
  camYaw: number,
  nowMs: number,
  nowSec: number,
  dt: number,
  camX?: number,
  camZ?: number,
) {
  for (const b of rig.bartenders) {
    const isBusy = b.servingUntilMs > nowMs;
    const goalOffset = isBusy
      ? Math.max(-1.6, Math.min(1.6, b.targetX - b.homeX))
      : Math.sin(nowSec * 0.45) * 0.45;
    const curOffset = b.currentX - b.homeX;
    const diff = goalOffset - curOffset;
    const isMoving = Math.abs(diff) > 0.06;
    if (isMoving) {
      const step = Math.sign(diff) * Math.min(Math.abs(diff), 2.8 * dt);
      b.currentX += step;
      b.facingSide = diff >= 0 ? 1 : -1;
    } else if (!isBusy) {
      b.facingSide = Math.sin(nowSec * 0.45) >= 0 ? 1 : -1;
    }
    b.root.position.x = b.currentX - b.homeX;
    const faceYaw =
      typeof camX === 'number' && typeof camZ === 'number'
        ? Math.atan2(camX - b.currentX, camZ - b.barZ)
        : camYaw;
    b.mesh.rotation.y = faceYaw;
    if (nowMs - b.lastDrawMs >= (isMoving || isBusy ? 55 : 140)) {
      b.lastDrawMs = nowMs;
      paintBartenderBillboard(b.canvas, nowSec * 60, isMoving, isBusy, b.facingSide);
      b.texture.needsUpdate = true;
    }
  }
}

export function syncStationScreens3D(
  rig: AnimatedWorldRig,
  opts: {
    wheel?: { activeUser?: string | null; spinning?: boolean; rewardText?: string | null };
    slots?: { activeUser?: string | null; reels?: string[]; winText?: string | null; spinning?: boolean };
    race?: {
      status: 'idle' | 'lobby' | 'racing' | 'finished';
      secondsLeft: number;
      leader: string | null;
      betCount: number;
      readyCount?: number;
      totalBlue?: number;
      multiplier?: number;
      winner: string | null;
    };
  },
  nowMs: number,
) {
  const wKey = `${opts.wheel?.activeUser || ''}|${opts.wheel?.spinning ? 1 : 0}|${opts.wheel?.rewardText || ''}`;
  for (const ws of rig.wheelStatusScreens) {
    if (ws.key !== wKey || nowMs - ws.lastPaintMs > 500) {
      ws.key = wKey;
      ws.lastPaintMs = nowMs;
      paintWheelStatusCanvas(ws.canvas, opts.wheel || {});
      ws.texture.needsUpdate = true;
    }
  }

  const sKey = `${opts.slots?.activeUser || ''}|${opts.slots?.spinning ? 1 : 0}|${(opts.slots?.reels || []).join('')}|${opts.slots?.winText || ''}`;
  const slotInterval = opts.slots?.spinning ? 95 : 300;
  for (const ss of rig.slotScreens) {
    if (ss.key !== sKey || nowMs - ss.lastPaintMs > slotInterval) {
      ss.key = sKey;
      ss.lastPaintMs = nowMs;
      paintSlotDisplayCanvas(ss.canvas, { ...opts.slots, nowMs });
      ss.texture.needsUpdate = true;
    }
  }

  const rState = opts.race || {
    status: 'idle',
    secondsLeft: 0,
    leader: null,
    betCount: 0,
    readyCount: 0,
    totalBlue: 0,
    multiplier: 4,
    winner: null,
  };
  const rKey = `${rState.status}|${rState.secondsLeft.toFixed(1)}|${rState.leader || ''}|${rState.betCount}|${rState.readyCount || 0}|${rState.totalBlue || 0}|${rState.multiplier || 4}|${rState.winner || ''}`;
  for (const rs of rig.raceScreens) {
    if (rs.key !== rKey || nowMs - rs.lastPaintMs > 250) {
      rs.key = rKey;
      rs.lastPaintMs = nowMs;
      paintBallRaceBoardCanvas(rs.canvas, rState);
      rs.texture.needsUpdate = true;
    }
  }
}
