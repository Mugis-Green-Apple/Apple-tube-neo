import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.js";
import { resolve } from "../src/sources.js";
import { sign, verify, isPrivate, rewritePlaylist } from "../src/proxy.js";
import { normalize } from "../src/providers/ktube.js";

const fail = async () => { throw new Error("down"); };

test("失敗した取得元は飛ばして次を使う", async () => {
  const ok = { muxed: [{ url: "https://example.com/a.mp4" }], video: [], audio: [], hls: null };
  const registry = { innertube: { streams: fail }, ktube: { streams: async () => ok } };
  const r = await resolve("streams", ["x"], "auto", registry);
  assert.equal(r.source, "ktube");
  assert.deepEqual(r.trace.map((t) => t.ok), [false, true]);
});

test("署名のないURL・改ざん・期限切れは中継しない", () => {
  const q = new URL(sign("https://example.com/v.mp4"), "http://x").searchParams;
  assert.ok(verify(q.get("u"), q.get("e"), q.get("s")));
  assert.ok(!verify("https://evil.example/", q.get("e"), q.get("s")));
  assert.ok(!verify(q.get("u"), q.get("e"), q.get("s"), Date.now() + 8 * 3600e3));
});

test("内部アドレスを拒否する", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.0.1", "::1", "::ffff:127.0.0.1"]) assert.ok(isPrivate(ip), ip);
  assert.ok(!isPrivate("8.8.8.8"));
});

test("HLSプレイリストのURLを書き換える", () => {
  const out = rewritePlaylist('#EXTM3U\n#EXT-X-MEDIA:URI="a.m3u8"\nseg1.ts\n', "https://example.com/p/i.m3u8");
  assert.equal(out.match(/\/proxy\?u=https%3A%2F%2Fexample\.com%2Fp%2F/g).length, 2);
});

test("K-tube extract 形式を解釈する", () => {
  const s = normalize({ platform: "YouTube", links: [{ text: "720p mp4", href: "https://e.com/a" }, { text: "audio m4a", href: "https://e.com/b" }, { text: "x", href: "javascript:alert(1)" }] });
  assert.equal(s.muxed.length, 1);
  assert.equal(s.audio.length, 1);
});

test("公開モードでは中継と再生URL取得が無効", async (t) => {
  const server = createApp({ publicMode: true }).listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/api/streams/aaaaaaaaaaa`)).status, 403);
  assert.equal((await fetch(`${base}/proxy?u=x`)).status, 404);
  assert.equal((await (await fetch(`${base}/api/config`)).json()).publicMode, true);
});

test("APIは不正な入力を拒否する", async (t) => {
  const server = createApp().listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/api/streams/bad`)).status, 400);
  assert.equal((await fetch(`${base}/proxy?u=http://127.0.0.1&e=1&s=x`)).status, 403);
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/vendor/hls.js`)).status, 200);
});
