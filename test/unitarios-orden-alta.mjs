import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),out=path.join(root,"test/.out/orden-alta.cjs");
await build({entryPoints:[path.join(root,"test/orden-alta.ts")],bundle:true,platform:"node",format:"cjs",external:["vscode"],outfile:out,logLevel:"warning"});
const r=spawnSync(process.execPath,["--test",out],{stdio:"inherit",cwd:root});
process.exitCode=r.status??1;
