export const TOTAL_FILM_DURATION = 120; // 2:00 exact documentary runtime

export interface DocumentaryScript {
  filmTitle: string;
  filmSubtitle: string;
  linearLabel: string;
  valleyLabel: string;
  closingHeadline: string;
  closingSubline: string;
}

export const DEFAULT_SCRIPT: DocumentaryScript = {
  filmTitle: "THE VALLEY PRINCIPLE",
  filmSubtitle: "WHY STRUGGLE CARRIES YOU FURTHER THAN THE STRAIGHT LINE",
  linearLabel: "LINEAR PATH · COMFORT",
  valleyLabel: "THE VALLEY · STRUGGLE",
  closingHeadline: "EMBRACE THE VALLEY.",
  closingSubline:
    "The straight line promises ease. The valley forges the momentum that carries you beyond.",
};

export interface FilmAct {
  id: number;
  title: string;
  start: number;
  end: number;
  kicker: string;
}

export const FILM_ACTS: FilmAct[] = [
  { id: 1, title: "The Illusion of the Straight Line", start: 0, end: 18, kicker: "ACT I" },
  { id: 2, title: "The Depth of the Valley", start: 18, end: 36, kicker: "ACT II" },
  { id: 3, title: "The Fall Into Depth", start: 36, end: 56, kicker: "ACT III" },
  { id: 4, title: "Overcoming the Obstacle", start: 56, end: 78, kicker: "ACT IV" },
  { id: 5, title: "Beyond the Finish Line", start: 78, end: 102, kicker: "ACT V" },
  { id: 6, title: "The Lesson of Life", start: 102, end: 120, kicker: "ACT VI" },
];

export interface NarrationCue {
  start: number;
  end: number;
  text: string;
  emphasis?: "white" | "red";
}

export const NARRATION_CUES: NarrationCue[] = [
  { start: 2.5, end: 8.0, text: "Two iron spheres. Identical mass. Released from the exact same summit.", emphasis: "white" },
  { start: 9.0, end: 16.5, text: "The first follows a straight line—predictable, gentle, free of sudden drops.", emphasis: "white" },
  { start: 19.0, end: 26.5, text: "The second faces a steep descent into a deep valley—longer in distance, brutal in grade.", emphasis: "red" },
  { start: 27.5, end: 34.5, text: "Human instinct chooses the shortest line. Physics reveals a deeper truth.", emphasis: "white" },
  { start: 36.2, end: 43.0, text: "Released together. While the straight path glides, the valley path plunges into darkness.", emphasis: "white" },
  { start: 44.5, end: 54.5, text: "What looks like a setback at the bottom is potential energy converting into unstoppable speed.", emphasis: "red" },
  { start: 57.0, end: 66.5, text: "Climbing out of the obstacle, the valley sphere carries twice the velocity of the comfortable road.", emphasis: "white" },
  { start: 67.5, end: 76.5, text: "Even with a longer road and an uphill climb—the valley reaches the destination first.", emphasis: "red" },
  { start: 79.5, end: 90.0, text: "And the victory does not end at the finish line.", emphasis: "white" },
  { start: 91.0, end: 101.0, text: "Every moment forged inside the struggle propels you far beyond the linear path.", emphasis: "red" },
  { start: 103.5, end: 111.0, text: "Do not fear the steep drop. Without depth, there is no acceleration.", emphasis: "white" },
];

// Monotonic piecewise smooth mapping from 0..120s film time to 0..17.5s physics simulation time
const TIME_KEYFRAMES: Array<{ film: number; sim: number }> = [
  { film: 0, sim: 0 },
  { film: 36, sim: 0 }, // Release happens right at 0:36.00
  { film: 44, sim: 2.2 }, // Steep drop into chasm
  { film: 56, sim: 4.15 }, // Macro slow-motion through valley nadir
  { film: 68, sim: 6.75 }, // Climbing out & overtaking
  { film: 78, sim: 9.8 }, // Crossing finish threshold
  { film: 102, sim: 14.2 }, // Far runoff gap (+50m lead)
  { film: 120, sim: 14.5 }, // Gentle settle
];

export function filmTimeToSimTime(filmTime: number): number {
  const t = Math.max(0, Math.min(TOTAL_FILM_DURATION, filmTime));
  for (let i = 0; i < TIME_KEYFRAMES.length - 1; i++) {
    const k0 = TIME_KEYFRAMES[i];
    const k1 = TIME_KEYFRAMES[i + 1];
    if (t >= k0.film && t <= k1.film) {
      const u = (t - k0.film) / (k1.film - k0.film || 1);
      // Slight smooth blending at release and settle, linear inside segments to avoid unnatural jitter
      if (i === 1) {
        // Gentle acceleration out of release gate
        const eased = u < 0.2 ? (u * u) / 0.2 : u;
        return k0.sim + (k1.sim - k0.sim) * Math.min(1, eased);
      }
      if (i === TIME_KEYFRAMES.length - 2) {
        const eased = 1 - Math.pow(1 - u, 2);
        return k0.sim + (k1.sim - k0.sim) * eased;
      }
      return k0.sim + (k1.sim - k0.sim) * u;
    }
  }
  return TIME_KEYFRAMES[TIME_KEYFRAMES.length - 1].sim;
}

export function getTimeScaleLabel(filmTime: number): string {
  if (filmTime < 36) return "STANDBY";
  if (filmTime < 44) return "0.35× LAUNCH";
  if (filmTime < 56) return "0.16× MACRO SLOW-MO";
  if (filmTime < 68) return "0.22× ASCENT";
  if (filmTime < 78) return "0.32× THRESHOLD";
  if (filmTime < 102) return "0.30× HORIZON";
  return "FINALE";
}

export function getCurrentAct(filmTime: number): FilmAct {
  for (const act of FILM_ACTS) {
    if (filmTime >= act.start && filmTime < act.end) return act;
  }
  return FILM_ACTS[FILM_ACTS.length - 1];
}

export function getActiveNarration(filmTime: number): NarrationCue | null {
  for (const cue of NARRATION_CUES) {
    if (filmTime >= cue.start && filmTime <= cue.end) return cue;
  }
  return null;
}

export function smoothStep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const frames = Math.floor((clamped % 1) * 24);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}:${String(frames).padStart(2, "0")}`;
}
