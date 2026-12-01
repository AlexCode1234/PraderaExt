import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import path from "node:path";
const root=process.cwd(),out=path.join(root,"test/.out/codex-mcp-proxy.cjs");
await build({entryPoints:[path.join(root,"test/codex-mcp-proxy.ts")],bundle:true,platform:"node",format:"cjs",outfile:out,logLevel:"warning"});
const r=spawnSync(process.execPath,["--test",out],{stdio:"inherit",cwd:root});process.exitCode=r.status??1;
