export interface TrackPoint {
  x: number; // Horizontal position in meters (0 = start, 100 = finish gate, up to 260 = runoff)
  y: number; // Depth below summit in meters (0 = summit, positive = downward)
  s: number; // Cumulative arc length along track in meters
  tx: number; // Unit tangent x
  ty: number; // Unit tangent y (positive = downward)
}

export interface BallSimState {
  s: number; // Arc distance traveled (m)
  x: number; // World X (m)
  y: number; // World Y depth (m)
  v: number; // Speed (m/s)
  a: number; // Tangential acceleration (m/s^2)
  angle: number; // Rolling rotation (radians)
  kineticEnergy: number; // Normalized 0..1+ relative to summit drop
  finishedSlopeAt: number | null; // Sim time when crossing x = FINISH_X
  hasFinishedSlope: boolean;
}

export interface SimSample {
  t: number; // Physics time in seconds
  linear: BallSimState;
  valley: BallSimState;
}

export const START_X = 0;
export const FINISH_X = 100;
export const RUNOFF_END_X = 500;
export const DROP_HEIGHT = 38; // Summit to finish gate drop in meters
export const VALLEY_DEPTH = 60; // Deep valley drop in meters (22m below the finish level!)
export const BALL_RADIUS_M = 1.65;

const GRAVITY = 9.81;
// Solid iron sphere rolling without slipping: a = (5/7) * g * sin(theta)
const ROLLING_FACTOR = 5 / 7;
// Subtle realistic rolling drag on steel track
const ROLLING_RESISTANCE = 0.006;

/**
 * Generates the Linear track geometry:
 * Straight inclined plane from (0, 0) to (100, 38) with a smooth small fillet at x=100
 * onto the horizontal runoff plane y = 38 out to x = 270.
 */
function buildLinearTrack(): TrackPoint[] {
  const points: TrackPoint[] = [];
  const dx = 0.25;
  const slope = DROP_HEIGHT / FINISH_X; // 0.38

  // Smooth C1 transition zone around x = FINISH_X (94 -> 106)
  const filletStart = 94;
  const filletEnd = 106;

  let prevX = 0;
  let prevY = 0;
  let cumS = 0;

  for (let x = 0; x <= RUNOFF_END_X; x += dx) {
    let y: number;
    if (x <= filletStart) {
      y = slope * x;
    } else if (x < filletEnd) {
      // Smooth Hermite transition from slope to flat
      const u = (x - filletStart) / (filletEnd - filletStart);
      const y0 = slope * filletStart;
      const y1 = DROP_HEIGHT;
      const m0 = slope * (filletEnd - filletStart);
      const m1 = 0;
      const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
      const h10 = u ** 3 - 2 * u ** 2 + u;
      const h01 = -2 * u ** 3 + 3 * u ** 2;
      const h11 = u ** 3 - u ** 2;
      y = h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1;
    } else {
      y = DROP_HEIGHT;
    }

    if (x > 0) {
      cumS += Math.hypot(x - prevX, y - prevY);
    }
    points.push({ x, y, s: cumS, tx: 1, ty: 0 });
    prevX = x;
    prevY = y;
  }

  return computeTangents(points);
}

/**
 * Generates the Valley (Brachistochrone-inspired) track geometry:
 * Plunges steeply from (0, 0) down to (42, 60) — well below the finish line —
 * then climbs back up an obstacle ascent to meet (100, 38) horizontally,
 * continuing flat to x = 270.
 */
function buildValleyTrack(): TrackPoint[] {
  const points: TrackPoint[] = [];
  const dx = 0.25;

  // Control segments using cubic Hermite splines for exact smoothness
  // Segment A: (0, 0) -> (42, 60) steep plunge into the valley
  // Segment B: (42, 60) -> (100, 38) obstacle climb back up to finish elevation
  // Segment C: (100, 38) -> (270, 38) flat runoff

  let prevX = 0;
  let prevY = 0;
  let cumS = 0;

  const valleyBottomX = 42;

  for (let x = 0; x <= RUNOFF_END_X; x += dx) {
    let y: number;
    if (x <= valleyBottomX) {
      const u = x / valleyBottomX;
      // Start steep (slope ~ 2.45 at x=0) and settle smoothly to slope 0 at valley bottom
      const y0 = 0;
      const y1 = VALLEY_DEPTH;
      const m0 = 2.45 * valleyBottomX; // steep plunge
      const m1 = 0;
      const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
      const h10 = u ** 3 - 2 * u ** 2 + u;
      const h01 = -2 * u ** 3 + 3 * u ** 2;
      const h11 = u ** 3 - u ** 2;
      y = h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1;
    } else if (x <= FINISH_X) {
      const span = FINISH_X - valleyBottomX;
      const u = (x - valleyBottomX) / span;
      // Climb out of the valley (60 -> 38) arriving horizontally at finish gate
      const y0 = VALLEY_DEPTH;
      const y1 = DROP_HEIGHT;
      const m0 = 0;
      const m1 = 0;
      const h00 = 2 * u ** 3 - 3 * u ** 2 + 1;
      const h10 = u ** 3 - 2 * u ** 2 + u;
      const h01 = -2 * u ** 3 + 3 * u ** 2;
      const h11 = u ** 3 - u ** 2;
      y = h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1;
    } else {
      y = DROP_HEIGHT;
    }

    if (x > 0) {
      cumS += Math.hypot(x - prevX, y - prevY);
    }
    points.push({ x, y, s: cumS, tx: 1, ty: 0 });
    prevX = x;
    prevY = y;
  }

  return computeTangents(points);
}

function computeTangents(points: TrackPoint[]): TrackPoint[] {
  for (let i = 0; i < points.length; i++) {
    const pPrev = points[Math.max(0, i - 1)];
    const pNext = points[Math.min(points.length - 1, i + 1)];
    const dx = pNext.x - pPrev.x;
    const dy = pNext.y - pPrev.y;
    const len = Math.hypot(dx, dy) || 1;
    points[i].tx = dx / len;
    points[i].ty = dy / len;
  }
  return points;
}

export function sampleTrackAtArcLength(track: TrackPoint[], s: number): TrackPoint {
  if (s <= 0) return track[0];
  const last = track[track.length - 1];
  if (s >= last.s) return last;

  // Binary search on s
  let lo = 0;
  let hi = track.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (track[mid].s <= s) lo = mid;
    else hi = mid;
  }

  const p0 = track[lo];
  const p1 = track[hi];
  const span = p1.s - p0.s || 1;
  const t = (s - p0.s) / span;

  const tx = p0.tx + (p1.tx - p0.tx) * t;
  const ty = p0.ty + (p1.ty - p0.ty) * t;
  const tLen = Math.hypot(tx, ty) || 1;

  return {
    x: p0.x + (p1.x - p0.x) * t,
    y: p0.y + (p1.y - p0.y) * t,
    s,
    tx: tx / tLen,
    ty: ty / tLen,
  };
}

export interface PhysicsSimulation {
  linearTrack: TrackPoint[];
  valleyTrack: TrackPoint[];
  linearSlopeLength: number;
  valleySlopeLength: number;
  linearFinishSimTime: number;
  valleyFinishSimTime: number;
  valleyPeakSpeed: number;
  linearFinishSpeed: number;
  valleyFinishSpeed: number;
  maxSimTime: number;
  sampleAtSimTime: (t: number) => SimSample;
}

function getArcLengthAtX(track: TrackPoint[], targetX: number): number {
  for (let i = 1; i < track.length; i++) {
    if (track[i].x >= targetX) {
      const p0 = track[i - 1];
      const p1 = track[i];
      const ratio = (targetX - p0.x) / (p1.x - p0.x || 1);
      return p0.s + (p1.s - p0.s) * ratio;
    }
  }
  return track[track.length - 1].s;
}

export function createPhysicsSimulation(): PhysicsSimulation {
  const linearTrack = buildLinearTrack();
  const valleyTrack = buildValleyTrack();

  const linearSlopeLength = getArcLengthAtX(linearTrack, FINISH_X);
  const valleySlopeLength = getArcLengthAtX(valleyTrack, FINISH_X);

  const dt = 0.005;
  const maxSimTime = 14.5;
  const steps = Math.ceil(maxSimTime / dt);
  const samples: SimSample[] = [];

  let s1 = 0;
  let v1 = 0;
  let angle1 = 0;
  let finish1: number | null = null;

  let s2 = 0;
  let v2 = 0;
  let angle2 = 0;
  let finish2: number | null = null;
  let valleyPeakSpeed = 0;
  let linearFinishSpeed = 0;
  let valleyFinishSpeed = 0;

  const integrateBall = (
    track: TrackPoint[],
    s: number,
    v: number,
    subDt: number
  ): { sNext: number; vNext: number; a: number; pt: TrackPoint } => {
    const accelAt = (sPos: number, vel: number): number => {
      const pt = sampleTrackAtArcLength(track, sPos);
      // Tangential component of gravity (ty = sin(theta) downward)
      // Normal component proportional to cos(theta) = tx
      const gravTangential = ROLLING_FACTOR * GRAVITY * pt.ty;
      const normalFactor = Math.max(0, pt.tx);
      const drag =
        vel > 0.01 ? ROLLING_RESISTANCE * GRAVITY * normalFactor + 0.00055 * vel * vel : 0;
      return gravTangential - drag;
    };

    // RK4 integration for rock-solid physical accuracy
    const a1 = accelAt(s, v);
    const k1s = v;
    const k1v = a1;

    const s2p = s + 0.5 * subDt * k1s;
    const v2p = Math.max(0, v + 0.5 * subDt * k1v);
    const k2s = v2p;
    const k2v = accelAt(s2p, v2p);

    const s3p = s + 0.5 * subDt * k2s;
    const v3p = Math.max(0, v + 0.5 * subDt * k2v);
    const k3s = v3p;
    const k3v = accelAt(s3p, v3p);

    const s4p = s + subDt * k3s;
    const v4p = Math.max(0, v + subDt * k3v);
    const k4s = v4p;
    const k4v = accelAt(s4p, v4p);

    const maxS = track[track.length - 1].s;
    const sNext = Math.min(maxS, Math.max(0, s + (subDt / 6) * (k1s + 2 * k2s + 2 * k3s + k4s)));
    const vNext = sNext >= maxS ? 0 : Math.max(0, v + (subDt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v));
    const pt = sampleTrackAtArcLength(track, sNext);

    return { sNext, vNext, a: a1, pt };
  };

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const pt1 = sampleTrackAtArcLength(linearTrack, s1);
    const pt2 = sampleTrackAtArcLength(valleyTrack, s2);

    if (finish1 === null && pt1.x >= FINISH_X) {
      finish1 = t;
      linearFinishSpeed = v1;
    }
    if (finish2 === null && pt2.x >= FINISH_X) {
      finish2 = t;
      valleyFinishSpeed = v2;
    }
    if (v2 > valleyPeakSpeed) {
      valleyPeakSpeed = v2;
    }

    const refEnergySpeed = Math.sqrt((10 / 7) * GRAVITY * DROP_HEIGHT);
    const ke1 = (v1 * v1) / (refEnergySpeed * refEnergySpeed);
    const ke2 = (v2 * v2) / (refEnergySpeed * refEnergySpeed);

    const next1 = integrateBall(linearTrack, s1, v1, dt);
    const next2 = integrateBall(valleyTrack, s2, v2, dt);

    samples.push({
      t,
      linear: {
        s: s1,
        x: pt1.x,
        y: pt1.y,
        v: v1,
        a: next1.a,
        angle: angle1,
        kineticEnergy: ke1,
        finishedSlopeAt: finish1,
        hasFinishedSlope: finish1 !== null,
      },
      valley: {
        s: s2,
        x: pt2.x,
        y: pt2.y,
        v: v2,
        a: next2.a,
        angle: angle2,
        kineticEnergy: ke2,
        finishedSlopeAt: finish2,
        hasFinishedSlope: finish2 !== null,
      },
    });

    angle1 += (next1.sNext - s1) / BALL_RADIUS_M;
    angle2 += (next2.sNext - s2) / BALL_RADIUS_M;
    s1 = next1.sNext;
    v1 = next1.vNext;
    s2 = next2.sNext;
    v2 = next2.vNext;
  }

  const sampleAtSimTime = (t: number): SimSample => {
    const clamped = Math.max(0, Math.min(maxSimTime, t));
    const idxFloat = clamped / dt;
    const i0 = Math.min(samples.length - 1, Math.floor(idxFloat));
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = idxFloat - i0;
    const a = samples[i0];
    const b = samples[i1];

    const lerp = (u: number, v: number) => u + (v - u) * frac;

    return {
      t: clamped,
      linear: {
        s: lerp(a.linear.s, b.linear.s),
        x: lerp(a.linear.x, b.linear.x),
        y: lerp(a.linear.y, b.linear.y),
        v: lerp(a.linear.v, b.linear.v),
        a: lerp(a.linear.a, b.linear.a),
        angle: lerp(a.linear.angle, b.linear.angle),
        kineticEnergy: lerp(a.linear.kineticEnergy, b.linear.kineticEnergy),
        finishedSlopeAt: b.linear.finishedSlopeAt,
        hasFinishedSlope: b.linear.hasFinishedSlope,
      },
      valley: {
        s: lerp(a.valley.s, b.valley.s),
        x: lerp(a.valley.x, b.valley.x),
        y: lerp(a.valley.y, b.valley.y),
        v: lerp(a.valley.v, b.valley.v),
        a: lerp(a.valley.a, b.valley.a),
        angle: lerp(a.valley.angle, b.valley.angle),
        kineticEnergy: lerp(a.valley.kineticEnergy, b.valley.kineticEnergy),
        finishedSlopeAt: b.valley.finishedSlopeAt,
        hasFinishedSlope: b.valley.hasFinishedSlope,
      },
    };
  };

  return {
    linearTrack,
    valleyTrack,
    linearSlopeLength,
    valleySlopeLength,
    linearFinishSimTime: finish1 ?? 9.5,
    valleyFinishSimTime: finish2 ?? 6.8,
    valleyPeakSpeed,
    linearFinishSpeed,
    valleyFinishSpeed,
    maxSimTime,
    sampleAtSimTime,
  };
}
