// Loads the game's TypeScript through Vite, so tests can run the simulation with no browser.
let server;
async function loadSim() {
  const { createServer } = await import("vite");
  server = await createServer({
    appType: "custom",
    server: { middlewareMode: true },
    logLevel: "silent",
  });
  const [world, tuning, controls, map, data, geometry, heat] = await Promise.all([
    server.ssrLoadModule("/src/sim/world.ts"),
    server.ssrLoadModule("/src/data/tuning.ts"),
    server.ssrLoadModule("/src/sim/controls.ts"),
    server.ssrLoadModule("/src/sim/map.ts"),
    server.ssrLoadModule("/src/data/map.ts"),
    server.ssrLoadModule("/src/sim/geometry.ts"),
    server.ssrLoadModule("/src/sim/heat.ts"),
  ]);
  return { ...world, ...tuning, ...controls, ...map, ...data, ...geometry, ...heat };
}
async function loadInput() {
  await loadSim();
  const [pad, tuning] = await Promise.all([
    server.ssrLoadModule("/src/input/gamepad.ts"),
    server.ssrLoadModule("/src/data/tuning.ts"),
  ]);
  return { ...pad, ...tuning };
}
async function loadRoadnet() { return server.ssrLoadModule("/src/sim/roadnet.ts"); }
module.exports = { loadInput, loadSim, loadCamera, loadGround, loadRender, loadSkids, loadSmashes, loadMarkings, loadRoadDrawing, loadFurniture, loadRoadnet, loadRng, loadLaps, loadChase, close };
async function loadRng() { return server.ssrLoadModule("/src/sim/rng.ts"); }
async function loadCamera() { return server.ssrLoadModule("/src/camera/camera.ts"); }
async function loadGround() { return server.ssrLoadModule("/src/render/ground.ts"); }
async function loadSkids() { return server.ssrLoadModule("/src/render/skids.ts"); }
async function loadSmashes() { return server.ssrLoadModule("/src/render/smashes.ts"); }
async function loadRender() { return server.ssrLoadModule("/src/render/topdown.ts"); }
async function loadMarkings() { return server.ssrLoadModule("/src/render/markings.ts"); }
async function loadRoadDrawing() { return server.ssrLoadModule("/src/render/roads.ts"); }
async function loadFurniture() { return server.ssrLoadModule("/src/sim/furniture.ts"); }
const close = () => server?.close();
<<<<<<< HEAD
module.exports = { loadInput, loadSim, loadCamera, loadGround, loadRender, loadSkids, loadSmashes, loadMarkings, loadRoadDrawing, loadFurniture, loadRoadnet, loadRng, loadChase, close };
=======
module.exports = { loadInput, loadSim, loadCamera, loadGround, loadRender, loadSkids, loadSmashes, loadMarkings, loadRoadDrawing, loadFurniture, loadRoadnet, loadRng, loadLaps, close };
>>>>>>> cop-chase
