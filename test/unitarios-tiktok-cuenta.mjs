import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "test/.out/tiktok-cuenta.cjs");
await build({
  entryPoints: [path.join(root, "test/tiktok-account-race.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  alias: { vscode: path.join(root, "test/vscode-stub.ts") },
  outfile: out,
  logLevel: "warning",
});
const result = spawnSync(process.execPath, ["--test", out], { stdio: "inherit", cwd: root });
process.exitCode = result.status ?? 1;
