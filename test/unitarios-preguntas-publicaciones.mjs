// 0.37.13: PREGUNTAS DEL FLUJO en Publicaciones, en la webview real (Chrome/Edge sin cabeza) con dobles del host: una red que pregunta no frena a las otras; responder reanuda
// SOLO esa red sin otro clic y sin doble envío; reconectar ofrece seguir; el lote pregunta una vez; apagar/encender destino; «Publicar de nuevo» y «Reintentar»; la cuenta se ve.
// Uso: node test/unitarios-preguntas-publicaciones.mjs
import { strict as assert } from "node:assert";
import { montarBanco, esperar } from "./banco-navegador.mjs";
const banco = await montarBanco({ vista: "test/vista-preguntas.ts", carpeta: "preguntas-publicaciones", alto: 760 });
const { abrir } = banco; const t = (n, f) => banco.t(n, async () => { try { await f(); } catch (e) { throw new Error(e.message.replace(/\s+/g, " ").slice(0, 500)); } });
const llamadas = (pg, tipo) => pg.evaluate(t => window.__llamadas.filter(x => x[0] === t), tipo);
const texto = (pg, s) => pg.$eval(s, e => e.textContent.replace(/\s+/g, " ").trim());
const abrirCanal = async (pg, red) => { await pg.evaluate(r => { const b = document.querySelector(`[data-pub-canal="${r}"]`); if (b.getAttribute("aria-expanded") !== "true") b.click(); }, red); await esperar(60); };
const panel = (pg, red) => texto(pg, `[data-pub-panel="${red}"]`);
/** Publica lo marcado sin esperar la cuenta regresiva («Enviar ya») y devuelve los pasos que recibió el host. */
const publicar = async pg => { await pg.click("[data-pub-todos]"); await esperar(80); await pg.click("[data-envio-ya]"); await esperar(120); const ll = await llamadas(pg, "publicarTodos"); return ll.at(-1); };
const resultado = (pg, botId, runId, resultados) => pg.evaluate((botId, runId, resultados) => window.__ui.resultado({ botId, runId, resultados, mensaje: "", nivel: "info" }), botId, runId, resultados);

try {
  await t("1 · una red que pregunta (TikTok sin privacidad) NO frena a las otras: salen Instagram y YouTube, TikTok queda preguntando en su canal, sin rojo", async () => {
    const pg = await abrir("preg");
    assert.equal(await texto(pg, "[data-pub-todos]"), "Publicar en 3 canales");
    assert.match(await texto(pg, '.pub-barra [data-pub-sel-canal="tiktok"]').catch(() => "") + await pg.$eval('[data-pub-sel-canal="tiktok"]', e => e.closest("li").textContent), /TikTok · pide privacidad/);
    assert.equal(await pg.$eval('[data-pub-sel-canal="tiktok"]', e => e.disabled), false, "la casilla de TikTok ya no se apaga");
    const [, pasos, fuera] = await publicar(pg);
    assert.deepEqual(pasos.map(p => p.red), ["instagram", "youtube"], "TikTok se aparta; las demás salen");
    assert.ok(!fuera.some(x => x.red === "tiktok"), "TikTok no se informa como omitido");
    assert.equal(await texto(pg, '[data-pub-canal="tiktok"] .pub-canal-marca'), "Te pregunta");
    assert.match(await texto(pg, ".pub-envio"), /Enviando/);
    await resultado(pg, "b1", "p1", [{ red: "instagram", estado: "publicado" }, { red: "youtube", estado: "publicado" }]); await esperar(100);
    const banda = await texto(pg, ".pub-envio");
    assert.match(banda, /Falta tu respuesta en TikTok/); assert.doesNotMatch(banda, /No todo salió|No salió/);
    assert.equal(await pg.$eval(".pub-envio", e => e.classList.contains("pub-envio-mal")), false, "una pregunta no es un fallo (sin rojo)");
    assert.match(banda, /Publicada en Instagram \(TuCanal · @tucanal · marca Marca de prueba\)/, "la banda dice de qué cuenta salió");
    await abrirCanal(pg, "tiktok");
    assert.equal((await pg.$$('[data-pub-panel="tiktok"] [data-pub-responder-tt]')).length, 2, "las opciones de TikTok como botones");
    assert.doesNotMatch(await panel(pg, "tiktok"), /No salió/);
    assert.equal(await texto(pg, ".pub-barra .btn.pri"), "Responder en TikTok", "el botón principal lleva a la pregunta (no queda apagado sin salida)");
    await pg.close();
  });

  await t("2 · responder la pregunta REANUDA solo esa red, sin volver a pulsar publicar y sin doble envío; los resultados anteriores se conservan", async () => {
    const pg = await abrir("preg");
    await publicar(pg);
    await resultado(pg, "b1", "p1", [{ red: "instagram", estado: "publicado" }, { red: "youtube", estado: "publicado" }]); await esperar(100);
    await abrirCanal(pg, "tiktok");
    // dos clics seguidos sobre la respuesta (el segundo ya no encuentra nada que mandar)
    await pg.evaluate(() => { const b = document.querySelector('[data-pub-responder-tt="PUBLIC_TO_EVERYONE"]'); b.click(); b.click(); document.querySelector('[data-pub-responder-tt]')?.click(); }); await esperar(120);
    const ll = await llamadas(pg, "publicarTodos");
    assert.equal(ll.length, 2, "una sola reanudación (sin doble envío): " + ll.length);
    assert.deepEqual(ll[1][1].map(p => [p.red, p.via, p.id]), [["tiktok", "aprobar", "p1-tiktok"]], "sale SOLO TikTok, con su mismo paso");
    assert.equal(ll[1][4], "PUBLIC_TO_EVERYONE", "con la privacidad respondida");
    assert.match(await texto(pg, '[data-pub-canal="tiktok"] .pub-canal-marca'), /Enviando/);
    await resultado(pg, "b1", "p1", [{ red: "tiktok", estado: "publicado" }]); await esperar(120);
    const banda = await texto(pg, ".pub-envio");
    assert.match(banda, /^Listo/); assert.match(banda, /Publicada en Instagram/); assert.match(banda, /Publicada en YouTube/); assert.match(banda, /Publicada en TikTok/);
    assert.equal((await llamadas(pg, "publicarTodos")).length, 2, "nada más salió solo");
    await pg.close();
  });

  await t("3 · conexión vencida (401) es «necesita reconectar» (no rojo): botón Reconectar; al volver ofrece «Seguir con el envío» y manda solo esa red, una vez", async () => {
    const pg = await abrir("preg");
    await pg.click('[data-pub-sel-canal="tiktok"]');   // TikTok fuera de este envío: solo Instagram y YouTube
    const [, pasos] = await publicar(pg); assert.deepEqual(pasos.map(p => p.red), ["instagram", "youtube"]);
    await resultado(pg, "b1", "p1", [{ red: "instagram", estado: "fallido", motivo: "No se publicó en Instagram: HTTP 401 Unauthorized: el token venció" }, { red: "youtube", estado: "publicado" }]); await esperar(120);
    assert.equal(await texto(pg, '[data-pub-canal="instagram"] .pub-canal-marca'), "Reconectar");
    const banda = await texto(pg, ".pub-envio"); assert.match(banda, /Falta tu respuesta en Instagram/); assert.doesNotMatch(banda, /No todo salió/);
    await abrirCanal(pg, "instagram");
    const p0 = await panel(pg, "instagram");
    assert.match(p0, /Instagram rechazó la cuenta: hay que reconectarla/); assert.doesNotMatch(p0, /No salió:/);
    assert.equal(await texto(pg, '[data-pub-panel="instagram"] .pub-pregunta .btn.pri'), "Reconectar Instagram");
    await pg.click('[data-pub-panel="instagram"] [data-pub-reconectar="instagram"]'); await esperar(100);
    assert.deepEqual((await llamadas(pg, "cuentas")).at(-1), ["cuentas", "b1", "instagram"], "lleva a Conexiones con la red");
    assert.equal(await pg.$eval("#publicaciones", e => e.hidden), true);
    await pg.evaluate(() => window.__ui.abrir()); await esperar(200); await abrirCanal(pg, "instagram");
    assert.equal(await texto(pg, '[data-pub-panel="instagram"] .pub-pregunta .btn.pri'), "Seguir con el envío a Instagram", "al volver ofrece continuar");
    await pg.evaluate(() => { const b = document.querySelector('[data-pub-continuar="instagram"]'); b.click(); b.click(); }); await esperar(120);
    const ll = await llamadas(pg, "publicarTodos");
    assert.equal(ll.length, 2, "una sola reanudación"); assert.deepEqual(ll[1][1].map(p => [p.red, p.id]), [["instagram", "p1-instagram"]]);
    await pg.close();
  });

  await t("4 · lote: la pregunta (privacidad de TikTok) se responde UNA vez y vale para todas; sin responder, las demás salen y la respuesta en una ficha sigue en todas, de a una", async () => {
    // a) respondida en el panel del lote: cada pieza lleva TikTok con esa privacidad
    const pg = await abrir("lote");
    await pg.click("[data-marcar-todas]"); await esperar(250);
    assert.match(await texto(pg, ".pb-lote-preg"), /¿Quién puede ver los videos en TikTok\? Una respuesta para las 2 piezas \(2 bots\)/);
    await pg.click('[data-lote-tt="SELF_ONLY"]'); await esperar(120);
    await pg.click("[data-lote-publicar]"); await esperar(120);
    const [, m] = (await llamadas(pg, "lote")).at(-1);
    assert.deepEqual(m.piezas.map(p => [p.pasos.map(x => x.red).sort().join("+"), p.privacidad]), [["instagram+tiktok", "SELF_ONLY"], ["instagram+tiktok", "SELF_ONLY"]], JSON.stringify(m.piezas));
    await pg.close();
    // b) sin responder: el lote manda Instagram de las dos; TikTok espera en cada ficha; responder en UNA sigue en las DOS (de a una: la segunda tras el resultado de la primera)
    const p2 = await abrir("lote");
    await p2.click("[data-marcar-todas]"); await esperar(250); await p2.click("[data-lote-publicar]"); await esperar(150);
    const [, m2] = (await llamadas(p2, "lote")).at(-1);
    assert.deepEqual(m2.piezas.map(p => p.pasos.map(x => x.red)), [["instagram"], ["instagram"]], "TikTok no frena el lote");
    await p2.evaluate(() => document.querySelector('[data-pub-select="rl1|l1"],[data-pub-select]').click()); await esperar(200);
    const abierta = await p2.$eval("#pubFicha h3", e => e.textContent);
    await abrirCanal(p2, "tiktok");
    assert.equal((await p2.$$('[data-pub-panel="tiktok"] [data-pub-responder-tt]')).length, 2, "la ficha pregunta: " + abierta);
    await p2.click('[data-pub-panel="tiktok"] [data-pub-responder-tt="PUBLIC_TO_EVERYONE"]'); await esperar(120);
    let ll = await llamadas(p2, "publicarTodos"); assert.equal(ll.length, 1, "de a una");
    const primera = ll[0][1][0]; assert.equal(primera.red, "tiktok"); assert.equal(ll[0][4], "PUBLIC_TO_EVERYONE");
    const [bot1, run1] = primera.id.startsWith("rl1") ? ["l1", "rl1"] : ["l2", "rl2"];
    await resultado(p2, bot1, run1, [{ red: "tiktok", estado: "publicado" }]); await esperar(150);
    ll = await llamadas(p2, "publicarTodos"); assert.equal(ll.length, 2, "la otra pieza del lote siguió sola");
    assert.equal(ll[1][1][0].red, "tiktok"); assert.notEqual(ll[1][1][0].id, primera.id); assert.equal(ll[1][4], "PUBLIC_TO_EVERYONE", "con la MISMA respuesta");
    await p2.close();
  });

  await t("5 · apagar y encender un destino desde la ficha de la pieza (el mismo `destinos` del bot)", async () => {
    const pg = await abrir("preg");
    await abrirCanal(pg, "youtube");
    await pg.click('[data-pub-panel="youtube"] [data-pub-destino="youtube"][data-encender="0"]'); await esperar(80);
    assert.deepEqual((await llamadas(pg, "destino")).at(-1), ["destino", "b1", "youtube", false]);
    await pg.close();
    const p2 = await abrir("apagada");
    assert.equal(await texto(p2, '[data-pub-canal="youtube"] .pub-canal-marca'), "Apagado");
    assert.equal(await p2.$('[data-pub-sel-canal="youtube"]'), null, "apagada: no aparece como casilla por publicar");
    assert.match(await p2.$eval(".pub-rchip-resto", e => e.title), /YouTube: apagado/);
    await abrirCanal(p2, "youtube");
    assert.equal(await p2.$('[data-pub-panel="youtube"] button[disabled]'), null, "sin botón apagado mudo");
    await p2.click('[data-pub-panel="youtube"] [data-pub-destino="youtube"][data-encender="1"]'); await esperar(80);
    assert.deepEqual((await llamadas(p2, "destino")).at(-1), ["destino", "b1", "youtube", true]);
    await p2.close();
  });

  await t("6 · «Publicar de nuevo» en una red publicada (avisa el duplicado) y «Reintentar» en la que falló de verdad: UNA acción principal por canal", async () => {
    const pg = await abrir("preg");
    await abrirCanal(pg, "linkedin");
    { const x = await panel(pg, "linkedin"); assert.match(x, /Publicar de nuevo en LinkedIn…s*Crea un duplicado: LinkedIn tendrá dos publicaciones de esta pieza/, x); }
    await pg.click('[data-pub-panel="linkedin"] [data-duplicar]'); await esperar(80);
    const [, id, red, priv, dup] = (await llamadas(pg, "publicarEn")).at(-1);
    assert.deepEqual([id, red, priv ?? null, dup], ["p1-linkedin", "linkedin", null, true]);
    assert.match(await texto(pg, '[data-pub-canal="linkedin"] .pub-canal-marca'), /Publicada|Enviando/);
    await resultado(pg, "b1", "p1", [{ red: "linkedin", estado: "publicado" }]); await esperar(100);   // el host confirmó (tras el cuadro del IDE que avisa el duplicado)
    // un rechazo real de la red: rojo y «Reintentar»
    await pg.click('[data-pub-sel-canal="tiktok"]'); await publicar(pg);
    await resultado(pg, "b1", "p1", [{ red: "instagram", estado: "fallido", motivo: "Instagram rechazó el video: formato no admitido" }, { red: "youtube", estado: "publicado" }]); await esperar(120);
    assert.match(await texto(pg, ".pub-envio"), /No todo salió/);
    await abrirCanal(pg, "instagram");
    assert.equal(await texto(pg, '[data-pub-panel="instagram"] .pub-canal-acciones .btn.pri'), "Reintentar en Instagram");
    assert.equal((await pg.$$('[data-pub-panel="instagram"] .pub-canal-acciones .btn.pri')).length, 1, "una sola acción principal");
    await pg.close();
  });

  await t("7 · de qué cuenta salió: canal (cabecera), lista (marca y cuenta por logo) e historial", async () => {
    const pg = await abrir("preg");
    await abrirCanal(pg, "linkedin");
    assert.equal(await texto(pg, '[data-pub-panel="linkedin"] .pub-canal-dest'), "Perfil de prueba · marca Marca de prueba");
    assert.match(await pg.$eval('[data-pub-canal="youtube"]', e => e.title), /YouTube · Canal de prueba · marca Marca de prueba/);
    assert.match(await texto(pg, "#pubLista .pub-row-top"), /Marca de prueba/);
    assert.match(await pg.$eval("#pubLista .pb-canales", e => e.getAttribute("aria-label")), /cuenta TuCanal · @tucanal/);
    assert.match(await pg.evaluate(() => [...document.querySelectorAll(".pub-detail section p")].map(p => p.textContent).join(" | ")), /Marca de prueba · Perfil de prueba/);
    await pg.close();
  });

  // ------------------------------------------------------------ 0.37.15 · cierres chicos
  await t("8 · red NUNCA conectada (Facebook) parte DESMARCADA: visible con «Conectar» y «Apagar…», no cuenta en «Publicar en N canales» hasta que se marca", async () => {
    const pg = await abrir("nunca");
    assert.equal(await texto(pg, "[data-pub-todos]"), "Publicar en 2 canales");
    const fb = await pg.$eval('[data-pub-sel-canal="facebook"]', e => ({ marcada: e.checked, apagada: e.disabled, txt: e.closest("li").textContent.replace(/\s+/g, " ") }));
    assert.equal(fb.marcada, false); assert.equal(fb.apagada, false); assert.match(fb.txt, /Facebook · falta conectar/);
    assert.equal(await texto(pg, ".pub-barra .pub-rchip-fix"), "Conectar Facebook");
    await abrirCanal(pg, "facebook"); assert.match(await panel(pg, "facebook"), /Parte sin marcar/); assert.match(await panel(pg, "facebook"), /Apagar Facebook para este bot/); assert.match(await panel(pg, "facebook"), /Conectar Facebook/);
    const [, pasos] = await publicar(pg); assert.deepEqual(pasos.map(p => p.red).sort(), ["linkedin", "youtube"], "sin Facebook: " + JSON.stringify(pasos));
    const p2 = await abrir("nunca"); await p2.click('[data-pub-sel-canal="facebook"]'); await esperar(60);
    assert.equal(await texto(p2, "[data-pub-todos]"), "Publicar en 3 canales"); assert.equal(await p2.$eval('[data-pub-sel-canal="facebook"]', e => e.checked), true);
    await p2.click("[data-pub-todos]"); await esperar(80); assert.match(await texto(p2, ".pub-envio"), /Facebook te pregunta antes/, "marcada, Facebook entra al envío y pregunta (conectar) sin frenar a las demás");
    await p2.click("[data-envio-ya]"); await esperar(120); assert.deepEqual((await llamadas(p2, "publicarTodos")).at(-1)[1].map(p => p.red).sort(), ["linkedin", "youtube"], "LinkedIn y YouTube salen ya; Facebook espera su respuesta");
    const p3 = await abrir("nunca"); await p3.click('[data-pub-sel-canal="facebook"]'); await esperar(80); await p3.click('[data-pub-sel-canal="facebook"]'); await esperar(80);
    assert.equal(await texto(p3, "[data-pub-todos]"), "Publicar en 2 canales", "marcar y desmarcar vuelve a dejarla fuera");
    await p3.click(".pub-barra .pub-rchip-fix"); await esperar(60); assert.deepEqual((await llamadas(p3, "cuentas")).map(x => x.slice(1)), [["b1", "facebook"]], "«Conectar Facebook» abre Conexiones para esa red (cierra Publicaciones)");
    for (const x of [p2, p3]) await x.close();
  });
  await t("9 · Instagram apagado (de fábrica): no aparece como pendiente, pregunta ni error; una pieza que solo esperaba en Instagram no se ve", async () => {
    const pg = await abrir("ig");
    assert.equal(await pg.$$eval(".pub-row", e => e.length), 1); assert.doesNotMatch(await pg.evaluate(() => document.body.textContent), /Pieza solo Instagram/);
    assert.equal(await pg.$('[data-pub-sel-canal="instagram"]'), null, "Instagram no es una casilla del envío");
    assert.equal(await texto(pg, '[data-pub-canal="instagram"] .pub-canal-marca'), "Apagado");
    assert.equal(await texto(pg, "[data-pub-todos]"), "Publicar en 2 canales");
    assert.doesNotMatch(await texto(pg, ".pub-row"), /Instagram/); assert.equal(await pg.$(".pub-row [title*='Instagram']"), null);
    await abrirCanal(pg, "instagram"); assert.match(await panel(pg, "instagram"), /Encender Instagram para este bot/);
  });
  await t("10 · recién publicado todo y aún no llega la lista nueva: el botón dice «Enviando…» y luego «Envío terminado», nunca «Elige al menos un canal»", async () => {
    const pg = await abrir("dos"); const boton = () => texto(pg, ".pub-barra .btn.pri");
    await publicar(pg); assert.equal(await boton(), "Enviando…");
    await resultado(pg, "b1", "n1", [{ red: "linkedin", estado: "publicado" }, { red: "youtube", estado: "publicado" }]); await esperar(120);
    assert.equal(await boton(), "Envío terminado"); assert.equal(await pg.$eval(".pub-barra .btn.pri", e => e.disabled), true);
    assert.doesNotMatch(await pg.evaluate(() => document.querySelector(".pub-barra").textContent), /Elige al menos un canal/);
  });
  for (const [ancho, nombre] of [[1200, "ancho"], [620, "angosto"]]) {
    const geom = pg => pg.evaluate(() => { const r = s => document.querySelector(s)?.getBoundingClientRect(), b = r(".pub-barra"), c = r(".pb-ficha-cuerpo"), p = r("[data-pub-panel='tiktok']:not([hidden])"), q = r("[data-pub-panel='tiktok'] .pub-pregunta"); return { barraTop: b.top, barraAlto: b.height, cuerpoTop: c.top, panelTop: p?.top, panelBottom: p?.bottom, pregTop: q?.top, pregBottom: q?.bottom }; });
    const entrar = async pg => { if (ancho <= 760) { await pg.click("[data-pub-select]"); await esperar(120); } };
    await t(`11 · (${nombre}) la pregunta de privacidad de TikTok queda ENTERA a la vista, sobre la barra de acciones`, async () => {
      const pg = await abrir("preg", ancho); await entrar(pg); await publicar(pg); await esperar(150);
      await pg.evaluate(() => document.querySelector("[data-pub-canal='tiktok']").click()); await esperar(200);   // abrir el canal TikTok lleva la pregunta a la vista
      const g = await geom(pg); assert.ok(g.pregBottom !== undefined, "la pregunta existe");
      assert.ok(g.pregBottom <= g.barraTop + 1, `la pregunta termina (${g.pregBottom}) sobre la barra (${g.barraTop})`); assert.ok(g.pregTop >= g.cuerpoTop - 1, "y no queda cortada por arriba");
    });
    await t(`12 · (${nombre}) la barra no tapa el canal abierto y es baja (≤ 125 px)`, async () => {
      const pg = await abrir("preg", ancho); await entrar(pg); await pg.evaluate(() => document.querySelector("[data-pub-canal='tiktok']").click()); await esperar(150);
      const g = await geom(pg); assert.ok(g.panelBottom <= g.barraTop + 1 || g.panelTop <= g.cuerpoTop + 12, `el canal abierto se ve sobre la barra (fin ${g.panelBottom}, barra ${g.barraTop})`);
      assert.ok(g.barraAlto <= 125, `la barra mide ${Math.round(g.barraAlto)} px`);
    });
  }
} finally { await banco.cerrar(); }
process.exitCode = banco.fallos ? 1 : 0; console.log(banco.fallos ? `${banco.fallos} fallan` : "todo ok");
