import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXPORT_DIR = "/tmp/valley-exports";

fs.mkdirSync(EXPORT_DIR, { recursive: true });

// Clean up expired exports older than 2 hours
function cleanupOldExports(): void {
  try {
    const now = Date.now();
    for (const file of fs.readdirSync(EXPORT_DIR)) {
      const fullPath = path.join(EXPORT_DIR, file);
      const stat = fs.statSync(fullPath);
      if (now - stat.mtimeMs > 2 * 60 * 60 * 1000) {
        fs.unlinkSync(fullPath);
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

async function startServer(): Promise<void> {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Accept raw WebM video upload for server-side FFmpeg MP4 transcoding
  app.post(
    "/api/convert-mp4",
    express.raw({ type: "*/*", limit: "250mb" }),
    async (req, res) => {
      cleanupOldExports();
      const body = req.body as Buffer | undefined;
      if (!body || !Buffer.isBuffer(body) || body.length < 1024) {
        res.status(400).json({ error: "Missing or empty video recording payload." });
        return;
      }

      const stretchParam = Number(req.query.stretchPts || 1);
      const stretchPts = stretchParam === 2 || stretchParam === 4 ? stretchParam : 1;

      const id = crypto.randomUUID();
      const webmPath = path.join(EXPORT_DIR, `${id}.webm`);
      const mp4Path = path.join(EXPORT_DIR, `${id}.mp4`);

      try {
        await fs.promises.writeFile(webmPath, body);

        const args: string[] = ["-y", "-i", webmPath];
        if (stretchPts > 1) {
          args.push(
            "-filter:v",
            `setpts=${stretchPts.toFixed(1)}*PTS`,
            "-an",
            "-r",
            "30"
          );
        } else {
          args.push("-c:a", "aac", "-b:a", "192k");
        }
        args.push(
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "18",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          mp4Path
        );

        await execFileAsync("ffmpeg", args, { maxBuffer: 1024 * 1024 * 10 });

        const stat = await fs.promises.stat(mp4Path);
        await fs.promises.unlink(webmPath).catch(() => {});

        res.json({
          id,
          url: `/api/exports/${id}.mp4`,
          downloadUrl: `/api/exports/${id}.mp4?download=1`,
          sizeBytes: stat.size,
        });
      } catch (err) {
        await fs.promises.unlink(webmPath).catch(() => {});
        await fs.promises.unlink(mp4Path).catch(() => {});
        const message = err instanceof Error ? err.message : "FFmpeg conversion failed";
        res.status(500).json({ error: message });
      }
    }
  );

  // Serve generated MP4 with HTTP Range support so browsers can stream/open directly
  app.get("/api/exports/:filename", (req, res) => {
    const { filename } = req.params;
    if (!/^[a-f0-9-]+\.mp4$/i.test(filename)) {
      res.status(400).json({ error: "Invalid export file identifier." });
      return;
    }

    const filePath = path.join(EXPORT_DIR, filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: "Exported MP4 not found or expired." });
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const isDownload = req.query.download === "1";

    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader(
      "Content-Disposition",
      isDownload
        ? 'attachment; filename="the-valley-principle.mp4"'
        : 'inline; filename="the-valley-principle.mp4"'
    );

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Content-Length": chunkSize,
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { "Content-Length": fileSize });
      fs.createReadStream(filePath).pipe(res);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
