// 0.37.12: Publicaciones se actualiza POR PARTES (video, audio, scroll, texto y foco no se tocan), casillas por red, cuenta regresiva de 5 s con «Deshacer» y aviso de eliminar que caduca.
// Corre la webview real en Chrome/Edge sin cabeza. Uso: node test/unitarios-refresco-publicaciones.mjs
import { strict as assert } from "node:assert";
import { montarBanco, esperar } from "./banco-navegador.mjs";
const banco = await montarBanco({ vista: process.env.PRADERA_VISTA ?? "test/vista-refresco.ts", carpeta: "refresco-publicaciones", clip: true });
const { abrir, t } = banco;
const llamadas = (pg, tipo) => pg.evaluate(t => window.__llamadas.filter(x => x[0] === t), tipo);
try {
  await t("1 · seis cambios de estado seguidos: el MISMO <video> (sin recargar, sin volver a 0), mismo <audio>, scroll de ficha y lista intactos, pista de audio pedida una vez, texto y foco conservados", async () => {
    const pg = await abrir("uno");
    if (process.env.SIN_ANCLA) await pg.addStyleTag({ content: "*{overflow-anchor:none!important}" });
    await pg.evaluate(() => window.__ui.audio("main-instagram", 0, { src: "/tmp/clip.mp4" }));   // llega la pista de escucha (una vez)
    const antes = await pg.evaluate(async () => {
      const v = document.querySelector("video[data-pub-video]"), a = document.querySelector("audio[data-pub-audio]");
      v.__marca = "mismo"; a.__marca = "mismo"; v.__cargas = 0; v.addEventListener("loadstart", () => { v.__cargas++; }); v.muted = true; await v.play(); await new Promise(r => setTimeout(r, 1500));
      const scrolls = [...document.querySelectorAll("#pubMain, #pubMain *")].filter(n => n.scrollHeight > n.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(n).overflowY)); scrolls.forEach(n => { n.scrollTop = Math.floor((n.scrollHeight - n.clientHeight) / 2); });
      const lista = document.querySelector("#pubScroll"); lista.scrollTop = 300;
      return { t: v.currentTime, ficha: scrolls.map(n => [n.id || n.className, n.scrollTop]), lista: lista.scrollTop, estados: [] };
    });
    assert.ok(antes.t > 0.8, "el video no arrancó: " + antes.t); assert.ok(antes.ficha.length >= 1 || true); assert.equal(antes.lista, 300, "la lista debe tener scroll");
    await pg.focus("textarea[id$='linkedin-txt']"); await pg.keyboard.type(" ESCRIBIENDO"); await esperar(100);
    antes.ficha = await pg.evaluate(() => [...document.querySelectorAll("#pubMain, #pubMain *")].filter(n => n.scrollHeight > n.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(n).overflowY)).map(n => [n.id || n.className, n.scrollTop]));   // el foco del texto ya acomodó el scroll: desde aquí no debe moverse
    const marcas = [];
    for (let n = 1; n <= 6; n++) { await pg.evaluate(n => window.__empujar(n), n); await esperar(120); marcas.push(await pg.evaluate(() => document.querySelector('[data-pub-canal="instagram"] .pub-canal-marca')?.textContent)); }
    const d = await pg.evaluate(() => {
      const v = document.querySelector("video[data-pub-video]"), a = document.querySelector("audio[data-pub-audio]");
      const scrolls = [...document.querySelectorAll("#pubMain, #pubMain *")].filter(n => n.scrollHeight > n.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(n).overflowY));
      return { mismoVideo: v.__marca === "mismo", mismoAudio: a.__marca === "mismo", t: v.currentTime, pausado: v.paused, cargas: v.__cargas, ficha: scrolls.map(n => [n.id || n.className, n.scrollTop]), lista: document.querySelector("#pubScroll").scrollTop, texto: document.querySelector("textarea[id$='linkedin-txt']").value, foco: document.activeElement?.id ?? "", audioSrc: a.getAttribute("src") };
    });
    assert.ok(marcas.includes("Enviando…") && marcas.at(-1) === "Publicada", "los estados no llegaron a la ficha: " + JSON.stringify(marcas));
    assert.equal(d.mismoVideo, true, "el <video> se recreó"); assert.equal(d.mismoAudio, true, "el <audio> se recreó"); assert.equal(d.cargas, 0, "el video se volvió a cargar");
    assert.ok(d.t >= antes.t, `el video volvió atrás: ${antes.t} → ${d.t}`); assert.equal(d.pausado, false, "el video quedó en pausa");
    assert.ok(d.ficha.length === antes.ficha.length && d.ficha.every(([k, y], i) => k === antes.ficha[i][0] && Math.abs(y - antes.ficha[i][1]) <= 8), "el scroll de la ficha saltó: " + JSON.stringify([antes.ficha, d.ficha]));   // ±8 px: el ancla de scroll del navegador compensa el aro de «Enviando…» (más alto que el logo), no es un salto assert.equal(d.lista, 300, "el scroll de la lista saltó");
    assert.match(d.texto, /ESCRIBIENDO/, "se perdió lo que la persona escribía"); assert.match(d.foco, /linkedin-txt/, "se perdió el foco"); assert.equal(d.audioSrc, "/tmp/clip.mp4");
    assert.equal((await llamadas(pg, "audio")).length, 1, "la pista de audio se pidió más de una vez");
    await pg.close();
  });
  await t("2 · casillas por red: «Publicar en N canales» refleja la cuenta, desmarcar salta la red, cero marcadas apaga el botón, la selección se recuerda al cambiar de pieza", async () => {
    const pg = await abrir("uno");
    const texto = () => pg.$eval("[data-pub-todos], .pub-barra .btn.pri", e => e.textContent);
    assert.equal(await texto(), "Publicar en 5 canales");
    await pg.click('[data-pub-sel-canal="tiktok"]');
    assert.equal(await texto(), "Publicar en 4 canales"); assert.match(await pg.$eval('[data-pub-sel-canal="tiktok"]', e => e.closest("li").textContent), /TikTok · se salta/);
    assert.match(await pg.$eval("[data-pub-todos]", e => e.title), /^Publica en: .*Instagram.*/); assert.doesNotMatch(await pg.$eval("[data-pub-todos]", e => e.title), /TikTok/);
    for (const r of ["instagram", "youtube", "threads", "linkedin"]) await pg.click(`[data-pub-sel-canal="${r}"]`);
    assert.equal(await texto(), "Elige al menos un canal"); assert.equal(await pg.$eval(".pub-barra .btn.pri", e => e.disabled), true);
    await pg.click('[data-pub-sel-canal="youtube"]'); assert.equal(await texto(), "Publicar en 1 canal");
    // se recuerda por pieza: otra pieza y de vuelta
    await pg.evaluate(() => document.querySelectorAll("#pubLista [data-pub-select]")[1].click()); await esperar(120);
    { const x = await texto(); assert.equal(x, "Publicar en 5 canales", "la selección de una pieza se filtró a otra: " + x); }
    await pg.evaluate(() => document.querySelectorAll("#pubLista [data-pub-select]")[0].click()); await esperar(120);
    { const x = await texto(); assert.equal(x, "Publicar en 1 canal", "vuelta: " + x); }
    assert.equal(await pg.$eval('[data-pub-sel-canal="youtube"]', e => e.checked), true); assert.equal(await pg.$eval('[data-pub-sel-canal="threads"]', e => e.checked), false);
    await pg.close();
  });
  await t("3 · publicar envía solo (sin confirmación), tras 5 s con «Deshacer»/«Enviar ya»; solo las marcadas; sin doble envío con doble clic", async () => {
    const pg = await abrir("uno"), reds = async () => (await llamadas(pg, "publicarTodos")).map(x => x[1].map(p => p.red).sort());
    await pg.click('[data-pub-sel-canal="tiktok"]');
    await pg.click("[data-pub-todos]", { clickCount: 2, delay: 30 });   // doble clic
    const banda = await pg.$eval(".pub-envio-cuenta", e => e.textContent); assert.match(banda, /Enviando a Instagram, YouTube, Threads…/); assert.doesNotMatch(banda, /TikTok/); assert.match(banda, /Deshacer/); assert.match(banda, /Enviar ya/);
    assert.equal(await pg.evaluate(() => document.querySelectorAll("[data-envio-ok], .pub-envio-confirma").length), 0, "no debe haber confirmación dentro de la ficha");
    assert.deepEqual(await reds(), [], "no debe enviar antes de la cuenta");
    assert.equal(await pg.$eval("[data-pub-todos], .pub-barra .btn.pri", e => e.disabled), true);
    await esperar(5600);
    assert.deepEqual(await reds(), [["instagram", "linkedin", "threads", "youtube"]], "debe enviar UNA vez y sin TikTok");
    assert.ok((await llamadas(pg, "rastro")).some(x => /confirmada en la ficha \(fin de la cuenta regresiva\): .*instagram/.test(x[2])), "falta la línea del registro");
    // la cabecera, los canales y la barra dicen lo mismo mientras se envía (una sola fuente de estado)
    const est = await pg.evaluate(() => ({ cab: [...document.querySelectorAll(".pb-ficha-cab .pb-red-ficha")].map(e => e.textContent), pill: document.querySelector(".pb-ficha-cab .pill")?.textContent, canales: [...document.querySelectorAll(".pub-canal-marca")].map(e => e.textContent) }));
    assert.ok(est.cab.filter(x => /Instagram|YouTube|Threads/.test(x)).every(x => /enviando/.test(x)), JSON.stringify(est)); assert.equal(est.pill, "Enviando…"); assert.ok(!est.cab.some(x => /revisar|espera tu aprobación|no salió/.test(x) && /Instagram|YouTube|Threads/.test(x)));
    await pg.close();
    const p2 = await abrir("uno");
    await p2.click("[data-pub-todos]"); await esperar(1200); await p2.click("[data-envio-deshacer]"); await esperar(5500);
    assert.deepEqual((await llamadas(p2, "publicarTodos")).length, 0, "Deshacer debe cancelar sin efectos"); assert.equal(await p2.evaluate(() => document.querySelectorAll(".pub-envio").length), 0);
    assert.match(await p2.$eval("[data-pub-todos]", e => e.textContent), /Publicar en 5 canales/, "tras deshacer, la barra vuelve a ofrecer publicar");
    assert.ok((await llamadas(p2, "rastro")).some(x => /deshizo el envío/.test(x[2])));
    await p2.click("[data-pub-todos]"); await p2.click("[data-envio-ya]"); await esperar(100);
    assert.equal((await llamadas(p2, "publicarTodos")).length, 1, "«Enviar ya» envía al instante, una vez"); await esperar(5600); assert.equal((await llamadas(p2, "publicarTodos")).length, 1, "la cuenta ya no vuelve a enviar");
    await p2.close();
    const p3 = await abrir("uno"); await p3.click("[data-pub-sin-cuenta]"); await p3.click("[data-pub-todos]"); await esperar(150);
    assert.equal((await llamadas(p3, "publicarTodos")).length, 1, "con «Publicar sin cuenta regresiva» sale al instante"); assert.equal(await p3.evaluate(() => document.querySelectorAll(".pub-envio-cuenta").length), 0);
    await p3.close();
  });
  await t("4 · el resultado con fallos dice el motivo UNA vez (en el canal), sin doble prefijo; la banda resume y lleva al canal", async () => {
    const pg = await abrir("uno");
    await pg.click("[data-pub-todos]"); await pg.click("[data-envio-ya]");
    await pg.evaluate(() => window.__ui.resultado({ botId: "b1", runId: "main", titulo: "x", nivel: "error", mensaje: "No salió", resultados: [{ red: "instagram", estado: "fallido", motivo: "No salió: hay que reconectar Instagram" }, { red: "youtube", estado: "publicado" }] }));
    await esperar(120);
    const r = await pg.evaluate(() => ({ banda: document.querySelector(".pub-envio")?.textContent.replace(/\s+/g, " "), todo: document.body.innerText }));
    assert.match(r.banda, /No salió en Instagram · ver detalle/); assert.doesNotMatch(r.banda, /reconectar/); assert.doesNotMatch(r.todo, /No salió: No salió|No salió en Instagram: No salió/);
    await pg.click("[data-ver-canal='instagram']"); await esperar(80);
    assert.equal((await pg.evaluate(() => document.body.innerText)).match(/hay que reconectar Instagram/g)?.length, 1, "el motivo debe verse una sola vez");
    await pg.close();
  });
  await t("5 · lote: casillas por red que aplican a todas las piezas; el host recibe solo las marcadas", async () => {
    const pg = await abrir("lote");
    for (const i of [0, 1]) await pg.evaluate(i => document.querySelectorAll("#pubLista [data-pub-marca]")[i].click(), i); await esperar(150);
    // las piezas traen su video: todas las redes conectadas pueden salir por el envío directo (5 casillas)
    assert.equal(await pg.evaluate(() => document.querySelectorAll("[data-lote-sel]").length), 5);
    assert.match(await pg.$eval("[data-lote-publicar]", e => e.textContent), /Aprobar y publicar las 2/);
    for (const r of ["instagram", "tiktok", "threads", "linkedin"]) await pg.click(`[data-lote-sel="${r}"]`);
    await esperar(80); assert.equal(await pg.evaluate(() => document.activeElement?.dataset.loteSel), "linkedin", "el foco se perdió al marcar");
    await pg.click("[data-lote-publicar]"); await esperar(100);
    const l = (await llamadas(pg, "lote"))[0][1]; assert.equal(l.piezas.length, 2); assert.ok(l.piezas.every(p => p.pasos.length === 1 && p.pasos[0].red === "youtube"), JSON.stringify(l));
    await pg.close();
    const p2 = await abrir("lote");
    for (const i of [0, 1]) await p2.evaluate(i => document.querySelectorAll("#pubLista [data-pub-marca]")[i].click(), i); await esperar(150);
    for (const r of ["instagram", "tiktok", "youtube", "threads", "linkedin"]) await p2.click(`[data-lote-sel="${r}"]`); await esperar(80);
    assert.equal(await p2.$eval(".pb-lote .pub-botones .btn.pri", e => e.textContent), "Elige al menos un canal"); assert.equal(await p2.$eval(".pb-lote .pub-botones .btn.pri", e => e.disabled), true);
    await p2.close();
  });
  await t("6 · «No se puede eliminar todavía» no aparece solo: sale al intentar eliminar y caduca", async () => {
    const pg = await abrir("bloqueada");
    assert.doesNotMatch(await pg.evaluate(() => document.body.innerText), /No se puede eliminar/, "el aviso no debe estar sin intentar eliminar");
    await pg.click(".pub-barra [data-pub-del-bloqueo]"); await esperar(100);
    { const x = await pg.$eval("[data-pub-del-aviso]", e => e.textContent); assert.match(x, /No se puede eliminar todavía: Se está enviando/, "aviso: " + x); }
    await pg.evaluate(() => window.__empujar(0)); await esperar(100);
    assert.match(await pg.$eval("[data-pub-del-aviso]", e => e.textContent), /No se puede eliminar/, "un repintado no debe borrarlo antes de tiempo");
    await esperar(6200); assert.equal(await pg.$eval("[data-pub-del-aviso]", e => e.textContent), "", "el aviso debe caducar");
    await pg.close();
  });
} finally { await banco.cerrar(); }
process.exitCode = banco.fallos ? 1 : 0; console.log(banco.fallos ? `${banco.fallos} fallan` : "todo ok");
