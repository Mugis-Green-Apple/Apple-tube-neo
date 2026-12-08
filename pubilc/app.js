import * as store from "./store.js";
import * as player from "./player.js";

const { settings, saveSettings } = store;
const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const dock = $("#dock");

// 外部データは必ず textContent / 属性として扱う(innerHTML を使わない)
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el[k] = v;
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== ""));
  return el;
}

let routeToken = 0;
let queue = [];

function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(t.timer);
  t.timer = setTimeout(() => t.classList.remove("show"), 2200);
}

async function api(path) {
  const r = await fetch(path);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j.data;
}

const thumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const time = (s) => {
  if (!s) return "";
  const m = Math.floor(s / 60) % 60;
  const hh = Math.floor(s / 3600);
  const ss = String(Math.floor(s % 60)).padStart(2, "0");
  return hh ? `${hh}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};
const avatar = (src, alt = "") =>
  src ? h("img", { class: "av", src, alt, loading: "lazy", referrerpolicy: "no-referrer" }) : h("span", { class: "av" });

function card(v) {
  if (v.type === "channel")
    return h("a", { class: "card row", href: `#/channel/${v.id}` }, avatar(v.avatar), h("div", {}, h("h3", {}, v.name), h("div", { class: "meta" }, v.subscribers || "チャンネル")));
  const pos = store.position(v.id);
  return h("a", { class: "card", href: `#/watch/${v.id}` },
    h("div", { class: "thumb" },
      h("img", { src: thumb(v.id), alt: "", loading: "lazy" }),
      v.live ? h("span", { class: "badge live" }, "ライブ") : v.duration ? h("span", { class: "badge" }, time(v.duration)) : null,
      pos?.d ? h("span", { class: "progress", style: `width:${Math.min(100, (pos.t / pos.d) * 100)}%` }) : null),
    h("div", {}, h("h3", {}, v.title), h("div", { class: "meta" }, v.author), h("div", { class: "meta" }, [v.views, v.published].filter(Boolean).join(" ・ "))));
}

const grid = (items) => (items.length ? h("div", { class: "grid" }, items.map(card)) : h("p", { class: "empty" }, "まだ何もありません。"));
const skeleton = () => h("div", { class: "grid" }, Array.from({ length: 8 }, () => h("div", { class: "skeleton" })));
const failure = (e, retry) => h("div", { class: "empty" }, h("p", {}, `読み込めませんでした: ${e.message}`), h("button", { onclick: retry }, "もう一度読み込む"));

// 非同期ページ: 読み込み中に別ページへ移動したら結果を捨てる
async function fill(target, promise, build) {
  const my = routeToken;
  target.replaceChildren(skeleton());
  try {
    const data = await promise();
    if (my === routeToken) target.replaceChildren(...[build(data)].flat().filter(Boolean));
  } catch (e) {
    if (my === routeToken) target.replaceChildren(failure(e, () => fill(target, promise, build)));
  }
}

const CATS = [["急上昇", "/api/trending"], ["音楽", "/api/trending?type=music"], ["ゲーム", "/api/trending?type=gaming"], ["映画", "/api/trending?type=movies"],
  ...["ニュース", "料理", "ライブ", "科学", "スポーツ"].map((q) => [q, `/api/search?q=${encodeURIComponent(q)}`])];
let cat = 0;

function home() {
  const body = h("div");
  const chips = h("div", { class: "chips" }, CATS.map(([name], i) => h("button", { class: i === cat ? "on" : "", onclick: () => { cat = i; route(); } }, name)));
  view.append(chips, body);
  fill(body, () => api(CATS[cat][1]), (items) => {
    const videos = items.filter((x) => x.type === "video");
    const [top, ...rest] = videos;
    if (!top) return grid([]);
    const hero = card(top);
    hero.classList.add("hero");
    return [hero, grid(rest)];
  });
}

function search(q) {
  $("#q").value = q;
  const body = h("div");
  view.append(h("h1", {}, `「${q}」の検索結果`), body);
  fill(body, () => api(`/api/search?q=${encodeURIComponent(q)}`), grid);
}

function toggleButton(listName, item, onLabel, offLabel, cls) {
  const b = h("button", { class: cls });
  const paint = (on) => { b.textContent = on ? onLabel : offLabel; b.setAttribute("aria-pressed", on); };
  paint(store.has(listName, item.id));
  b.onclick = () => paint(store.toggle(listName, item));
  return b;
}

function linkify(text) {
  return text.split(/(https?:\/\/[^\s]+|\b\d{1,2}(?::\d{2}){1,2}\b)/g).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith("http")) return h("a", { href: part, target: "_blank", rel: "noopener noreferrer", onclick: (e) => e.stopPropagation() }, part);
    return h("a", { href: "#", onclick: (e) => {
      e.preventDefault();
      e.stopPropagation();
      const v = player.video();
      if (v) v.currentTime = part.split(":").reduce((a, n) => a * 60 + Number(n), 0);
    } }, part);
  });
}

function watch(id) {
  if (player.currentId() !== id) player.load(id);
  const info = h("div", { class: "info" });
  const related = h("aside", { class: "related" });
  view.append(info, related);
  queue = [];

  fill(info, () => api(`/api/video/${id}`), (v) => {
    document.title = `${v.title} - Appple-Tube Neo`;
    const item = { type: "video", id, title: v.title, author: v.author, authorId: v.authorId, duration: v.duration };
    store.add("history", item);
    queue = v.related.filter((x) => x.type === "video" && x.id !== id);
    const showRelated = (items) => related.replaceChildren(h("label", { class: "row meta" },
      h("input", { type: "checkbox", checked: settings.autoplay, onchange: (e) => { settings.autoplay = e.target.checked; saveSettings(); } }), "次の動画を自動再生"), ...items.map(card));
    if (queue.length) showRelated(queue);
    else {
      const my = routeToken;
      api(`/api/search?q=${encodeURIComponent(v.title)}`).then((r) => {
        if (my !== routeToken) return;
        queue = r.filter((x) => x.type === "video" && x.id !== id);
        showRelated(queue);
      }).catch(() => {});
    }

    const comments = h("div", {}, h("button", { onclick: () => fill(comments, () => api(`/api/comments/${id}`), (list) => list.length
      ? list.map((c) => h("div", { class: "comment" }, avatar(c.avatar), h("div", {}, h("div", { class: "meta" }, `${c.author} ・ ${c.published}`), h("p", {}, c.text), c.likes && h("div", { class: "meta" }, `♡ ${c.likes}`))))
      : h("p", { class: "empty" }, "コメントはありません。")) }, "コメントを表示"));

    const desc = h("div", { class: "desc", onclick: () => desc.classList.toggle("open") }, linkify(v.description || "説明はありません。"));
    return [
      h("h1", {}, v.title),
      h("div", { class: "row" },
        h("a", { class: "row", href: v.authorId ? `#/channel/${v.authorId}` : "#/" }, avatar(v.avatar), h("b", {}, v.author)),
        v.authorId && toggleButton("subs", { id: v.authorId, name: v.author, avatar: v.avatar, type: "channel" }, "登録済み", "チャンネル登録", "primary"),
        h("div", { class: "actions" },
          toggleButton("likes", item, "♥ お気に入り済み", "♡ お気に入り"),
          toggleButton("later", item, "✓ 後で見る", "＋ 後で見る"),
          h("button", { onclick: () => navigator.clipboard.writeText(`https://youtu.be/${id}`).then(() => toast("リンクをコピーしました")) }, "共有"))),
      h("div", { class: "meta", style: "margin-top:10px" }, [v.views && `${Number(v.views).toLocaleString()}回視聴`, v.published, v.likes && `高評価 ${Number(v.likes).toLocaleString()}`].filter(Boolean).join(" ・ ")),
      desc,
      h("h2", {}, "コメント"),
      comments,
    ];
  });
}

function channel(id) {
  const body = h("div");
  view.append(body);
  fill(body, () => api(`/api/channel/${id}`), (c) => [
    h("div", { class: "row" }, avatar(c.avatar), h("h1", {}, c.name), toggleButton("subs", { id, name: c.name, avatar: c.avatar, type: "channel" }, "登録済み", "チャンネル登録", "primary")),
    h("p", { class: "meta", style: "margin:8px 0 20px" }, c.description.slice(0, 240)),
    grid(c.videos),
  ]);
}

function subs() {
  const channels = store.list("subs");
  const body = h("div");
  view.append(h("h1", {}, "登録チャンネル"), h("div", { class: "chips" }, channels.map((c) => h("a", { class: "row", href: `#/channel/${c.id}` }, avatar(c.avatar), c.name))), body);
  if (!channels.length) return body.append(h("p", { class: "empty" }, "視聴ページの「チャンネル登録」を押すと、ここに新着が並びます。"));
  fill(body, async () => {
    const results = await Promise.allSettled(channels.slice(0, 12).map((c) => api(`/api/channel/${c.id}`)));
    const ok = results.filter((r) => r.status === "fulfilled");
    if (!ok.length) throw new Error("新着を取得できません");
    return ok.flatMap((r) => r.value.videos.slice(0, 6));
  }, grid);
}

function library() {
  for (const [key, title] of [["later", "後で見る"], ["likes", "お気に入り"], ["history", "視聴履歴"]]) {
    view.append(h("div", { class: "row" }, h("h2", {}, title), store.list(key).length ? h("button", { onclick: () => { if (confirm(`${title}をすべて削除しますか?`)) { store.clear(key); route(); } } }, "すべて削除") : null), grid(store.list(key).slice(0, 60)));
  }
}

let shorts = { items: [], i: 0 };
function shortsPage() {
  const body = h("div");
  view.append(body);
  const show = () => {
    const s = shorts.items[shorts.i];
    body.replaceChildren(h("div", { class: "shorts" },
      h("iframe", { src: `https://www.youtube-nocookie.com/embed/${s.id}?autoplay=1&loop=1&playlist=${s.id}&playsinline=1&rel=0`, allow: "autoplay; encrypted-media; fullscreen", title: s.title }),
      h("div", { class: "side" },
        h("button", { "aria-label": "前へ", onclick: () => move(-1) }, "↑"),
        h("button", { "aria-label": "次へ", onclick: () => move(1) }, "↓"),
        h("button", { "aria-label": "詳細", onclick: () => (location.hash = `#/watch/${s.id}`) }, "ⓘ"))),
    h("p", { style: "text-align:center;margin-top:10px" }, s.title));
  };
  const move = (d) => { shorts.i = Math.max(0, Math.min(shorts.items.length - 1, shorts.i + d)); show(); };
  shorts.move = move;
  if (shorts.items.length) return show();
  const my = routeToken;
  fill(body, () => api(`/api/search?q=${encodeURIComponent("#shorts")}`), (items) => {
    shorts.items = items.filter((x) => x.type === "video" && (!x.duration || x.duration <= 180));
    if (!shorts.items.length) return h("p", { class: "empty" }, "ショートが見つかりませんでした。");
    queueMicrotask(() => my === routeToken && show());
    return h("div");
  });
}

function settingsPage() {
  const select = (key, options) => h("select", { onchange: (e) => { settings[key] = e.target.value; saveSettings(); $(`#${key}`).value = e.target.value; } },
    options.map(([v, n]) => h("option", { value: v, selected: settings[key] === v }, n)));
  const check = (key) => h("input", { type: "checkbox", checked: settings[key], onchange: (e) => { settings[key] = e.target.checked; saveSettings(); } });
  view.append(h("h1", {}, "設定"), h("div", { class: "settings" },
    h("label", {}, "標準の再生方法", select("mode", Object.entries(player.MODES))),
    h("label", {}, "標準の取得元", select("source", [...$("#source").options].map((o) => [o.value, o.text]))),
    h("label", {}, "次の動画を自動再生", check("autoplay")),
    h("label", {}, "アンビエントライト", check("ambient")),
    h("label", {}, "アクセントカラー", h("input", { type: "color", value: settings.accent, oninput: (e) => { settings.accent = e.target.value; saveSettings(); theme(); } })),
    h("p", { class: "meta" }, "ショートカット: K 再生/停止 ・ J/L 10秒移動 ・ F 全画面 ・ M ミュート ・ T シアター ・ / 検索"),
    h("p", { class: "meta" }, "非公式クライアントです。YouTube とは提携していません。"),
    h("p", { class: "meta" }, "UI原案: Appple-Tube (Mugis-Green-Apple / 協力 Proxoo-team)")));
}

const PAGES = { "": home, search, watch, channel, subs, library, shorts: shortsPage, settings: settingsPage };

function route() {
  routeToken++;
  const [name = "", ...rest] = location.hash.replace(/^#\/?/, "").split("/");
  const arg = decodeURIComponent(rest.join("/"));
  const page = Object.hasOwn(PAGES, name) ? name : "";
  const isWatch = page === "watch" && /^[\w-]{11}$/.test(arg);
  view.replaceChildren();
  document.title = "Appple-Tube Neo";
  document.body.classList.toggle("watch", isWatch);
  if (!isWatch) document.body.classList.remove("theater");
  $("#theaterBtn").setAttribute("aria-pressed", false);

  if (page === "shorts") player.stop();
  const playing = player.currentId();
  dock.hidden = !isWatch && !playing;
  dock.classList.toggle("mini", !isWatch && Boolean(playing));
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === (page || "home")));
  if (page === "watch" && !isWatch) return home();
  PAGES[page](arg);
  scrollTo(0, 0);
}

function theme() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.style.setProperty("--accent", settings.accent);
}

// 検索(URL貼り付け対応・サジェスト)
const input = $("#q");
const sug = $("#suggest");
let sugTimer, sugIndex = -1;
function go(q) {
  sug.hidden = true;
  clearTimeout(sugTimer);
  q = q.trim();
  if (!q) return;
  const id = q.match(/(?:youtu\.be\/|[?&]v=|shorts\/|live\/)([\w-]{11})/)?.[1];
  location.hash = id ? `#/watch/${id}` : `#/search/${encodeURIComponent(q)}`;
  input.blur();
}
$("#searchForm").onsubmit = (e) => { e.preventDefault(); go(input.value); };
input.oninput = () => {
  clearTimeout(sugTimer);
  sugTimer = setTimeout(async () => {
    const q = input.value.trim();
    const list = q ? await api(`/api/suggest?q=${encodeURIComponent(q)}`).catch(() => []) : [];
    if (q !== input.value.trim() || document.activeElement !== input) return;
    sugIndex = -1;
    sug.replaceChildren(...list.map((s) => h("li", { onmousedown: () => { input.value = s; go(s); } }, s)));
    sug.hidden = !list.length;
  }, 250);
};
input.onblur = () => (sug.hidden = true);
input.onkeydown = (e) => {
  if (sug.hidden || !["ArrowDown", "ArrowUp", "Escape"].includes(e.key)) return;
  e.preventDefault();
  if (e.key === "Escape") return (sug.hidden = true);
  const n = sug.children.length;
  sugIndex = (sugIndex + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
  [...sug.children].forEach((li, i) => li.setAttribute("aria-selected", i === sugIndex));
  input.value = sug.children[sugIndex].textContent;
};

$("#themeBtn").onclick = () => { settings.theme = settings.theme === "dark" ? "light" : "dark"; saveSettings(); theme(); };
$("#theaterBtn").onclick = (e) => e.target.setAttribute("aria-pressed", document.body.classList.toggle("theater"));
$("#miniOpen").onclick = () => (location.hash = `#/watch/${player.currentId()}`);
$("#miniClose").onclick = () => { player.stop(); dock.hidden = true; };

addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input,select,textarea,button")) return;
  const k = e.key.toLowerCase();
  const v = player.video();
  if (k === "/") { e.preventDefault(); input.focus(); }
  else if (location.hash.startsWith("#/shorts") && (k === "arrowdown" || k === "arrowup")) { e.preventDefault(); shorts.move?.(k === "arrowdown" ? 1 : -1); }
  else if (k === "t" && document.body.classList.contains("watch")) $("#theaterBtn").click();
  else if (!v || e.target.tagName === "VIDEO") return;
  else if (k === "k") v.paused ? v.play() : v.pause();
  else if (k === "j") v.currentTime -= 10;
  else if (k === "l") v.currentTime += 10;
  else if (k === "m") v.muted = !v.muted;
  else if (k === "f") document.fullscreenElement ? document.exitFullscreen() : v.requestFullscreen();
});

theme();
await player.init({
  ended: () => settings.autoplay && queue[0] && document.body.classList.contains("watch") && (location.hash = `#/watch/${queue[0].id}`),
});
addEventListener("hashchange", route);
route();
