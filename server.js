import express from "express";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createApi, isPublicHost } from "./src/api.js";

const dir = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

export function createApp(options) {
  const app = createApi(options);
  app.get("/vendor/hls.js", (req, res) => res.sendFile(require.resolve("hls.js/dist/hls.min.js")));
  app.use(express.static(path.join(dir, "public")));
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  createApp().listen(port, () => console.log(`Appple-Tube Neo: http://localhost:${port}${isPublicHost() ? " (公開モード)" : ""}`));
}
