import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

const mime = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function collect(directory, prefix = "") {
  const assets = {};
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    const path = prefix + "/" + entry.name;
    if (entry.isDirectory()) Object.assign(assets, collect(full, path));
    else {
      const type = mime[extname(entry.name)];
      if (!type) throw new Error("Unknown web asset type: " + full);
      assets[path] = { type, data: readFileSync(full).toString("base64") };
    }
  }
  return assets;
}

const cloudflare = process.argv.includes("--cloudflare");
const outputDirectory = cloudflare ? "dist/cloudflare" : "dist/server";
const source = [
  "const sitesIdentity = " + !cloudflare + ";",
  "const assets = " + JSON.stringify(collect("web")) + ";",
  readFileSync("server/club-data.mjs", "utf8"),
  readFileSync("server/practice-club-data.mjs", "utf8"),
  readFileSync("web/leg.mjs", "utf8").replace(/^export /gm, ""),
  readFileSync("server/beta.mjs", "utf8"),
  readFileSync("server/google-auth.mjs", "utf8"),
  readFileSync("server/challenges.mjs", "utf8"),
  readFileSync("server/worker.mjs", "utf8"),
].join("\n");
mkdirSync(outputDirectory, { recursive: true });
writeFileSync(join(outputDirectory, "index.js"), source);
