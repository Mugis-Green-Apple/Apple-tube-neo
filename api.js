import express from "express";
import { providers, ORDER, resolve } from "./sources.js";
import { proxyHandler, sign } from "./proxy.js";
import { INVIDIOUS } from "./config.js";
import { TTLCache, isVideoId, isChannelId } from "./util.js";

// Railway / Netlify では中継を禁止する規約などがあるため、自動で公開モードにする
export const isPublicHost = (env = process.env) =>
  Boolean(env.PUBLIC_MODE === "1" || env.RAILWAY_ENVIRONMENT || env.RAILWAY_PROJECT_ID || env.NETLIFY || env.SITE_ID);

export function createApi({ registry = providers, publicMode = isPublicHost() } = {}) {
  const app = express();
  const cache = new TTLCache(10 * 60 * 1000);
  app.disable("x-powered-by");

  const api = (handler) => async (req, res) => {
    try {
      res.json(await handler(req));
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message, trace: e.trace || [] });
    }
  };
  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
  const str = (v, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
  const run = (kind, args, source = "auto") =>
    cache.wrap(JSON.stringify([kind, args, source]), () => resolve(kind, args, source, registry));
  const videoId = (req) => {
    if (!isVideoId(req.params.id)) throw bad("動画IDが不正です");
    return req.params.id;
  };

  app.get("/api/config", api(async () => ({
    publicMode,
    sources: publicMode ? [] : ORDER.streams.map((id) => ({ id, name: providers[id].name })),
    invidious: INVIDIOUS,
  })));

  app.get("/api/search", api(async (req) => {
    const q = str(req.query.q);
    if (!q) throw bad("検索語がありません");
    return run("search", [q]);
  }));

  app.get("/api/trending", api(async (req) => {
    const type = { music: "Music", gaming: "Gaming", movies: "Movies" }[req.query.type] || "";
    try {
      return await run("trending", [type]);
    } catch {
      // 急上昇APIが全滅したときは検索で代用する
      return run("search", [{ Music: "音楽 人気", Gaming: "ゲーム実況 人気", Movies: "映画 予告" }[type] || "話題の動画"]);
    }
  }));

  app.get("/api/suggest", api(async (req) => {
    const q = str(req.query.q, 80);
    return q ? run("suggest", [q]) : { data: [] };
  }));

  app.get("/api/video/:id", api(async (req) => run("video", [videoId(req)])));
  app.get("/api/comments/:id", api(async (req) => run("comments", [videoId(req)])));
  app.get("/api/channel/:id", api(async (req) => {
    if (!isChannelId(req.params.id)) throw bad("チャンネルIDが不正です");
    return run("channel", [req.params.id]);
  }));

  app.get("/api/streams/:id", api(async (req) => {
    if (publicMode) throw Object.assign(new Error("公開モードでは使えません"), { status: 403 });
    const id = videoId(req);
    const source = str(req.query.source, 20) || "auto";
    if (req.query.fresh) cache.map.delete(JSON.stringify(["streams", [id], source]));
    const r = await run("streams", [id], source);
    const add = (f) => ({ ...f, proxy: sign(f.url) });
    const { muxed, video, audio, hls } = r.data;
    return {
      ...r,
      data: { muxed: muxed.map(add), video: video.map(add), audio: audio.map(add), hls: hls ? add({ url: hls }) : null },
    };
  }));

  if (!publicMode) app.get("/proxy", proxyHandler);
  return app;
}
