/**
 * Interfaz del tema en el webview: lee el entorno del IDE (clases y variables --vscode-*), vuelca los tokens del tema resuelto a variables CSS
 * y avisa cuando el usuario cambia el tema del IDE (para el modo «nativo»). La resolución en sí vive en src/theme.ts (pura y con pruebas).
 */
import { VSCODE_VARS, type ResolveEnv } from "../src/theme";
import type { ResolvedTheme } from "../src/types";
import { pixelMask } from "./pixelfont";

/** Clases y variables que el IDE pone en el webview. */
export function readEnv(): ResolveEnv {
  const cl = document.body.classList, cs = getComputedStyle(document.documentElement);
  const vscode: Record<string, string> = {};
  for (const n of VSCODE_VARS) { const v = cs.getPropertyValue(n).trim(); if (v) vscode[n] = v; }
  return {
    vscodeDark: cl.contains("vscode-dark") || cl.contains("vscode-high-contrast"),
    highContrast: cl.contains("vscode-high-contrast") || cl.contains("vscode-high-contrast-light"),
    vscode,
  };
}
export const envKey = (e: ResolveEnv) => JSON.stringify([e.vscodeDark, e.highContrast, e.vscode]);

let applied: string[] = [];
/** Pone los tokens del tema como variables de :root y las marcas del body (tema, modo, estación, escaneo, desenfoque). */
export function applyUi(t: ResolvedTheme) {
  const root = document.documentElement, st = root.style;
  for (const k of applied) if (!(k in t.ui.css)) st.removeProperty(k);
  for (const [k, v] of Object.entries(t.ui.css)) st.setProperty(k, v);
  applied = Object.keys(t.ui.css);
  st.colorScheme = t.variant === "oscuro" ? "dark" : "light";
  const b = document.body;
  b.dataset.tema = t.id; b.dataset.modo = t.variant; b.dataset.estacion = t.season;
  b.dataset.blur = t.ui.css["--blur"] === "0px" ? "0" : "1";
  b.toggleAttribute("data-scan", t.ui.scanlines);
  b.dataset.skin = t.ui.skin; b.toggleAttribute("data-pxfont", t.ui.pixelFont);
  pixelTitle(t.ui.pixelFont);
}

/** Título de la barra con la tipografía de píxeles propia: una imagen-máscara pintada con el color del tema; el texto real queda para lectores de pantalla. */
function pixelTitle(on: boolean) {
  const h1 = document.querySelector<HTMLElement>("#top h1"); if (!h1) return;
  const cur = h1.querySelector(".pxt");
  if (!on) { if (cur) { h1.textContent = h1.dataset.text ?? h1.textContent ?? ""; } return; }
  if (cur) return;
  const text = (h1.textContent ?? "").trim(), m = pixelMask(text, 3, devicePixelRatio); if (!m) return;
  h1.dataset.text = text; h1.textContent = "";
  const sr = document.createElement("span"); sr.className = "sr"; sr.textContent = text;
  const px = document.createElement("span"); px.className = "pxt"; px.setAttribute("aria-hidden", "true");
  px.style.cssText = `width:${m.width}px;height:${m.height}px;-webkit-mask-image:url(${m.url});mask-image:url(${m.url});-webkit-mask-size:${m.width}px ${m.height}px;mask-size:${m.width}px ${m.height}px`;
  h1.append(sr, px);
}

/** Llama a `cb` cuando el IDE cambia de tema (clase del body o variables del :root). Devuelve la función para dejar de mirar. */
export function watchEnv(cb: () => void): () => void {
  let timer = 0;
  const mo = new MutationObserver(() => { clearTimeout(timer); timer = window.setTimeout(cb, 40); });
  mo.observe(document.body, { attributes: true, attributeFilter: ["class", "data-vscode-theme-id"] });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
  return () => { mo.disconnect(); clearTimeout(timer); };
}
