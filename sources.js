import innertube from "./providers/innertube.js";
import invidious from "./providers/invidious.js";
import piped from "./providers/piped.js";
import siatube from "./providers/siatube.js";
import ktube from "./providers/ktube.js";
import ytdlp from "./providers/ytdlp.js";
import { hasStreams } from "./util.js";

export const providers = { innertube, invidious, piped, siatube, ktube, ytdlp };

// 機能ごとの試行順
export const ORDER = {
  search: ["innertube", "invidious", "piped", "siatube"],
  trending: ["invidious", "piped"],
  suggest: ["innertube", "invidious", "piped"],
  video: ["innertube", "invidious", "piped", "siatube"],
  comments: ["innertube", "invidious", "piped"],
  channel: ["innertube", "invidious", "piped"],
  streams: ["innertube", "ktube", "invidious", "piped", "ytdlp"],
};

const withTimeout = (p, ms) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => (t = setTimeout(() => rej(new Error("タイムアウト")), ms)))]).finally(() => clearTimeout(t));
};

/**
 * 順番に試して最初の成功を返す。source を指定するとそれだけを使う。
 * trace には各取得先の成否が入り、画面に表示される。
 */
export async function resolve(kind, args, source, registry = providers) {
  let order = ORDER[kind];
  if (source && source !== "auto") {
    if (!order.includes(source)) throw Object.assign(new Error("この取得元は使えません"), { status: 400, trace: [] });
    order = [source];
  }
  const trace = [];
  for (const id of order) {
    const started = Date.now();
    try {
      const data = await withTimeout(registry[id][kind](...args), kind === "streams" ? 35000 : 15000);
      const ok = kind === "streams" ? hasStreams(data) : Array.isArray(data) ? data.length > 0 : Boolean(data);
      if (!ok) throw new Error("結果が空です");
      trace.push({ source: id, ok: true, ms: Date.now() - started });
      return { source: id, data, trace };
    } catch (e) {
      trace.push({ source: id, ok: false, ms: Date.now() - started, error: String(e.message).slice(0, 160) });
    }
  }
  throw Object.assign(new Error("すべての取得元で失敗しました"), { status: 502, trace });
}
