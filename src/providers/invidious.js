// Invidious 公開インスタンス。Appple-Tube / ryou / sennin-tube-plus などの取得方式。
import { INVIDIOUS, REGION, LANG } from "../config.js";
import { getJSON, race, viewText, emptyStreams } from "../util.js";

const api = (path, ok = () => true) =>
  race(INVIDIOUS, async (base) => {
    const data = await getJSON(`${base}/api/v1${path}`);
    if (!ok(data)) throw new Error("空の応答");
    return { data, base };
  });

const abs = (u, base) => (!u ? "" : u.startsWith("//") ? `https:${u}` : new URL(u, base).href);

export function toItem(v, base) {
  if (v.type === "channel")
    return {
      type: "channel",
      id: v.authorId,
      name: v.author,
      avatar: abs(v.authorThumbnails?.at(-1)?.url, base),
      subscribers: v.subCount ? `登録者 ${v.subCount}人` : "",
    };
  if (!v.videoId) return null;
  return {
    type: "video",
    id: v.videoId,
    title: v.title,
    author: v.author || "",
    authorId: v.authorId || "",
    views: viewText(v.viewCount) || v.viewCountText || "",
    published: v.publishedText || "",
    duration: v.lengthSeconds || 0,
    live: Boolean(v.liveNow),
  };
}
const items = (arr, base) => (arr || []).map((v) => toItem(v, base)).filter(Boolean);

export default {
  id: "invidious",
  name: "Invidious",

  async search(q) {
    const r = await api(`/search?q=${encodeURIComponent(q)}&region=${REGION}&hl=${LANG}&type=all`, (d) => d.length);
    return items(r.data, r.base);
  },
  async trending(type = "") {
    const r = await api(`/trending?region=${REGION}&hl=${LANG}${type ? `&type=${type}` : ""}`, (d) => d.length);
    return items(r.data, r.base);
  },
  async suggest(q) {
    const r = await api(`/search/suggestions?q=${encodeURIComponent(q)}&hl=${LANG}`);
    return r.data.suggestions || [];
  },
  async video(id) {
    const { data: d, base } = await api(`/videos/${id}?hl=${LANG}`, (x) => x.title);
    return {
      id,
      title: d.title,
      description: d.description || "",
      author: d.author,
      authorId: d.authorId,
      avatar: abs(d.authorThumbnails?.at(-1)?.url, base),
      views: d.viewCount || 0,
      likes: d.likeCount || 0,
      published: d.publishedText || "",
      duration: d.lengthSeconds || 0,
      live: Boolean(d.liveNow),
      related: items(d.recommendedVideos, base),
    };
  },
  async comments(id) {
    const { data, base } = await api(`/comments/${id}?hl=${LANG}`, (d) => d.comments);
    return data.comments.map((c) => ({
      author: c.author,
      avatar: abs(c.authorThumbnails?.[0]?.url, base),
      text: c.content,
      likes: String(c.likeCount ?? ""),
      published: c.publishedText || "",
    }));
  },
  async channel(id) {
    const { data: d, base } = await api(`/channels/${id}?hl=${LANG}`, (x) => x.author);
    return {
      id,
      name: d.author,
      avatar: abs(d.authorThumbnails?.at(-1)?.url, base),
      description: d.description || "",
      videos: items(d.latestVideos, base),
    };
  },
  async streams(id) {
    const { data: d, base } = await api(`/videos/${id}`, (x) => x.formatStreams?.length || x.adaptiveFormats?.length || x.hlsUrl);
    const out = emptyStreams();
    if (d.hlsUrl) out.hls = abs(d.hlsUrl, base);
    for (const f of d.formatStreams || []) out.muxed.push({ url: abs(f.url, base), quality: f.qualityLabel, mime: f.type });
    for (const f of d.adaptiveFormats || []) {
      if (f.type?.startsWith("audio/")) out.audio.push({ url: abs(f.url, base), bitrate: Number(f.bitrate), mime: f.type });
      else out.video.push({ url: abs(f.url, base), quality: f.qualityLabel, mime: f.type });
    }
    return out;
  },
};
