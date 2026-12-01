import { redesSolicitadas, resumenCuentasRedes } from "../redesSociales";
import type { Accounts } from "./accounts";
import { testAccount } from "./connectors";
import { scrub } from "./http";

/** Gestión local y comprobación de identidad; nunca recibe claves ni publica contenido. */
export async function configurarRedes(accounts:Accounts,p:{accion:"estado"|"preparar"|"probar";redes?:string[]}) {
  const redes=redesSolicitadas(p.redes);
  if(p.accion==="preparar")return accounts.prepararRedes(redes);
  const resumen=resumenCuentasRedes(await accounts.list(),redes);
  if(p.accion==="estado")return resumen;
  const resultados=[];
  for(const red of resumen){
    if(!red.cuentas.length){resultados.push({...red,prueba:"Falta preparar la cuenta en Tools y MCP → Cuentas."});continue;}
    for (const elegida of red.cuentas) {
    let secretos:string[]=[];
    try{
      const a=accounts.get(elegida.id)!;
      if (a.service === "linkedin") {
        resultados.push({...red, cuenta:a.id, prueba:await accounts.linkedin(a.id).linkedinProbar()});
        continue;
      }
      const r=await accounts.resolve(a.id,a.service);secretos=Object.values(r.secrets);
      const prueba=await testAccount(r.account,r.secrets,{saveMeta:o=>accounts.saveMeta(a.id,o),guardarIdentidad:o=>accounts.guardarIdentidad(a.id,o,r.secrets.token)});
      const comprobada=resumenCuentasRedes(await accounts.list(),[red.red])[0];
      resultados.push({...comprobada,cuenta:a.id,prueba});
    }catch(e){resultados.push({...red,cuenta:elegida.id,prueba:scrub(e instanceof Error?e.message:String(e),secretos)});}
    }
  }
  return resultados;
}
