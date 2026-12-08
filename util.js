export const isVideoId = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{11}$/.test(s);
export const isChannelId = (s) => typeof s === "string" && /^UC[A-Za-z0-9_-]{22}$/.test(s);

export async function getJSON(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0 AppleTubeNeo", ...opts.headers },
    signal: AbortSignal.timeout(opts.timeout || 8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// 複数インスタンスを少しずつずらして並列に試し、最初に成功したものを返す。
export async function race(bases, task, stagger = 700) {
  if (!bases.length) throw new Error("取得先がありません");
  const timers = [];
  let done = false;
  const attempts = bases.map(
    (base, i) =>
      new Promise((resolve, reject) => {
        let started = false;
        const run = () => {
          if (started || done) return;
          started = true;
          task(base).then(resolve, (e) => {
            reject(e);
            timers[i + 1]?.run(); // 失敗したら次をすぐ開始
          });
        };
        timers[i] = { run, t: setTimeout(run, i * stagger) };
      }),
  );
  try {
    return await Promise.any(attempts);
  } catch (e) {
    throw new Error(e.errors?.[0]?.message || e.message);
  } finally {
    done = true;
    timers.forEach((x) => clearTimeout(x.t));
  }
}

export class TTLCache {
  constructor(ttl, max = 300) {
    this.ttl = ttl;
    this.max = max;
    this.map = new Map();
  }
  async wrap(key, fn) {
    const hit = this.map.get(key);
    if (hit && hit.exp > Date.now()) return hit.val;
    const val = fn();
    this.map.set(key, { val, exp: Date.now() + this.ttl });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
    val.catch(() => this.map.delete(key));
    return val;
  }
}

export const toSeconds = (v) => {
  if (typeof v === "number") return v;
  if (!v) return 0;
  if (/^\d+$/.test(v)) return Number(v);
  if (!/^\d+(:\d+)+$/.test(v)) return 0;
  return v.split(":").reduce((a, n) => a * 60 + Number(n), 0);
};

export const viewText = (n) => {
  if (typeof n === "string") return n;
  if (!n || n < 0) return "";
  const f = (x) => x.toFixed(x < 10 ? 1 : 0).replace(/\.0$/, "");
  if (n >= 1e8) return `${f(n / 1e8)}億回視聴`;
  if (n >= 1e4) return `${f(n / 1e4)}万回視聴`;
  return `${n}回視聴`;
};

export const emptyStreams = () => ({ muxed: [], video: [], audio: [], hls: null });
export const hasStreams = (s) => Boolean(s && (s.hls || s.muxed.length || (s.video.length && s.audio.length)));
