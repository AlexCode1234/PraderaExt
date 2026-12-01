import { captureVisiblePage, sameRequestedPage, withoutHash } from "./core.mjs";

const status = document.getElementById("estado");
const list = document.getElementById("solicitudes");
const origin = document.getElementById("origen");
const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
const activeUrl = active?.url ?? "";

function say(message) { status.textContent = message; }
function unavailable(message) {
  origin.textContent = message;
  list.replaceChildren();
}

if (!active?.id || !/^https?:/.test(activeUrl)) {
  unavailable("Abre la página que quieres compartir y vuelve a abrir este complemento.");
} else {
  origin.textContent = `Pestaña activa: ${activeUrl}`;
  const grant = document.createElement("button");
  grant.textContent = "Permitir futuras lecturas de este sitio";
  grant.onclick = async () => {
    const site = new URL(activeUrl).origin + "/*";
    const allowed = await chrome.permissions.request({origins:[site]});
    say(allowed ? "Pradera podrá leer las pestañas de este sitio cuando haya una solicitud." : "Puedes seguir compartiendo una lectura a la vez.");
  };
  origin.after(grant);

  const tabs = await chrome.tabs.query({});
  const results = await Promise.all(tabs.filter(tab => tab.id && tab.id !== active.id).map(async tab => {
    try {
      const info = await chrome.tabs.sendMessage(tab.id, { type: "PRADERA_READ_REQUEST" });
      return info?.ready && sameRequestedPage(info.requestedUrl, activeUrl) ? { tabId: tab.id, ...info } : null;
    } catch { return null; /* Las demás pestañas no son portales de Pradera. */ }
  }));
  const requests = results.filter(Boolean);
  if (!requests.length) {
    say("No hay solicitudes abiertas para esta URL exacta.");
  } else {
    for (const request of requests) {
      const li = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = `${request.bot} · ${withoutHash(request.requestedUrl)}`;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Compartir esta pestaña una vez";
      button.addEventListener("click", async () => {
        button.disabled = true;
        say("Revisando la página visible…");
        try {
          const [{ result: reading }] = await chrome.scripting.executeScript({
            target: { tabId: active.id },
            func: captureVisiblePage
          });
          if (reading?.blocked) {
            say(reading.blocked);
            button.disabled = false;
            return;
          }
          if (!reading?.url || !sameRequestedPage(reading.url, request.requestedUrl) || !sameRequestedPage(reading.url, activeUrl)) {
            say("La pestaña activa cambió y ya no coincide con la solicitud.");
            button.disabled = false;
            return;
          }
          const result = await chrome.tabs.sendMessage(request.tabId, {
            type: "PRADERA_SEND_READING",
            expectedUrl: withoutHash(activeUrl),
            reading
          });
          if (!result?.ok) throw new Error(result?.error || "send failed");
          say("Lectura compartida. La solicitud ya no se puede reutilizar.");
          button.textContent = "Compartida";
        } catch {
          say("No se pudo compartir. Comprueba que el portal de Pradera siga abierto.");
          button.disabled = false;
        }
      });
      li.append(title, button);
      list.append(li);
    }
    say(`Hay ${requests.length} solicitud${requests.length === 1 ? "" : "es"} coincidente${requests.length === 1 ? "" : "s"}.`);
  }
}
