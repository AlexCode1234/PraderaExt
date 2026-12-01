import { Store } from "../src/store";
import type { FlowTemplate, Bot } from "../src/types";
import { test } from "node:test";
import { strict as assert } from "node:assert";
import { cuentaDeMarca, asignarCuenta, crearMarca } from "../src/gruposCuentas";
import type { AccountInfo, AccountService } from "../src/services";

const cuenta = (id:string, service:AccountService): AccountInfo => ({id,name:id,service,fields:{},secretsSet:{},ready:false});
test("veinte bots comparten grupos y nunca usan el perfil de otra marca", () => {
  const disponibles = [cuenta("ig-h","instagram"),cuenta("yt-h","youtube"),cuenta("ig-x","instagram")];
  let grupos = crearMarca(crearMarca([],"TuCanal","h"),"Otra marca","x");
  grupos = asignarCuenta(asignarCuenta(asignarCuenta(grupos,"h","instagram","ig-h",disponibles),"h","youtube","yt-h",disponibles),"x","instagram","ig-x",disponibles);
  for(let i=0;i<20;i++) assert.equal(cuentaDeMarca(grupos,i%2?"h":"x","instagram"),i%2?"ig-h":"ig-x");
  assert.throws(()=>cuentaDeMarca(grupos,"x","youtube"),/no tiene cuenta/);
  assert.throws(()=>cuentaDeMarca(grupos,"borrado","instagram"),/Selecciona una marca/);
  assert.throws(()=>asignarCuenta(grupos,"x","instagram","ig-h",disponibles),/ya es de la marca «TuCanal»/);
  assert.throws(()=>asignarCuenta(grupos,"x","instagram","ausente",disponibles),/disponible/);
});

test("al cambiar un grupo, todos sus bots resuelven la cuenta nueva y un bot sin grupo conserva sus entradas", async () => {
  const datos = new Map<string, unknown>();
  const store = new Store({globalState:{get:(k:string,d:unknown)=>datos.get(k) ?? d,update:async(k:string,v:unknown)=>{ datos.set(k,v); }}} as never);
  const grupo = await store.guardarGrupo("TuCanal",{instagram:"ig-h"});
  const plantilla = {vars:{IG:{tipo:"cuenta",servicio:"instagram",default:"ig-fabrica"},YT:{tipo:"cuenta",servicio:"youtube",default:"yt-fabrica"}}} as unknown as FlowTemplate;
  const origen = {id:"uno",vars:{IG:"ig-propia",YT:"yt-propia"}} as unknown as Bot;
  const dos = {...origen,id:"dos",grupoCuentas:grupo.id};
  datos.set("bots",[origen,dos]);
  assert.deepEqual(store.plainVars(origen,plantilla),{IG:"ig-propia",YT:"yt-propia"});
  assert.deepEqual(store.plainVars(dos,plantilla),{IG:"ig-h",YT:""});
  await store.guardarGrupo("Nueva marca",{instagram:"ig-nueva",youtube:"yt-nueva"},grupo.id);
  assert.deepEqual(store.plainVars(dos,plantilla),{IG:"ig-nueva",YT:"yt-nueva"});
  await assert.rejects(store.guardarGrupo("Nueva marca",{},"fantasma"),/ya no existe/);
  await assert.rejects(store.guardarGrupo("nueva marca",{}),/Ya existe una marca llamada/);
});
