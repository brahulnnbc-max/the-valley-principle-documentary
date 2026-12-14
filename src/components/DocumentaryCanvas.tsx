import React, { useEffect, useRef } from "react";
import {
  BALL_RADIUS_M,
  DROP_HEIGHT,
  FINISH_X,
  PhysicsSimulation,
  RUNOFF_END_X,
  SimSample,
  TrackPoint,
  VALLEY_DEPTH,
} from "../simulation/brachistochronePhysics";
import {
  DocumentaryScript,
  FILM_ACTS,
  TOTAL_FILM_DURATION,
  filmTimeToSimTime,
  formatTimecode,
  getActiveNarration,
  getCurrentAct,
  getTimeScaleLabel,
  lerp,
  smoothStep,
} from "../simulation/documentaryTimeline";

export interface DocumentaryCanvasProps {
  sim: PhysicsSimulation;
  filmTime: number;
  isPlaying: boolean;
  letterbox: boolean;
  showTelemetry: boolean;
  script: DocumentaryScript;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

interface CameraState {
  cx: number; // world X at screen center (meters)
  cy: number; // world Y at screen center (meters)
  pxPerMeter: number;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface RenderFrameState {
  sparks: Spark[];
  lastFilmTime: number;
}

export const CANVAS_WIDTH = 1920;
export const CANVAS_HEIGHT = 1080;
const WIDTH = CANVAS_WIDTH;
const HEIGHT = CANVAS_HEIGHT;

function getCameraState(filmTime: number, sample: SimSample): CameraState {
  // Keyframed cinematic camera targets in world meters
  // World coordinates: X from 0 (start) to 100 (finish) to 500 (runoff)
  // Y from 0 (summit) down to 60 (valley bottom)

  if (filmTime < 8) {
    // Act Ia: Opening title & summit reveal
    const u = smoothStep(0, 8, filmTime);
    return {
      cx: lerp(18, 42, u),
      cy: lerp(10, 22, u),
      pxPerMeter: lerp(15.5, 12.2, u),
    };
  }
  if (filmTime < 18) {
    // Act Ib: Reveal full linear slope
    const u = smoothStep(8, 18, filmTime);
    return {
      cx: lerp(42, 54, u),
      cy: lerp(22, 24, u),
      pxPerMeter: lerp(12.2, 11.4, u),
    };
  }
  if (filmTime < 30) {
    // Act IIa: Tilt down and widen to reveal deep crimson valley
    const u = smoothStep(18, 30, filmTime);
    return {
      cx: lerp(54, 54, u),
      cy: lerp(24, 33, u),
      pxPerMeter: lerp(11.4, 10.6, u),
    };
  }
  if (filmTime < 36) {
    // Act IIb: Push into tight starting gate tension
    const u = smoothStep(30, 36, filmTime);
    return {
      cx: lerp(54, 16, u),
      cy: lerp(33, 12, u),
      pxPerMeter: lerp(10.6, 17.5, u),
    };
  }
  if (filmTime < 44) {
    // Act IIIa: Release & steep dive into chasm
    const u = smoothStep(36, 44, filmTime);
    const targetX = lerp(16, sample.valley.x + 6, u);
    const targetY = lerp(12, sample.valley.y - 4, u);
    return {
      cx: targetX,
      cy: targetY,
      pxPerMeter: lerp(17.5, 14.5, u),
    };
  }
  if (filmTime < 56) {
    // Act IIIb: Macro slow-motion right at the valley nadir
    const u = smoothStep(44, 56, filmTime);
    return {
      cx: sample.valley.x + 2,
      cy: lerp(sample.valley.y - 4, sample.valley.y - 5, u),
      pxPerMeter: lerp(14.5, 18.8, Math.sin(u * Math.PI) * 0.65 + u * 0.35),
    };
  }
  if (filmTime < 68) {
    // Act IVa: Pull out to witness valley climb & horizontal overtake
    const u = smoothStep(56, 68, filmTime);
    return {
      cx: lerp(sample.valley.x + 2, 66, u),
      cy: lerp(sample.valley.y - 5, 34, u),
      pxPerMeter: lerp(16.0, 10.8, u),
    };
  }
  if (filmTime < 78) {
    // Act IVb: Frame finish threshold at x=100m
    const u = smoothStep(68, 78, filmTime);
    return {
      cx: lerp(66, 98, u),
      cy: lerp(34, 34, u),
      pxPerMeter: lerp(10.8, 11.8, u),
    };
  }
  if (filmTime < 102) {
    // Act V: Follow widening gap across the open horizon plane
    const u = smoothStep(78, 102, filmTime);
    const midX = (sample.linear.x + sample.valley.x) * 0.5;
    const leadBias = lerp(98, Math.max(125, midX + 8), u);
    return {
      cx: leadBias,
      cy: 34,
      pxPerMeter: lerp(11.8, 8.6, u),
    };
  }
  // Act VI: Grand pull-back showing full cosmic arc from summit to horizon
  const u = smoothStep(102, 114, filmTime);
  return {
    cx: lerp(Math.max(125, (sample.linear.x + sample.valley.x) * 0.5 + 8), 118, u),
    cy: lerp(34, 30, u),
    pxPerMeter: lerp(8.6, 6.4, u),
  };
}

export function renderDocumentaryFrame(
  ctx: CanvasRenderingContext2D,
  sim: PhysicsSimulation,
  filmTime: number,
  isPlaying: boolean,
  letterbox: boolean,
  showTelemetry: boolean,
  script: DocumentaryScript,
  state: RenderFrameState
): void {
  const simTime = filmTimeToSimTime(filmTime);
  const sample = sim.sampleAtSimTime(simTime);
  const cam = getCameraState(filmTime, sample);

  const worldToScreen = (wx: number, wy: number) => ({
    sx: WIDTH * 0.5 + (wx - cam.cx) * cam.pxPerMeter,
    sy: HEIGHT * 0.5 + (wy - cam.cy) * cam.pxPerMeter,
  });

  // Update ambient crimson sparks when Ball 2 moves fast in the valley
  if (isPlaying && Math.abs(filmTime - state.lastFilmTime) < 0.25) {
    if (sample.valley.v > 14 && filmTime >= 36 && filmTime < 96) {
      const intensity = Math.min(3, Math.floor((sample.valley.v - 12) / 6));
      for (let i = 0; i < intensity; i++) {
        if (Math.random() < 0.7) {
          state.sparks.push({
            x: sample.valley.x + (Math.random() - 0.5) * 1.2,
            y: sample.valley.y + (Math.random() - 0.5) * 0.8,
            vx: -(Math.random() * 6 + 2),
            vy: -(Math.random() * 5 + 1),
            life: 0,
            maxLife: 0.4 + Math.random() * 0.45,
            color: Math.random() > 0.35 ? "#EF4444" : "#FFFFFF",
          });
        }
      }
    }
    state.sparks = state.sparks
      .map((sp) => ({
        ...sp,
        x: sp.x + sp.vx * 0.016,
        y: sp.y + sp.vy * 0.016,
        vy: sp.vy + 9.8 * 0.016,
        life: sp.life + 0.016,
      }))
      .filter((sp) => sp.life < sp.maxLife);
  } else if (Math.abs(filmTime - state.lastFilmTime) > 0.5) {
    state.sparks = [];
  }
  state.lastFilmTime = filmTime;

    // 1. CLEAR & DEEP OBSIDIAN BACKGROUND
    ctx.fillStyle = "#050505";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle crimson valley radial glow in world space
    const valleyCore = worldToScreen(42, VALLEY_DEPTH);
    const valleyHeat =
      filmTime < 18
        ? 0.04
        : filmTime < 36
        ? lerp(0.04, 0.22, smoothStep(18, 36, filmTime))
        : filmTime < 65
        ? 0.34
        : lerp(0.34, 0.14, smoothStep(65, 110, filmTime));

    const radGrad = ctx.createRadialGradient(
      valleyCore.sx,
      valleyCore.sy,
      10,
      valleyCore.sx,
      valleyCore.sy,
      620
    );
    radGrad.addColorStop(0, `rgba(220, 38, 38, ${valleyHeat})`);
    radGrad.addColorStop(0.5, `rgba(127, 29, 29, ${valleyHeat * 0.35})`);
    radGrad.addColorStop(1, "rgba(5, 5, 5, 0)");
    ctx.fillStyle = radGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // 2. ARCHITECTURAL COORDINATE GRID
    const gridAlpha = filmTime < 6 ? smoothStep(2, 6, filmTime) * 0.07 : filmTime > 108 ? lerp(0.07, 0.02, smoothStep(108, 118, filmTime)) : 0.07;
    if (gridAlpha > 0.002) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${gridAlpha})`;
      ctx.lineWidth = 1;

      const xMin = Math.floor((cam.cx - WIDTH / (2 * cam.pxPerMeter)) / 20) * 20;
      const xMax = Math.ceil((cam.cx + WIDTH / (2 * cam.pxPerMeter)) / 20) * 20;
      for (let gx = xMin; gx <= xMax; gx += 20) {
        const { sx } = worldToScreen(gx, 0);
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, HEIGHT);
        ctx.stroke();
      }

      const yMin = Math.floor((cam.cy - HEIGHT / (2 * cam.pxPerMeter)) / 20) * 20;
      const yMax = Math.ceil((cam.cy + HEIGHT / (2 * cam.pxPerMeter)) / 20) * 20;
      for (let gy = yMin; gy <= yMax; gy += 20) {
        const { sy } = worldToScreen(0, gy);
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(WIDTH, sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. REFERENCE HORIZONS (Summit 0m, Finish Threshold x=100m, Valley Floor -60m)
    const summitOrigin = worldToScreen(0, 0);
    const finishGateTop = worldToScreen(FINISH_X, -14);
    const finishGateBot = worldToScreen(FINISH_X, VALLEY_DEPTH + 10);

    // Summit baseline
    const linearReveal = smoothStep(6.5, 14.5, filmTime);
    const valleyReveal = smoothStep(18.5, 27.5, filmTime);

    // Finish threshold vertical laser line
    if (linearReveal > 0.2) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(finishGateTop.sx, finishGateTop.sy);
      ctx.lineTo(finishGateBot.sx, finishGateBot.sy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
      ctx.font = '600 18px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText("THRESHOLD · 100M", finishGateTop.sx, finishGateTop.sy - 12);
      ctx.restore();
    }

    // Valley depth dashed marker at y = VALLEY_DEPTH
    if (valleyReveal > 0.2) {
      ctx.save();
      const vLeft = worldToScreen(15, VALLEY_DEPTH);
      const vRight = worldToScreen(72, VALLEY_DEPTH);
      ctx.strokeStyle = `rgba(220, 38, 38, ${0.35 * valleyReveal})`;
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(vLeft.sx, vLeft.sy);
      ctx.lineTo(vRight.sx, vRight.sy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = `rgba(239, 68, 68, ${0.85 * valleyReveal})`;
      ctx.font = '500 16px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(`VALLEY FLOOR · -${VALLEY_DEPTH}M`, (vLeft.sx + vRight.sx) * 0.5, vLeft.sy + 26);
      ctx.restore();
    }

    // 4. DRAW TRACKS WITH PROGRESSIVE REVEAL
    const drawTrackCurve = (
      track: TrackPoint[],
      revealFraction: number,
      strokeColor: string,
      glowColor: string | null,
      lineWidth: number,
      fillUnderneath: boolean
    ) => {
      if (revealFraction <= 0.001) return;
      const maxX = RUNOFF_END_X * revealFraction;

      ctx.save();
      if (fillUnderneath) {
        ctx.beginPath();
        let started = false;
        let lastX = 0;
        for (const pt of track) {
          if (pt.x > maxX) break;
          const { sx, sy } = worldToScreen(pt.x, pt.y);
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
          lastX = sx;
        }
        if (started) {
          ctx.lineTo(lastX, HEIGHT + 50);
          ctx.lineTo(summitOrigin.sx, HEIGHT + 50);
          ctx.closePath();
          const areaGrad = ctx.createLinearGradient(0, summitOrigin.sy, 0, HEIGHT);
          areaGrad.addColorStop(0, "rgba(220, 38, 38, 0.14)");
          areaGrad.addColorStop(0.6, "rgba(220, 38, 38, 0.03)");
          areaGrad.addColorStop(1, "rgba(5, 5, 5, 0)");
          ctx.fillStyle = areaGrad;
          ctx.fill();
        }
      }

      if (glowColor) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 18;
      }

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      let started = false;
      for (const pt of track) {
        if (pt.x > maxX) break;
        const { sx, sy } = worldToScreen(pt.x, pt.y);
        if (!started) {
          ctx.moveTo(sx, sy);
          started = true;
        } else {
          ctx.lineTo(sx, sy);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    // Draw Linear Track (Crisp White)
    drawTrackCurve(sim.linearTrack, linearReveal, "rgba(255,255,255,0.88)", null, 4, false);

    // Draw Valley Track (Bold Crimson Red)
    drawTrackCurve(sim.valleyTrack, valleyReveal, "#DC2626", "rgba(220, 38, 38, 0.65)", 5, true);

    // Track annotations on screen
    if (linearReveal > 0.7 && filmTime < 105) {
      const pMid = worldToScreen(48, 18.2);
      ctx.save();
      ctx.translate(pMid.sx, pMid.sy - 26);
      ctx.rotate(Math.atan2(DROP_HEIGHT, FINISH_X));
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.font = '600 18px "Barlow Condensed", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`${script.linearLabel}  ·  ${sim.linearSlopeLength.toFixed(1)}M`, 0, 0);
      ctx.restore();
    }

    if (valleyReveal > 0.7 && filmTime < 105) {
      const pVal = worldToScreen(42, VALLEY_DEPTH - 7);
      ctx.save();
      ctx.fillStyle = "#EF4444";
      ctx.font = '600 19px "Barlow Condensed", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`${script.valleyLabel}  ·  ${sim.valleySlopeLength.toFixed(1)}M`, pVal.sx, pVal.sy - 14);
      ctx.restore();
    }

    // 5. MOTION TRAILS (after release at t >= 36s)
    if (filmTime >= 36) {
      const drawTrail = (track: TrackPoint[], currentS: number, color: string, width: number) => {
        const trailLen = 36;
        const startS = Math.max(0, currentS - trailLen);
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        let started = false;
        for (const pt of track) {
          if (pt.s < startS) continue;
          if (pt.s > currentS) break;
          const { sx, sy } = worldToScreen(pt.x, pt.y);
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        }
        ctx.stroke();
        ctx.restore();
      };

      drawTrail(sim.linearTrack, sample.linear.s, "rgba(255, 255, 255, 0.35)", 6);
      drawTrail(sim.valleyTrack, sample.valley.s, "rgba(239, 68, 68, 0.78)", 8);
    }

    // 6. VALLEY FINISH SHOCKWAVE (when Valley Ball crosses 100m FIRST)
    if (sample.valley.finishedSlopeAt !== null) {
      const sinceFinish = simTime - sample.valley.finishedSlopeAt;
      if (sinceFinish >= 0 && sinceFinish < 2.2) {
        const ringPos = worldToScreen(FINISH_X, DROP_HEIGHT);
        const radius = sinceFinish * 180;
        const alpha = Math.max(0, 1 - sinceFinish / 2.2);
        ctx.save();
        ctx.strokeStyle = `rgba(239, 68, 68, ${alpha * 0.9})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(ringPos.sx, ringPos.sy, radius, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.6})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ringPos.sx, ringPos.sy, radius * 0.68, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. RENDER SPARK PARTICLES
    for (const sp of state.sparks) {
      const alpha = 1 - sp.life / sp.maxLife;
      const { sx, sy } = worldToScreen(sp.x, sp.y);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.color;
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
      ctx.restore();
    }

    // 8. RENDER IRON SPHERES (with brushed metal shading + rotation crosshairs)
    const drawIronBall = (
      wx: number,
      wy: number,
      angle: number,
      speed: number,
      variant: "linear" | "valley",
      opacity: number
    ) => {
      if (opacity <= 0.01) return;
      // Offset sphere center perpendicular/upward slightly so it sits ON the track line
      const rPx = Math.max(10, BALL_RADIUS_M * cam.pxPerMeter);
      const { sx, sy } = worldToScreen(wx, wy);
      const cy = sy - rPx * 0.85;

      ctx.save();
      ctx.globalAlpha = opacity;

      // Energy aura for fast-moving spheres
      if (speed > 2) {
        const glowRadius = rPx * (variant === "valley" ? 2.6 : 1.7);
        const aura = ctx.createRadialGradient(sx, cy, rPx * 0.5, sx, cy, glowRadius);
        if (variant === "valley") {
          aura.addColorStop(0, "rgba(220, 38, 38, 0.55)");
          aura.addColorStop(1, "rgba(220, 38, 38, 0)");
        } else {
          aura.addColorStop(0, "rgba(255, 255, 255, 0.25)");
          aura.addColorStop(1, "rgba(255, 255, 255, 0)");
        }
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(sx, cy, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Metallic sphere body
      const metalGrad = ctx.createRadialGradient(
        sx - rPx * 0.32,
        cy - rPx * 0.35,
        rPx * 0.12,
        sx,
        cy,
        rPx
      );
      if (variant === "valley") {
        metalGrad.addColorStop(0, "#FFFFFF");
        metalGrad.addColorStop(0.28, "#7F1D1D");
        metalGrad.addColorStop(0.75, "#1C1917");
        metalGrad.addColorStop(1, "#09090B");
      } else {
        metalGrad.addColorStop(0, "#FFFFFF");
        metalGrad.addColorStop(0.32, "#A1A1AA");
        metalGrad.addColorStop(0.78, "#27272A");
        metalGrad.addColorStop(1, "#09090B");
      }

      ctx.fillStyle = metalGrad;
      ctx.beginPath();
      ctx.arc(sx, cy, rPx, 0, Math.PI * 2);
      ctx.fill();

      // Engraved iron seam rotating with angle
      ctx.save();
      ctx.translate(sx, cy);
      ctx.rotate(angle);
      ctx.strokeStyle = variant === "valley" ? "rgba(239, 68, 68, 0.7)" : "rgba(255, 255, 255, 0.45)";
      ctx.lineWidth = Math.max(1.2, rPx * 0.08);
      ctx.beginPath();
      ctx.moveTo(-rPx * 0.78, 0);
      ctx.lineTo(rPx * 0.78, 0);
      ctx.moveTo(0, -rPx * 0.78);
      ctx.lineTo(0, rPx * 0.78);
      ctx.stroke();
      ctx.restore();

      // Crisp outer rim
      ctx.strokeStyle = variant === "valley" ? "#EF4444" : "#FFFFFF";
      ctx.lineWidth = variant === "valley" ? 2.5 : 2;
      ctx.beginPath();
      ctx.arc(sx, cy, rPx, 0, Math.PI * 2);
      ctx.stroke();

      // Live velocity badge floating cleanly above each ball during race
      if (filmTime >= 36 && filmTime < 104) {
        const labelY = cy - rPx - 18;
        ctx.fillStyle = variant === "valley" ? "#EF4444" : "#FFFFFF";
        ctx.font = '600 17px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText(`${speed.toFixed(1)} m/s`, sx, labelY);
      }

      ctx.restore();
    };

    const ball1Reveal = smoothStep(4, 7.5, filmTime);
    const ball2Reveal = smoothStep(18, 22, filmTime);

    drawIronBall(sample.linear.x, sample.linear.y, sample.linear.angle, sample.linear.v, "linear", ball1Reveal);
    drawIronBall(sample.valley.x, sample.valley.y, sample.valley.angle, sample.valley.v, "valley", ball2Reveal);

    // 9. STARTING RELEASE GATE CLAMP (visible before 36s, snaps open at 36s)
    if (filmTime >= 6 && filmTime < 42) {
      const gateOpen = smoothStep(36, 36.5, filmTime);
      const gateX = worldToScreen(0, 0);
      ctx.save();
      ctx.strokeStyle = gateOpen > 0.1 ? "#DC2626" : "#FFFFFF";
      ctx.lineWidth = 3;
      const swingAngle = -gateOpen * 1.1;
      ctx.translate(gateX.sx + 6, gateX.sy - 36);
      ctx.rotate(swingAngle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 44);
      ctx.stroke();
      ctx.restore();
    }

    // 10. WIDENING LEAD DISTANCE CALIPER (Act V: 78s - 102s)
    if (filmTime >= 76 && filmTime < 106) {
      const p1 = worldToScreen(sample.linear.x, DROP_HEIGHT);
      const p2 = worldToScreen(sample.valley.x, DROP_HEIGHT);
      const leadMeters = Math.max(0, sample.valley.x - sample.linear.x);
      const caliperAlpha = smoothStep(76, 79, filmTime) * (1 - smoothStep(102, 106, filmTime));

      if (leadMeters > 4 && caliperAlpha > 0.01) {
        const barY = p1.sy + 52;
        ctx.save();
        ctx.globalAlpha = caliperAlpha;
        ctx.strokeStyle = "#DC2626";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy + 14);
        ctx.lineTo(p1.sx, barY + 10);
        ctx.moveTo(p2.sx, p2.sy + 14);
        ctx.lineTo(p2.sx, barY + 10);
        ctx.moveTo(p1.sx, barY);
        ctx.lineTo(p2.sx, barY);
        ctx.stroke();

        // Center readout box
        const midX = (p1.sx + p2.sx) * 0.5;
        ctx.fillStyle = "#050505";
        ctx.fillRect(midX - 110, barY - 18, 220, 36);
        ctx.strokeStyle = "#DC2626";
        ctx.strokeRect(midX - 110, barY - 18, 220, 36);

        ctx.fillStyle = "#FFFFFF";
        ctx.font = '600 19px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`+${leadMeters.toFixed(1)}M AHEAD`, midX, barY);
        ctx.restore();
      }
    }

    // 11. FINISH TIME COMPARISON STAMP (Act IVb & V: 70s - 100s)
    if (sample.valley.hasFinishedSlope && filmTime < 100) {
      const stampAlpha = smoothStep(70, 72, filmTime) * (1 - smoothStep(96, 100, filmTime));
      if (stampAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = stampAlpha;
        const boxX = WIDTH - 380;
        const boxY = letterbox ? 170 : 95;
        ctx.fillStyle = "rgba(5, 5, 5, 0.88)";
        ctx.fillRect(boxX, boxY, 320, 128);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
        ctx.lineWidth = 1;
        ctx.strokeRect(boxX, boxY, 320, 128);

        ctx.fillStyle = "#DC2626";
        ctx.fillRect(boxX, boxY, 320, 3);

        ctx.fillStyle = "#EF4444";
        ctx.font = '600 16px "IBM Plex Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(`01  VALLEY PATH   ${sim.valleyFinishSimTime.toFixed(2)}s`, boxX + 20, boxY + 42);

        ctx.fillStyle = sample.linear.hasFinishedSlope ? "#FFFFFF" : "rgba(255,255,255,0.45)";
        const linearResult = sample.linear.hasFinishedSlope
          ? `${sim.linearFinishSimTime.toFixed(2)}s`
          : "STILL DESCENDING";
        ctx.fillText(`02  LINEAR PATH   ${linearResult}`, boxX + 20, boxY + 76);

        const pctFaster = ((1 - sim.valleyFinishSimTime / sim.linearFinishSimTime) * 100).toFixed(0);
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.font = '500 14px "IBM Plex Mono", monospace';
        ctx.fillText(`VALLEY ARRIVED ${pctFaster}% FASTER`, boxX + 20, boxY + 108);
        ctx.restore();
      }
    }

    // 12. CINEMATIC TITLE CARDS (Act I Opening & Act VI Finale)
    if (filmTime < 7.5) {
      const fadeIn = smoothStep(0.3, 1.4, filmTime);
      const fadeOut = 1 - smoothStep(5.8, 7.5, filmTime);
      const alpha = fadeIn * fadeOut;

      ctx.save();
      ctx.fillStyle = `rgba(5, 5, 5, ${0.72 * alpha})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      ctx.globalAlpha = alpha;
      // Red hairline divider expanding
      const lineW = smoothStep(0.4, 2.2, filmTime) * 260;
      ctx.fillStyle = "#DC2626";
      ctx.fillRect(WIDTH * 0.5 - lineW * 0.5, HEIGHT * 0.5 - 88, lineW, 3);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = '700 96px "Barlow Condensed", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(script.filmTitle, WIDTH * 0.5, HEIGHT * 0.5 - 10);

      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.font = '500 22px "IBM Plex Mono", monospace';
      ctx.fillText(script.filmSubtitle, WIDTH * 0.5, HEIGHT * 0.5 + 48);
      ctx.restore();
    }

    // Act VI Finale End Card (106s -> 120s)
    if (filmTime >= 106) {
      const darkVeil = smoothStep(106, 112, filmTime) * 0.86;
      const textAlpha = smoothStep(110, 113.5, filmTime);
      const finalFade = filmTime > 118.5 ? 1 - smoothStep(118.5, 120, filmTime) : 1;

      ctx.save();
      ctx.fillStyle = `rgba(5, 5, 5, ${darkVeil})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      ctx.globalAlpha = textAlpha * finalFade;
      ctx.fillStyle = "#DC2626";
      const barW = smoothStep(110, 113, filmTime) * 180;
      ctx.fillRect(WIDTH * 0.5 - barW * 0.5, HEIGHT * 0.5 - 92, barW, 4);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = '700 104px "Barlow Condensed", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(script.closingHeadline, WIDTH * 0.5, HEIGHT * 0.5 - 8);

      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.font = 'italic 500 32px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(script.closingSubline, WIDTH * 0.5, HEIGHT * 0.5 + 54);
      ctx.restore();
    }

    // 13. 2.39:1 ANAMORPHIC LETTERBOX BARS
    const barH = letterbox ? 116 : 0;
    if (barH > 0) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, WIDTH, barH);
      ctx.fillRect(0, HEIGHT - barH, WIDTH, barH);

      // Subtle hairline edge on letterbox
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(0, barH, WIDTH, 1);
      ctx.fillRect(0, HEIGHT - barH - 1, WIDTH, 1);
    }

    // 14. SYNCHRONIZED DOCUMENTARY NARRATION SUBTITLES
    const narration = getActiveNarration(filmTime);
    if (narration) {
      const subFadeIn = smoothStep(narration.start, narration.start + 0.55, filmTime);
      const subFadeOut = 1 - smoothStep(narration.end - 0.55, narration.end, filmTime);
      const subAlpha = subFadeIn * subFadeOut;
      const subY = letterbox ? HEIGHT - barH - 42 : HEIGHT - 64;

      ctx.save();
      ctx.globalAlpha = subAlpha;
      ctx.font = '500 30px "Cormorant Garamond", Georgia, serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const metrics = ctx.measureText(narration.text);
      const padX = 28;
      ctx.fillStyle = "rgba(5, 5, 5, 0.78)";
      ctx.fillRect(WIDTH * 0.5 - metrics.width * 0.5 - padX, subY - 24, metrics.width + padX * 2, 48);

      ctx.fillStyle = narration.emphasis === "red" ? "#FCA5A5" : "#FFFFFF";
      ctx.fillText(narration.text, WIDTH * 0.5, subY);
      ctx.restore();
    }

    // 15. MINIMAL DOCUMENTARY TELEMETRY HUD (optional, crisp tabular numerals)
    if (showTelemetry) {
      const hudTop = letterbox ? barH + 28 : 34;
      const currentAct = getCurrentAct(filmTime);
      const timeScale = getTimeScaleLabel(filmTime);

      ctx.save();
      // Left: Act & Chapter
      ctx.fillStyle = "#DC2626";
      ctx.font = '600 16px "IBM Plex Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText(`${currentAct.kicker}  /  ${currentAct.title.toUpperCase()}`, 56, hudTop + 14);

      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.font = '400 14px "IBM Plex Mono", monospace';
      ctx.fillText(`${timeScale}  ·  ${FILM_ACTS.length} ACTS`, 56, hudTop + 38);

      // Right: Timecode & Sim Clock
      ctx.textAlign = "right";
      ctx.fillStyle = "#FFFFFF";
      ctx.font = '600 20px "IBM Plex Mono", monospace';
      ctx.fillText(
        `${formatTimecode(filmTime)} / ${formatTimecode(TOTAL_FILM_DURATION)}`,
        WIDTH - 56,
        hudTop + 16
      );

      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = '400 14px "IBM Plex Mono", monospace';
      ctx.fillText(
        `PHYSICS T+${simTime.toFixed(2)}s  ·  VALLEY ${sample.valley.v.toFixed(1)} m/s  ·  LINEAR ${sample.linear.v.toFixed(1)} m/s`,
        WIDTH - 56,
        hudTop + 40
      );
      ctx.restore();
    }

    // 16. SUBTLE CINEMATIC VIGNETTE
    const vig = ctx.createRadialGradient(WIDTH * 0.5, HEIGHT * 0.5, WIDTH * 0.34, WIDTH * 0.5, HEIGHT * 0.5, WIDTH * 0.68);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

export const DocumentaryCanvas: React.FC<DocumentaryCanvasProps> = ({
  sim,
  filmTime,
  isPlaying,
  letterbox,
  showTelemetry,
  script,
  canvasRef,
}) => {
  const renderStateRef = useRef<RenderFrameState>({
    sparks: [],
    lastFilmTime: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    renderDocumentaryFrame(
      ctx,
      sim,
      filmTime,
      isPlaying,
      letterbox,
      showTelemetry,
      script,
      renderStateRef.current
    );
  }, [sim, filmTime, isPlaying, letterbox, showTelemetry, script, canvasRef]);

  return (
    <canvas
      ref={canvasRef}
      width={WIDTH}
      height={HEIGHT}
      className="w-full h-full object-contain bg-[#050505] block select-none"
    />
  );
};
