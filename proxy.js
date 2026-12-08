// 動画の中継。誰でも任意のURLを取れる「オープンプロキシ」にならないよう、
// このサーバーが発行した署名付きURLだけを受け付け、内部ネットワーク宛ては拒否します。
import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { Readable } from "node:stream";

const SECRET = process.env.PROXY_SECRET || crypto.randomBytes(32).toString("hex");
const hmac = (s) => crypto.createHmac("sha256", SECRET).update(s).digest("base64url");

export function sign(url, now = Date.now()) {
  const exp = Math.floor(now / 1000) + 6 * 3600;
  return `/proxy?u=${encodeURIComponent(url)}&e=${exp}&s=${hmac(`${exp}|${url}`)}`;
}

export function verify(u, e, s, now = Date.now()) {
  if (typeof u !== "string" || typeof s !== "string" || !(Number(e) > now / 1000)) return false;
  const want = Buffer.from(hmac(`${e}|${u}`));
  const got = Buffer.from(s);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

const blocked = new net.BlockList();
for (const [a, p] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["224.0.0.0", 3]])
  blocked.addSubnet(a, p);
for (const [a, p] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]]) blocked.addSubnet(a, p, "ipv6");

export const isPrivate = (ip) => blocked.check(ip, net.isIPv6(ip) ? "ipv6" : "ipv4");

async function assertPublic(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("protocol");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.some((a) => isPrivate(a.address))) throw new Error("private address");
}

async function safeFetch(url, headers, signal) {
  for (let i = 0; i < 5; i++) {
    await assertPublic(url);
    const res = await fetch(url, { headers, redirect: "manual", signal });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location"), url).href;
      continue;
    }
    return { res, url };
  }
  throw new Error("too many redirects");
}

// HLS プレイリスト内のURLも中継経由に書き換える
export function rewritePlaylist(body, baseUrl) {
  const wrap = (u) => sign(new URL(u, baseUrl).href);
  return body
    .split("\n")
    .map((line) => {
      const l = line.trim();
      if (!l) return line;
      if (l.startsWith("#")) return line.replace(/URI="([^"]+)"/g, (_, u) => `URI="${wrap(u)}"`);
      return wrap(l);
    })
    .join("\n");
}

export async function proxyHandler(req, res) {
  const { u, e, s } = req.query;
  if (!verify(u, e, s)) return res.status(403).send("invalid signature");
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  try {
    const headers = { "user-agent": "Mozilla/5.0" };
    if (req.headers.range) headers.range = req.headers.range;
    const { res: up, url } = await safeFetch(u, headers, abort.signal);
    const type = up.headers.get("content-type") || "application/octet-stream";
    // 中継先がHTMLなどを返しても、このサイトのページとして実行させない
    res.set({ "x-content-type-options": "nosniff", "content-security-policy": "sandbox" });
    if (up.ok && (/mpegurl/i.test(type) || /\.m3u8($|\?)/.test(url))) {
      res.type("application/vnd.apple.mpegurl");
      return res.send(rewritePlaylist(await up.text(), url));
    }
    res.status(up.status);
    res.type(/^(video|audio)\//.test(type) ? type : "application/octet-stream");
    for (const h of ["content-length", "content-range", "accept-ranges"]) {
      const v = up.headers.get(h);
      if (v) res.set(h, v);
    }
    if (!up.body) return res.end();
    Readable.fromWeb(up.body).on("error", () => res.destroy()).pipe(res);
  } catch (err) {
    if (!res.headersSent) res.status(502).send("proxy error");
    else res.destroy();
  }
}
