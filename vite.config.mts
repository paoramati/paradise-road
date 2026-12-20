import { defineConfig, type Plugin } from "vite";

// While developing, show code errors in a red box on the game itself.
function errorBox(): Plugin {
  return {
    name: "game-error-box",
    apply: "serve",
    transformIndexHtml: () => [
      {
        tag: "script",
        injectTo: "head-prepend",
        children: `(() => {
  const box = document.createElement("pre");
  box.style.cssText = "position:fixed;z-index:99999;left:8px;right:8px;bottom:8px;margin:0;padding:10px 14px;border-radius:10px;background:#b3261e;color:#fff;font:14px/1.4 monospace;white-space:pre-wrap;display:none;max-height:40vh;overflow:auto";
  document.addEventListener("DOMContentLoaded", () => document.body.append(box));
  const show = (m) => { box.textContent = "Error: " + m; box.style.display = "block"; };
  addEventListener("error", (e) => show(e.message + (e.filename ? "  (in " + e.filename.split("/").pop().split("?")[0] + ")" : "")));
  addEventListener("unhandledrejection", (e) => show(String(e.reason)));
})()`,
      },
    ],
  };
}

export default defineConfig({
  base: "./",
  // If 5173 is busy (another game is running) the next free port is used.
  server: { port: 5173, host: "127.0.0.1" },
  build: { target: "es2023", sourcemap: true },
  plugins: [errorBox()],
});
