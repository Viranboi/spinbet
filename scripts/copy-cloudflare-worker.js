const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const build = path.join(root, "build");

fs.mkdirSync(build, { recursive: true });
fs.copyFileSync(path.join(root, "cloudflare", "worker.js"), path.join(build, "_worker.js"));
fs.writeFileSync(path.join(build, "_redirects"), "/* /index.html 200\n");
