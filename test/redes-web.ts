/**
 * Pruebas del compositor web con los preajustes facebook / instagram / tiktok y la ESPERA A LA PERSONA (sesión o verificación).
 * Las llama test/harness.ts. NUNCA toca una red real: cada red es una página local de mentira en 127.0.0.1.
 * El CAPTCHA es un recuadro de mentira que desaparece solo (simula a la persona resolviéndolo). Se comprueba que Pradera
 * avisa una vez, espera sin tocarlo (ningún clic ni tecla llega al recuadro) y sigue sola; y que sin espera se detiene como antes.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as http from "node:http";
import { composeOnPage, REDES, type AvisoPersona } from "../src/runner/social";
import { minutosEspera } from "../src/runner/engine";
import { CARDS } from "../src/catalog";

type Ok = (name: string, cond: unknown, extra?: string) => void;
type Eq = (name: string, a: unknown, b: unknown) => void;
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const fallo = async (p: Promise<unknown>) => p.then(() => "", e => String((e as Error).message));

const EVT = `<script>const E=(k,v)=>fetch("/evt?k="+k+"&v="+encodeURIComponent(v||""));</script>`;
/** Recuadro de verificación de mentira: anota cualquier clic o tecla (Pradera no debe tocarlo) y se va solo a los `ms` (o nunca con 0). */
const captcha = (ms: number) => `<div id="captcha-verify-1" style="width:320px;height:200px;border:2px solid red">Arrastra la pieza</div>
<script>{const c=document.getElementById("captcha-verify-1");c.onclick=()=>E("captcha-tocado");c.onkeydown=()=>E("captcha-tecla");${ms ? `setTimeout(()=>{c.remove();E("captcha-resuelto")},${ms});` : ""}}</script>`;

const facebook = (extra = "") => `<!doctype html><title>fb</title>${EVT}<div role="button" aria-label="Create a post" id="b" tabindex="0">What's on your mind?</div>
<div role="dialog" id="d" style="display:none"><div contenteditable="true" role="textbox" id="t" style="min-height:40px;border:1px solid #888"></div>
<div role="button" aria-label="Photo/video" id="m" tabindex="0">Photo/video</div><input type="file" id="f" style="display:none"><div id="pb"></div><div role="button" aria-label="Post" id="p" tabindex="0">Post</div></div>${extra}
<script>b.onclick=()=>{d.style.display="block";E("abrio")};f.onchange=e=>{E("archivo",e.target.files[0].name)};t.oninput=()=>E("texto",t.innerText);p.onclick=()=>E("publicar","1");</script>`;

const instagram = (extra = "") => `<!doctype html><title>ig</title>${EVT}<a href="#" aria-label="New post" id="b">Create</a>
<div role="dialog" id="d" style="display:none"><div id="paso1"><button type="button" id="m">Select from computer</button><input type="file" id="f" style="display:none"></div>
<div id="paso2" style="display:none"><div role="button" aria-label="Next" id="n1" tabindex="0">Next</div></div>
<div id="paso3" style="display:none"><div role="button" aria-label="Next" id="n2" tabindex="0">Next</div></div>
<div id="paso4" style="display:none"><div contenteditable="true" role="textbox" aria-label="Write a caption..." id="t" style="min-height:40px;border:1px solid #888"></div><div role="button" aria-label="Share" id="p" tabindex="0">Share</div></div></div>${extra}
<script>const S=n=>{for(const i of [1,2,3,4])document.getElementById("paso"+i).style.display=i===n?"block":"none"};
b.onclick=e=>{e.preventDefault();d.style.display="block";E("abrio")};m.onclick=()=>f.click();
f.onchange=e=>{E("archivo",e.target.files[0].name);S(2)};n1.onclick=()=>{E("siguiente1");S(3)};n2.onclick=()=>{E("siguiente2");S(4)};
t.oninput=()=>E("texto",t.innerText);p.onclick=()=>E("publicar","1");</script>`;

/** TikTok Studio de mentira: el cuadro aparece tras subir, con el nombre del archivo ya puesto; «Post» queda deshabilitado 1.2 s mientras «procesa». */
const tiktok = (verificarAlSubir = 0) => `<!doctype html><title>tt</title>${EVT}<input type="file" accept="video/*" id="f">
<div id="ed" style="display:none"><div contenteditable="true" role="combobox" id="t" style="min-height:40px;border:1px solid #888"></div><button type="button" data-e2e="post_video_button" id="p" disabled>Post</button></div>
<script>f.onchange=e=>{const n=e.target.files[0].name;E("archivo",n);ed.style.display="block";t.innerText=n.replace(/\\.mp4$/,"");
${verificarAlSubir ? `document.body.insertAdjacentHTML("beforeend",${JSON.stringify(captcha(verificarAlSubir).replace(/<script>[\s\S]*<\/script>/, ""))});{const c=document.getElementById("captcha-verify-1");c.onclick=()=>E("captcha-tocado");setTimeout(()=>{c.remove();E("captcha-resuelto")},${verificarAlSubir})}` : ""}
setTimeout(()=>{p.disabled=false;E("habilitado")},1200)};t.oninput=()=>E("texto",t.innerText);p.onclick=()=>E("publicar","1");</script>`;

export async function redesWebTests(ok: Ok, eq: Eq, tmp: string): Promise<void> {
  console.log("Redes web: preajustes Facebook / Instagram / TikTok y espera a la persona (páginas locales, captcha de mentira)");
  const dir = path.join(tmp, "redes-web"); await fs.mkdir(dir, { recursive: true });
  const ev: string[] = [];
  let sesionHecha = false;
  const pages: Record<string, () => string> = {
    "/fb": () => facebook(),
    "/fb-captcha": () => facebook(captcha(2500)),
    "/fb-captcha-eterno": () => facebook(captcha(0)),
    "/ig": () => instagram(),
    "/tt": () => tiktok(),
    "/tt-captcha": () => tiktok(9000),       // más que la espera de la barra de progreso (4 s): la verificación sigue ahí cuando Pradera mira
    // sesión: la primera vez pide contraseña y «la persona» inicia sesión sola a los 2 s; después el servidor ya la recuerda
    "/fb-sesion": () => sesionHecha ? facebook() : `<!doctype html><title>login</title>${EVT}<input type="text" id="u"><input type="password" id="pw"><script>u.oninput=()=>E("usuario");pw.oninput=()=>E("clave");setTimeout(()=>fetch("/hecho").then(()=>{pw.remove();location.href="/inicio"}),2000)</script>`,
    "/inicio": () => `<!doctype html><title>home</title><p>Inicio</p>`,
  };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    if (u.pathname === "/evt") { ev.push(`${u.searchParams.get("k")}${u.searchParams.get("v") ? "=" + u.searchParams.get("v") : ""}`); res.writeHead(204); res.end(); return; }
    if (u.pathname === "/hecho") { sesionHecha = true; res.writeHead(204); res.end(); return; }
    const p = pages[u.pathname]; if (!p) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(p());
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const video = path.join(dir, "promo.mp4"); await fs.writeFile(video, Buffer.from("00000018667479706d703432", "hex"));
  const shots = path.join(dir, "capturas");
  const comun = { visible: false, shotsDir: shots, timeoutMs: 60000 } as const;
  let n = 0; const perfil = () => path.join(dir, `perfil-${++n}`);
  eq("minutosEspera: vacío=10, 0=no esperar, número=minutos con tope 60, basura=0", ["", "0", "30", "999", "abc", undefined].map(minutosEspera), [10, 0, 30, 60, 0, 10]);
  const card = CARDS.find(c => c.kind === "web" && (c as { op?: string }).op === "compose") as unknown as { fields: Array<{ key: string; options?: string[][] }> } | undefined;
  const opRed = card?.fields.find(f => f.key === "red")?.options?.map(o => o[0]) ?? [];
  ok("tarjeta: la red ofrece facebook, instagram y tiktok, y trae «Si pide iniciar sesión o un CAPTCHA» y «Avisarme también a»", ["linkedin", "facebook", "instagram", "tiktok"].every(r => opRed.includes(r)) && !!card?.fields.some(f => f.key === "esperarPersona") && !!card?.fields.some(f => f.key === "avisarA"), opRed.join(","));
  try {
    ok("preajustes: hay linkedin, facebook, instagram y tiktok, con alternativas por aria/texto", ["linkedin", "facebook", "instagram", "tiktok"].every(r => REDES[r] && REDES[r].texto.length >= 2 && REDES[r].publicar.length >= 2));

    // Facebook: abre el cuadro, adjunta, escribe y se detiene
    ev.length = 0;
    const fb = await composeOnPage({ ...comun, red: "facebook", url: base + "/fb", profile: perfil(), file: video, text: "Hola MiApp" }); await wait(400);
    ok("facebook: abre, adjunta, escribe y NO publica", fb.estado === "listo" && ev.includes("abrio") && ev.includes("archivo=promo.mp4") && ev.includes("texto=Hola MiApp") && !ev.some(e => e.startsWith("publicar")), ev.join("|"));

    // Instagram: crear → elegir archivo → dos «Siguiente» → pie de foto → Compartir (con aprobación)
    ev.length = 0;
    const ig = await composeOnPage({ ...comun, red: "instagram", url: base + "/ig", profile: perfil(), file: video, text: "Pie #miapp", publish: true }); await wait(400);
    const i1 = ev.indexOf("archivo=promo.mp4"), i2 = ev.indexOf("siguiente1"), i3 = ev.indexOf("siguiente2"), i4 = ev.findIndex(e => e.startsWith("texto=")), i5 = ev.indexOf("publicar=1");
    ok("instagram: archivo → Siguiente ×2 → pie de foto → Compartir, en ese orden", ig.estado === "publicado" && i1 >= 0 && i2 > i1 && i3 > i2 && i4 > i3 && i5 > i4, ev.join("|"));
    ok("instagram sin archivo: lo dice antes de abrir el navegador", /Instagram necesita un video o una imagen/.test(await fallo(composeOnPage({ ...comun, red: "instagram", url: base + "/ig", profile: perfil(), text: "x" }))));

    // TikTok: sin botón de abrir, vacía el nombre del archivo que la página puso y espera que «Post» se habilite
    ev.length = 0;
    const tt = await composeOnPage({ ...comun, red: "tiktok", url: base + "/tt", profile: perfil(), file: video, text: "Video del día", publish: true }); await wait(400);
    const ultimoTexto = [...ev].reverse().find(e => e.startsWith("texto="));
    ok("tiktok: reemplaza el texto puesto por la página (queda solo el nuestro)", ultimoTexto === "texto=Video del día", ev.join("|"));
    ok("tiktok: espera que «Post» se habilite antes de pulsarlo", tt.estado === "publicado" && ev.indexOf("publicar=1") > ev.indexOf("habilitado") && ev.indexOf("habilitado") >= 0, ev.join("|"));

    // VERIFICACIÓN con espera: avisa UNA vez, no toca el recuadro, sigue sola cuando desaparece
    ev.length = 0; const avisos: AvisoPersona[] = [];
    const fc = await composeOnPage({ ...comun, red: "facebook", url: base + "/fb-captcha", profile: perfil(), file: video, text: "tras captcha", esperarPersonaMs: 60_000, esperarOculto: true, alPedirPersona: a => { avisos.push(a); } }); await wait(400);
    eq("captcha con espera: un solo aviso, motivo verificación, de Facebook", avisos.map(a => [a.motivo, a.red, a.minutos]), [["verificacion", "Facebook", 1]]);
    ok("captcha con espera: siguió sola después de que la persona lo resolvió (escribió el texto DESPUÉS)", fc.estado === "listo" && fc.esperas === 1 && ev.indexOf("captcha-resuelto") >= 0 && ev.findIndex(e => e.startsWith("texto=")) > ev.indexOf("captcha-resuelto"), ev.join("|"));
    ok("captcha con espera: Pradera nunca hizo clic ni tecleó en el recuadro", !ev.includes("captcha-tocado") && !ev.includes("captcha-tecla"), ev.join("|"));

    // TikTok pide la verificación justo al subir: la espera también ahí
    ev.length = 0; avisos.length = 0;
    const tc = await composeOnPage({ ...comun, red: "tiktok", url: base + "/tt-captcha", profile: perfil(), file: video, text: "ok", esperarPersonaMs: 60_000, esperarOculto: true, alPedirPersona: a => { avisos.push(a); } }); await wait(400);
    ok("tiktok: verificación al subir → aviso, espera y sigue (texto después de resuelta), sin tocarla", tc.estado === "listo" && avisos.length === 1 && ev.findIndex(e => e.startsWith("texto=")) > ev.indexOf("captcha-resuelto") && ev.indexOf("captcha-resuelto") >= 0 && !ev.includes("captcha-tocado"), ev.join("|"));

    // aviso que falla: la espera sigue igual
    ev.length = 0;
    const fa = await composeOnPage({ ...comun, red: "facebook", url: base + "/fb-captcha", profile: perfil(), text: "igual", esperarPersonaMs: 60_000, esperarOculto: true, alPedirPersona: () => { throw new Error("sin WhatsApp"); } }); await wait(300);
    ok("si el aviso falla, igual espera y sigue", fa.estado === "listo" && ev.some(e => e === "texto=igual"), ev.join("|"));

    // verificación que nunca se resuelve: tope y mensaje claro, nada escrito
    ev.length = 0;
    const fe = await fallo(composeOnPage({ ...comun, red: "facebook", url: base + "/fb-captcha-eterno", profile: perfil(), text: "no", esperarPersonaMs: 4000, esperarOculto: true }));
    ok("verificación eterna: tope de espera, dice que Pradera no la salta, y no escribió nada", /sigue pidiendo resolver una verificación/.test(fe) && /no la salta/.test(fe) && !ev.some(e => e.startsWith("texto=")), fe + "|" + ev.join("|"));

    // sin espera (por defecto): se detiene como antes
    const fs0 = await fallo(composeOnPage({ ...comun, red: "facebook", url: base + "/fb-captcha-eterno", profile: perfil(), text: "no" }));
    ok("sin espera: se detiene de inmediato con el mensaje de siempre", /pide comprobar que eres una persona/.test(fs0) && /no la salta/.test(fs0), fs0);
    // ventana oculta sin esperarOculto: no espera (la persona no podría verla)
    const fs1 = await fallo(composeOnPage({ ...comun, red: "facebook", url: base + "/fb-captcha-eterno", profile: perfil(), text: "no", esperarPersonaMs: 60_000 }));
    ok("ventana oculta: no espera aunque se pida (nadie podría resolverla)", /pide comprobar que eres una persona/.test(fs1), fs1);

    // SESIÓN con espera: la persona inicia sesión, Pradera vuelve a la página de crear y sigue; nunca escribió usuario ni clave
    ev.length = 0; avisos.length = 0; sesionHecha = false;
    const se = await composeOnPage({ ...comun, red: "facebook", url: base + "/fb-sesion", profile: perfil(), text: "tras login", esperarPersonaMs: 60_000, esperarOculto: true, alPedirPersona: a => { avisos.push(a); } }); await wait(400);
    ok("sesión con espera: aviso «sesion», vuelve a la página de crear y escribe", se.estado === "listo" && avisos.map(a => a.motivo).join() === "sesion" && ev.includes("texto=tras login"), ev.join("|"));
    ok("sesión con espera: Pradera nunca escribió usuario ni contraseña", !ev.includes("usuario") && !ev.includes("clave"), ev.join("|"));
  } finally { srv.closeAllConnections?.(); await new Promise<void>(r => srv.close(() => r())); }
}
