// yt-dlp(任意)。サーバーにインストールされている場合のみ有効。Cookie は使いません。
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { emptyStreams } from "../util.js";

const run = promisify(execFile);
const BIN = process.env.YTDLP_PATH || "yt-dlp";

export default {
  id: "ytdlp",
  name: "yt-dlp",

  async streams(id) {
    let stdout;
    try {
      ({ stdout } = await run(BIN, ["-J", "--no-warnings", "--no-playlist", `https://www.youtube.com/watch?v=${id}`], {
        timeout: 30000,
        maxBuffer: 20 * 1024 * 1024,
      }));
    } catch (e) {
      throw new Error(e.code === "ENOENT" ? "yt-dlp が未インストールです" : "yt-dlp の取得に失敗しました");
    }
    const out = emptyStreams();
    for (const f of JSON.parse(stdout).formats || []) {
      if (!f.url) continue;
      if (f.protocol?.startsWith("m3u8")) {
        out.hls ||= f.manifest_url || null;
        continue;
      }
      const v = f.vcodec && f.vcodec !== "none";
      const a = f.acodec && f.acodec !== "none";
      const item = { url: f.url, quality: f.height ? `${f.height}p` : "", mime: `${v ? "video" : "audio"}/${f.ext === "m4a" ? "mp4" : f.ext}` };
      if (v && a) out.muxed.push(item);
      else if (v) out.video.push(item);
      else if (a) out.audio.push({ ...item, bitrate: (f.abr || 0) * 1000 });
    }
    return out;
  },
};
