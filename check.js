// Type check of the game's code. Run: node check.js
const { spawnSync } = require("node:child_process");
const path = require("node:path");

let tsc;
try {
  tsc = require.resolve("typescript/package.json");
} catch {
  console.error("Run npm install first.");
  process.exit(1);
}
const run = spawnSync(process.execPath, [path.join(path.dirname(tsc), "bin", "tsc"), "-p", __dirname], { stdio: "inherit" });
if (run.status === 0) console.log("The code looks good");
process.exit(run.status ?? 1);
