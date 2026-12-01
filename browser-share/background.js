import { verificarPortalLectura } from "./verificarPortal.mjs";
import { captureVisiblePage, sameRequestedPage } from "./core.mjs";

export async function leerPestanaAutorizada(url, api = chrome) {
  const target = new URL(url);
  if (!["http:","https:"].includes(target.protocol) || target.username || target.password) throw new Error("Dirección de lectura inválida.");
  const permitido = await api.permissions.contains({origins:[target.origin+"/*"]});
  if (!permitido) return {message:"Comparte la pestaña o permite las lecturas de este sitio desde el complemento."};
  const tabs = await api.tabs.query({});
  const candidatas = tabs.filter(t => t.id && t.url && sameRequestedPage(t.url,url));
  const tab = candidatas.find(t => t.active) ?? candidatas[0];
  if (!tab) return {message:"Abre la página solicitada en tu navegador. Puedes volver a compartirla desde el complemento."};
  const [{result:reading}] = await api.scripting.executeScript({target:{tabId:tab.id},func:captureVisiblePage});
  if (reading?.blocked) return {message:reading.blocked};
  if (!reading?.url || !sameRequestedPage(reading.url,url)) return {message:"La pestaña cambió de dirección. Comparte la página solicitada."};
  return {reading};
}

if (typeof chrome !== "undefined") chrome.runtime.onMessage.addListener((m,sender,respond) => {
  if (m?.type !== "PRADERA_AUTOREAD" || !sender.tab?.id || !sender.url) return;
  const portal = new URL(sender.url);
  if (portal.hostname !== "127.0.0.1" || portal.protocol !== "http:" || portal.pathname !== "/pradera/lectura") return;
  verificarPortalLectura(m.url, m.token, portal.origin).then(() => leerPestanaAutorizada(m.url)).then(async result => {
    if (result.reading) {
      const delivered = await chrome.tabs.sendMessage(sender.tab.id,{type:"PRADERA_SEND_READING",expectedUrl:m.url,reading:result.reading});
      respond({message:delivered?.ok ? "Lectura recibida desde tu navegador. Pradera puede continuar." : "Comparte la lectura de nuevo."});
    } else respond(result);
  }).catch(() => respond({message:"No se pudo leer esa pestaña. Puedes compartirla manualmente."}));
  return true;
});
