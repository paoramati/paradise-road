// Loads the game's TypeScript through Vite, so tests can run the simulation with no browser.
let server;
async function loadSim() {
  const { createServer } = await import("vite");
  server = await createServer({
    appType: "custom",
    server: { middlewareMode: true },
    logLevel: "silent",
  });
  const [world, tuning, controls, map] = await Promise.all([
    server.ssrLoadModule("/src/sim/world.ts"),
    server.ssrLoadModule("/src/data/tuning.ts"),
    server.ssrLoadModule("/src/sim/controls.ts"),
    server.ssrLoadModule("/src/sim/map.ts"),
  ]);
  return { ...world, ...tuning, ...controls, ...map };
}
async function loadCamera() { return server.ssrLoadModule("/src/camera/camera.ts"); }
async function loadGround() { return server.ssrLoadModule("/src/render/ground.ts"); }
const close = () => server?.close();
module.exports = { loadSim, loadCamera, loadGround, close };
