import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { captureVisiblePage, sameRequestedPage, MAX_HTML_LENGTH } from "../browser-share/core.mjs";

function element(tag, { attrs = {}, children = [], text = "", hidden = false, editable = false, rects = [{}] } = {}) {
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    type: attrs.type ?? "",
    id: attrs.id ?? "",
    className: attrs.class ?? "",
    hidden,
    isContentEditable: editable,
    childNodes: [...children, ...(text ? [{ nodeType: 3, nodeValue: text }] : [])],
    textContent: [...children.map(child => child.textContent ?? ""), text].join(""),
    innerText: [...children.map(child => child.innerText ?? child.textContent ?? ""), text].join(" "),
    getAttribute(name) { return attrs[name] ?? null; },
    getClientRects() { return rects; },
    closest() { return editable ? this : null; },
    matches(selector) {
      if (selector.includes("type=password") && this.type === "password") return true;
      if (selector.includes("contenteditable") && editable) return true;
      if (selector.includes("aria-hidden=true") && attrs["aria-hidden"] === "true") return true;
      if (selector.includes("[inert]") && attrs.inert != null) return true;
      return false;
    }
  };
  for (const child of children) child.parentElement = el;
  el.querySelectorAll = () => descendants(el);
  return el;
}

function descendants(root) {
  const out = [];
  for (const child of root.childNodes ?? []) {
    if (child.nodeType === 1) out.push(child, ...descendants(child));
  }
  return out;
}

function doc(body, title = "Página") {
  body.innerText = descendants(body).map(x => x.childNodes.filter(n => n.nodeType === 3).map(n => n.nodeValue).join(" ")).join(" ");
  body.textContent = body.innerText;
  body.querySelectorAll = () => descendants(body);
  return { body, title };
}

const view = { getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }) };
const injectedCapture = vm.runInNewContext(`(${captureVisiblePage.toString()})`, { URL });

function capture(doc, href = "https://example.test/page") {
  return injectedCapture(doc, view, href);
}

test("coincide URL exacta ignorando solo fragmento", () => {
  assert.equal(sameRequestedPage("https://ejemplo.test/a?q=1#uno", "https://ejemplo.test/a?q=1#dos"), true);
  assert.equal(sameRequestedPage("https://ejemplo.test/a?q=1", "https://ejemplo.test/a?q=2"), false);
});

test("bloquea login, OTP, iframes CAPTCHA y los retos visibles de TikTok", () => {
  const passwordPage = doc(element("body", { children: [element("input", { attrs: { type: "password" } })] }));
  const usernamePage = doc(element("body", { children: [element("input", { attrs: { autocomplete: "username" } })] }));
  const otpPage = doc(element("body", { children: [element("input", { attrs: { autocomplete: "one-time-code" } })] }));
  const captchaFrame = url => doc(element("body", { children: [element("iframe", { attrs: { src: url } })] }));
  const dragPuzzle = doc(element("body", { children: [element("div", { text: "Drag the puzzle piece into place" })] }));
  const verifyHuman = doc(element("body", { children: [element("div", { text: "Verify that you are human" })] }));
  assert.match(capture(passwordPage).blocked, /inicio de sesión/);
  assert.match(capture(usernamePage).blocked, /inicio de sesión/);
  assert.match(capture(otpPage).blocked, /código/);
  for (const url of ["https://www.google.com/recaptcha/api2/anchor", "https://newassets.hcaptcha.com/captcha/v1", "https://challenges.cloudflare.com/turnstile/v0/api.js"]) {
    assert.match(capture(captchaFrame(url)).blocked, /verificación humana/);
  }
  assert.match(capture(dragPuzzle).blocked, /verificación humana/);
  assert.match(capture(verifyHuman).blocked, /verificación humana/);
  const hiddenOtp = doc(element("body", { children: [element("input", { attrs: { autocomplete: "one-time-code" }, rects: [] })] }));
  assert.equal(capture(hiddenOtp).blocked, undefined);
  assert.equal(capture(doc(element("article", { text: "Un artículo explica qué es un captcha y muestra su interfaz." }))).blocked, undefined);
  assert.equal(capture(doc(element("article", { text: "Verify that you are human" }))).blocked, undefined);
});

test("captura estructura semántica visible y excluye campos, scripts y secretos reconocibles", () => {
  const body = element("body", { attrs: { class: "page ok!" }, children: [
    element("main", { attrs: { id: "contenido" }, children: [
      element("h1", { text: "Informe" }),
      element("p", { text: "API key=supersecreto" }),
      element("a", { attrs: { href: "https://example.test/ruta?token=abc#privado", class: "enlace" }, text: "Abrir" }),
      element("input", { attrs: { type: "text", value: "no exportar" } }),
      element("script", { text: "secreto en script" }),
      element("p", { text: "no visible", rects: [] })
    ] })
  ] });
  const result = capture(doc(body, "Informe seguro"), "https://example.test/pagina#fragmento");
  assert.equal(result.url, "https://example.test/pagina");
  assert.equal(result.titulo, "Informe seguro");
  assert.match(result.html, /<h1>Informe<\/h1>/);
  assert.match(result.html, /href="https:\/\/example\.test\/ruta"/);
  assert.match(result.html, /API key=\[redactado\]/);
  assert.doesNotMatch(result.html, /supersecreto|no exportar|secreto en script|no visible|\?token|#privado/);
  assert.doesNotMatch(result.html, /class="page ok!"/);
});

test("limita el marcado a 240000 caracteres", () => {
  const body = element("body", { children: [element("p", { text: "x".repeat(260_000) })] });
  const result = capture(doc(body), "https://example.test/");
  assert.ok(result.html.length <= MAX_HTML_LENGTH);
});

test("lee meta y token al recibir mensajes aunque el portal los publique después de document_idle", async () => {
  const source = await readFile(new URL("../browser-share/portal.js", import.meta.url), "utf8");
  const listeners = [];
  const state = { textContent: "" };
  const metas = new Map();
  const sent = [];
  const context = {
    location: { pathname: "/pradera/lectura", hash: `#${"a".repeat(64)}`, origin: "http://127.0.0.1:8787", href: "http://127.0.0.1:8787/pradera/lectura#token" },
    document: {
      querySelector(selector) { return metas.get(selector) ?? null; },
      getElementById(id) { return id === "estado" ? state : null; }
    },
    chrome: { runtime: { onMessage: { addListener(listener) { listeners.push(listener); } } } },
    fetch: async (url, options) => { sent.push({ url, options }); return { ok: true }; },
    setTimeout,
    Date,
    URL,
    Promise,
    JSON,
    String,
    decodeURIComponent
  };
  vm.runInNewContext(source, context);
  const handler = listeners[0];

  const requested = new Promise(resolve => handler({ type: "PRADERA_READ_REQUEST" }, {}, resolve));
  setTimeout(() => {
    metas.set('meta[name="pradera-url"]', { content: "https://example.test/item?q=1" });
    metas.set('meta[name="pradera-bot"]', { content: "Bot de prueba" });
  }, 10);
  const request = await requested;
  assert.equal(request.ready, true);
  assert.equal(request.requestedUrl, "https://example.test/item?q=1");

  const freshToken = "b".repeat(64);
  context.location.hash = `#${freshToken}`;
  const sentResult = await new Promise(resolve => handler({
    type: "PRADERA_SEND_READING",
    expectedUrl: "https://example.test/item?q=1",
    reading: { url: "https://example.test/item?q=1", titulo: "Item", html: "<main>Visible</main>" }
  }, {}, resolve));
  assert.equal(sentResult.ok, true);
  assert.equal(sent[0].options.headers.Authorization, `Bearer ${freshToken}`);
  assert.equal(sent[0].options.credentials, "omit");
  assert.deepEqual(JSON.parse(sent[0].options.body), { url: "https://example.test/item?q=1", titulo: "Item", html: "<main>Visible</main>" });
  assert.equal(state.textContent, "Lectura compartida con Pradera.");
});


test("las solicitudes automáticas validan firma, puerto, token y vigencia de la instalación", async () => {
  const { generateKeyPairSync, sign, createHash } = await import("node:crypto");
  const { verificarPruebaPortal } = await import("../browser-share/verificarPortal.mjs");
  const keys = generateKeyPairSync("ed25519");
  const key = keys.publicKey.export({type:"spki",format:"der"}).toString("base64");
  const token = "a".repeat(64), url = "https://ejemplo.test/videos", origen = "http://127.0.0.1:51234";
  const pedido={url,origen,vence:Date.now()+60000,nonce:createHash("sha256").update(token).digest("hex")};
  const contenido=JSON.stringify(pedido);
  const prueba={contenido,firma:sign(null,Buffer.from(contenido),keys.privateKey).toString("base64")};
  await verificarPruebaPortal(prueba,key,url,origen,token);
  await assert.rejects(verificarPruebaPortal(prueba,key,url,"http://127.0.0.1:61234",token),/sesión/);
  await assert.rejects(verificarPruebaPortal(prueba,key,url,origen,"b".repeat(64)),/sesión/);
  await assert.rejects(verificarPruebaPortal(prueba,key,url,origen,token,Date.now()+120000),/sesión/);
  await assert.rejects(verificarPruebaPortal({...prueba,contenido:contenido.replace("videos","privado")},key,url,origen,token),/Firma/);
});
