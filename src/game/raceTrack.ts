import type { PowerUpKey } from '../types/game.ts';

export interface TrackObstacle {
  id: number;
  kind: 'crate' | 'glass' | 'bridge' | 'saw' | 'spring' | 'overhead';
  x: number;
  yOffset: number; // height above ground of bottom edge (0 for ground objects)
  w: number;
  h: number;
  bounced?: boolean;
  landed?: boolean;
}

export interface TrackCoin {
  id: number;
  x: number;
  yOffset: number; // height above ground of center
  isBlue: boolean;
  collected: boolean;
}

export interface TrackPowerUpOrb {
  id: number;
  key: PowerUpKey;
  x: number;
  yOffset: number;
  collected: boolean;
}

export interface SpawnTargetState {
  objId: number;
  obstacles: TrackObstacle[];
  coins: TrackCoin[];
  powerupOrbs: TrackPowerUpOrb[];
}

export const TRACK_BASE_PLAYER_X = 220;
export const TRACK_FIRST_SPAWN_X = 480;
export const TRACK_PX_PER_METER = 28;
export const TRACK_GRAVITY = 0.72;
export const TRACK_JUMP_VY_1 = 15.2;
export const TRACK_JUMP_VY_2 = 13.5;
export const TRACK_SPRING_VY = 20.5;
export const TRACK_FAST_DROP_VY = -14.5;

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function spawnEndlessPattern(g: SpawnTargetState, baseX: number, rng: () => number): number {
  const roll = rng();

  if (roll < 0.25) {
    // Stacked wooden crates
    const cols = 1 + Math.floor(rng() * 3);
    for (let c = 0; c < cols; c++) {
      const stack = c === 1 ? 2 : 1 + Math.floor(rng() * 2);
      for (let s = 0; s < stack; s++) {
        g.obstacles.push({
          id: g.objId++,
          kind: 'crate',
          x: baseX + c * 48,
          yOffset: s * 48,
          w: 48,
          h: 48,
        });
      }
      g.coins.push({
        id: g.objId++,
        x: baseX + c * 48 + 24,
        yOffset: stack * 48 + 36,
        isBlue: rng() < 0.14,
        collected: false,
      });
    }
    return baseX + cols * 48 + 260 + rng() * 140;
  }

  if (roll < 0.39) {
    // Smashable crystal glass block(s) with reward coins
    const stack = rng() < 0.45 ? 2 : 1;
    for (let s = 0; s < stack; s++) {
      g.obstacles.push({
        id: g.objId++,
        kind: 'glass',
        x: baseX,
        yOffset: s * 48,
        w: 48,
        h: 48,
      });
    }
    for (let i = 0; i < 3; i++) {
      g.coins.push({
        id: g.objId++,
        x: baseX + 76 + i * 38,
        yOffset: 42 + (stack > 1 ? 20 : 0),
        isBlue: i === 2 && rng() < 0.28,
        collected: false,
      });
    }
    return baseX + 260 + rng() * 120;
  }

  if (roll < 0.61) {
    // Elevated bridge platform on stilts
    const w = 170 + Math.floor(rng() * 80);
    g.obstacles.push({
      id: g.objId++,
      kind: 'bridge',
      x: baseX,
      yOffset: 78,
      w,
      h: 22,
    });
    for (let cx = 24; cx < w - 20; cx += 42) {
      g.coins.push({
        id: g.objId++,
        x: baseX + cx,
        yOffset: 132,
        isBlue: rng() < 0.12,
        collected: false,
      });
    }
    return baseX + w + 250 + rng() * 130;
  }

  if (roll < 0.78) {
    // Spinning sawblade + optional coin arc
    g.obstacles.push({
      id: g.objId++,
      kind: 'saw',
      x: baseX,
      yOffset: 0,
      w: 48,
      h: 48,
    });
    for (let i = -1; i <= 1; i++) {
      g.coins.push({
        id: g.objId++,
        x: baseX + 24 + i * 38,
        yOffset: 115 - Math.abs(i) * 24,
        isBlue: i === 0 && rng() < 0.25,
        collected: false,
      });
    }
    return baseX + 280 + rng() * 140;
  }

  if (roll < 0.90) {
    // Overhead laser barrier — Slide under (or double-jump over)!
    const w = 74;
    g.obstacles.push({
      id: g.objId++,
      kind: 'overhead',
      x: baseX,
      yOffset: 44,
      w,
      h: 42,
    });
    for (let i = 0; i < 3; i++) {
      g.coins.push({
        id: g.objId++,
        x: baseX + 12 + i * 26,
        yOffset: 18,
        isBlue: i === 2 && rng() < 0.22,
        collected: false,
      });
    }
    return baseX + w + 260 + rng() * 130;
  }

  // Red bounce spring pad + high coin line
  g.obstacles.push({
    id: g.objId++,
    kind: 'spring',
    x: baseX,
    yOffset: 0,
    w: 44,
    h: 26,
  });
  for (let i = 0; i < 4; i++) {
    g.coins.push({
      id: g.objId++,
      x: baseX + 90 + i * 44,
      yOffset: 165 + Math.sin((i / 3) * Math.PI) * 50,
      isBlue: i === 2 && rng() < 0.35,
      collected: false,
    });
  }
  if (rng() < 0.14) {
    const orbKeys: PowerUpKey[] = ['shield', 'magnet', 'doubleCoins', 'speed', 'dash', 'rocket'];
    const pickedKey = orbKeys[Math.floor(rng() * orbKeys.length)];
    g.powerupOrbs.push({
      id: g.objId++,
      key: pickedKey,
      x: baseX + 160,
      yOffset: 145 + rng() * 55,
      collected: false,
    });
  }
  return baseX + 340 + rng() * 130;
}

export interface RaceBotRuntime extends SpawnTargetState {
  id: string;
  rng: () => number;
  worldX: number;
  nextSpawnX: number;
  score: number;
  speed: number;
  py: number;
  vy: number;
  pxOffset: number;
  targetPxOffset: number;
  pxShiftTimer: number;
  standingOnTop: boolean;
  isSliding: boolean;
  slideTicks: number;
  slideQueued: boolean;
  jumpsUsed: number;
  flipDir: number;
  flipAngle: number;
  frame: number;
  alive: boolean;
  tick: number;
  failAtTick: number;
  bridgeJumpMood: number;
}

export function createRaceBotRuntime(id: string, seed: number, startOffsetSec = 0): RaceBotRuntime {
  const rng = mulberry32(seed);
  const rt: RaceBotRuntime = {
    id,
    rng,
    objId: 1,
    obstacles: [],
    coins: [],
    powerupOrbs: [],
    worldX: 0,
    nextSpawnX: TRACK_FIRST_SPAWN_X,
    score: 0,
    speed: 4.8,
    py: 0,
    vy: 0,
    pxOffset: 0,
    targetPxOffset: Math.round((Math.random() - 0.5) * 44),
    pxShiftTimer: 90 + Math.random() * 140,
    standingOnTop: false,
    isSliding: false,
    slideTicks: 0,
    slideQueued: false,
    jumpsUsed: 0,
    flipDir: 0,
    flipAngle: 0,
    frame: 0,
    alive: true,
    tick: 0,
    // Realistic endurance window: 15s–46s at 60 ticks/sec, after which the bot stops avoiding the next real obstacle
    failAtTick: Math.round((15 + Math.random() * 31 + startOffsetSec) * 60),
    bridgeJumpMood: Math.random(),
  };
  while (rt.nextSpawnX < 1700) {
    rt.nextSpawnX = spawnEndlessPattern(rt, rt.nextSpawnX, rt.rng);
  }
  return rt;
}

function triggerBotJump(rt: RaceBotRuntime): boolean {
  if (rt.jumpsUsed >= 2) return false;
  if (rt.isSliding) {
    rt.isSliding = false;
    rt.slideTicks = 0;
  }
  if (rt.jumpsUsed === 0) {
    rt.vy = TRACK_JUMP_VY_1;
    rt.standingOnTop = false;
    rt.flipDir = Math.random() < 0.25 ? 1 : 0;
    rt.flipAngle = 0;
  } else {
    rt.vy = TRACK_JUMP_VY_2;
    rt.flipDir = 1;
    rt.flipAngle = 0;
  }
  rt.jumpsUsed += 1;
  return true;
}

/**
 * Advances a race bot by `dt` (where `dt = 1.0` equals one 60Hz frame, matching GameCanvas.tsx physics 1:1).
 * The bot navigates the exact deterministic `seed` obstacle course: jumping crates & saws,
 * double-jumping tall stacks, sliding under overhead lasers, bouncing on springs, and shattering glass.
 * Once `rt.tick >= rt.failAtTick`, it misses the next real hazard and dies authentically on contact.
 */
export function stepRaceBotPhysics(rt: RaceBotRuntime, dt = 1): void {
  if (!rt.alive) return;
  rt.tick += dt;
  rt.frame = (rt.frame + dt) % 60;

  rt.speed = 4.8 + Math.min(7.8, rt.score / 250);
  const moveStep = rt.speed * dt;
  rt.worldX += moveStep;
  rt.score = rt.worldX / TRACK_PX_PER_METER;

  // Keep slight organic horizontal positioning drift so bots look alive without running ahead of camera
  rt.pxShiftTimer -= dt;
  if (rt.pxShiftTimer <= 0) {
    rt.pxShiftTimer = 110 + Math.random() * 160;
    rt.targetPxOffset = Math.round((Math.random() - 0.5) * 32);
  }
  rt.pxOffset += (rt.targetPxOffset - rt.pxOffset) * Math.min(1, 0.03 * dt);

  const playerX = TRACK_BASE_PLAYER_X + rt.pxOffset;
  const tired = rt.tick >= rt.failAtTick;

  // Look-ahead obstacle AI (disabled once tired so the bot crashes legitimately into a real hazard!)
  if (!tired) {
    const lookAhead = 68 + rt.speed * 11;
    const aheadCrates = rt.obstacles.filter(
      o => o.kind === 'crate' && o.x + o.w > playerX - 10 && o.x < playerX + lookAhead,
    );
    const aheadSaws = rt.obstacles.filter(
      o => o.kind === 'saw' && o.x + o.w > playerX - 8 && o.x < playerX + lookAhead,
    );
    const aheadOverheads = rt.obstacles.filter(
      o => o.kind === 'overhead' && o.x + o.w > playerX - 12 && o.x < playerX + 64 + rt.speed * 10,
    );

    // 1. Handle overhead laser barrier -> Slide smoothly underneath (or fast-drop if airborne)
    if (aheadOverheads.length > 0) {
      const oh = aheadOverheads.sort((a, b) => a.x - b.x)[0];
      const dist = oh.x - playerX;
      if (dist < 42 + rt.speed * 8.5 && oh.x + oh.w > playerX - 16) {
        if (rt.py <= 8 || rt.standingOnTop) {
          if (!rt.isSliding) {
            rt.isSliding = true;
            rt.slideTicks = Math.max(24, Math.ceil((oh.w + 56) / rt.speed));
          } else {
            rt.slideTicks = Math.max(rt.slideTicks, 10);
          }
        } else if (rt.py < oh.yOffset + oh.h + 18) {
          rt.vy = Math.min(rt.vy, TRACK_FAST_DROP_VY);
          rt.slideQueued = true;
        }
      }
    }

    // 2. Handle spinning sawblade -> Jump cleanly over it
    if (aheadSaws.length > 0) {
      const saw = aheadSaws.sort((a, b) => a.x - b.x)[0];
      const dist = saw.x - playerX;
      if (dist > -12 && dist < 34 + rt.speed * 9.5) {
        if (rt.py <= 2 || rt.standingOnTop) {
          triggerBotJump(rt);
        } else if (rt.vy < 1 && rt.py < saw.h + 16 && rt.jumpsUsed === 1) {
          triggerBotJump(rt);
        }
      }
    }

    // 3. Handle crates -> Jump (and double-jump for 2-high stacks!)
    if (aheadCrates.length > 0) {
      const nearestCrate = aheadCrates.sort((a, b) => a.x - b.x)[0];
      const dist = nearestCrate.x - playerX;
      const maxColTop = Math.max(
        ...aheadCrates
          .filter(c => Math.abs(c.x - nearestCrate.x) <= 64)
          .map(c => c.yOffset + c.h),
      );
      const crateStillAboveFeet = rt.py < maxColTop - 6;
      if (crateStillAboveFeet && dist > -18 && dist < 34 + rt.speed * 9.5) {
        if (rt.py <= 2 || rt.standingOnTop) {
          triggerBotJump(rt);
        } else if (rt.jumpsUsed === 1 && (rt.vy < 3.5 || (maxColTop >= 90 && dist < 52))) {
          triggerBotJump(rt);
        }
      }
    }
  }

  // Slide duration timer
  if (rt.isSliding) {
    rt.slideTicks -= dt;
    if (rt.slideTicks <= 0) {
      rt.isSliding = false;
      rt.slideTicks = 0;
    }
  }

  // Vertical physics (exact match to GameCanvas.tsx)
  const prevPy = rt.py;
  const wasStandingTop = rt.standingOnTop;
  rt.standingOnTop = false;
  rt.vy -= TRACK_GRAVITY * dt;
  rt.py += rt.vy * dt;
  if (rt.py <= 0) {
    rt.py = 0;
    rt.vy = 0;
    rt.jumpsUsed = 0;
    rt.flipDir = 0;
    rt.flipAngle = 0;
    if (rt.slideQueued) {
      rt.slideQueued = false;
      if (!rt.isSliding) {
        rt.isSliding = true;
        rt.slideTicks = 28;
      }
    }
  }

  // Spawn ahead
  while (rt.nextSpawnX < 1700) {
    rt.nextSpawnX = spawnEndlessPattern(rt, rt.nextSpawnX, rt.rng);
  }
  rt.nextSpawnX -= moveStep;

  // Move obstacles & check collisions (exact match to GameCanvas.tsx)
  const isCrouching = rt.isSliding && (rt.py <= 6 || rt.standingOnTop);
  const pHalfW = isCrouching ? 18 : 14;
  const pHeight = isCrouching ? 28 : 76;
  let crashed = false;

  for (const o of rt.obstacles) {
    o.x -= moveStep;
    const oLeft = o.x;
    const oRight = o.x + o.w;
    const oBottom = o.yOffset;
    const oTop = o.yOffset + o.h;

    const overlapX = playerX + pHalfW > oLeft + 4 && playerX - pHalfW < oRight - 4;
    if (!overlapX) continue;

    if (o.kind === 'glass') {
      if (rt.py <= oTop + 4 && rt.py + pHeight >= oBottom - 4) {
        o.x = -500;
      }
      continue;
    }

    if (o.kind === 'spring') {
      if (rt.py >= oBottom - 10 && rt.py <= oTop + 10 && rt.vy <= 2) {
        rt.isSliding = false;
        rt.slideTicks = 0;
        rt.vy = TRACK_SPRING_VY;
        rt.py = oTop + 4;
        rt.jumpsUsed = 1;
        rt.flipDir = 1;
        rt.flipAngle = 0;
        o.bounced = true;
      }
      continue;
    }

    if (o.kind === 'crate' || o.kind === 'bridge') {
      if (prevPy >= oTop - 12 && rt.py <= oTop + 8 && rt.vy <= 0) {
        rt.py = oTop;
        rt.vy = 0;
        rt.jumpsUsed = 0;
        rt.standingOnTop = true;
        rt.flipDir = 0;
        rt.flipAngle = 0;
        o.landed = true;
        continue;
      }
      if (o.kind === 'bridge' && rt.py + pHeight <= oBottom + 6) {
        continue;
      }
    }

    if (o.kind === 'overhead' && rt.py + pHeight <= oBottom + 4) {
      continue;
    }

    const overlapY = rt.py < oTop - 5 && rt.py + pHeight > oBottom + 5;
    if (overlapY) {
      if (!tired) {
        // Guard against occasional edge-case double-column timing while healthy
        if (o.kind === 'overhead' && rt.py <= 8) {
          rt.isSliding = true;
          rt.slideTicks = 22;
        } else {
          rt.py = Math.max(rt.py, oTop + 2);
          rt.vy = Math.max(rt.vy, 9);
        }
      } else {
        crashed = true;
      }
    }
  }

  if (wasStandingTop && !rt.standingOnTop && rt.py > 6 && rt.flipDir === 0) {
    rt.flipDir = -1;
    rt.flipAngle = 0;
  }
  if (rt.py > 0 && !rt.standingOnTop && rt.flipDir !== 0) {
    rt.flipAngle += rt.flipDir * 0.24 * dt;
    if (Math.abs(rt.flipAngle) >= Math.PI * 2) {
      rt.flipAngle = 0;
      rt.flipDir = 0;
    }
  }

  rt.obstacles = rt.obstacles.filter(o => o.x + o.w > -140);
  if (rt.coins.length > 60) rt.coins = [];
  if (rt.powerupOrbs.length > 16) rt.powerupOrbs = [];

  if (crashed) {
    rt.alive = false;
    rt.isSliding = false;
  }
}
