import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import path from "node:path";
const root=process.cwd(),out=path.join(root,"test/.out/gestion-redes.cjs");
await build({entryPoints:[path.join(root,"test/gestion-redes.ts")],bundle:true,platform:"node",format:"cjs",alias:{vscode:path.join(root,"test/vscode-stub.ts")},outfile:out,logLevel:"warning"});
const r=spawnSync(process.execPath,["--test",out],{stdio:"inherit",cwd:root});process.exitCode=r.status??1;
