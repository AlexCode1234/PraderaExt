import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),out=path.join(root,"test/.out/editorial-generado.cjs");
await build({entryPoints:[path.join(root,"test/editorial-generado.ts")],bundle:true,platform:"node",format:"cjs",alias:{vscode:path.join(root,"test/vscode-stub.ts")},outfile:out,logLevel:"warning",external:["better-sqlite3"]});
const r=spawnSync(process.execPath,["--test",out],{stdio:"inherit",cwd:root});
process.exitCode=r.status??1;
