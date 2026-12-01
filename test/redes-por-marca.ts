import { test } from "node:test";
import { strict as assert } from "node:assert";
import { Accounts } from "../src/runner/accounts";
import { Notifier } from "../src/runner/notify";
import { LINKEDIN_CANAL } from "../src/services";
import { distribuirHomura } from "../src/homuraRedes";
import { problemaParalelo } from "../src/runner/paralelo";
import type { FlowTemplate } from "../src/types";

test("dos marcas conservan su LinkedIn y el canal existente", async () => {
  const estado = new Map<string, unknown>(), secretos = new Map<string,string>();
  const ctx = {globalState:{get:(k:string,d:unknown)=>estado.get(k) ?? d,update:async(k:string,v:unknown)=>estado.set(k,v)}, secrets:{get:async(k:string)=>secretos.get(k),store:async(k:string,v:string)=>secretos.set(k,v),delete:async(k:string)=>secretos.delete(k)}} as never;
  const canal = new Notifier(ctx), cuentas = new Accounts(ctx, {}, canal);
  await canal.save({linkedin:{mode:"api",author:"urn:li:person:original"}});
  secretos.set("pradera:channel:linkedin","token-original");
  for (const marca of ["TuCanal","MiApp"]) {
    const a = await cuentas.add({service:"linkedin",name:marca});
    await cuentas.linkedin(a.id).save({linkedin:{mode:"api",author:"urn:li:person:"+marca}});
    secretos.set("pradera:account:"+a.id+":linkedin","token-"+marca);
  }
  assert.deepEqual((await cuentas.list()).map(a=>[a.fields.userId,a.ready]), [["urn:li:person:original",true],["urn:li:person:TuCanal",true],["urn:li:person:MiApp",true]]);
  assert.equal(cuentas.linkedin(LINKEDIN_CANAL),canal);
  await cuentas.remove("linkedin-miapp");
  assert.equal(secretos.get("pradera:channel:linkedin"),"token-original");
  assert.equal(secretos.get("pradera:account:linkedin-tucanal:linkedin"),"token-TuCanal");
  assert.throws(()=>cuentas.linkedin("linkedin-miapp"));
});

test("la salida multired conserva el juez y crea cinco ramas sin dependencias cruzadas", () => {
  const steps = [
    {kind:"trigger",id:"t",trigger:"manual"},
    {kind:"notify",id:"li",channel:"linkedin",message:"texto",video:"video.mp4",redesVideo:{instagram:"ig",tiktok:"tt",youtube:"yt",threads:"th"},next:"fin",revisionObligatoria:true},
    {kind:"notify",id:"fin",message:"fin"}];
  const t = {id:"video-diario-tecnologia",version:21,steps,flows:[{id:"principal",steps}]} as FlowTemplate;
  const nueva=distribuirHomura(t)!;
  const p=nueva.steps[1];
  assert.equal(problemaParalelo(nueva.steps,p),null);
  assert.ok(p.kind==="logic" && p.op==="paralelo" && p.max===5 && p.alFallar==="seguir");
  assert.equal(nueva.steps.slice(2,7).every(s=>s.next==="fin" && s.revisionObligatoria===true),true);
  assert.equal(distribuirHomura(nueva),undefined);
});
