import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test/.out/direccion-tecnica.cjs");
await build({ entryPoints: [path.join(root, "test/direccion-tecnica.ts")], bundle: true, platform: "node", format: "cjs", outfile: out, logLevel: "warning" });
const result = spawnSync(process.execPath, ["--test", out], { stdio: "inherit", cwd: root });
process.exitCode = result.status ?? 1;
