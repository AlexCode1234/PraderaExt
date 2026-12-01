import { closeBrowser, findBrowser, launchBrowser, rmProfile, type Launched } from "./video";

/**
 * Rasterizador HTML → PNG con el Chrome/Edge local (el mismo camino de las láminas de «Imagen local» y de la tira webtoon). UN navegador para todas las
 * páginas de una pieza. Con `selector` captura ese elemento (alto = el del contenido); sin él, el recuadro `ancho`×`alto` desde la esquina.
 */
export interface Rasterizador { png(html: string, o: { ancho: number; alto: number; selector?: string; sinSelector?: string }): Promise<Uint8Array>; cerrar(): Promise<void> }
export async function abrirRasterizador(que: string, sinNavegador: string): Promise<Rasterizador> {
  const exe = findBrowser();
  if (!exe) throw new Error(sinNavegador);
  const live: { browser?: Launched; profile?: string } = {};
  const cerrar = async () => { if (live.browser) await closeBrowser(live.browser); if (live.profile) await rmProfile(live.profile); };
  let browser: Launched;
  try { browser = await launchBrowser(exe, live, () => false, undefined, que); } catch (e) { await cerrar(); throw e; }
  return {
    async png(html, o) {
      const page = await browser.newPage();
      try {
        await page.setViewport({ width: o.ancho, height: o.alto, deviceScaleFactor: 1 });
        await page.setContent(html);
        if (!o.selector) return await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: o.ancho, height: o.alto } });
        const el = await page.$(o.selector);
        if (!el) throw new Error(o.sinSelector ?? `No se encontró «${o.selector}» para dibujar.`);
        return await el.screenshot({ type: "png" });
      } finally { await page.close().catch(() => undefined); }
    },
    cerrar,
  };
}
