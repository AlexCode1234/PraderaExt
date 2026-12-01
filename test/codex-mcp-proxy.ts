import {test} from "node:test";
import {strict as a} from "node:assert";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {InMemoryTransport} from "@modelcontextprotocol/sdk/inMemory.js";
import {servidorProxyCodex} from "../src/codexMcpProxy";
test("el proxy conserva catálogo/annotations y lleva la llamada al backend sin modelos ni sockets",async()=>{
  const calls:unknown[]=[];
  const server=servidorProxyCodex({listTools:async()=>({tools:[{name:"devtools_app_list",inputSchema:{type:"object",properties:{}},annotations:{readOnlyHint:true}},{name:"devtools_app_create",inputSchema:{type:"object",properties:{}},annotations:{readOnlyHint:false,destructiveHint:true}}]}),callTool:async p=>{calls.push(p);return {content:[{type:"text",text:"Respuesta de Meta"}]};},close:async()=>{}});
  const client=new Client({name:"prueba",version:"1"}),[s,c]=InMemoryTransport.createLinkedPair();
  try{await server.connect(s);await client.connect(c);const tools=await client.listTools();a.equal(tools.tools[0].annotations?.readOnlyHint,true);a.equal(tools.tools[1].annotations?.destructiveHint,true);const r=await client.callTool({name:"devtools_app_list",arguments:{action:"list"}});a.deepEqual(calls,[{name:"devtools_app_list",arguments:{action:"list"}}]);a.deepEqual(r.content,[{type:"text",text:"Respuesta de Meta"}]);}
  finally{await client.close();await server.close();}
});
