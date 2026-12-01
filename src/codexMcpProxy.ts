import {Server} from "@modelcontextprotocol/sdk/server/index.js";
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {ListToolsRequestSchema,CallToolRequestSchema,type CallToolResult,type Tool} from "@modelcontextprotocol/sdk/types.js";
import {crearClienteCodex} from "./runner/codexMcp";

export interface BackendMcpCodex {
  listTools():Promise<{tools:Array<Record<string,unknown>>}>;
  callTool(p:{name:string;arguments?:Record<string,unknown>}):Promise<unknown>;
  close():void|Promise<void>;
}
/** Puente de protocolo: usa la autorización del cliente Codex, sin leerla ni llamar a modelos. */
export function servidorProxyCodex(backend:BackendMcpCodex){
  const server=new Server({name:"pradera-codex-mcp",version:"1.0.0"},{capabilities:{tools:{}}});
  server.setRequestHandler(ListToolsRequestSchema,async()=>{const r=await backend.listTools();if(!r.tools.length)throw new Error("Meta todavía no entregó su catálogo. Comprueba la autorización en Codex antes de usarlo.");return {tools:r.tools as unknown as Tool[]};});
  server.setRequestHandler(CallToolRequestSchema,async r=>await backend.callTool({name:r.params.name,arguments:r.params.arguments}) as CallToolResult);
  return server;
}
export async function iniciarProxyCodex(){
  const nombre=process.argv[2];
  if(nombre!=="meta-social")throw new Error("Este puente conecta únicamente el servidor Meta Social configurado en Codex.");
  const backend=crearClienteCodex({server:nombre,url:"https://mcp.facebook.com/devtools",timeoutMs:120_000}),server=servidorProxyCodex(backend as unknown as BackendMcpCodex);
  let cerrado=false;
  const cerrar=async()=>{if(cerrado)return;cerrado=true;await server.close().catch(()=>{});try{await backend.close();}catch{}};
  process.once("SIGINT",()=>void cerrar());process.once("SIGTERM",()=>void cerrar());process.stdin.once("end",()=>void cerrar());
  try{await server.connect(new StdioServerTransport());}
  catch{await cerrar();process.stderr.write("No se pudo conectar Meta mediante Codex. Comprueba codex mcp login meta-social.\n");process.exitCode=1;}
}
