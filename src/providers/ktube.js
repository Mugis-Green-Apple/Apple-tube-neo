// K-tube API。https://html.cafe/x8c0b6c5b の /api/extract と、K-tube で使われる形式に対応。
import { KTUBE_EXTRACT, KTUBE_STREAM, KTUBE_WORKER } from "../config.js";
import { getJSON, emptyStreams, hasStreams } from "../util.js";

const isHttp = (u) => typeof u === "string" && /^https?:\/\//.test(u);

// 3種類の応答形式を共通の形にそろえる
export function normalize(data) {
  const out = emptyStreams();
  const addVideo = (url, quality, mime = "video/mp4") => isHttp(url) && out.video.push({ url, quality, mime });
  const addAudio = (url, mime = "audio/mp4") => isHttp(url) && out.audio.push({ url, mime });

  if (Array.isArray(data?.links)) {
    for (const l of data.links) {
      if (!isHttp(l?.href)) continue;
      const label = l.text || "";
      const quality = label.match(/(\d{3,4})\s*p/i)?.[0];
      if (/\.m3u8|manifest\/hls/.test(l.href)) out.hls ||= l.href;
      else if (/audio|音声|m4a|mp3/i.test(label) || /mime=audio/.test(l.href)) addAudio(l.href);
      else if (/video only|映像のみ/i.test(label)) addVideo(l.href, quality);
      else if (quality || /mime=video|\.mp4/.test(l.href)) out.muxed.push({ url: l.href, quality, mime: "video/mp4" });
    }
  } else if (data?.best) {
    addVideo(data.best.videoUrl, "best", "video/webm");
    addAudio(data.best.audioUrl);
    for (const v of data.videos || []) addVideo(v.url, v.quality, `video/${v.format || "webm"}`);
    for (const a of data.audios || []) addAudio(a.url, `audio/${a.format || "mp4"}`);
  } else if (data) {
    for (const f of data.formatStreams || [])
      if (isHttp(f.url)) out.muxed.push({ url: f.url, quality: f.qualityLabel, mime: f.type });
    for (const f of data.adaptiveFormats || [])
      f.type?.startsWith("audio/") ? addAudio(f.url, f.type) : addVideo(f.url, f.qualityLabel, f.type);
    if (isHttp(data.video)) out.muxed.push({ url: data.video, quality: "default", mime: "video/mp4" });
  }
  return out;
}

export default {
  id: "ktube",
  name: "K-tube API",

  async streams(id) {
    const attempts = [
      ...KTUBE_EXTRACT.map((b) => () =>
        getJSON(`${b}/api/extract`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: `https://www.youtube.com/watch?v=${id}` }),
          timeout: 15000,
        })),
      ...KTUBE_STREAM.map((b) => () => getJSON(`${b}/api/stream?videoId=${id}`)),
      ...KTUBE_WORKER.map((b) => () => getJSON(`${b}/video?v=${id}`)),
    ];
    let lastError = "再生できるURLがありません";
    for (const attempt of attempts) {
      try {
        const s = normalize(await attempt());
        if (hasStreams(s)) return s;
      } catch (e) {
        lastError = e.message;
      }
    }
    throw new Error(lastError);
  },
};
