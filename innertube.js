// YouTube 内部API (youtubei.js)。wkt-Plus / Choco-Tube-Plus と同じ系統の取得方式。
import { Innertube } from "youtubei.js";
import { REGION, LANG } from "../config.js";
import { toSeconds, emptyStreams } from "../util.js";

let client;
const yt = () =>
  (client ||= Innertube.create({ lang: LANG, location: REGION, retrieve_player: false }).catch((e) => {
    client = null;
    throw e;
  }));

const text = (t) => (typeof t === "string" ? t : t?.toString?.() || "");

export function toItem(n) {
  if (!n) return null;
  // 新形式 (LockupView)
  if (n.type === "LockupView") {
    if (n.content_type !== "VIDEO") return null;
    const rows = n.metadata?.metadata?.metadata_rows || [];
    const parts = rows.flatMap((r) => r.metadata_parts || []).map((p) => text(p.text));
    const badge = n.content_image?.overlays?.flatMap((o) => o.badges || [])?.[0]?.text;
    return {
      type: "video",
      id: n.content_id,
      title: text(n.metadata?.title),
      author: parts[0] || "",
      authorId: n.metadata?.image?.renderer_context?.command_context?.on_tap?.payload?.browseId || "",
      views: parts[1] || "",
      published: parts[2] || "",
      duration: toSeconds(badge),
    };
  }
  if (n.type === "Channel") {
    return {
      type: "channel",
      id: n.id || n.author?.id,
      name: text(n.author?.name),
      avatar: n.author?.thumbnails?.[0]?.url?.replace(/^\/\//, "https://") || "",
      subscribers: text(n.video_count) || text(n.subscriber_count),
    };
  }
  const id = n.video_id || n.id;
  if (!/^[A-Za-z0-9_-]{11}$/.test(id || "")) return null;
  return {
    type: "video",
    id,
    title: text(n.title),
    author: text(n.author?.name),
    authorId: n.author?.id || "",
    avatar: n.author?.thumbnails?.[0]?.url || "",
    views: text(n.short_view_count) || text(n.view_count),
    published: text(n.published),
    duration: n.duration?.seconds || 0,
    live: Boolean(n.is_live),
  };
}

const items = (arr) => Array.from(arr || []).map(toItem).filter((x) => x?.id);

export default {
  id: "innertube",
  name: "YouTube直接 (youtubei.js)",

  async search(q) {
    const r = await (await yt()).search(q);
    return items(r.results);
  },

  async suggest(q) {
    return (await (await yt()).getSearchSuggestions(q)).slice(0, 10);
  },

  async video(id) {
    const info = await (await yt()).getInfo(id);
    const b = info.basic_info;
    if (!b?.title) throw new Error("動画情報がありません");
    const owner = info.secondary_info?.owner?.author;
    return {
      id,
      title: b.title,
      description: text(info.secondary_info?.description) || b.short_description || "",
      author: text(owner?.name) || b.author || "",
      authorId: owner?.id || b.channel_id || "",
      avatar: owner?.thumbnails?.[0]?.url || "",
      views: b.view_count || 0,
      likes: b.like_count || 0,
      published: text(info.primary_info?.relative_date),
      duration: b.duration || 0,
      live: Boolean(b.is_live),
      related: items(info.watch_next_feed),
    };
  },

  async comments(id) {
    const r = await (await yt()).getComments(id);
    return Array.from(r.contents || []).map(({ comment: c }) => ({
      author: text(c?.author?.name),
      avatar: c?.author?.thumbnails?.[0]?.url || "",
      text: text(c?.content),
      likes: text(c?.like_count),
      published: text(c?.published_time),
    }));
  },

  async channel(id) {
    const ch = await (await yt()).getChannel(id);
    const tab = ch.has_videos ? await ch.getVideos() : ch;
    const m = ch.metadata;
    const videos = items(Array.from(tab.videos || [])).map((v) => ({ ...v, author: m.title, authorId: id }));
    return { id, name: m.title, avatar: m.avatar?.[0]?.url || "", description: m.description || "", videos };
  },

  async streams(id) {
    const c = await yt();
    // 署名の復号が不要なクライアントだけを使う(サーバーで外部JSを実行しない)
    let lastError = "URLが取得できませんでした";
    for (const name of ["ANDROID_VR", "IOS"]) {
      try {
        const info = await c.getBasicInfo(id, { client: name });
        const sd = info.streaming_data;
        if (!sd) throw new Error(info.playability_status?.reason || lastError);
        const out = emptyStreams();
        out.hls = sd.hls_manifest_url || null;
        for (const f of sd.formats || [])
          if (f.url) out.muxed.push({ url: f.url, quality: f.quality_label, mime: f.mime_type });
        for (const f of sd.adaptive_formats || []) {
          if (!f.url) continue;
          if (f.has_video) out.video.push({ url: f.url, quality: f.quality_label, mime: f.mime_type });
          else out.audio.push({ url: f.url, bitrate: f.bitrate, mime: f.mime_type });
        }
        if (out.hls || out.muxed.length || out.video.length) return out;
      } catch (e) {
        lastError = e.message;
      }
    }
    throw new Error(lastError);
  },
};
