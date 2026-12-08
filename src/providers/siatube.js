// siatube の公開API。ボット対策の認証(チャレンジ)を求められた場合は回避せず、次の取得先へ進みます。
import { SIATUBE } from "../config.js";
import { getJSON, race, toSeconds } from "../util.js";

const api = (path, ok) =>
  race(SIATUBE, async (base) => {
    const data = await getJSON(`${base}/api${path}`);
    if (!ok(data)) throw new Error("空の応答");
    return data;
  });

export default {
  id: "siatube",
  name: "siatube API",

  async search(q) {
    const d = await api(`/search?q=${encodeURIComponent(q)}`, (x) => (x.results || x.items)?.length);
    return (d.results || d.items)
      .map((v) =>
        v.type === "channel"
          ? { type: "channel", id: v.channelId, name: v.channelName, avatar: v.channelIcons?.[0]?.url || "", subscribers: v.subscriberCount || "" }
          : v.videoId && {
              type: "video",
              id: v.videoId,
              title: v.title,
              author: v.channelName || "",
              authorId: v.channelId || "",
              views: v.viewCounts?.short || v.viewCounts?.full || "",
              published: v.publishedTime || "",
              duration: toSeconds(v.duration),
            },
      )
      .filter(Boolean);
  },
  async video(id) {
    const d = await api(`/video/${id}`, (x) => x.title);
    return {
      id,
      title: d.title,
      description: typeof d.description === "string" ? d.description : d.description?.text || "",
      author: d.author?.name || d.uploader || "",
      authorId: d.author?.id || "",
      avatar: d.author?.thumbnail || "",
      views: parseInt(String(d.views || "").replace(/\D/g, ""), 10) || 0,
      likes: 0,
      published: d.relativeDate || "",
      duration: 0,
      related: [],
    };
  },
};
