import type {Services} from "../agent/chatPanel";
import {configurarRedes} from "./configurarRedes";
import {MCP_PRESETS} from "./mcp";
import {distribuirHomura, prepararRedesHomura} from "../homuraRedes";

/** Configuración reversible en el host; no concede OAuth ni toca la bandeja de publicaciones. */
export async function gestionarRedesHost(s:Pick<Services,"accounts"|"runner"|"store">,p:{accion:"estado"|"preparar"|"probar";redes?:string[]}) {
  const cuentas=await configurarRedes(s.accounts,p);
  if(p.accion!=="preparar")return cuentas;
  const meta=!p.redes?.length||p.redes.some(r=>r==="instagram"||r==="threads");
  const anterior=s.runner.mcp.configs()["meta-social"];
  const proxyAntiguo=anterior?.command==="npx"&&anterior.args?.join(" ")==="-y mcp-remote https://mcp.facebook.com/devtools";
  if(meta&&(!anterior||proxyAntiguo)){const preset=MCP_PRESETS.find(x=>x.name==="meta-social")!;await s.runner.mcp.addServer(preset.name,preset.config);}
  const plantilla=s.store.template("video-diario-tecnologia");
  const preparada=plantilla?prepararRedesHomura(plantilla,await s.accounts.list()):undefined;
  const base=preparada??plantilla;
  const actualizada=(base && distribuirHomura(base)) ?? preparada;
  if(actualizada)await s.store.upsertTemplate(actualizada);
  const efectiva=actualizada??plantilla;
  if(efectiva)for(const bot of s.store.bots.filter(b=>b.template?.id===efectiva.id)){
    const vars={...bot.vars};let cambio=false;
    for(const k of ["IG_CUENTA","THREADS_CUENTA","TIKTOK_CUENTA","YT_CUENTA","PERFIL_HOMURA"]){
      const valor=efectiva.vars?.[k]?.default;
      if(vars[k]!==null&&!vars[k]?.trim()&&valor){vars[k]=valor;cambio=true;}
    }
    if(cambio)await s.store.updateBot({id:bot.id,vars});
  }
  return {cuentas,plantilla:actualizada?{id:actualizada.id,version:actualizada.version}:undefined,mcpMeta:meta?{endpoint:"https://mcp.facebook.com/devtools",cliente:"Codex oficial",estado:"Puente configurado; Probar todo comprueba el acceso. Si falta autorizar, usa codex mcp login meta-social.",alcance:"Gestión de apps; publicar requiere conectar cada cuenta de Instagram/Threads."}:undefined};
}
