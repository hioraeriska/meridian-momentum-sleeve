// Sandbox entrypoint: copy the signed bind receipt to the output dir.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
// Deterministic byte-for-byte copy of the bind receipt; nothing else scored.
mkdirSync(outDir, { recursive: true });
copyFileSync(join(here, "PREDICTED.json"), join(outDir, "PREDICTED.json"));
