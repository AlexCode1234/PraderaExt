(() => {
  const route = "/pradera/lectura";
  if (location.pathname !== route && !location.pathname.startsWith(`${route}/`)) return;

  let sending = false;
  let used = false;

  function requestState() {
    const requestedUrl = document.querySelector('meta[name="pradera-url"]')?.content ?? "";
    const bot = document.querySelector('meta[name="pradera-bot"]')?.content ?? "Pradera";
    let token = "";
    try { token = decodeURIComponent(location.hash.slice(1)); }
    catch { /* Token mal formado: esta solicitud no se puede usar. */ }
    if (!/^[a-f\d]{64}$/i.test(token)) token = "";
    return { requestedUrl, bot, token };
  }

  function waitForRequest() {
    const started = Date.now();
    return new Promise(resolve => {
      const check = () => {
        const state = requestState();
        if ((state.requestedUrl && state.token) || Date.now() - started >= 4000) resolve(state);
        else setTimeout(check, 100);
      };
      check();
    });
  }

  function setState(message) {
    const state = document.getElementById("estado");
    if (state) state.textContent = message;
  }

  waitForRequest().then(async ({requestedUrl,token}) => {
    if (!requestedUrl || !token) return;
    try {
      const result = await chrome.runtime.sendMessage({type:"PRADERA_AUTOREAD",url:requestedUrl,token});
      if (result?.message) setState(result.message);
    } catch { /* La lectura manual sigue disponible. */ }
  });

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "PRADERA_READ_REQUEST") {
      waitForRequest().then(({ requestedUrl, bot, token }) => {
        respond({ requestedUrl, bot, tabUrl: location.href.split("#", 1)[0], ready: !!requestedUrl && !!token && !used });
      });
      return true;
    }
    if (message.type === "PRADERA_SEND_READING") {
      const { requestedUrl, token } = requestState();
      if (sending || used || !requestedUrl || !token) {
        respond({ ok: false, error: "La solicitud ya se usó o no está disponible." });
        return;
      }
      const reading = message.reading;
      const actual = String(reading?.url ?? "");
      if (!reading || !actual || actual !== String(message.expectedUrl ?? "") || actual !== actual.split("#", 1)[0]) {
        respond({ ok: false, error: "La pestaña activa ya no coincide con la solicitud." });
        return;
      }
      if (requestedUrl.split("#", 1)[0] !== actual) {
        respond({ ok: false, error: "La solicitud ya no coincide con la pestaña activa." });
        return;
      }
      sending = true;
      setState("Enviando lectura…");
      fetch(`${location.origin}/pradera/lectura`, {
        method: "POST",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ url: actual, titulo: String(reading.titulo ?? "").slice(0, 500), html: String(reading.html ?? "").slice(0, 240000) })
      }).then(response => {
        if (!response.ok) throw new Error("request failed");
        used = true;
        setState("Lectura compartida con Pradera.");
        respond({ ok: true });
      }).catch(() => {
        setState("No se pudo compartir. Revisa que Pradera siga abierta e inténtalo de nuevo.");
        respond({ ok: false, error: "No se pudo compartir la lectura." });
      }).finally(() => { sending = false; });
      return true;
    }
  });
})();
