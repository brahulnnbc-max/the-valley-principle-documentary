import React, { useMemo } from "react";
import { PhysicsSimulation } from "../simulation/brachistochronePhysics";
import { filmTimeToSimTime } from "../simulation/documentaryTimeline";

interface PhysicsProofPanelProps {
  sim: PhysicsSimulation;
  filmTime: number;
}

export const PhysicsProofPanel: React.FC<PhysicsProofPanelProps> = ({ sim, filmTime }) => {
  const currentSimTime = filmTimeToSimTime(filmTime);
  const currentSample = sim.sampleAtSimTime(currentSimTime);

  const curveData = useMemo(() => {
    const pts: Array<{ t: number; v1: number; v2: number; x1: number; x2: number }> = [];
    const total = 12.5;
    const step = 0.25;
    for (let t = 0; t <= total; t += step) {
      const s = sim.sampleAtSimTime(t);
      pts.push({
        t,
        v1: s.linear.v,
        v2: s.valley.v,
        x1: s.linear.x,
        x2: s.valley.x,
      });
    }
    return pts;
  }, [sim]);

  const w = 640;
  const h = 230;
  const padL = 46;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxT = 12.5;
  const maxV = 32;

  const toX = (t: number) => padL + (Math.min(maxT, t) / maxT) * plotW;
  const toYV = (v: number) => padT + plotH - (Math.min(maxV, v) / maxV) * plotH;

  const linearVelPath = curveData
    .map((d, idx) => `${idx === 0 ? "M" : "L"} ${toX(d.t).toFixed(1)} ${toYV(d.v1).toFixed(1)}`)
    .join(" ");

  const valleyVelPath = curveData
    .map((d, idx) => `${idx === 0 ? "M" : "L"} ${toX(d.t).toFixed(1)} ${toYV(d.v2).toFixed(1)}`)
    .join(" ");

  const cursorX = toX(Math.min(maxT, currentSimTime));
  const timeSaved = sim.linearFinishSimTime - sim.valleyFinishSimTime;
  const pctFaster = ((timeSaved / sim.linearFinishSimTime) * 100).toFixed(1);
  const leadDistance = Math.max(0, currentSample.valley.x - currentSample.linear.x);

  return (
    <section id="physics" className="border-t border-white/10 py-16">
      <div className="max-w-[1440px] mx-auto px-6 lg:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs font-mono tracking-widest text-[#DC2626] mb-2">
              EMPIRICAL MECHANICS
            </p>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-white">
              Why the Longer Valley Arrives First
            </h2>
          </div>
          <p className="font-serif-editorial italic text-lg text-white/70 max-w-xl">
            Gravitational potential energy converts into speed early at the bottom of the chasm, creating an insurmountable velocity advantage over the steady linear slope.
          </p>
        </div>

        {/* 4-column quantitative proof strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-white/15 bg-[#0A0A0A] mb-10">
          <div className="p-6 border-b lg:border-b-0 border-r border-white/10">
            <div className="text-xs font-mono text-white/50 mb-2">VALLEY FINISH TIME</div>
            <div className="text-3xl font-mono font-semibold text-[#EF4444] tabular-nums">
              {sim.valleyFinishSimTime.toFixed(2)}s
            </div>
            <div className="text-xs font-mono text-white/60 mt-1 tabular-nums">
              {pctFaster}% faster than linear ({sim.linearFinishSimTime.toFixed(2)}s)
            </div>
          </div>

          <div className="p-6 border-b lg:border-b-0 lg:border-r border-white/10">
            <div className="text-xs font-mono text-white/50 mb-2">PEAK VALLEY SPEED</div>
            <div className="text-3xl font-mono font-semibold text-white tabular-nums">
              {sim.valleyPeakSpeed.toFixed(1)} m/s
            </div>
            <div className="text-xs font-mono text-white/60 mt-1 tabular-nums">
              At −60m abyss nadir
            </div>
          </div>

          <div className="p-6 border-r border-white/10">
            <div className="text-xs font-mono text-white/50 mb-2">ARC DISTANCE</div>
            <div className="text-3xl font-mono font-semibold text-white tabular-nums">
              {sim.valleySlopeLength.toFixed(1)}m
            </div>
            <div className="text-xs font-mono text-white/60 mt-1 tabular-nums">
              vs {sim.linearSlopeLength.toFixed(1)}m linear slope
            </div>
          </div>

          <div className="p-6">
            <div className="text-xs font-mono text-white/50 mb-2">LIVE SEPARATION GAP</div>
            <div className="text-3xl font-mono font-semibold text-[#EF4444] tabular-nums">
              +{leadDistance.toFixed(1)}m
            </div>
            <div className="text-xs font-mono text-white/60 mt-1 tabular-nums">
              Current physics clock T+{currentSimTime.toFixed(2)}s
            </div>
          </div>
        </div>

        {/* Live Velocity Curve + Energy Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-8 border border-white/15 bg-[#090909] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <h3 className="text-lg font-semibold tracking-tight text-white">
                Velocity Profile Over Physics Time (m/s)
              </h3>
              <div className="flex items-center gap-6 text-xs font-mono">
                <span className="flex items-center gap-2 text-[#EF4444]">
                  <span className="inline-block w-4 h-0.5 bg-[#EF4444]" />
                  Valley Path
                </span>
                <span className="flex items-center gap-2 text-white/80">
                  <span className="inline-block w-4 h-0.5 bg-white" />
                  Linear Path
                </span>
              </div>
            </div>

            <div className="w-full overflow-hidden">
              <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto block">
                {/* Grid lines */}
                {[0, 10, 20, 30].map((vTick) => (
                  <g key={vTick}>
                    <line
                      x1={padL}
                      y1={toYV(vTick)}
                      x2={w - padR}
                      y2={toYV(vTick)}
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={toYV(vTick) + 4}
                      textAnchor="end"
                      fill="rgba(255,255,255,0.45)"
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {vTick}
                    </text>
                  </g>
                ))}

                {[0, 3, 6, 9, 12].map((tTick) => (
                  <text
                    key={tTick}
                    x={toX(tTick)}
                    y={h - 10}
                    textAnchor="middle"
                    fill="rgba(255,255,255,0.45)"
                    fontSize="11"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {tTick}s
                  </text>
                ))}

                {/* Valley finish marker */}
                <line
                  x1={toX(sim.valleyFinishSimTime)}
                  y1={padT}
                  x2={toX(sim.valleyFinishSimTime)}
                  y2={padT + plotH}
                  stroke="rgba(220,38,38,0.45)"
                  strokeDasharray="4 4"
                  strokeWidth="1.5"
                />

                {/* Curves */}
                <path d={linearVelPath} fill="none" stroke="#FFFFFF" strokeWidth="2.25" strokeOpacity="0.85" />
                <path d={valleyVelPath} fill="none" stroke="#DC2626" strokeWidth="3" />

                {/* Live playback cursor */}
                <line
                  x1={cursorX}
                  y1={padT}
                  x2={cursorX}
                  y2={padT + plotH}
                  stroke="rgba(255,255,255,0.65)"
                  strokeWidth="1.5"
                />
                <circle
                  cx={cursorX}
                  cy={toYV(currentSample.valley.v)}
                  r="4.5"
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <circle
                  cx={cursorX}
                  cy={toYV(currentSample.linear.v)}
                  r="4"
                  fill="#FFFFFF"
                />
              </svg>
            </div>
          </div>

          <div className="lg:col-span-4 border border-white/15 bg-[#090909] p-6 flex flex-col justify-between gap-6">
            <div>
              <h3 className="text-lg font-semibold tracking-tight text-white mb-2">
                Live Sphere Telemetry
              </h3>
              <p className="text-sm text-white/60 leading-relaxed">
                Synchronized frame-by-frame to the 2-minute motion graphics timeline.
              </p>
            </div>

            <div className="space-y-5 font-mono text-xs">
              <div>
                <div className="flex justify-between text-white/70 mb-1.5">
                  <span>VALLEY SPHERE VELOCITY</span>
                  <span className="text-[#EF4444] tabular-nums">{currentSample.valley.v.toFixed(2)} m/s</span>
                </div>
                <div className="h-2 bg-white/10 w-full">
                  <div
                    className="h-full bg-[#DC2626] transition-all duration-75"
                    style={{ width: `${Math.min(100, (currentSample.valley.v / 30) * 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-white/70 mb-1.5">
                  <span>LINEAR SPHERE VELOCITY</span>
                  <span className="text-white tabular-nums">{currentSample.linear.v.toFixed(2)} m/s</span>
                </div>
                <div className="h-2 bg-white/10 w-full">
                  <div
                    className="h-full bg-white transition-all duration-75"
                    style={{ width: `${Math.min(100, (currentSample.linear.v / 30) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 grid grid-cols-2 gap-4">
                <div>
                  <div className="text-white/45 mb-1">VALLEY DIST (X)</div>
                  <div className="text-lg text-[#EF4444] tabular-nums">{currentSample.valley.x.toFixed(1)}m</div>
                </div>
                <div>
                  <div className="text-white/45 mb-1">LINEAR DIST (X)</div>
                  <div className="text-lg text-white tabular-nums">{currentSample.linear.x.toFixed(1)}m</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
