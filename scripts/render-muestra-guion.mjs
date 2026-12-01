import {build} from "esbuild";
import {spawn} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),out=path.join(root,"test/.out/muestra-guion.cjs");
await build({entryPoints:[path.join(root,"scripts/render-muestra-guion.ts")],bundle:true,platform:"node",format:"cjs",outfile:out,logLevel:"warning"});
const hijo=spawn(process.execPath,[out,...process.argv.slice(2)],{stdio:"inherit",cwd:root});
hijo.on("exit",code=>{process.exitCode=code??1;});
