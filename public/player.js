// 再生方法の切り替え。「自動」は 直接 → 高画質 → HLS → 中継 → 埋め込み の順に試します。
import { settings, saveSettings, position, savePosition } from "./store.js";

export const MODES = {
  auto: "自動(おすすめ)",
  direct: "直接ストリーミング",
  hd: "高画質(映像+音声)",
  hls: "HLS / ライブ",
  proxy: "サーバー中継",
  download: "ダウンロードして再生",
  youtube: "YouTube埋め込み",
  nocookie: "埋め込み(Cookieなし)",
  invidious: "Invidious埋め込み",
};
const EMBEDS = ["youtube", "nocookie", "invidious"];

const $ = (s) => document.querySelector(s);
const box = $("#player");
let current = null; // { id, meta, token, cleanup[] }
let token = 0;
let config = { sources: [], invidious: [], publicMode: false };
let onEnded = () => {};

const height = (f) => parseInt(f.quality, 10) || 0;
const playable = (f) => !f.mime || document.createElement(f.mime.startsWith("audio") ? "audio" : "video").canPlayType(f.mime) !== "";

function message(text, button) {
  const m = $("#pmsg");
  m.hidden = !text;
  m.replaceChildren();
  if (!text) return;
  const p = document.createElement("p");
  p.textContent = text;
  m.append(p);
  if (button) {
    const b = document.createElement("button");
    b.textContent = button.label;
    b.onclick = button.run;
    m.append(b);
  }
}

function teardown() {
  current?.cleanup.splice(0).forEach((f) => f());
  box.querySelectorAll("video,audio").forEach((v) => {
    v.pause();
    v.removeAttribute("src");
    v.load();
  });
  box.replaceChildren();
}

function showRoute(source, trace, mode) {
  $("#routeSum").textContent = `接続経路: ${source || "埋め込み"} → ${MODES[mode]}`;
  $("#routeList").replaceChildren(
    ...trace.map((t) => {
      const li = document.createElement("li");
      li.className = t.ok ? "ok" : "";
      li.textContent = `${t.source}: ${t.ok ? "成功" : t.error} (${t.ms ?? 0}ms)`;
      return li;
    }),
  );
}

function embed(mode) {
  const id = current.id;
  const src = {
    youtube: `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&playsinline=1`,
    nocookie: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`,
    invidious: `${config.invidious[0]}/embed/${id}?autoplay=1`,
  }[mode];
  const f = document.createElement("iframe");
  f.src = src;
  f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  f.allowFullscreen = true;
  f.title = "動画プレーヤー";
  box.append(f);
  message("");
}

function makeVideo() {
  const v = document.createElement("video");
  v.controls = true;
  v.autoplay = true;
  v.playsInline = true;
  box.replaceChildren(v);
  return v;
}

// 再生が始まる(メタデータが読める)ことを確認できたら成功
function attach(v, src, ms = 12000) {
  return new Promise((ok, ng) => {
    const t = setTimeout(() => done(new Error("読み込みタイムアウト")), ms);
    const done = (err) => {
      clearTimeout(t);
      v.removeEventListener("loadedmetadata", good);
      v.removeEventListener("error", fail);
      err ? ng(err) : ok();
    };
    const good = () => done();
    const fail = () => done(new Error("再生できないURLです"));
    v.addEventListener("loadedmetadata", good);
    v.addEventListener("error", fail);
    v.src = src;
  });
}

// 映像と音声が別々のときは2つの要素を同期させる
async function attachPair(v, videoSrc, audioSrc) {
  const a = new Audio();
  a.preload = "auto";
  a.src = audioSrc;
  box.append(a);
  const sync = () => Math.abs(a.currentTime - v.currentTime) > 0.25 && (a.currentTime = v.currentTime);
  v.addEventListener("play", () => a.play().catch(() => v.pause()));
  v.addEventListener("playing", () => { sync(); a.play().catch(() => {}); });
  v.addEventListener("pause", () => a.pause());
  v.addEventListener("waiting", () => a.pause());
  v.addEventListener("seeking", () => (a.currentTime = v.currentTime));
  v.addEventListener("timeupdate", sync);
  v.addEventListener("ratechange", () => (a.playbackRate = v.playbackRate));
  v.addEventListener("volumechange", () => { a.volume = v.volume; a.muted = v.muted; });
  await Promise.all([attach(v, videoSrc), new Promise((ok, ng) => {
    a.addEventListener("loadedmetadata", ok, { once: true });
    a.addEventListener("error", () => ng(new Error("音声を読み込めません")), { once: true });
  })]);
}

async function attachHls(v, src) {
  if (window.Hls?.isSupported()) {
    const hls = new window.Hls();
    current.cleanup.push(() => hls.destroy());
    await new Promise((ok, ng) => {
      const t = setTimeout(() => ng(new Error("HLSタイムアウト")), 15000);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => { clearTimeout(t); ok(); });
      hls.on(window.Hls.Events.ERROR, (_, d) => d.fatal && (clearTimeout(t), ng(new Error("HLSを再生できません"))));
      hls.loadSource(src);
      hls.attachMedia(v);
    });
  } else await attach(v, src);
}

async function download(url, my) {
  const ctrl = new AbortController();
  current.cleanup.push(() => ctrl.abort());
  const res = await fetch(url, { signal: ctrl.signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (my !== token) throw new Error("中止");
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (got > 600 * 1024 * 1024) throw new Error("ファイルが大きすぎます");
    message(`ダウンロード中 ${total ? `${Math.round((got / total) * 100)}%` : `${(got / 1048576).toFixed(1)}MB`}`);
  }
  const blobUrl = URL.createObjectURL(new Blob(chunks, { type: "video/mp4" }));
  current.cleanup.push(() => URL.revokeObjectURL(blobUrl));
  return blobUrl;
}

async function tryNative(mode, s, my, wanted) {
  const muxed = [...s.muxed].filter(playable).sort((a, b) => height(b) - height(a));
  const videos = [...s.video].filter(playable).sort((a, b) => height(b) - height(a));
  const audio = [...s.audio].filter(playable).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
  const pick = (arr) => arr.find((f) => f.quality === wanted) || arr.find((f) => height(f) <= 1080) || arr[0];
  const fill = (arr, chosen) => {
    const q = [...new Set(arr.map((f) => f.quality).filter(Boolean))];
    $("#quality").replaceChildren(...q.map((x) => new Option(x, x, false, x === chosen?.quality)));
    $("#quality").disabled = q.length < 2;
  };
  const v = makeVideo();
  if (mode === "direct" || mode === "download") {
    const f = pick(muxed);
    if (!f) throw new Error("映像+音声の一体型がありません");
    fill(muxed, f);
    await attach(v, mode === "direct" ? f.url : await download(f.proxy, my), 20000);
  } else if (mode === "hd") {
    const f = pick(videos);
    if (!f || !audio) throw new Error("高画質用の映像・音声がありません");
    fill(videos, f);
    await attachPair(v, f.url, audio.url).catch(() => {
      if (my !== token) throw new Error("中止");
      box.querySelector("audio")?.remove();
      const v2 = makeVideo();
      return attachPair(v2, f.proxy, audio.proxy);
    });
  } else if (mode === "hls") {
    if (!s.hls) throw new Error("HLSがありません");
    fill([], null);
    await attachHls(v, s.hls.proxy);
  } else if (mode === "proxy") {
    const f = pick(muxed);
    if (f) {
      fill(muxed, f);
      await attach(v, f.proxy, 20000);
    } else {
      const hv = pick(videos);
      if (!hv || !audio) throw new Error("中継できる形式がありません");
      fill(videos, hv);
      await attachPair(v, hv.proxy, audio.proxy);
    }
  }
}

function wireVideo(id, resumeAt) {
  const v = box.querySelector("video");
  if (!v) return;
  v.loop = $("#loopBtn").getAttribute("aria-pressed") === "true";
  v.playbackRate = settings.speed;
  const saved = resumeAt ?? position(id)?.t;
  if (saved > 5 && saved < v.duration - 10) v.currentTime = saved;
  let last = 0;
  v.addEventListener("timeupdate", () => {
    if (Math.abs(v.currentTime - last) > 4) {
      last = v.currentTime;
      savePosition(id, Math.floor(v.currentTime), Math.floor(v.duration) || 0);
    }
  });
  v.addEventListener("ended", () => !v.loop && onEnded());
  v.play().catch(() => {});

  // アンビエントライト
  const ctx = $("#ambient").getContext("2d");
  const timer = setInterval(() => {
    if (settings.ambient && !v.paused && !document.hidden) {
      try { ctx.drawImage(v, 0, 0, 32, 18); } catch {}
    }
  }, 400);
  current.cleanup.push(() => { clearInterval(timer); ctx.clearRect(0, 0, 32, 18); });
}

export async function load(id, { resumeAt, quality, fresh } = {}) {
  teardown();
  const my = ++token;
  current = { id, cleanup: [] };
  const mode = config.publicMode && !(settings.mode in MODES) ? "nocookie" : settings.mode;
  $("#quality").replaceChildren();
  $("#quality").disabled = true;
  $("#routeList").replaceChildren();

  if (EMBEDS.includes(mode)) {
    showRoute(null, [], mode);
    return embed(mode);
  }

  message("取得元に接続しています…");
  let res;
  try {
    const q = new URLSearchParams({ source: settings.source });
    if (fresh) q.set("fresh", "1");
    const r = await fetch(`/api/streams/${id}?${q}`);
    res = await r.json();
    if (!r.ok) throw Object.assign(new Error(res.error), { trace: res.trace });
  } catch (e) {
    if (my !== token) return;
    showRoute("失敗", e.trace || [], mode);
    if (mode === "auto") {
      showRoute(null, e.trace || [], "nocookie");
      return embed("nocookie");
    }
    return message(e.message, { label: "埋め込みで再生", run: () => (teardown(), embed("nocookie")) });
  }
  if (my !== token) return;

  const order = mode === "auto" ? (res.data.muxed.length || res.data.video.length ? ["direct", "proxy", "hd", "hls"] : ["hls"]) : [mode];
  let error;
  for (const m of order) {
    try {
      message(`${MODES[m]}で接続中…`);
      await tryNative(m, res.data, my, quality);
      if (my !== token) return;
      message("");
      showRoute(res.source, res.trace, m);
      return wireVideo(id, resumeAt);
    } catch (e) {
      if (my !== token) return;
      error = e;
      current.cleanup.splice(0).forEach((f) => f());
    }
  }
  box.replaceChildren();
  showRoute(res.source, res.trace, order.at(-1));
  if (mode === "auto") {
    showRoute(null, res.trace, "nocookie");
    return embed("nocookie");
  }
  message(error.message, { label: "自動で再生し直す", run: () => { settings.mode = "auto"; $("#mode").value = "auto"; load(id); } });
}

export function stop() {
  token++;
  teardown();
  current = null;
  message("");
}

export const currentId = () => current?.id;
export const video = () => box.querySelector("video");

export async function init({ ended }) {
  onEnded = ended;
  config = await fetch("/api/config").then((r) => r.json()).catch(() => config);
  if (config.publicMode) {
    // 公開サーバーでは YouTube 公式の埋め込みだけにする
    for (const k of Object.keys(MODES)) if (k !== "youtube" && k !== "nocookie") delete MODES[k];
    for (const s of ["#source", "#quality", "#speed"]) $(s).closest("label").hidden = true;
    for (const s of ["#loopBtn", "#pipBtn", "#retryBtn", "#route"]) $(s).hidden = true;
  }
  $("#mode").replaceChildren(...Object.entries(MODES).map(([k, n]) => new Option(n, k)));
  $("#source").replaceChildren(new Option("自動", "auto"), ...config.sources.map((s) => new Option(s.name, s.id)));
  $("#speed").replaceChildren(...[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => new Option(`${s}x`, s)));
  $("#mode").value = settings.mode in MODES ? settings.mode : "nocookie";
  $("#source").value = settings.source;
  $("#speed").value = settings.speed;

  const reload = (extra) => current && load(current.id, { resumeAt: video()?.currentTime, ...extra });
  $("#mode").onchange = (e) => { settings.mode = e.target.value; saveSettings(); reload(); };
  $("#source").onchange = (e) => { settings.source = e.target.value; saveSettings(); reload(); };
  $("#quality").onchange = (e) => reload({ quality: e.target.value });
  $("#retryBtn").onclick = () => reload({ fresh: true });
  $("#speed").onchange = (e) => {
    settings.speed = Number(e.target.value);
    saveSettings();
    if (video()) video().playbackRate = settings.speed;
  };
  $("#loopBtn").onclick = (e) => {
    const on = e.target.getAttribute("aria-pressed") !== "true";
    e.target.setAttribute("aria-pressed", on);
    if (video()) video().loop = on;
  };
  $("#pipBtn").onclick = () => video()?.requestPictureInPicture?.().catch(() => {});
  return config;
}
