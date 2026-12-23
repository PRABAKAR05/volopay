import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const manifestPath = path.join(process.cwd(), ".next", "routes-manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (manifest.dataRoutes === undefined) {
  manifest.dataRoutes = [];
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log("Added empty dataRoutes array to the Next routes manifest.");
} else if (!Array.isArray(manifest.dataRoutes)) {
  throw new Error("Next routes manifest contains a non-array dataRoutes value.");
}
