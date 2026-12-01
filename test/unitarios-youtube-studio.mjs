import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),out=path.join(root,"test/.out/youtube-studio.cjs");
await build({entryPoints:[path.join(root,"test/youtube-studio.ts")],bundle:true,platform:"node",format:"cjs",outfile:out,logLevel:"warning",external:["puppeteer-core"]});
const r=spawnSync(process.execPath,["--test",out],{stdio:"inherit",cwd:root});
process.exitCode=r.status??1;
