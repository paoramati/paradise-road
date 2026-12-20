// Local dev server with live reload. Run: node dev.js   then open http://localhost:5173
// Save any file in src/ (or index.html) and the page reloads by itself. Code errors
// show in a red box on the page. Run "npm install" once first.
(async () => {
  const { createServer } = await import("vite");
  const server = await createServer();
  await server.listen();
  server.printUrls();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
