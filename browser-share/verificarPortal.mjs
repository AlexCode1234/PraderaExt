const bytes64 = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));
export async function verificarPruebaPortal(prueba, clave, url, origen, token, reloj=Date.now()) {
  if (!/^[a-f0-9]{64}$/i.test(token) || typeof prueba?.contenido !== "string" || prueba.contenido.length > 12000) throw new Error("Pedido de lectura inválido.");
  const key = await crypto.subtle.importKey("spki",bytes64(clave),{name:"Ed25519"},false,["verify"]);
  const ok = await crypto.subtle.verify({name:"Ed25519"},key,bytes64(prueba.firma),new TextEncoder().encode(prueba.contenido));
  if (!ok) throw new Error("Firma del pedido inválida.");
  const p=JSON.parse(prueba.contenido);
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
  const nonce=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  if (p.url!==url || p.origen!==origen || p.nonce!==nonce || !Number.isFinite(p.vence) || p.vence<reloj || p.vence>reloj+16*60_000) throw new Error("El pedido no corresponde a esta sesión.");
}
export async function verificarPortalLectura(url,token,origen) {
  const trust=await fetch(chrome.runtime.getURL("trust.json")).then(r=>{if(!r.ok) throw Error("Falta emparejar el lector.");return r.json();});
  const res=await fetch(origen+"/pradera/pedido",{headers:{Authorization:"Bearer "+token},credentials:"omit",cache:"no-store"});
  if(!res.ok) throw Error("El pedido terminó.");
  const pedido=await res.json();
  await verificarPruebaPortal(pedido.prueba,trust.clave,url,origen,token);
}
