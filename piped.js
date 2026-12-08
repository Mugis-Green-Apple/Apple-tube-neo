// Piped 公開インスタンス。K-tube / Choco-Tube-Plus などの取得方式。
import { PIPED, REGION } from "../config.js";
import { getJSON, race, viewText, emptyStreams } from "../util.js";

const api = (path, ok = () => true) =>
  race(PIPED, async (base) => {
    const data = await getJSON(`${base}${path}`);
    if (!ok(data)) throw new Error("空の応答");
    return data;
  });

const channelId = (url) => url?.split("/channel/")[1] || "";

export function toItem(v) {
  if (v.type === "channel")
    return { type: "channel", id: channelId(v.url), name: v.name, avatar: v.thumbnail, subscribers: "" };
  const id = v.url?.match(/v=([\w-]{11})/)?.[1];
  if (!id) return null;
  return {
    type: "video",
    id,
    title: v.title,
    author: v.uploaderName || "",
    authorId: channelId(v.uploaderUrl),
    avatar: v.uploaderAvatar || "",
    views: viewText(v.views),
    published: v.uploadedDate || "",
    duration: Math.max(v.duration || 0, 0),
    live: v.duration === -1,
  };
}
const items = (arr) => (arr || []).map(toItem).filter(Boolean);

export default {
  id: "piped",
  name: "Piped",

  async search(q) {
    const d = await api(`/search?q=${encodeURIComponent(q)}&filter=all`, (x) => x.items?.length);
    return items(d.items);
  },
  async trending() {
    return items(await api(`/trending?region=${REGION}`, (x) => x.length));
  },
  async suggest(q) {
    return api(`/suggestions?query=${encodeURIComponent(q)}`, Array.isArray);
  },
  async video(id) {
    const d = await api(`/streams/${id}`, (x) => x.title);
    return {
      id,
      title: d.title,
      description: (d.description || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""),
      author: d.uploader,
      authorId: channelId(d.uploaderUrl),
      avatar: d.uploaderAvatar || "",
      views: d.views || 0,
      likes: d.likes || 0,
      published: d.uploadDate?.slice(0, 10) || "",
      duration: d.duration || 0,
      live: Boolean(d.livestream),
      related: items(d.relatedStreams),
    };
  },
  async comments(id) {
    const d = await api(`/comments/${id}`, (x) => x.comments);
    return d.comments.map((c) => ({
      author: c.author,
      avatar: c.thumbnail,
      text: (c.commentText || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""),
      likes: String(c.likeCount ?? ""),
      published: c.commentedTime || "",
    }));
  },
  async channel(id) {
    const d = await api(`/channel/${id}`, (x) => x.name);
    return { id, name: d.name, avatar: d.avatarUrl, description: d.description || "", videos: items(d.relatedStreams) };
  },
  async streams(id) {
    const d = await api(`/streams/${id}`, (x) => x.videoStreams?.length || x.hls);
    const out = emptyStreams();
    out.hls = d.hls || null;
    for (const f of d.videoStreams || [])
      (f.videoOnly ? out.video : out.muxed).push({ url: f.url, quality: f.quality, mime: f.mimeType });
    for (const f of d.audioStreams || []) out.audio.push({ url: f.url, bitrate: f.bitrate, mime: f.mimeType });
    return out;
  },
};
