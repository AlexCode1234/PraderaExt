import test from "node:test";
import assert from "node:assert/strict";
import { estadoDeRed, NOMBRES_REDES_VIDEO, type PublicacionVista } from "../src/publicaciones";
import { canalListo, canalesListos, nombreDeCanal, aConexionRed } from "../src/canalListo";
import { agruparPublicaciones, enlacePublicacion, filtrarFichas, estadoFicha, canalesPublicados, fallasDelJuez } from "../webview/fichaPublicacion";
import { fichaHtml, canalesDeFicha, planPublicarTodos, opcionesDePublicar, pasosElegidos, filaHtml, TANDA_LISTA } from "../webview/publicaciones";

const hash = "c".repeat(64);
function registro(id:string, campos:Partial<PublicacionVista> = {}): PublicacionVista {
  return { id, bot: "Canelo", botId:"can", runId:"episodio", stepId:id, tarjeta:id, red:id,
    texto:"Texto de " + id, titulo:"Qué pasa si el líder no responde", at:new Date(Date.now()-5000).toISOString(),
    destino:"Cuenta " + id, estado:"publicada",
    medios:[{tipo:"video",campo:"video",archivo:id+".mp4",nombre:"v6.mp4",src:id+".mp4",hash}], ...campos };
}
/** El panel de un canal (sección `data-pub-panel`), para mirar solo lo de ese canal. */
const panel = (html:string, red:string) => html.match(new RegExp(`<section class="pub-canal-panel[^"]*"[^>]*data-pub-panel="${red}"[^]*?</section>`))?.[0] ?? "";
const logos = (html:string) => [...html.matchAll(/data-pub-canal="(\w+)"[^>]*aria-label="([^"]+)"/g)].map(m => [m[1], m[2]]);

test("una ficha conserva los cinco comprobantes, las observaciones y el audio del archivo aprobado", () => {
  const revisar = (id:string) => registro(id,{red:"Producción", stepId:"producir", estado:"corregida",
    motivo:"Escena observada · Edición aprobada SHA-256 "+hash,
    medios:[{campo:"video",tipo:"video",hash:"a".repeat(64),archivo:"viejo.mp4",src:"viejo.mp4"}]});
  const redes = ["LinkedIn","Instagram","TikTok","Threads","YouTube"];
  const envios = redes.map(red=>registro(red,{titulo:red==="YouTube"?"Otro título":undefined,
    resultado:JSON.stringify({url:"https://example.test/"+red})}));
  const fichas=agruparPublicaciones([revisar("r1"),...envios,revisar("r2")]);
  assert.equal(fichas.length,1);
  const [f]=fichas, html=fichaHtml(f);
  assert.equal(f.resumen,"5 de 5 destinos publicados");
  assert.deepEqual(f.entregas.map(p=>p.red),redes);
  assert.equal(f.revisiones.length,2);
  assert.equal(f.previa?.id,"LinkedIn");
  assert.equal(f.pendiente,false);
  for(const red of redes) assert.ok(html.includes('href="https://example.test/'+red+'"'));
  assert.equal((html.match(/<video /g)??[]).length,1);
  assert.doesNotMatch(html,/src="viejo.mp4"|data-pub-approve/);
  const [huerfana]=agruparPublicaciones([revisar("sin-destinos")]);
  assert.equal(huerfana.previa,undefined);
  assert.doesNotMatch(fichaHtml(huerfana),/<video /);
});

test("límites de pieza, bloqueo legado y acciones por registro", () => {
  const base = registro("yt",{red:"YouTube",estado:"pendiente",retomable:true});
  const bloqueada = registro("ig",{red:"Instagram",estado:"sin-conexion",medios:[]});
  const publicada = registro("li",{red:"LinkedIn",resultado:'{"url":"https://example.test/post"}'});
  const otra = registro("otra",{titulo:"Distinta",medios:[{tipo:"video",campo:"video",archivo:"otro",hash:"2"}]});
  const otroBot = {...publicada,id:"bot2",botId:"otro"}, otraCorrida={...publicada,id:"run2",runId:"otro"};
  const fichas=agruparPublicaciones([base,bloqueada,publicada,otra,otroBot,otraCorrida]);
  assert.equal(fichas.length,4);
  const f = fichas.find(x=>x.registros.includes(base))!;
  assert.equal(f.pendiente,true);
  assert.equal(f.entregas.length,3);
  const html = fichaHtml(f);
  assert.ok(html.includes('data-pub-approve="yt"'));
  assert.ok(html.includes('href="https://www.instagram.com/"'));   // falla preexistente (base c42f851): la ficha nunca enlazó la portada de Instagram
  assert.doesNotMatch(html,/data-pub-approve="(?:ig|li)"/);
  const noAprobada = registro("manual",{red:"LinkedIn",estado:"pendiente",retomable:false,
    destinos:[{id:"linkedin",destino:"Cuenta revisada",texto:"Texto aprobado",manual:true}]});
  assert.match(fichaHtml(agruparPublicaciones([noAprobada])[0]),/data-pub-approve="manual" data-red="linkedin" disabled/);
  const preparada = registro("m",{red:"LinkedIn",estado:"preparada"});
  const manual = fichaHtml(agruparPublicaciones([preparada])[0]);
  assert.match(manual,/Abrir LinkedIn para publicar manualmente/);
  assert.match(manual,/data-pub-copy="m"/);
  assert.doesNotMatch(manual,/data-pub-approve/);
});

test("el enlace del artículo y el compositor no reemplazan el comprobante de la red", () => {
  const base=registro("Post",{enlace:"https://example.test/articulo"});
  assert.equal(enlacePublicacion(base),undefined);
  assert.equal(enlacePublicacion({...base,resultado:'{"archivo":"x.mp4","url":"https://studio.youtube.com/"}'}),undefined);
  assert.equal(enlacePublicacion({...base,resultado:'{"urlVideo":"https://youtu.be/ejemplo","url":"https://studio.youtube.com/"}'}),"https://youtu.be/ejemplo");
  assert.equal(enlacePublicacion({...base,resultado:'{"url":"javascript:void(0)"}'}),undefined);
  assert.equal(enlacePublicacion({...base,resultado:'{"enlace":"https://example.test/post"}'}),"https://example.test/post");
});

test("cada ficha muestra un logo por canal con su estado y deja publicar a mano solo donde corresponde", () => {
  const li = registro("li",{red:"LinkedIn",resultado:'{"url":"https://example.test/li"}'});
  const ig = registro("ig",{red:"Instagram",estado:"pendiente",retomable:true});
  const tt = registro("tt",{red:"TikTok",estado:"sin-conexion",medios:[]});
  const html = fichaHtml(agruparPublicaciones([li,ig,tt])[0],{apagadas:{youtube:false}});
  assert.match(html,/Canales de difusión/);
  // orden pedido por el autor: LinkedIn, Instagram, TikTok, YouTube, Threads, Facebook; cada logo con nombre accesible y su estado
  assert.deepEqual(logos(html).map(x=>x[0]),["linkedin","instagram","tiktok","youtube","threads","facebook"]);
  assert.deepEqual(logos(html)[0],["linkedin","LinkedIn: Publicada"]);
  assert.equal((html.match(/<svg class="pub-logo pub-logo-/g)??[]).length,6);
  assert.doesNotMatch(html,/data-pub-en="[^"]*" data-red="linkedin"(?! data-duplicar)/);          // ya publicada: se ve el enlace, no el botón de publicar…
  assert.match(panel(html,"linkedin"),/data-pub-en="[^"]*" data-red="linkedin" data-duplicar[^>]*>Publicar de nuevo en LinkedIn…[^]*?Crea un duplicado/);   // …0.37.13: solo «Publicar de nuevo», avisando el duplicado
  assert.match(panel(html,"linkedin"),/href="https:\/\/example.test\/li"[^]*?Ver publicación/);
  assert.match(panel(html,"instagram"),/data-pub-approve="ig"[^>]*>Aprobar y publicar en Instagram/);   // en revisión: se aprueba ahí mismo
  assert.doesNotMatch(panel(html,"instagram"),/data-pub-en=/);
  assert.match(panel(html,"tiktok"),/data-pub-en="ig" data-red="tiktok"/);         // sin dato de conexión: el bloqueo legado deja reintentar…
  assert.match(panel(html,"tiktok"),/data-pub-conexiones="tiktok">Conectar TikTok/);  // …y llevar a conectarla (0.37.13: es una pregunta, no un fallo)
  assert.match(panel(html,"youtube"),/data-pub-destino="youtube" data-encender="1"[^>]*>Encender YouTube para este bot/);      // 0.37.13: apagada → se enciende ahí mismo (nunca un botón apagado sin salida)
  assert.doesNotMatch(panel(html,"youtube"),/<button[^>]*disabled/);
  assert.match(html,/YouTube está apagada para este bot/);
  assert.match(panel(html,"threads"),/data-pub-en="ig" data-red="threads"/);
  assert.match(panel(html,"facebook"),/class="btn pri" data-pub-en="ig" data-red="facebook" aria-label="Publicar en Facebook">Publicar en Facebook</);
  // un solo panel: todos parten cerrados y el script abre uno a la vez
  assert.equal((html.match(/data-pub-panel="\w+"[^>]*hidden/g)??[]).length,6);
});

test("los logos usan la marca de lo eliminado y no ofrecen publicar mientras la edición espera ajustes", () => {
  const li = registro("li",{red:"LinkedIn"});
  const sinMarca = fichaHtml(agruparPublicaciones([registro("a",{red:"Instagram",estado:"rechazada"})])[0]);
  assert.match(sinMarca,/data-pub-en="a" data-red="facebook"/);
  const conMarca = fichaHtml(agruparPublicaciones([registro("a",{red:"Instagram",estado:"rechazada"})])[0],{marcas:[{botId:"can",red:"Facebook",hashes:[hash]}]});
  assert.match(conMarca,/Publicada \(registro eliminado\)/);
  assert.doesNotMatch(conMarca,/data-pub-en="a" data-red="facebook"(?! data-duplicar)/);   // 0.37.13: solo «Publicar de nuevo» (avisa el duplicado)
  assert.match(conMarca,/data-pub-en="a" data-red="threads"/);
  const otroBot = fichaHtml(agruparPublicaciones([li])[0],{marcas:[{botId:"otro",red:"facebook",hashes:[hash]}]});
  assert.match(otroBot,/data-pub-en="li" data-red="facebook"/);
  const ajustes = registro("aj",{red:"Producción",estado:"ajustes",motivo:"Falta una escena"});
  const html = fichaHtml(agruparPublicaciones([ajustes])[0]);
  assert.doesNotMatch(html,/data-pub-todos/);                  // el lote nunca publica una pieza observada: se decide pieza por pieza
  assert.match(html,/data-pub-en="aj" data-red="tiktok"/);     // 0.37.7: «Publicar en <red>» SÍ está disponible (tal como está), nunca apagado con «El juez dejó observaciones»
  assert.doesNotMatch(panel(html,"tiktok"),/<button[^>]*disabled/);
  assert.doesNotMatch(html,/hasta que el juez la apruebe/); assert.match(html,/El juez dejó observaciones: tú decides/); assert.match(html,/data-pub-ciclo="aceptar"[^>]*>Aceptar y publicar igual/);
});

test("eliminar: botón por registro y por pieza; sin él donde el envío es incierto", () => {
  const li = registro("li",{red:"LinkedIn"}), ig = registro("ig",{red:"Instagram",estado:"rechazada"});
  const html = fichaHtml(agruparPublicaciones([li,ig])[0]);
  assert.match(html,/data-pub-del="li"/);
  assert.match(html,/data-pub-del="ig"/);
  assert.match(html,/data-pub-del-ficha="(?:li ig|ig li)"/);
  assert.match(html,/aria-label="Eliminar la pieza «Qué pasa si el líder no responde» de Publicaciones"/);
  const error = registro("er",{red:"Threads",estado:"error",motivo:"No sé si salió"});
  const bloqueada = fichaHtml(agruparPublicaciones([li,error])[0]);
  assert.match(bloqueada,/data-pub-del="li"/);
  assert.match(bloqueada,/data-pub-del="er"/);                  // 0.37.10: el resultado incierto también se elimina
  assert.match(bloqueada,/data-pub-del-ficha="(?:li er|er li)"/);
  assert.doesNotMatch(bloqueada,/No se puede eliminar/);
  assert.match(panel(bloqueada,"threads"),/data-pub-not-sent="er"/);   // el camino para poder eliminarla sigue ahí, en su canal
  assert.doesNotMatch(panel(bloqueada,"threads"),/data-pub-en=/);     // incierto: no se reenvía hasta resolverlo
  const incompleta = fichaHtml(agruparPublicaciones([registro("in",{red:"YouTube",estado:"incompleta",retomable:true})])[0]);
  assert.match(incompleta,/data-pub-del="in"/);
  const pendiente = fichaHtml(agruparPublicaciones([registro("pe",{red:"LinkedIn",estado:"pendiente",retomable:true})])[0]);
  assert.match(pendiente,/data-pub-del="pe"/);
});

test("P2: los canales sin destino en el bot salen deshabilitados con su motivo y sin modal", () => {
  const li = registro("li",{red:"LinkedIn"});
  const html = fichaHtml(agruparPublicaciones([li])[0],{redesBot:["linkedin","instagram"]});
  assert.match(html,/data-pub-en="li" data-red="instagram"/);
  assert.doesNotMatch(html,/data-pub-en="li" data-red="(tiktok|facebook|youtube|threads)"/);
  assert.match(html,/Este bot no tiene un destino de Facebook: agrégalo en su plantilla o en Destinos activos\./);
  assert.match(html,/pub-red-sin-destino/);
  assert.match(html,/<button class="btn" disabled aria-describedby="pubRed-li-facebook">Publicar en Facebook<\/button>/);
  // sin dato del host (nada que filtrar) se comporta como antes
  assert.match(fichaHtml(agruparPublicaciones([li])[0]),/data-pub-en="li" data-red="facebook"/);
});

test("P1: error e incompleta sin punto de control traen los dos botones de revisión; con punto, solo Continuar", () => {
  const sin = fichaHtml(agruparPublicaciones([registro("in",{red:"YouTube",estado:"incompleta"})])[0]);
  assert.match(sin,/data-pub-was-sent="in"/);
  assert.match(sin,/data-pub-not-sent="in"/);
  assert.doesNotMatch(sin,/Continuar publicación/);
  const con = fichaHtml(agruparPublicaciones([registro("in",{red:"YouTube",estado:"incompleta",retomable:true})])[0]);
  assert.match(con,/Continuar publicación/);
  assert.doesNotMatch(con,/data-pub-was-sent/);
});

// ---------------------------------------------------------------- rediseño 2026-11-27
test("estado en vivo: un «sin-conexion» viejo con la cuenta lista hoy = canal listo con botón publicar", () => {
  const ig = registro("ig",{red:"Instagram",estado:"publicada",resultado:'{"url":"https://example.test/ig"}'});
  const viejo = registro("tt",{red:"TikTok",estado:"sin-conexion",medios:[],destino:"TikTok · navegador TuCanal",motivo:"Falta una cuenta de publicación confirmada"});
  const f = agruparPublicaciones([ig,viejo])[0];
  const lista = { estado:"lista" as const, cuenta:"TuCanal · @tucanal" };
  const html = fichaHtml(f,{conexiones:{tiktok:lista}});
  assert.deepEqual(logos(html).find(x=>x[0]==="tiktok"),["tiktok","TikTok: Listo para publicar. Cuenta: TuCanal · @tucanal"]);   // 0.37.13: la cuenta de destino también en el nombre accesible
  assert.match(panel(html,"tiktok"),/data-pub-en="ig" data-red="tiktok"/);
  assert.doesNotMatch(panel(html,"tiktok"),/Falta conexión|Configurar conexión/);
  assert.match(panel(html,"tiktok"),/Sale por TuCanal · @tucanal/);
  // si HOY de verdad falta, se dice (con el motivo de hoy) y se ofrece configurarla
  const falta = fichaHtml(f,{conexiones:{tiktok:{estado:"falta",motivo:"La cuenta «HT» de TikTok no está lista: autorízala en Conexiones."}}});
  assert.match(panel(falta,"tiktok"),/no está lista: autorízala en Conexiones[^]*?Conectar TikTok/);
  assert.match(panel(falta,"tiktok"),/class="pub-pregunta"[^]*Falta conectar la cuenta de TikTok/);   // 0.37.13: es una pregunta (conectar), no un fallo rojo
  // la regla de cuentas listas, desde la marca del bot (Instagram directo necesita el S3 de la marca)
  const cuentas = [{id:"ig1",service:"instagram",name:"HT",ready:true,fields:{username:"homura"}},{id:"tt1",service:"tiktok",name:"HT tk",ready:false}];
  assert.equal(aConexionRed(canalListo("instagram",{marca:{nombre:"TuCanal",cuentas:{instagram:"ig1",s3:"s3a"}},cuentas})).estado,"lista");
  assert.match(aConexionRed(canalListo("instagram",{marca:{nombre:"TuCanal",cuentas:{instagram:"ig1"}},cuentas})).motivo!,/almacenamiento S3/);
  assert.match(aConexionRed(canalListo("tiktok",{marca:{nombre:"TuCanal",cuentas:{tiktok:"tt1"}},cuentas})).motivo!,/no está lista/);
  assert.match(aConexionRed(canalListo("youtube",{marca:{nombre:"TuCanal",cuentas:{}},cuentas})).motivo!,/no tiene una cuenta de YouTube/);
  // un envío incierto anterior ya no queda tapado por un bloqueo más nuevo
  const tapado = estadoDeRed([registro("e",{red:"TikTok",estado:"error",at:"2026-11-26T10:00:00Z"}),{...viejo,at:"2026-11-26T12:00:00Z"}],"tiktok",{conexion:lista});
  assert.deepEqual([tapado.estado,tapado.puedePublicar],["revisar",false]);
});

test("filtros y búsqueda: texto sin tildes, bot, estado, canal y pestaña", () => {
  const fichas = agruparPublicaciones([
    registro("a",{red:"LinkedIn",titulo:"Lanzamiento de Pradera",runId:"r1"}),
    registro("b",{red:"Instagram",estado:"pendiente",retomable:true,titulo:"Cómo usar la cámara",runId:"r2",texto:"Hola comunidad"}),
    registro("c",{red:"Producción",estado:"ajustes",motivo:"Escena 2 (visual): corte. Corrección pedida: x.",titulo:"Noticia IA",runId:"r3",medios:[]}),
    registro("d",{red:"TikTok",estado:"error",titulo:"Error en TikTok",runId:"r4",botId:"otro",bot:"Homura"}),
  ]);
  const titulos = (o:Parameters<typeof filtrarFichas>[1]) => filtrarFichas(fichas,o).map(f=>f.titulo).sort();
  assert.deepEqual(titulos({texto:"camara"}),["Cómo usar la cámara"]);
  assert.deepEqual(titulos({texto:"COMUNIDAD"}),["Cómo usar la cámara"]);   // busca en el texto de la publicación
  assert.deepEqual(titulos({texto:"homura"}),["Error en TikTok"]);          // busca por bot
  assert.deepEqual(titulos({bot:"otro"}),["Error en TikTok"]);
  assert.deepEqual(titulos({estado:"ajustes"}),["Noticia IA"]);
  assert.deepEqual(titulos({estado:"error"}),["Error en TikTok"]);
  assert.deepEqual(titulos({estado:"revision"}),["Cómo usar la cámara"]);
  assert.deepEqual(titulos({estado:"publicadas"}),["Lanzamiento de Pradera"]);
  assert.deepEqual(titulos({canal:"linkedin"}),["Lanzamiento de Pradera"]);
  assert.deepEqual(titulos({vista:"historico"}),["Lanzamiento de Pradera"]);
  assert.deepEqual(titulos({vista:"pendientes",texto:"noticia ia"}),["Noticia IA"]);
  assert.equal(estadoFicha(fichas.find(f=>f.titulo==="Noticia IA")!),"ajustes");
  assert.deepEqual(fallasDelJuez("Escena 2 (visual): corte. Corrección pedida: x. General (audio): ruido. Corrección pedida: y."),["Escena 2 (visual): corte. Corrección pedida: x.","General (audio): ruido. Corrección pedida: y."]);
  // mil piezas: el filtro es puro y la lista pinta de a tandas
  const mil = agruparPublicaciones(Array.from({length:1000},(_,i)=>registro("m"+i,{runId:"run"+i,titulo:"Pieza "+i,red:"LinkedIn"})));
  const t0 = Date.now(), hits = filtrarFichas(mil,{texto:"pieza 99"});
  assert.ok(Date.now()-t0 < 1500);
  assert.ok(hits.length>=1);
  assert.ok(TANDA_LISTA<=100);
});

test("«Aceptar y publicar en todos» solo incluye los canales listos y no publicados; los demás se informan", () => {
  const li = registro("li",{red:"LinkedIn",resultado:'{"url":"https://example.test/li"}'});
  const ig = registro("ig",{red:"Instagram",estado:"pendiente",retomable:true});
  const er = registro("th",{red:"Threads",estado:"error"});
  const f = agruparPublicaciones([li,ig,er])[0];
  const c = {redesBot:["linkedin","instagram","tiktok","threads","youtube","facebook"] as const, apagadas:{facebook:false},
    conexiones:{tiktok:{estado:"lista" as const},youtube:{estado:"falta" as const,motivo:"Falta autorizar el canal de YouTube."},threads:{estado:"lista" as const}}};
  const ctx = {...c,redesBot:[...c.redesBot]};
  const {pasos,fuera} = planPublicarTodos(canalesDeFicha(f,ctx));
  assert.deepEqual(pasos.map(p=>[p.red,p.via]),[["instagram","aprobar"],["tiktok","directo"]]);   // primero la aprobación (retoma el bot); el PLAN no cambia en 0.37.13
  assert.equal(pasos[0].id,"ig");
  assert.ok(f.registros.some(r=>r.id===pasos[1].id && r.medios.some(m=>m.hash===hash)));   // el envío manual lleva el video de la pieza
  assert.ok(!pasos.some(p=>p.red==="linkedin"));                 // ya publicada
  assert.deepEqual(fuera.map(x=>x.red).sort(),["facebook","threads","youtube"]);   // apagada, incierta, falta conexión hoy
  const html = fichaHtml(f,ctx);
  // 0.37.15: YouTube (falta conexión hoy y NUNCA tuvo envío) sigue en el plan como pregunta («pide conectar») pero parte DESMARCADA: no cuenta en «Publicar en N canales» hasta que se marca
  assert.match(html,/data-pub-todos="li"[^>]*>Publicar en 2 canales</);
  assert.match(html,/data-pub-todos="li"[^>]*title="Publica en: Instagram, TikTok"/);
  assert.match(html,/data-pub-sel-canal="instagram" checked/); assert.match(html,/data-pub-sel-canal="tiktok" checked/);
  assert.match(html,/data-pub-sel-canal="youtube"(?![^>]*checked)(?![^>]*disabled)[^>]*>[^]*YouTube · falta conectar/); assert.match(html,/data-pub-conexiones="youtube">Conectar YouTube</);
  assert.match(fichaHtml(f,{...ctx,encendidas:["youtube"]}),/data-pub-todos="li"[^>]*>Publicar en 3 canales</); assert.match(fichaHtml(f,{...ctx,encendidas:["youtube"]}),/data-pub-sel-canal="youtube" checked[^>]*>[^]*YouTube · falta conectar/);
  assert.match(html,/pub-rchip-resto" title="[^"]*LinkedIn: ya publicada[^"]*"/);   // lo que no puede salir: en UNA marca «+N no salen» con el detalle (barra compacta)
  assert.doesNotMatch(html,/data-pub-sel-canal="linkedin"/);
  // desmarcar TikTok: sale solo Instagram, y TikTok queda como «se salta» (no se rechaza nada)
  const una = fichaHtml(f,{...ctx,desmarcadas:["tiktok","youtube"]});
  assert.match(una,/data-pub-todos="li"[^>]*>Publicar en 1 canal</); assert.match(una,/TikTok · se salta/); assert.match(una,/Se salta en este envío: TikTok/);
  assert.deepEqual(pasosElegidos(opcionesDePublicar(canalesDeFicha(f,ctx)),["tiktok"]).map(p=>p.red),["instagram"]);
  // con cero marcadas el botón se apaga y lo dice
  const cero = fichaHtml(f,{...ctx,desmarcadas:["instagram","tiktok","youtube"]});
  assert.match(cero,/<button class="btn pri" disabled aria-describedby="pubTodos-li">Elige al menos un canal<\/button>/);
  // 0.37.13: TikTok sin privacidad elegida YA NO se apaga: sale marcada («pide privacidad») y pregunta al enviar, sin frenar a las demás
  const sinPriv = fichaHtml(f,{...ctx,tiktokListo:false});
  assert.match(sinPriv,/data-pub-sel-canal="tiktok" checked[^>]*>[^]*TikTok · pide privacidad/); assert.doesNotMatch(sinPriv,/data-pub-sel-canal="tiktok"[^>]*disabled/); assert.match(sinPriv,/>Publicar en 2 canales</);
  assert.match(sinPriv,/TikTok te pregunta algo antes: las demás no esperan/);
  assert.match(html,/Sale en Instagram, TikTok\. Sin marcar: YouTube \(no tiene cuenta conectada; conéctala o márcala para intentarlo\)\. No sale en/);
  assert.match(html,/data-pub-reject-ficha="ig">Rechazar/);
  // sin canales listos: el botón queda deshabilitado con el motivo (nada de botones muertos)
  const solo = fichaHtml(agruparPublicaciones([li])[0],{redesBot:["linkedin"]});
  assert.match(solo,/Histórico · publicada en LinkedIn/);
  const nada = fichaHtml(agruparPublicaciones([registro("p",{red:"LinkedIn",estado:"pendiente",retomable:false})])[0],{redesBot:["linkedin"]});
  assert.match(nada,/<button class="btn pri" disabled aria-describedby="pubTodos-p">Elige al menos un canal<\/button>/);
  assert.match(nada,/No hay canales listos sin publicar/);
});

test("panel de canal: texto editable para el envío manual; una revisión en curso muestra su texto revisado", () => {
  const li = registro("li",{red:"LinkedIn",textos:{instagram:"Texto editado <b>IG</b>"}});
  const html = fichaHtml(agruparPublicaciones([li])[0]);
  const ig = panel(html,"instagram");
  assert.match(ig,/<textarea id="pubCanal-li-instagram-txt"[^>]*data-pub-texto="li" data-red="instagram">Texto editado &lt;b&gt;IG&lt;\/b&gt;<\/textarea>/);
  assert.match(ig,/data-pub-guardar="pubCanal-li-instagram-txt">Guardar texto/);
  assert.match(ig,/data-pub-restaurar=/);                                   // hay un texto propio: se puede volver al de la plantilla
  assert.doesNotMatch(panel(html,"tiktok"),/data-pub-restaurar=/);
  assert.doesNotMatch(panel(html,"linkedin"),/<textarea/);                 // publicada: no hay nada que editar
  const pend = fichaHtml(agruparPublicaciones([registro("p",{red:"LinkedIn",estado:"pendiente",retomable:true,texto:"Revisado"})])[0]);
  assert.doesNotMatch(panel(pend,"linkedin"),/<textarea/);
  assert.match(panel(pend,"linkedin"),/Revisado[^]*Se publica con el texto revisado/);
  // «Devolver al juez» y «Enviar ajustes del juez»: con el juez de por medio, formulario y lista de fallas
  const aj = registro("aj",{red:"Producción",estado:"ajustes",motivo:"Escena 3 (visual): cortada. Corrección pedida: reencuadrar."});
  const conJuez = fichaHtml(agruparPublicaciones([aj])[0]);
  assert.match(conJuez,/data-pub-juez-abrir="aj"[^>]*>Devolver al juez/);
  assert.match(conJuez,/<form class="pub-juez" id="pubJuez-aj" data-pub-juez-form="aj" hidden>[^]*<textarea[^>]*required/);
  // v2 (2026-11-29): las observaciones van en el cuerpo de la ficha y la barra de acciones (con su formulario) fija al pie
  assert.match(conJuez,/<li>Escena 3 \(visual\): cortada\. Corrección pedida: reencuadrar\.<\/li>[^]*Enviar ajustes propuestos por el juez \(1\)[^]*data-pub-ajustes="aj"/);
  const sinJuez = fichaHtml(agruparPublicaciones([registro("x",{red:"LinkedIn",estado:"pendiente",retomable:true})])[0]);
  // 0.37.7: nunca un botón gris mudo. Sin dictamen ni ajustes, esos dos botones NO se muestran: «Pedir un cambio» (chat del agente) y una sola línea que lo explica
  assert.match(sinJuez,/data-pub-pedir-cambio="x"[^>]*>Pedir un cambio<\/button>/);
  assert.doesNotMatch(sinJuez,/Devolver al juez<\/button>|data-pub-ajustes-abrir|Enviar ajustes propuestos/);
  assert.match(sinJuez,/id="pubJuezNo-x"[^>]*>Esta pieza no pasó por el juez/);
  // la nota devuelta queda a la vista
  const dev = fichaHtml(agruparPublicaciones([registro("d",{red:"LinkedIn",estado:"rechazada",devuelta:{at:"2026-11-27T10:00:00Z",texto:"Revisa el ritmo",origen:"persona"}})])[0]);
  assert.match(dev,/Devuelta al juez el [^:]+[^]*«Revisa el ritmo»/);
});

test("histórico: misma ficha en solo lectura, logos encendidos donde salió y enlace por canal (directo, juez o persona)", () => {
  const directo = registro("li",{red:"LinkedIn",resultado:'{"url":"https://example.test/li"}'});
  const juez = registro("yt",{red:"YouTube",resultado:'{"urlVideo":"https://youtu.be/x"}'});
  const persona = registro("th",{red:"Threads",motivo:"Confirmaste en la red que sí se publicó.",resultado:'{"enlace":"https://example.test/th","confirmadaPorPersona":true}'});
  const rech = registro("ig",{red:"Instagram",estado:"rechazada"});
  const f = agruparPublicaciones([directo,juez,persona,rech])[0];
  assert.equal(f.pendiente,false);
  assert.deepEqual(canalesPublicados(f),["linkedin","threads","youtube"]);
  const html = fichaHtml(f);
  assert.match(html,/class="pub-piece pub-historica"/);
  assert.doesNotMatch(html,/data-pub-todos|data-pub-reject|data-pub-approve|data-pub-juez-abrir/);   // sin barra de decisión
  assert.match(html,/Histórico · publicada en LinkedIn, Threads, YouTube/);
  for (const [red,url] of [["linkedin","https://example.test/li"],["youtube","https://youtu.be/x"],["threads","https://example.test/th"]]) {
    assert.match(logos(html).find(x=>x[0]===red)![1],/Publicada/);
    assert.match(panel(html,red),new RegExp(`href="${url.replace(/[.\/]/g,"\\$&")}"`));
  }
  // la tarjeta de la lista lleva los mini-logos de lo publicado
  const fila = filaHtml(f,"");
  assert.match(fila,/aria-label="Publicada en LinkedIn, Threads, YouTube"/);
  assert.equal((fila.match(/pub-logo xs/g)??[]).length,3);
});

test("A1: UNA regla de canal listo - los seis casos de discrepancia y el feliz", () => {
  const ig = {id:"ig",service:"instagram",name:"HT",ready:true,fields:{username:"ht"}};
  const meta = {id:"mt",service:"meta",name:"Meta HT",ready:true};
  const tt = {id:"tt",service:"tiktok",name:"TT",ready:true,fields:{username:"tt"}};
  const li = {id:"li",service:"linkedin",name:"LI",ready:true};
  const marca = {nombre:"HT",cuentas:{instagram:"ig",tiktok:"tt",linkedin:"li",s3:"s3"}};
  const feliz = {marca, cuentas:[ig,meta,tt,li], tarjeta:{privacidadTiktok:"PUBLIC_TO_EVERYONE"}, linkedin:{author:"urn:li:person:x",mode:"api"}};
  for (const r of ["linkedin","instagram","tiktok"] as const) assert.equal(canalListo(r,feliz).listo, true, r);
  const a1 = canalListo("tiktok",{...feliz,tarjeta:{}});
  assert.deepEqual([a1.listo, a1.motivo], [false, "Falta la privacidad de TikTok en la tarjeta: elige una de las opciones que devuelve TikTok."]);
  const b = canalListo("instagram",{...feliz,marca:{nombre:"HT",cuentas:{meta:"mt"}},tarjeta:{}});
  assert.equal(b.listo,false); assert.match(b.motivo!,/necesita la página de Facebook/);
  assert.equal(canalListo("instagram",{...feliz,marca:{nombre:"HT",cuentas:{meta:"mt"}},tarjeta:{paginaInstagram:"123"}}).via,"meta");
  const c = canalListo("instagram",{...feliz,marca:{nombre:"HT",cuentas:{instagram:"ig",meta:"mt",s3:"s3"}},cuentas:[{...ig,ready:false},meta],tarjeta:{paginaInstagram:"123"}});
  assert.equal(c.listo,false); assert.match(c.motivo!,/no está lista/);
  const sin = {cuentas:[ig],tarjeta:{cuentaInstagram:"ig"}};
  assert.match(canalListo("instagram",sin).motivo!,/URL pública del video/);
  assert.equal(canalListo("instagram",{...sin,tarjeta:{cuentaInstagram:"ig",videoUrl:"https://x.test/v.mp4"}}).listo,true);
  assert.equal(canalListo("instagram",{...feliz,marca:{nombre:"HT",cuentas:{instagram:"ig"}}}).motivo,"La marca «HT» no tiene almacenamiento S3 para entregar el video a Instagram. Asigna almacenamiento S3 a la marca en Marcas.");
  assert.match(canalListo("linkedin",{...feliz,linkedin:{author:"x",mode:"webhook"}}).motivo!,/no está conectado por API/);
  assert.equal(canalListo("linkedin",{...feliz,linkedin:null}).listo,false);
  const arch = canalesListos({...feliz,marca:{...marca,archivada:true}});
  for (const r of Object.keys(arch) as (keyof typeof arch)[]) assert.deepEqual([arch[r].listo, arch[r].motivo], [false, "La marca «HT» está archivada y no publica. Restáurala en Marcas o cambia la marca del bot."]);
  for (const r of Object.keys(NOMBRES_REDES_VIDEO) as (keyof typeof NOMBRES_REDES_VIDEO)[]) assert.equal(nombreDeCanal(r), NOMBRES_REDES_VIDEO[r]);
});
test("seguridad#1/QA: Publicada dice en qué cuenta salió", () => {
  const p = registro("ig",{red:"Instagram",estado:"publicada",cuentaId:"ig1",cuentaNombre:"HT Instagram"} as any);
  const e = estadoDeRed([p as any],"instagram");
  assert.deepEqual([e.estado,e.etiqueta],["publicada","Publicada en HT Instagram"]);
  assert.equal(estadoDeRed([registro("ig",{red:"Instagram",estado:"publicada"}) as any],"instagram").etiqueta,"Publicada");
});

test("A2: la ficha, el cuadro de confirmación y el envío usan el MISMO texto de canal (textoDeCanal): editado, sin editar y registro viejo", async () => {
  const { textoDeCanal } = await import("../src/publicaciones");
  const { FlowRunner } = await import("../src/runner/engine");
  const casos: Array<[string, Partial<PublicacionVista>, Partial<PublicacionVista>[], string]> = [
    ["editado en la ficha", { textos: { tiktok: "TEXTO EDITADO" }, destinos: [{ id: "tiktok", destino: "d", texto: "plantilla" } as never] }, [], "TEXTO EDITADO"],
    ["sin editar: el de la revisión de esa red", { destinos: [{ id: "tiktok", destino: "d", texto: "TEXTO DE PLANTILLA" } as never] }, [], "TEXTO DE PLANTILLA"],
    ["registro viejo: el de otro registro de la pieza en esa red", {}, [{ id: "t0", red: "TikTok", estado: "error", texto: "TEXTO DEL ENVÍO PREVIO" }], "TEXTO DEL ENVÍO PREVIO"],
    ["registro viejo sin nada más: el de la pieza", {}, [], "Texto de fuente"],
    ["varios registros de la red: manda el primero, como en el envío", {}, [{ id: "t1", red: "TikTok", estado: "error", texto: "PRIMERO" }, { id: "t2", red: "TikTok", estado: "error", texto: "SEGUNDO" }], "PRIMERO"],
    ["revisión pendiente con texto editado: el editado manda", { red: "TikTok", estado: "pendiente", textos: { tiktok: "EDITADO EN REVISIÓN" }, destinos: [{ id: "tiktok", destino: "d", texto: "plantilla" } as never] }, [], "EDITADO EN REVISIÓN"],
  ];
  for (const [nombre, extra, previos, esperado] of casos) {
    const fuente = registro("fuente", { red: "LinkedIn", ...extra }), otros = previos.map(p => registro(p.id!, p));
    const f = agruparPublicaciones([fuente, ...otros])[0];
    const k = canalesDeFicha(f, { redesBot: ["linkedin", "tiktok"], conexiones: { tiktok: { estado: "lista" } } }).find(x => x.red === "tiktok")!;
    const bot = { id: "can", name: "Canelo" }, runner: any = Object.create(FlowRunner.prototype);
    Object.assign(runner, { store: { bot: () => bot, gruposCuentas: [] }, publicaciones: { lista: () => [fuente, ...otros] } });
    const cuadro = runner.datosEnvioManual(fuente, "tiktok").texto, motor = textoDeCanal(fuente, "tiktok", otros.filter(p => p.red === "TikTok"));
    assert.equal(k.texto, esperado, nombre + " (ficha)"); assert.equal(cuadro, esperado, nombre + " (cuadro)"); assert.equal(motor, esperado, nombre + " (motor)");
  }
});

// ---------------------------------------------------------------- 2026-12-01 · estado de envío por red, estado corto y privacidad de TikTok
import { vivoDeCanal, opcionesTt } from "../webview/publicaciones";
import { estadoPorRed, estadoCorto } from "../webview/fichaPublicacion";
const fichaDe = (...r: PublicacionVista[]) => agruparPublicaciones(r)[0];
test("vivoDeCanal: enviando, publicada (con enlace) y no salió (con motivo) por red; sin dato no inventa nada", () => {
  const f = fichaDe(registro("Threads", { estado: "pendiente", retomable: true }), registro("YouTube", { estado: "publicando" }), registro("Instagram", { estado: "pendiente", motivo: "Falta autorizar la cuenta seleccionada." }));
  const k = Object.fromEntries(canalesDeFicha(f, {}).map(c => [c.red, c]));
  assert.equal(vivoDeCanal(k.youtube)?.fase, "enviando");
  // 0.37.13: «Falta autorizar la cuenta» es una PREGUNTA (conectar), no un fallo; un rechazo de la red sí es fallo
  assert.deepEqual(vivoDeCanal(k.instagram), { fase: "pregunta", pregunta: "conectar", motivo: "Falta autorizar la cuenta seleccionada." });
  const rechazo = Object.fromEntries(canalesDeFicha(fichaDe(registro("Instagram", { estado: "pendiente", motivo: "Instagram rechazó el video: formato no admitido" })), {}).map(c => [c.red, c]));
  assert.deepEqual(vivoDeCanal(rechazo.instagram), { fase: "fallo", motivo: "Instagram rechazó el video: formato no admitido" });
  assert.equal(vivoDeCanal(k.threads), undefined);
  // el aviso en memoria: enviando hasta que el registro cambia; el resultado del host marca lo que no salió
  assert.equal(vivoDeCanal(k.threads, { fase: "enviando", pasos: [{ id: "x", red: "threads", via: "aprobar" }], fuera: [] })?.fase, "enviando");
  const listo = { fase: "listo" as const, pasos: [], fuera: [], resultado: { mensaje: "", nivel: "warn" as const, resultados: [{ red: "threads" as const, estado: "fallido" as const, motivo: "No hay cuenta" }] } };
  assert.deepEqual(vivoDeCanal(k.threads, listo), { fase: "fallo", motivo: "No hay cuenta" });
  const pub = canalesDeFicha(fichaDe(registro("YouTube", { estado: "publicada", resultado: JSON.stringify({ url: "https://youtu.be/abc" }) })), {}).find(c => c.red === "youtube")!;
  assert.equal(vivoDeCanal(pub)?.fase, "publicada");
  assert.match(vivoDeCanal(pub)?.enlace ?? "", /youtu\.be\/abc/);
});
test("la ficha pinta «Enviando…», «Publicada» + «ver» y «No salió» en cada canal, y el aviso accesible", () => {
  const f = fichaDe(registro("YouTube", { estado: "publicada", resultado: JSON.stringify({ url: "https://youtu.be/abc" }) }), registro("Threads", { estado: "pendiente", retomable: true }), registro("Instagram", { estado: "pendiente", retomable: true, motivo: "Falta autorizar la cuenta seleccionada." }), registro("TikTok", { estado: "pendiente", retomable: true, motivo: "Falta autorizar la cuenta seleccionada." }));
  // 0.37.13: la falta de autorización es una pregunta; para el fallo real se usa un rechazo de la red
  f.registros.find(p => p.red === "Instagram")!.motivo = "Instagram rechazó el video: formato no admitido";
  const html = fichaHtml(f, { envio: { fase: "enviando", pasos: [{ id: "x", red: "threads", via: "aprobar" }], fuera: [] } });
  assert.match(html, /pub-canal-v-publicada[^]*?Publicada/); assert.match(html, /class="pub-canal-ver" href="https:\/\/youtu\.be\/abc"/);
  assert.match(html, /pub-canal-v-enviando[^]*?pub-anillo[^]*?Enviando…/); assert.match(html, /aria-busy="true"/);
  assert.match(html, /pub-canal-v-fallo[^]*?No salió/); // 0.37.12: el detalle del fallo vive UNA vez, en el canal (no en una lista bajo los logos), y sin doble prefijo
  assert.match(html, /<p class="pub-red-motivo pub-canal-fallo" role="alert"><b>No salió:<\/b> Instagram rechazó el video: formato no admitido\./); assert.doesNotMatch(html, /pub-canal-fallos/);
  assert.equal((html.match(/<p[^>]*>[^<]*Instagram rechazó el video/g) ?? []).length, 1, "el motivo sale una sola vez en párrafos");
  assert.match(html, /pub-canal-v-pregunta[^]*?Conectar/); assert.match(html, /pb-red-ficha pb-red-pregunta[^]*?TikTok · conectar/);   // TikTok: pregunta (sin rojo)
  assert.doesNotMatch(html.match(/<section class="pub-canal-panel[^"]*"[^>]*data-pub-panel="tiktok"[^]*?<\/section>/)![0], /pub-canal-fallo|No salió/);
  // la cabecera dice lo mismo que los canales: Threads enviando, Instagram no salió (una sola fuente por red)
  assert.match(html, /pb-red-ficha pb-red-curso[^]*?Threads · enviando/); assert.match(html, /pb-red-ficha pb-red-error[^]*?Instagram · no salió/); assert.match(html, />Enviando…<\/span><span class="pb-red-ficha/, "la etiqueta de la pieza no contradice a los canales");
  assert.match(html, /role="status" aria-live="polite">Enviando a Threads…/);
});
test("estado corto: la etiqueta larga de la lista se vuelve una frase corta y una ficha por red", () => {
  const cupo = (red: "linkedin") => registro("LinkedIn", { estado: "pendiente", cupo: { id: "c1", red, estado: "por-aprobar", hora: "08:30", manana: true, sinCupo: false } as never });
  const f = fichaDe(cupo("linkedin"), registro("Instagram", { estado: "pendiente", retomable: true }), registro("Threads", { estado: "pendiente", retomable: true }));
  const corto = estadoCorto(f);
  assert.ok(corto.length < 50 && !/Instagram|Threads|LinkedIn/.test(corto), corto);
  assert.deepEqual(estadoPorRed(f).map(x => [x.red, x.fase]), [["linkedin", "cupo"], ["instagram", "espera"], ["threads", "espera"]]);
  const html = filaHtml(f, "");
  assert.match(html, /pub-row-estado" title="[^"]*Espera tu aprobación[^"]*">Espera tu aprobación/);
  assert.match(fichaHtml(f), /pb-red-ficha pb-red-cupo/);
  const hecha = estadoPorRed(fichaDe(registro("YouTube", { estado: "publicada" }), registro("TikTok", { estado: "error" })));
  assert.deepEqual(hecha.map(x => [x.red, x.fase]), [["tiktok", "error"], ["youtube", "ok"]]);   // el orden es el de NOMBRES_REDES_VIDEO
});
test("TikTok sin privacidad: la ficha ofrece elegirla ahí mismo; sale en cualquier estado publicable (0.37.10)", () => {
  const sin = registro("TikTok", { estado: "sin-conexion", motivo: "Falta elegir la privacidad de TikTok." });
  const html = fichaHtml(fichaDe(registro("Instagram", { estado: "pendiente", retomable: true }), sin), { conexiones: { tiktok: { estado: "falta", motivo: "Falta la privacidad de TikTok en la tarjeta: elige una de las opciones que devuelve TikTok." } as never } });
  const p = panel(html, "tiktok");
  // 0.37.9: el selector NO ofrece valores fijos: primero consulta a TikTok y después muestra SOLO las opciones que devolvió para la cuenta
  assert.match(p, /pub-tt-priv/); assert.match(p, /Consultando a TikTok/); assert.doesNotMatch(p, /value="PUBLIC_TO_EVERYONE"/);
  opcionesTt.set("can", { estado: "ok", opciones: ["SELF_ONLY"] });
  const con = panel(fichaHtml(fichaDe(registro("Instagram", { estado: "pendiente", retomable: true }), sin), { conexiones: { tiktok: { estado: "falta", motivo: "Falta la privacidad de TikTok en la tarjeta." } as never } } as never), "tiktok");
  assert.match(con, /class="pub-tt-sel"/); assert.match(con, /value="SELF_ONLY"/); assert.doesNotMatch(con, /value="PUBLIC_TO_EVERYONE"/);
  opcionesTt.set("can", { estado: "error", error: "No pude consultar a TikTok" });
  assert.match(panel(fichaHtml(fichaDe(registro("Instagram", { estado: "pendiente", retomable: true }), sin), { conexiones: { tiktok: { estado: "falta", motivo: "Falta la privacidad de TikTok en la tarjeta." } as never } } as never), "tiktok"), /No pude consultar a TikTok/);
  opcionesTt.delete("can");
  assert.match(panel(fichaHtml(fichaDe(registro("TikTok", { estado: "sin-conexion", motivo: "Falta autorizar la cuenta seleccionada." }))), "tiktok"), /pub-tt-priv/);      // 0.37.10: el selector sale en cualquier estado publicable, no solo si el motivo habla de privacidad
});

// ---------------------------------------------------------------- 0.37.7 (revisión del autor sobre su VS Code real)
test("0.37.7 · canal con la revisión de ESTA pieza pendiente: estado y botón ANTES del texto; sin «Ya hay una revisión pendiente»; si otra red se está enviando, el botón espera y lo dice", () => {
  const tt = registro("tt", { red: "TikTok", estado: "pendiente", retomable: true, texto: "Texto largo para TikTok. ".repeat(40), stepId: "li-tiktok" });
  const th = registro("th", { red: "Threads", estado: "pendiente", retomable: true, stepId: "li-threads" });
  const solo = fichaHtml(agruparPublicaciones([tt, th])[0]), p = panel(solo, "tiktok");
  assert.doesNotMatch(solo, /Ya hay una revisión pendiente de esta red/);
  assert.match(p, /Revisa el texto y apruébalo: sale en TikTok de inmediato/);
  assert.ok(p.indexOf('data-pub-approve="tt"') > 0 && p.indexOf('data-pub-approve="tt"') < p.indexOf("pub-texto-det"), "el botón de aprobar va ANTES del texto largo");
  assert.match(p, /<details class="pub-texto-det">/, "el texto largo viene plegado");
  assert.doesNotMatch(p, /data-pub-approve="tt"[^>]*disabled/);
  // Threads se está enviando (la revisión de Threads ya está «publicando»): TikTok espera
  const enviando = registro("th", { red: "Threads", estado: "publicando", stepId: "li-threads" });
  const esperando = panel(fichaHtml(agruparPublicaciones([tt, enviando])[0]), "tiktok");
  assert.match(esperando, /<button class="btn pri" data-pub-approve="tt"[^>]*disabled aria-describedby="[^"]+">Aprobar y publicar en TikTok<\/button><small id="[^"]+" role="status">Se habilita cuando termine el envío a Threads\.<\/small>/);
});
test("0.37.7 · pieza en ajustes con video (caso Canelo «Probing DNS»): «Publicar en TikTok» ACTIVO aunque el canal esté «Listo para publicar»; nunca apagado con «El juez dejó observaciones»", () => {
  const aj = registro("aj", { red: "Producción", estado: "ajustes", stepId: "principal/producir", texto: "", motivo: "Evidencia visual insuficiente." });
  const conexiones = { tiktok: { estado: "lista" as const, cuenta: "TuCanal" }, instagram: { estado: "lista" as const } };
  const f = agruparPublicaciones([aj])[0], canales = canalesDeFicha(f, { conexiones }), tt = canales.find(k => k.red === "tiktok")!;
  assert.equal(tt.e.etiqueta, "Listo para publicar"); assert.equal(tt.bloqueo, undefined); assert.equal(tt.observada, true); assert.equal(tt.fuente?.id, "aj");
  const p = panel(fichaHtml(f, { conexiones }), "tiktok");
  assert.match(p, /<button class="btn pri" data-pub-en="aj" data-red="tiktok" aria-label="Publicar en TikTok">Publicar en TikTok<\/button>/);
  assert.doesNotMatch(p, /<button[^>]*disabled/); assert.doesNotMatch(p, /no tiene un video aprobado/);
  assert.match(p, /El juez dejó observaciones: tú decides\. «Publicar en TikTok» envía esta pieza tal como está/);
  assert.match(p, /no trae texto para TikTok[^]*<textarea/, "si falta el texto se dice y se ofrece escribirlo ahí mismo");
  // un lote nunca publica una pieza observada: se decide pieza por pieza
  const plan = planPublicarTodos(canales); assert.deepEqual(plan.pasos, []); assert.match(plan.fuera.find(x => x.red === "tiktok")!.motivo, /decide pieza por pieza/);
  // «Aceptar y publicar igual» sigue siendo la decisión principal de la barra
  assert.match(fichaHtml(f, { conexiones }), /data-pub-ciclo="aceptar"[^>]*>Aceptar y publicar igual/);
  // y publicada una red desde ahí, la pieza sigue siendo UNA (el video del dictamen es el de sus envíos)
  const salida = registro("tt-hecha", { red: "TikTok", estado: "publicada", stepId: "principal/manual/li-tiktok", texto: "Mi texto" });
  const unida = agruparPublicaciones([aj, salida]); assert.equal(unida.length, 1); assert.equal(estadoFicha(unida[0]), "ajustes"); assert.deepEqual(canalesPublicados(unida[0]), ["tiktok"]);
});
test("0.37.7 · pieza sin video: se dice por qué y qué hacer; no hay botón «Publicar» apagado y mudo", () => {
  const sinVideo = registro("sv", { red: "Instagram", estado: "pendiente", retomable: true, medios: [], texto: "Solo texto" });
  const html = fichaHtml(agruparPublicaciones([sinVideo])[0]);
  assert.match(panel(html, "tiktok"), /Esta pieza no tiene un video guardado para publicar desde aquí[^]*Pedir un cambio/);
  assert.doesNotMatch(panel(html, "tiktok"), /<button[^>]*>Publicar en TikTok/);
  assert.match(html, /Sin video/);
});
test("0.37.7 · barra: los botones del juez no aparecen apagados y mudos; «Devolver al juez» solo con dictamen, «Pedir un cambio» (chat del agente) sin él", () => {
  const botones = (html: string) => [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map(m => [m[2].trim(), /\bdisabled\b/.test(m[1])] as const);
  // 1) pieza que NO pasó por el juez (lunita): ni «Devolver al juez» ni «Enviar ajustes» (ni apagados): «Pedir un cambio» y una sola línea
  const lunita = fichaHtml(agruparPublicaciones([registro("lu", { red: "LinkedIn", estado: "pendiente", retomable: true, bot: "lunita", botId: "lu" })])[0]);
  const b1 = botones(lunita).map(x => x[0]);
  assert.ok(b1.includes("Pedir un cambio")); assert.ok(!b1.some(t => /Devolver al juez|Enviar ajustes/.test(t)));
  assert.match(lunita, /<p id="pubJuezNo-lu" class="pub-barra-aviso pub-sr" role="status">Esta pieza no pasó por el juez: si quieres algo distinto, pídelo con «Pedir un cambio»\.<\/p>/);
  assert.ok(!botones(lunita).some(([t, off]) => off && /Devolver|ajustes/i.test(t)));
  // 2) con dictamen (ajustes con fallas): ambos botones activos
  const aj = registro("aj", { red: "Producción", estado: "ajustes", motivo: "Escena 3 (visual): cortada. Corrección pedida: reencuadrar." });
  const b2 = botones(fichaHtml(agruparPublicaciones([aj])[0]));
  assert.deepEqual(b2.filter(([t]) => t === "Devolver al juez" || /^Enviar ajustes/.test(t)), [["Devolver al juez", false], ["Enviar ajustes propuestos por el juez (1)", false]]);
  // 3) pasó por el juez y quedó limpio: «Devolver al juez» activo, sin «Enviar ajustes» y con la línea «Sin observaciones del juez.»
  const limpia = registro("cl", { red: "Producción", estado: "corregida", motivo: "Edición aprobada SHA-256 " + hash, ciclo: { usadas: 1, max: 4, estado: "limpia", siguiente: 2, enCola: false, corriendo: false, fallas: [], vueltas: [] } as never });
  const pend = registro("pe", { red: "LinkedIn", estado: "pendiente", retomable: true });
  const h3 = fichaHtml(agruparPublicaciones([limpia, pend])[0]);
  assert.ok(botones(h3).some(([t, off]) => t === "Devolver al juez" && !off)); assert.ok(!botones(h3).some(([t]) => /Enviar ajustes/.test(t)));
  assert.match(h3, /class="pub-barra-aviso( pub-sr)?"[^>]*>Sin observaciones del juez\.<\/p>/);
  // 4) corrección en curso: apagado, pero con el motivo a la vista (no solo para lectores de pantalla)
  const curso = fichaHtml(agruparPublicaciones([registro("cu", { red: "Producción", estado: "ajustes", motivo: "x", ciclo: { usadas: 5, max: 4, estado: "corrigiendo", siguiente: 6, enCola: false, corriendo: true, fallas: [], vueltas: [], bloqueo: "Hay una corrección en curso" } as never })])[0]);
  assert.match(curso, /<button class="btn" disabled aria-describedby="pubJuezNo-cu">Devolver al juez<\/button>/); assert.match(curso, /class="pub-barra-aviso"[^>]*>[^<]*Devolver al juez: Hay una corrección en curso\./);
});
test("0.37.7 · barra: el plan de «publicar en todos» va en fichas cortas por red (motivo al pasar el cursor), no en una frase larga; «Eliminar registro» baja a un menú «⋯» explicado", () => {
  const ig = registro("ig", { red: "Instagram", estado: "pendiente", retomable: true }), li = registro("li", { red: "LinkedIn", estado: "error", motivo: "No sé si salió", medios: [] });
  const html = fichaHtml(agruparPublicaciones([ig, li])[0], { conexiones: { instagram: { estado: "lista" } } });
  assert.match(html, /<ul class="pub-resumen"[^>]*>[^]*pub-rchip pub-rchip-ok" title="Sale en Instagram al publicar\."[^>]*>[^]*Instagram · sale/);
  assert.doesNotMatch(html.replace(/<p id="pubTodos-[^>]*class="pub-sr">[^<]*<\/p>/, ""), /No sale en LinkedIn \(/, "la frase larga solo queda para lectores de pantalla");
  assert.match(html, /class="pub-sr">Sale en Instagram[^<]*\. No sale en LinkedIn \(El envío quedó con resultado incierto/);
  assert.match(html, /pub-rchip pub-rchip-resto" title="LinkedIn: no sale"[^>]*>[^]*\+1 no sale[^]*No salen en este envío: LinkedIn: no sale/);   // 0.37.13: barra compacta (el motivo completo sigue en el canal y en el texto para lectores)
  assert.doesNotMatch(html, />Eliminar registro</);
  const mas = html.match(/<details class="pub-mas">[^]*?<\/details>/)![0];
  assert.match(mas, /Elimina este registro de Publicaciones y sus copias locales\. No borra lo ya publicado en las redes; pide confirmación\./); assert.match(mas, /data-pub-del="[^"]+"/);
  // una pieza sin nada para salir lo dice en una línea corta, sin botón mudo
  const nada = fichaHtml(agruparPublicaciones([registro("p", { red: "LinkedIn", estado: "pendiente", retomable: false })])[0], { redesBot: ["linkedin"] });
  assert.match(nada, /Ningún canal está listo para salir junto: abre cada canal para ver qué le falta\./);
});

test("0.37.7 · visor: con varios medios se recorren (flechas, «1 de N»); con uno no cambia nada", () => {
  const img = (n: number) => ({ tipo: "imagen" as const, campo: "image" + n, archivo: `i${n}.png`, src: `i${n}.png`, hash: String(n).repeat(64) });
  const varios = fichaHtml(agruparPublicaciones([registro("li", { red: "LinkedIn", estado: "pendiente", retomable: true, medios: [img(1), img(2), img(3)] })])[0]);
  assert.match(varios, /data-pub-medios="3"/); assert.match(varios, /Imagen 3 de 3/); assert.match(varios, /data-pub-medio-nav="1"/); assert.equal((varios.match(/<figure hidden/g) ?? []).length, 2);
  const uno = fichaHtml(agruparPublicaciones([registro("li", { red: "LinkedIn", estado: "pendiente", retomable: true })])[0]);
  assert.doesNotMatch(uno, /data-pub-medios|pub-medios-nav|<figure hidden/);
});

// ---------------------------------------------------------------- 0.37.10 · Eliminar: toda pieza, en cualquier estado, individual y en lote
import { alcanceLote, loteHtml, idsParaEliminar, bloqueoEliminar } from "../webview/publicaciones";
test("0.37.10 · la ficha de UNA pieza ofrece «Eliminar» en la barra de abajo en cualquier estado (menos mientras se envía)", () => {
  for (const estado of ["pendiente", "rechazada", "publicada", "error", "incompleta", "preparada", "sin-conexion", "ajustes"] as const) {
    const f = fichaDe(registro("TikTok", { estado, ...(estado === "pendiente" || estado === "incompleta" ? { retomable: true } : {}) }));
    const html = fichaHtml(f), barra = html.slice(html.indexOf('aria-label="Decisión sobre la pieza"'));
    assert.match(barra, /data-pub-del-ficha="[^"]+"[^>]*>Eliminar<\/button>/, estado);
    assert.equal(bloqueoEliminar(f), "", estado);
  }
  const envio = fichaDe(registro("TikTok", { estado: "publicando" }));
  assert.match(bloqueoEliminar(envio), /se está enviando/i);
  assert.doesNotMatch(fichaHtml(envio).slice(fichaHtml(envio).indexOf('aria-label="Decisión sobre la pieza"')), /data-pub-del-ficha/);   // en curso: no hay botón; lo dice una nota, nunca un botón apagado mudo
  // 0.37.12: el aviso NO se pinta solo; el botón apagado lleva el motivo y el aviso (vacío) se llena al intentar eliminar y caduca
  assert.match(fichaHtml(envio), /data-pub-del-bloqueo="Se está enviando/); assert.match(fichaHtml(envio), /data-pub-del-aviso data-conservar><\/p>/); assert.doesNotMatch(fichaHtml(envio), />No se puede eliminar todavía/);
});
test("0.37.10 · el lote ofrece «Eliminar N seleccionadas» siempre activo; «Rechazar» apagado ya no existe", () => {
  const mk = (id: string, estado: PublicacionVista["estado"]) => agruparPublicaciones([registro(id, { estado, runId: "r-" + id, ...(estado === "pendiente" ? { retomable: true } : {}) })])[0];
  const sel = [mk("a", "error"), mk("b", "publicada"), mk("c", "rechazada"), mk("d", "incompleta")];
  const al = alcanceLote(sel);
  assert.equal(al.eliminar.length, 4);
  const html = loteHtml(al);
  assert.match(html, /data-lote-eliminar[^>]*>Eliminar 4 seleccionadas<\/button>/);
  assert.doesNotMatch(html, /<button class="btn danger" disabled>Rechazar<\/button>/);
  assert.match(html, /data-lote-limpiar/);            // «Quitar selección» sigue
  const una = loteHtml(alcanceLote([mk("a", "error")]));
  assert.match(una, />Eliminar la pieza seleccionada</);
  const mezcla = loteHtml(alcanceLote([mk("a", "error"), agruparPublicaciones([registro("TikTok", { estado: "publicando", runId: "x" })])[0]]));
  assert.match(mezcla, />Eliminar la pieza seleccionada</); assert.match(mezcla, /1 se están enviando ahora/);
  assert.deepEqual(idsParaEliminar(fichaDe(registro("TikTok"), registro("YouTube"))).sort(), ["TikTok", "YouTube"]);
});

// ---------------------------------------------------------------- 0.37.13 · preguntas del flujo, cuenta de destino, apagar destino y publicar de nuevo (entrada → salida)
import { preguntaDeMotivo, esRegistroPregunta, textoPublicarEn } from "../src/publicaciones";
import { envioHtml, preguntaDeCanal, destinoDeCanal, textoDestino, cuentaDeRed } from "../webview/publicaciones";
import { pideAutorizacion } from "../webview/fichaPublicacion";
test("0.37.13 · preguntaDeMotivo: privacidad de TikTok, 401/403 y cuenta sin conectar son PREGUNTAS; un rechazo de la red o un corte siguen siendo fallos", () => {
  assert.equal(preguntaDeMotivo("Elige explícitamente una opción de privacidad devuelta por TikTok."), "privacidad");
  assert.equal(preguntaDeMotivo("No se publicó en TikTok: Falta elegir la privacidad de TikTok."), "privacidad");
  assert.equal(preguntaDeMotivo("No se publicó en Instagram: HTTP 401 Unauthorized"), "reconectar");
  assert.equal(preguntaDeMotivo("algo", true), "reconectar");
  assert.equal(preguntaDeMotivo("Falta autorizar la cuenta seleccionada."), "conectar");
  assert.equal(preguntaDeMotivo("La marca «X» no tiene una cuenta de Threads. Asígnala en Marcas."), "conectar");
  for (const m of ["Instagram rechazó el video: formato no admitido", "ECONNRESET", "HTTP 500 Internal Server Error", "", undefined]) assert.equal(preguntaDeMotivo(m), undefined, String(m));
});
test("0.37.13 · un envío que seguro no salió por una pregunta pide tu respuesta (Por autorizar), no es «Con error»; el incierto sigue siendo error", () => {
  const preg = registro("ig", { red: "Instagram", estado: "error", sinSalida: true, reconectar: true, motivo: "No salió: HTTP 401" } as never);
  assert.equal(esRegistroPregunta(preg as never), true);
  const f = agruparPublicaciones([preg])[0];
  assert.equal(estadoFicha(f), "revision"); assert.equal(pideAutorizacion(f), true);
  assert.deepEqual(estadoPorRed(f).map(x => [x.red, x.fase, x.texto]), [["instagram", "pregunta", "reconectar"]]);
  assert.match(filaHtml(f, ""), /pub-st-preg/); assert.doesNotMatch(filaHtml(f, ""), /pub-st-mal/);
  const incierto = agruparPublicaciones([registro("th", { red: "Threads", estado: "error", motivo: "No sé si salió" })])[0];
  assert.equal(estadoFicha(incierto), "error");
});
test("0.37.13 · preguntaDeCanal / opcionesDePublicar: TikTok sin privacidad y la cuenta por reconectar SALEN en el plan marcadas como pregunta; ya respondida, no pregunta", () => {
  const f = agruparPublicaciones([registro("tt", { red: "TikTok", estado: "pendiente", retomable: true }), registro("ig", { red: "Instagram", estado: "error", sinSalida: true, reconectar: true, motivo: "HTTP 401" } as never)])[0];
  const canales = canalesDeFicha(f, { redesBot: ["tiktok", "instagram"] }), k = Object.fromEntries(canales.map(c => [c.red, c]));
  assert.equal(preguntaDeCanal(k.instagram), "reconectar"); assert.equal(preguntaDeCanal(k.tiktok, undefined, false), undefined, "TikTok libre/pendiente no pregunta hasta que se envía");
  const ops = opcionesDePublicar(canales, new Map(canales.map(c => [c.red, vivoDeCanal(c, undefined, false)] as const)), false);
  const por = Object.fromEntries(ops.map(o => [o.red, o]));
  assert.deepEqual([por.tiktok.puede, por.tiktok.pregunta, por.tiktok.paso?.via], [true, "privacidad", "aprobar"]);
  assert.deepEqual([por.instagram.puede, por.instagram.pregunta, por.instagram.paso?.via], [true, "reconectar", "directo"]);
  const ya = opcionesDePublicar(canales, new Map(), true).find(o => o.red === "tiktok")!;
  assert.deepEqual([ya.puede, ya.pregunta], [true, undefined]);
  // apartada en el envío: no se vuelve a ofrecer desde la barra (sin doble envío)
  const esperan = [{ paso: por.tiktok.paso!, tipo: "privacidad" as const }];
  assert.deepEqual(opcionesDePublicar(canales, new Map(), false, esperan).find(o => o.red === "tiktok")!.puede, false);
});
test("0.37.13 · banda: con redes esperando respuesta dice «Falta tu respuesta», sin rojo; con un fallo real, «No todo salió»; muestra la cuenta de lo publicado", () => {
  const paso = { id: "t", red: "tiktok" as const, via: "aprobar" as const };
  const preg = envioHtml({ fase: "listo", pasos: [], fuera: [], esperan: [{ paso, tipo: "privacidad" }], resultado: { mensaje: "", nivel: "info", resultados: [{ red: "youtube", estado: "publicado" }] } }, {}, { youtube: { cuenta: "Canal X", marca: "Marca Y" } });
  assert.match(preg, /pub-envio-preg/); assert.match(preg, /Falta tu respuesta en TikTok/); assert.match(preg, /data-ver-canal="tiktok">responder/); assert.match(preg, /Publicada en YouTube <small class="pub-envio-cuenta">\(Canal X · marca Marca Y\)/);
  assert.doesNotMatch(preg, /pub-envio-mal|No todo salió/);
  const mal = envioHtml({ fase: "listo", pasos: [], fuera: [], resultado: { mensaje: "", nivel: "warn", resultados: [{ red: "instagram", estado: "fallido", motivo: "rechazó el video" }] } });
  assert.match(mal, /pub-envio-mal/); assert.match(mal, /No todo salió/);
  assert.equal(envioHtml({ fase: "listo", pasos: [], fuera: [], esperan: [{ paso, tipo: "privacidad" }], oculta: true }), "", "«Entendido» cierra la banda; la pregunta sigue en el canal");
});
test("0.37.13 · cuenta y marca de destino: de lo publicado, del registro o de la conexión de hoy; la marca no se repite si se llama igual", () => {
  const li = registro("li", { red: "LinkedIn", estado: "publicada", cuentaNombre: "Perfil A", marcaNombre: "Marca B" } as never);
  const f = agruparPublicaciones([li, registro("ig", { red: "Instagram", estado: "pendiente", retomable: true, marcaNombre: "Marca B" } as never)])[0];
  const k = Object.fromEntries(canalesDeFicha(f, { conexiones: { instagram: { estado: "lista", cuenta: "IG hoy" } } }).map(c => [c.red, c]));
  assert.deepEqual(destinoDeCanal(k.linkedin), { cuenta: "Perfil A", marca: "Marca B" });
  assert.deepEqual(destinoDeCanal(k.instagram), { cuenta: "IG hoy", marca: "Marca B" });
  assert.equal(textoDestino({ cuenta: "TuCanal", marca: "tucanal" }), "TuCanal"); assert.equal(textoDestino({ cuenta: "A", marca: "B" }), "A · marca B"); assert.equal(textoDestino(undefined), "");
  assert.equal(cuentaDeRed(f, "linkedin"), "Perfil A");
  assert.match(fichaHtml(f), /class="pub-canal-dest"[^>]*>Perfil A · marca Marca B</);
});
test("0.37.13 · apagar destino desde la ficha, «Encender» cuando está apagado (para todos: dice dónde) y «Publicar de nuevo» avisa el duplicado en el cuadro del IDE", () => {
  const f = agruparPublicaciones([registro("li", { red: "LinkedIn", estado: "pendiente", retomable: true })])[0];
  const panelDe = (html: string, red: string) => html.match(new RegExp(`<section class="pub-canal-panel[^"]*"[^>]*data-pub-panel="${red}"[^]*?</section>`))![0];
  assert.match(panelDe(fichaHtml(f), "instagram"), /data-pub-destino="instagram" data-encender="0"[^>]*>Apagar Instagram para este bot/);
  assert.match(panelDe(fichaHtml(f, { apagadas: { instagram: false } }), "instagram"), /data-pub-destino="instagram" data-encender="1"[^>]*>Encender Instagram para este bot/);
  const global = panelDe(fichaHtml(f, { apagadas: { instagram: false }, apagadasGlobales: ["instagram"] }), "instagram");
  assert.match(global, /apagada para TODOS los bots en los ajustes de Pradera/); assert.doesNotMatch(global, /data-encender="1"/);
  const t = textoPublicarEn({ red: "youtube", pieza: "P", bot: "B", duplicado: true });
  assert.match(t.mensaje, /OTRA VEZ en YouTube: queda duplicada/); assert.match(t.detalle, /SEGUNDA publicación \(la primera no se toca\)/);
  assert.doesNotMatch(textoPublicarEn({ red: "youtube", pieza: "P", bot: "B" }).detalle, /SEGUNDA/);
});
test("0.37.13 · lote: la pregunta de TikTok se dice UNA vez con sus opciones; el alcance sabe qué red de cada pieza pregunta", () => {
  const f = agruparPublicaciones([registro("tt", { red: "TikTok", estado: "pendiente", retomable: true })])[0];
  const a = alcanceLote([f], () => ({ redesBot: ["tiktok"], tiktokListo: false }));
  assert.deepEqual(a.publicar[0].preguntas, { tiktok: "privacidad" });
  const html = loteHtml(a, { piezas: 1, bots: 1, estado: "ok", opciones: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"] });
  assert.match(html, /¿Quién puede ver los videos en TikTok\?/); assert.equal((html.match(/data-lote-tt="/g) ?? []).length, 2);
  assert.match(loteHtml(a, { piezas: 1, bots: 1, estado: "ok", opciones: ["SELF_ONLY"], elegida: "SELF_ONLY" }), /class="btn pri" data-lote-tt="SELF_ONLY" aria-pressed="true"/);
});
