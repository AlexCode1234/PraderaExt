import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),out=path.join(root,"test/.out/publicaciones-host.cjs");
// la RED es un doble: el motor importa "./connectors" y aquí recibe test/doble-conectores.ts (que reexporta el real salvo runConn)
const dobleRed={name:"doble-red",setup(b){b.onResolve({filter:/(^|\/)connectors$/},a=>a.importer.endsWith("doble-conectores.ts")?undefined:{path:path.join(root,"test/doble-conectores.ts")});}};
await build({entryPoints:[path.join(root,"test/publicaciones-host.ts")],bundle:true,platform:"node",format:"cjs",alias:{vscode:path.join(root,"test/vscode-stub.ts")},outfile:out,logLevel:"warning",plugins:[dobleRed]});
const r=spawnSync(process.execPath,["--test","--test-force-exit",out],{stdio:"inherit",cwd:root});
process.exitCode=r.status??1;
