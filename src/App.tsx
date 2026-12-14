import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { DocumentaryAudioEngine } from "./audio/documentaryAudio";
import { DocumentaryCanvas } from "./components/DocumentaryCanvas";
import { PhysicsProofPanel } from "./components/PhysicsProofPanel";
import { ScriptEditorPanel } from "./components/ScriptEditorPanel";
import { createPhysicsSimulation } from "./simulation/brachistochronePhysics";
import {
  DEFAULT_SCRIPT,
  DocumentaryScript,
  FILM_ACTS,
  TOTAL_FILM_DURATION,
  filmTimeToSimTime,
  formatTimecode,
  getCurrentAct,
} from "./simulation/documentaryTimeline";
import { exportClientMp4, isWebCodecsH264Supported } from "./video/clientMp4Exporter";

export default function App() {
  const sim = useMemo(() => createPhysicsSimulation(), []);
  const audioRef = useRef<DocumentaryAudioEngine | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const [filmTime, setFilmTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isMuted, setIsMuted] = useState<boolean>(true); // Starts muted for browser autoplay policy; click to unmute
  const [letterbox, setLetterbox] = useState<boolean>(true);
  const [showTelemetry, setShowTelemetry] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [script, setScript] = useState<DocumentaryScript>(DEFAULT_SCRIPT);

  // Video Export state
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isTranscoding, setIsTranscoding] = useState<boolean>(false);
  const [clientRenderPct, setClientRenderPct] = useState<number>(0);
  const [clientRenderTime, setClientRenderTime] = useState<number>(0);
  const [isClientRendering, setIsClientRendering] = useState<boolean>(false);
  const [exportRate, setExportRate] = useState<1 | 2 | 4>(1);
  const [stretchToTwoMin, setStretchToTwoMin] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportedMp4, setExportedMp4] = useState<{
    url: string;
    downloadUrl: string;
    sizeBytes: number;
    isBlob?: boolean;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const exportCancelRef = useRef<boolean>(false);
  const clientAbortRef = useRef<AbortController | null>(null);

  // Lazy-create audio engine
  const getAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new DocumentaryAudioEngine();
    }
    return audioRef.current;
  }, []);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  // Main 60fps animation loop
  useEffect(() => {
    if (!isPlaying) {
      const sample = sim.sampleAtSimTime(filmTimeToSimTime(filmTime));
      audioRef.current?.update(filmTime, false, sample);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      setFilmTime((prev) => {
        const effectiveRate = isRecording ? exportRate : playbackRate;
        const next = prev + dt * effectiveRate;
        if (next >= TOTAL_FILM_DURATION) {
          if (isRecording) {
            // Stop recording cleanly at 02:00.00
            if (recorderRef.current && recorderRef.current.state === "recording") {
              recorderRef.current.stop();
            }
            setIsPlaying(false);
            return TOTAL_FILM_DURATION;
          }
          // Hold cleanly at end card
          setIsPlaying(false);
          return TOTAL_FILM_DURATION;
        }
        return next;
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackRate, isRecording, exportRate, sim]);

  // Update Web Audio engine on every filmTime tick
  useEffect(() => {
    if (!audioRef.current) return;
    const sample = sim.sampleAtSimTime(filmTimeToSimTime(filmTime));
    audioRef.current.update(filmTime, isPlaying, sample);
  }, [filmTime, isPlaying, sim]);

  // Listen for fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const handleTogglePlay = useCallback(async () => {
    if (isRecording) return;
    const audio = getAudio();
    await audio.resume();
    if (filmTime >= TOTAL_FILM_DURATION - 0.1) {
      audio.resetTriggers();
      setFilmTime(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((p) => !p);
  }, [filmTime, getAudio, isRecording]);

  const handleRestart = useCallback(async () => {
    if (isRecording) return;
    const audio = getAudio();
    await audio.resume();
    audio.resetTriggers();
    setFilmTime(0);
    setIsPlaying(true);
  }, [getAudio, isRecording]);

  const handleJumpTo = useCallback(
    async (targetSeconds: number) => {
      if (isRecording) return;
      const audio = getAudio();
      await audio.resume();
      setFilmTime(Math.max(0, Math.min(TOTAL_FILM_DURATION, targetSeconds)));
      setIsPlaying(true);
    },
    [getAudio, isRecording]
  );

  const handleToggleMute = useCallback(async () => {
    const audio = getAudio();
    await audio.resume();
    setIsMuted((prev) => {
      const next = !prev;
      audio.setMuted(next);
      return next;
    });
  }, [getAudio]);

  const handleToggleFullscreen = useCallback(async () => {
    const el = stageContainerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen blocked
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === "f" || e.key === "F") {
        handleToggleFullscreen();
      } else if (e.key === "r" || e.key === "R") {
        handleRestart();
      } else if (e.key === "m" || e.key === "M") {
        handleToggleMute();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleTogglePlay, handleToggleFullscreen, handleRestart, handleToggleMute]);

  const triggerDownload = useCallback((href: string, filename: string) => {
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  // Fast standalone client-side H.264 MP4 export (works on Vercel static & everywhere)
  const startFastClientMp4 = useCallback(
    async (speedMultiplier: 1 | 4) => {
      setExportError(null);
      setExportedMp4(null);
      setCopiedLink(false);

      const supported = await isWebCodecsH264Supported();
      if (!supported) {
        // Fallback to MediaRecorder flow if WebCodecs H.264 unavailable
        startVideoExport(speedMultiplier === 1 ? 2 : 4, speedMultiplier === 1);
        return;
      }

      const abortController = new AbortController();
      clientAbortRef.current = abortController;
      setIsClientRendering(true);
      setClientRenderPct(0);
      setClientRenderTime(0);

      try {
        const result = await exportClientMp4({
          sim,
          letterbox,
          showTelemetry,
          script,
          speedMultiplier,
          signal: abortController.signal,
          onProgress: (pct, t) => {
            setClientRenderPct(pct);
            setClientRenderTime(t);
          },
        });

        const mp4Data = {
          url: result.url,
          downloadUrl: result.url,
          sizeBytes: result.sizeBytes,
          isBlob: true,
        };
        setExportedMp4(mp4Data);
        triggerDownload(
          result.url,
          speedMultiplier === 1 ? "the-valley-principle-2min.mp4" : "the-valley-principle-30s.mp4"
        );
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setExportError(
            err instanceof Error ? err.message : "Client MP4 encoding failed."
          );
        }
      } finally {
        setIsClientRendering(false);
        clientAbortRef.current = null;
      }
    },
    [sim, letterbox, showTelemetry, script, triggerDownload]
  );

  // Real-time 1080p MP4 Video Export (Canvas + Web Audio -> Native MP4 or FFmpeg H.264 MP4)
  const startVideoExport = useCallback(
    async (rate: 1 | 2 | 4, stretch2Min: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setExportError(null);
      setExportedMp4(null);
      setCopiedLink(false);

      if (typeof MediaRecorder === "undefined" || !canvas.captureStream) {
        setExportError("Video recording is not supported in this browser. Try Chrome or Edge.");
        return;
      }

      try {
        const audio = getAudio();
        await audio.resume();
        const includeAudio = rate === 1 && !stretch2Min;
        audio.setMuted(!includeAudio);
        setIsMuted(!includeAudio);
        audio.resetTriggers();

        const videoStream = canvas.captureStream(60);
        const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

        if (includeAudio) {
          const audioStream = audio.getMediaStream();
          if (audioStream) {
            tracks.push(...audioStream.getAudioTracks());
          }
        }

        const combinedStream = new MediaStream(tracks);
        const mimeTypes = stretch2Min
          ? ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
          : [
              "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
              "video/mp4",
              "video/webm;codecs=vp9,opus",
              "video/webm;codecs=vp8,opus",
              "video/webm",
            ];
        const chosenMime = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || "";

        const recorder = chosenMime
          ? new MediaRecorder(combinedStream, {
              mimeType: chosenMime,
              videoBitsPerSecond: 10_000_000,
            })
          : new MediaRecorder(combinedStream);

        recordedChunksRef.current = [];
        exportCancelRef.current = false;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          setIsRecording(false);
          if (exportCancelRef.current) return;
          const recordedBlob = new Blob(recordedChunksRef.current, {
            type: chosenMime || "video/webm",
          });

          // If browser natively recorded MP4 directly (no stretch needed), serve immediately!
          if (chosenMime.startsWith("video/mp4") && !stretch2Min) {
            const blobUrl = URL.createObjectURL(recordedBlob);
            setExportedMp4({
              url: blobUrl,
              downloadUrl: blobUrl,
              sizeBytes: recordedBlob.size,
              isBlob: true,
            });
            triggerDownload(blobUrl, "the-valley-principle.mp4");
            return;
          }

          setIsTranscoding(true);
          try {
            const stretchQuery = stretch2Min ? "?stretchPts=2" : "";
            const resp = await fetch(`/api/convert-mp4${stretchQuery}`, {
              method: "POST",
              headers: { "Content-Type": "application/octet-stream" },
              body: recordedBlob,
            });
            if (!resp.ok) {
              const errData = await resp.json().catch(() => ({}));
              throw new Error(errData.error || `Server MP4 conversion unavailable (${resp.status})`);
            }
            const data = (await resp.json()) as {
              url: string;
              downloadUrl: string;
              sizeBytes: number;
            };
            setExportedMp4({ ...data, isBlob: false });
            triggerDownload(data.downloadUrl, "the-valley-principle.mp4");
          } catch {
            // Static host fallback: deliver WebM directly if server FFmpeg isn't running
            const fallbackUrl = URL.createObjectURL(recordedBlob);
            setExportError(
              "Downloaded .webm directly (use Fast 2:00 Master MP4 above for instant standalone .mp4)."
            );
            triggerDownload(fallbackUrl, "the-valley-principle.webm");
            URL.revokeObjectURL(fallbackUrl);
          } finally {
            setIsTranscoding(false);
          }
        };

        recorderRef.current = recorder;
        setExportRate(rate);
        setStretchToTwoMin(stretch2Min);
        setFilmTime(0);
        setIsRecording(true);
        setIsPlaying(true);
        recorder.start(250);
      } catch (err) {
        setExportError(err instanceof Error ? err.message : "Could not initialize video export.");
        setIsRecording(false);
      }
    },
    [getAudio, triggerDownload]
  );

  const handleCopyMp4Link = useCallback(async (relUrl: string) => {
    const absUrl = `${window.location.origin}${relUrl}`;
    try {
      await navigator.clipboard.writeText(absUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }, []);

  const cancelVideoExport = useCallback(() => {
    exportCancelRef.current = true;
    if (clientAbortRef.current) {
      clientAbortRef.current.abort();
      setIsClientRendering(false);
    }
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
    setIsRecording(false);
    setIsPlaying(false);
  }, []);

  const currentAct = getCurrentAct(filmTime);
  const exportPct = Math.min(100, Math.round((filmTime / TOTAL_FILM_DURATION) * 100));

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-white/10 bg-[#050505]/95 sticky top-0 z-40 backdrop-blur-sm">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 h-14 flex items-center justify-between gap-8">
          <a
            href="#stage"
            className="text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            THE VALLEY PRINCIPLE
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-white/70">
            <a
              href="#stage"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Film Stage
            </a>
            <a
              href="#chapters"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Chapters
            </a>
            <a
              href="#physics"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Physics Proof
            </a>
            <a
              href="#customize"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Script Studio
            </a>
          </nav>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-mono font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export MP4
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* SECTION 1: CINEMA STAGE (Undisputed Primary Focal Anchor) */}
        <section id="stage" className="pt-6 pb-10">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
            {/* Clean Editorial Kicker Row */}
            <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
              <div className="flex items-center gap-3 text-xs font-mono text-white/60">
                <span className="text-[#EF4444] font-semibold">{currentAct.kicker}</span>
                <span aria-hidden="true">·</span>
                <span className="text-white/90">{currentAct.title}</span>
                <span aria-hidden="true">·</span>
                <span>1920×1080 Motion Graphics</span>
              </div>

              <div className="text-xs font-mono text-white/60 tabular-nums">
                {formatTimecode(filmTime)} / {formatTimecode(TOTAL_FILM_DURATION)}
              </div>
            </div>

            {/* 16:9 Cinema Stage */}
            <div
              ref={stageContainerRef}
              className="relative w-full aspect-video max-h-[76vh] bg-[#050505] border border-white/15 overflow-hidden group"
            >
              <div
                onClick={handleTogglePlay}
                className="w-full h-full cursor-pointer"
                title="Click to Play / Pause (Space)"
              >
                <DocumentaryCanvas
                  sim={sim}
                  filmTime={filmTime}
                  isPlaying={isPlaying}
                  letterbox={letterbox}
                  showTelemetry={showTelemetry}
                  script={script}
                  canvasRef={canvasRef}
                />
              </div>

              {/* Minimal center Play / Replay prompt only when paused */}
              {!isPlaying && !isRecording && (
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={filmTime >= TOTAL_FILM_DURATION - 0.1 ? "Replay Film" : "Play Film"}
                  className="absolute inset-0 m-auto w-16 h-16 flex items-center justify-center bg-black/80 border border-white/30 hover:border-[#DC2626] hover:bg-[#DC2626] text-white transition-colors cursor-pointer"
                >
                  {filmTime >= TOTAL_FILM_DURATION - 0.1 ? (
                    <RotateCcw className="w-6 h-6" />
                  ) : (
                    <Play className="w-6 h-6 ml-0.5" />
                  )}
                </button>
              )}

              {/* Sound prompt banner when muted during playback */}
              {isMuted && isPlaying && !isRecording && (
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="absolute top-4 right-4 z-20 inline-flex items-center gap-2 px-3.5 py-2 bg-black/85 border border-white/20 hover:border-[#DC2626] text-xs font-mono text-white transition-colors cursor-pointer"
                >
                  <VolumeX className="w-3.5 h-3.5 text-[#EF4444]" />
                  Enable Score
                </button>
              )}
            </div>

            {/* Director Transport & Scrubber Deck */}
            <div className="border-x border-b border-white/15 bg-[#0A0A0A] px-4 sm:px-6 py-4 space-y-3">
              {/* Timeline Scrubber with Act Tick Marks */}
              <div className="relative pt-1 pb-2">
                <div className="relative flex items-center">
                  <input
                    type="range"
                    min={0}
                    max={TOTAL_FILM_DURATION}
                    step={0.05}
                    value={filmTime}
                    disabled={isRecording}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setFilmTime(val);
                    }}
                    aria-label="Documentary timeline"
                    className="doc-scrubber w-full z-10"
                  />
                </div>
                {/* Act Markers underneath scrubber */}
                <div className="hidden sm:grid grid-cols-6 gap-1 mt-2">
                  {FILM_ACTS.map((act) => {
                    const active = filmTime >= act.start && filmTime < act.end;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => handleJumpTo(act.start)}
                        disabled={isRecording}
                        className={`text-left px-2 py-1 border-t-2 transition-colors cursor-pointer ${
                          active
                            ? "border-[#DC2626] text-white"
                            : "border-white/15 text-white/45 hover:text-white/80 hover:border-white/40"
                        }`}
                      >
                        <div className="text-[11px] font-mono truncate">
                          {act.kicker} · {Math.floor(act.start / 60)}:{String(act.start % 60).padStart(2, "0")}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Control Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    disabled={isRecording}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-white text-black hover:bg-white/90 text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {isPlaying ? "Pause" : filmTime >= TOTAL_FILM_DURATION - 0.1 ? "Replay" : "Play"}
                  </button>

                  <button
                    type="button"
                    onClick={handleRestart}
                    disabled={isRecording}
                    className="inline-flex items-center gap-2 px-3.5 py-2 border border-white/15 hover:border-white/40 text-xs font-mono text-white/80 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Restart from 0:00 (R)"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restart
                  </button>

                  {/* Preview Speed Segmented Control */}
                  <div className="flex items-center border border-white/15 ml-1">
                    {[1, 2, 4].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        disabled={isRecording}
                        onClick={() => setPlaybackRate(spd)}
                        className={`px-2.5 py-2 text-xs font-mono transition-colors cursor-pointer ${
                          playbackRate === spd
                            ? "bg-[#DC2626] text-white font-semibold"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        {spd}×
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 border text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      !isMuted
                        ? "border-[#DC2626] text-white bg-[#DC2626]/15"
                        : "border-white/15 text-white/70 hover:text-white hover:border-white/40"
                    }`}
                  >
                    {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    {isMuted ? "Audio Off" : "Audio On"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setLetterbox((v) => !v)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 border text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      letterbox
                        ? "border-white/40 text-white"
                        : "border-white/15 text-white/60 hover:text-white"
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" />
                    {letterbox ? "2.39:1 Scope" : "16:9 Full"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowTelemetry((v) => !v)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 border text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showTelemetry
                        ? "border-white/40 text-white"
                        : "border-white/15 text-white/60 hover:text-white"
                    }`}
                  >
                    {showTelemetry ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {showTelemetry ? "HUD Visible" : "Clean Feed"}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    className="inline-flex items-center gap-2 px-3.5 py-2 border border-white/15 hover:border-white/40 text-xs font-mono text-white/80 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title="Fullscreen Cinema Mode (F)"
                  >
                    {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                    Fullscreen
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: 6-ACT DOCUMENTARY STORYBOARD */}
        <section id="chapters" className="border-t border-white/10 py-16">
          <div className="max-w-[1440px] mx-auto px-6 lg:px-10">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
              <div>
                <p className="text-xs font-mono tracking-widest text-[#DC2626] mb-2">
                  TWO-MINUTE ARCHITECTURE
                </p>
                <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-white max-w-2xl">
                  Six Acts From Illusion to Velocity
                </h2>
              </div>
              <p className="text-sm text-white/60 max-w-md leading-relaxed">
                Select any chapter below to cue the motion graphics camera directly to that moment in the 2:00 documentary sequence.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {FILM_ACTS.map((act) => {
                const isCurrent = filmTime >= act.start && filmTime < act.end;
                const descriptions: Record<number, string> = {
                  1: "Two identical iron spheres sit at the summit. The linear slope appears clean, short, and effortless.",
                  2: "The camera pulls back to expose the crimson valley—deeper, longer, and demanding an uphill climb.",
                  3: "Both spheres release simultaneously. Slow-motion captures gravitational energy forging speed at -60m depth.",
                  4: "Carrying peak momentum from the abyss, the valley sphere climbs out and overtakes the linear path to win.",
                  5: "Past the finish threshold, superior exit momentum drives the valley sphere far ahead into the open distance.",
                  6: "Stark black, red, and white closing manifesto: depth is not a delay—depth is the engine of speed.",
                };

                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => handleJumpTo(act.start)}
                    className={`text-left p-6 border transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                      isCurrent
                        ? "border-[#DC2626] bg-[#110707]"
                        : "border-white/15 bg-[#090909] hover:border-white/35"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3 text-xs font-mono mb-3">
                        <span className={isCurrent ? "text-[#EF4444] font-semibold" : "text-white/50"}>
                          {act.kicker}
                        </span>
                        <span className="text-white/50 tabular-nums">
                          {formatTimecode(act.start).slice(0, 5)} – {formatTimecode(act.end).slice(0, 5)}
                        </span>
                      </div>
                      <h3 className="text-xl font-semibold text-white mb-2">{act.title}</h3>
                      <p className="text-sm text-white/65 leading-relaxed">{descriptions[act.id]}</p>
                    </div>
                    <div className="text-xs font-mono text-white/50">
                      {isCurrent ? "Currently Playing" : "Jump to Chapter"}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* SECTION 3: LIVE PHYSICS PROOF */}
        <PhysicsProofPanel sim={sim} filmTime={filmTime} />

        {/* SECTION 4: SCRIPT & TITLE EDITOR */}
        <ScriptEditorPanel script={script} onChange={setScript} />
      </main>

      <footer className="border-t border-white/10 py-8 bg-[#050505]">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-white/45">
          <span>THE VALLEY PRINCIPLE · 1920×1080 MOTION GRAPHICS ENGINE</span>
          <span>SPACE: PLAY/PAUSE · F: FULLSCREEN · M: AUDIO · R: RESTART</span>
        </div>
      </footer>

      {/* MP4 VIDEO EXPORT MODAL */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#0A0A0A] border border-white/20 p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-[#EF4444] mb-1">1080P H.264 MP4 RENDER</p>
                <h2 className="text-2xl font-bold text-white">Export Documentary MP4</h2>
              </div>
              {!isRecording && !isTranscoding && !isClientRendering && (
                <button
                  type="button"
                  onClick={() => setExportModalOpen(false)}
                  aria-label="Close export dialog"
                  className="p-2 text-white/60 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {isClientRendering ? (
              <div className="space-y-5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#EF4444]">RENDERING 1080P H.264 MP4</span>
                  <span className="text-white tabular-nums">
                    {clientRenderPct}% · {formatTimecode(clientRenderTime)}
                  </span>
                </div>

                <div className="w-full h-2 bg-white/10">
                  <div
                    className="h-full bg-[#DC2626] transition-all duration-100"
                    style={{ width: `${clientRenderPct}%` }}
                  />
                </div>

                <p className="text-xs text-white/60 leading-relaxed">
                  Encoding 1920×1080 H.264 frames directly in your browser. Your `.mp4` download will start automatically when complete.
                </p>

                <button
                  type="button"
                  onClick={cancelVideoExport}
                  className="w-full px-4 py-2.5 border border-white/25 hover:border-white text-xs font-mono text-white transition-colors cursor-pointer"
                >
                  Cancel Render
                </button>
              </div>
            ) : isTranscoding ? (
              <div className="space-y-4 py-4">
                <div className="text-xs font-mono text-[#EF4444]">
                  ENCODING H.264 MP4...
                </div>
                <div className="w-full h-2 bg-white/10 overflow-hidden">
                  <div className="h-full bg-[#DC2626] w-2/3 transition-all duration-300" />
                </div>
                <p className="text-xs text-white/65 leading-relaxed">
                  Finalizing your 1080p <span className="font-mono text-white">.mp4</span> file. Your download will start in seconds.
                </p>
              </div>
            ) : isRecording ? (
              <div className="space-y-5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#EF4444]">CAPTURING 1920×1080 FRAMES</span>
                  <span className="text-white tabular-nums">
                    {exportPct}% · {formatTimecode(filmTime)}
                  </span>
                </div>

                <div className="w-full h-2 bg-white/10">
                  <div
                    className="h-full bg-[#DC2626] transition-all duration-150"
                    style={{ width: `${exportPct}%` }}
                  />
                </div>

                <p className="text-xs text-white/60 leading-relaxed">
                  Keep this browser tab active until capture reaches 100%.
                </p>

                <button
                  type="button"
                  onClick={cancelVideoExport}
                  className="w-full px-4 py-2.5 border border-white/25 hover:border-white text-xs font-mono text-white transition-colors cursor-pointer"
                >
                  Cancel Capture
                </button>
              </div>
            ) : exportedMp4 ? (
              <div className="space-y-5">
                <div className="border border-white/15 bg-black">
                  <video
                    src={exportedMp4.url}
                    controls
                    playsInline
                    className="w-full aspect-video block"
                  />
                </div>

                {!exportedMp4.isBlob ? (
                  <div className="p-3.5 border border-white/15 bg-[#0F0F0F] space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono text-white/55">
                      <span>DIRECT MP4 STREAM LINK</span>
                      <span className="tabular-nums">
                        {(exportedMp4.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${window.location.origin}${exportedMp4.url}`}
                        className="flex-1 bg-black border border-white/15 px-3 py-2 text-xs font-mono text-white/90 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopyMp4Link(exportedMp4.url)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 border border-white/20 hover:border-white text-xs font-mono text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedLink ? <Check className="w-3.5 h-3.5 text-[#EF4444]" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedLink ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-xs font-mono text-white/60 border border-white/10 px-3.5 py-2.5 bg-[#0F0F0F]">
                    <span>1080P H.264 MP4 READY</span>
                    <span className="tabular-nums">
                      {(exportedMp4.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <a
                    href={exportedMp4.downloadUrl}
                    download="the-valley-principle.mp4"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-mono font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .MP4
                  </a>
                  <a
                    href={exportedMp4.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-white/25 hover:border-white text-white text-xs font-mono transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open MP4 in New Tab
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => setExportedMp4(null)}
                  className="w-full py-2 text-xs font-mono text-white/55 hover:text-white transition-colors cursor-pointer"
                >
                  Render Another Cut
                </button>
              </div>
            ) : (
              <>
                <p className="text-sm text-white/70 leading-relaxed">
                  Render and download a crisp 1920×1080 H.264{" "}
                  <span className="font-mono text-white">.mp4</span> file ready for your documentary timeline.
                </p>

                {exportError && (
                  <div className="p-3 border border-[#DC2626] bg-[#DC2626]/10 text-xs font-mono text-[#FCA5A5]">
                    {exportError}
                  </div>
                )}

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => startFastClientMp4(1)}
                    className="w-full text-left p-4 border border-[#DC2626] bg-[#DC2626]/10 hover:bg-[#DC2626]/20 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-mono text-sm font-semibold text-white mb-1">
                      <span>Full 2:00 Master MP4 (Fast Direct Render)</span>
                      <span className="text-[#EF4444]">~15s render</span>
                    </div>
                    <p className="text-xs text-white/65">
                      Renders all 3,600 frames at 1080p 30fps directly into a standard .mp4 file with zero server wait.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => startFastClientMp4(4)}
                    className="w-full text-left p-4 border border-white/20 hover:border-white/50 bg-[#0F0F0F] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-mono text-sm font-semibold text-white mb-1">
                      <span>Quick 30s Highlight MP4 (4× Speed)</span>
                      <span className="text-white/80">~5s render</span>
                    </div>
                    <p className="text-xs text-white/65">
                      Fast 30-second 1080p .mp4 cut of the full 6-act arc for instant review or social reels.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => startVideoExport(1, false)}
                    className="w-full text-left p-4 border border-white/15 hover:border-white/40 bg-[#0D0D0D] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between font-mono text-sm font-semibold text-white mb-1">
                      <span>Real-Time 2:00 Cut With Score Audio</span>
                      <span className="text-white/70">120s capture</span>
                    </div>
                    <p className="text-xs text-white/65">
                      Records in real time with synthesized documentary score and rolling sphere sound effects.
                    </p>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
