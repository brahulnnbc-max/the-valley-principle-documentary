import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  RenderFrameState,
  renderDocumentaryFrame,
} from "../components/DocumentaryCanvas";
import { PhysicsSimulation } from "../simulation/brachistochronePhysics";
import { DocumentaryScript, TOTAL_FILM_DURATION } from "../simulation/documentaryTimeline";

export interface ClientMp4Options {
  sim: PhysicsSimulation;
  letterbox: boolean;
  showTelemetry: boolean;
  script: DocumentaryScript;
  speedMultiplier: 1 | 4; // 1 = full 120s 2:00 cut; 4 = fast 30s reel
  onProgress: (percent: number, currentFilmTime: number) => void;
  signal: AbortSignal;
}

export interface ClientMp4Result {
  url: string;
  sizeBytes: number;
}

export async function isWebCodecsH264Supported(): Promise<string | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    return null;
  }
  const candidates = ["avc1.640028", "avc1.4d0028", "avc1.420028", "avc1.42001f"];
  for (const codec of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        bitrate: 8_000_000,
        framerate: 30,
      });
      if (support.supported) return codec;
    } catch {
      // Try next profile
    }
  }
  return null;
}

export async function exportClientMp4(options: ClientMp4Options): Promise<ClientMp4Result> {
  const { sim, letterbox, showTelemetry, script, speedMultiplier, onProgress, signal } = options;

  const codec = await isWebCodecsH264Supported();
  if (!codec) {
    throw new Error("WebCodecs H.264 VideoEncoder is not available in this browser.");
  }

  const fps = 30;
  const outputDurationSec = TOTAL_FILM_DURATION / speedMultiplier;
  const totalFrames = Math.round(outputDurationSec * fps);
  const frameDurationUs = Math.round(1_000_000 / fps);

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize offscreen 2D canvas context.");
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
    },
    fastStart: "in-memory",
  });

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    bitrate: 8_000_000,
    framerate: fps,
  });

  const renderState: RenderFrameState = {
    sparks: [],
    lastFilmTime: 0,
  };

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        throw new DOMException("Export cancelled", "AbortError");
      }
      if (encoderError) {
        throw encoderError;
      }

      const filmTime = (i / totalFrames) * TOTAL_FILM_DURATION;
      renderDocumentaryFrame(
        ctx,
        sim,
        filmTime,
        true,
        letterbox,
        showTelemetry,
        script,
        renderState
      );

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });

      encoder.encode(frame, { keyFrame: i % 60 === 0 });
      frame.close();

      // Backpressure + keep UI responsive
      if (encoder.encodeQueueSize > 8 || i % 4 === 0) {
        onProgress(Math.round(((i + 1) / totalFrames) * 100), filmTime);
        while (encoder.encodeQueueSize > 8) {
          await new Promise((r) => setTimeout(r, 8));
        }
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await encoder.flush();
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: "video/mp4" });
    const url = URL.createObjectURL(blob);
    onProgress(100, TOTAL_FILM_DURATION);

    return {
      url,
      sizeBytes: blob.size,
    };
  } finally {
    if (encoder.state !== "closed") {
      encoder.close();
    }
  }
}
