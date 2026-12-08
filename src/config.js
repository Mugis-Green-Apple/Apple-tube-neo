// 取得先の一覧。環境変数で上書きできます(カンマ区切り)。
const list = (name, def) =>
  (process.env[name] ? process.env[name].split(",") : def).map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);

export const INVIDIOUS = list("INVIDIOUS_INSTANCES", [
  "https://invidious.f5.si",
  "https://inv.nadeko.net",
  "https://yt.omada.cafe",
  "https://invidious.nerdvpn.de",
  "https://invidious.materialio.us",
  "https://invidious.privacyredirect.com",
  "https://invidious.perennialte.ch",
  "https://yt.artemislena.eu",
]);

export const PIPED = list("PIPED_INSTANCES", [
  "https://api.piped.private.coffee",
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.adminforge.de",
  "https://pipedapi.r4fo.com",
  "https://pipedapi.reallyaweso.me",
]);

export const SIATUBE = list("SIATUBE_API", ["https://siatube.com"]);

// K-tube API: extract は https://html.cafe/x8c0b6c5b の仕様。
// stream と worker は K-tube-For-public-release で使われている形式。
export const KTUBE_EXTRACT = list("KTUBE_EXTRACT", ["http://k-tube-api-v5.opik.net:8080"]);
export const KTUBE_STREAM = list("KTUBE_STREAM", ["https://k-tube-api-v6.opik.net", "https://k-tube-api-v5.opik.net"]);
export const KTUBE_WORKER = list("KTUBE_WORKER", ["https://ktube-api.akkazu1121.workers.dev/api"]);

export const REGION = process.env.REGION || "JP";
export const LANG = process.env.LANG_CODE || "ja";
