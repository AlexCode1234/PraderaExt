import test from "node:test";
import assert from "node:assert/strict";
import { estadoDeRed, NOMBRES_REDES_VIDEO, type PublicacionVista } from "../src/publicaciones";
import { canalListo, canalesListos, nombreDeCanal, aConexionRed } from "../src/canalListo";
import { agruparPublicaciones, enlacePublicacion, filtrarFichas, estadoFicha, canalesPublicados, fallasDelJuez } from "../webview/fichaPublicacion";
import { fichaHtml, canalesDeFicha, planPublicarTodos, filaHtml, TANDA_LISTA } from "../webview/publicaciones";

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
  assert.doesNotMatch(html,/data-pub-en="[^"]*" data-red="linkedin"/);          // ya publicada: se ve el enlace, no el botón
  assert.match(panel(html,"linkedin"),/href="https:\/\/example.test\/li"[^]*?Ver publicación/);
  assert.match(panel(html,"instagram"),/data-pub-approve="ig"[^>]*>Aprobar y publicar en Instagram/);   // en revisión: se aprueba ahí mismo
  assert.doesNotMatch(panel(html,"instagram"),/data-pub-en=/);
  assert.match(panel(html,"tiktok"),/data-pub-en="ig" data-red="tiktok"/);         // sin dato de conexión: el bloqueo legado deja reintentar…
  assert.match(panel(html,"tiktok"),/data-pub-conexiones[^]*?Configurar conexión/);  // …y llevar a configurarla
  assert.match(panel(html,"youtube"),/<button class="btn" disabled aria-describedby="pubRed-li-youtube">Publicar en YouTube/);      // apagada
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
  assert.doesNotMatch(conMarca,/data-pub-en="a" data-red="facebook"/);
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
  assert.match(html,/aria-label="Eliminar la pieza «Qué pasa si el líder no responde» con todos sus registros"/);
  const error = registro("er",{red:"Threads",estado:"error",motivo:"No sé si salió"});
  const bloqueada = fichaHtml(agruparPublicaciones([li,error])[0]);
  assert.match(bloqueada,/data-pub-del="li"/);
  assert.doesNotMatch(bloqueada,/data-pub-del="er"/);
  assert.doesNotMatch(bloqueada,/data-pub-del-ficha/);
  assert.match(bloqueada,/No se puede eliminar la pieza todavía: No sé si esta publicación llegó a salir/);
  assert.match(panel(bloqueada,"threads"),/data-pub-not-sent="er"/);   // el camino para poder eliminarla sigue ahí, en su canal
  assert.doesNotMatch(panel(bloqueada,"threads"),/data-pub-en=/);     // incierto: no se reenvía hasta resolverlo
  const incompleta = fichaHtml(agruparPublicaciones([registro("in",{red:"YouTube",estado:"incompleta",retomable:true})])[0]);
  assert.doesNotMatch(incompleta,/data-pub-del=/);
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
  assert.deepEqual(logos(html).find(x=>x[0]==="tiktok"),["tiktok","TikTok: Listo para publicar"]);
  assert.match(panel(html,"tiktok"),/data-pub-en="ig" data-red="tiktok"/);
  assert.doesNotMatch(panel(html,"tiktok"),/Falta conexión|Configurar conexión/);
  assert.match(panel(html,"tiktok"),/Sale por TuCanal · @tucanal/);
  // si HOY de verdad falta, se dice (con el motivo de hoy) y se ofrece configurarla
  const falta = fichaHtml(f,{conexiones:{tiktok:{estado:"falta",motivo:"La cuenta «HT» de TikTok no está lista: autorízala en Conexiones."}}});
  assert.match(panel(falta,"tiktok"),/no está lista: autorízala en Conexiones[^]*?Configurar conexión/);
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
  assert.deepEqual(pasos.map(p=>[p.red,p.via]),[["instagram","aprobar"],["tiktok","directo"]]);   // primero la aprobación (retoma el bot)
  assert.equal(pasos[0].id,"ig");
  assert.ok(f.registros.some(r=>r.id===pasos[1].id && r.medios.some(m=>m.hash===hash)));   // el envío manual lleva el video de la pieza
  assert.ok(!pasos.some(p=>p.red==="linkedin"));                 // ya publicada
  assert.deepEqual(fuera.map(x=>x.red).sort(),["facebook","threads","youtube"]);   // apagada, incierta, falta conexión hoy
  const html = fichaHtml(f,ctx);
  assert.match(html,/data-pub-todos="li"[^>]*>Aceptar y publicar en todos los canales \(2\)/);
  assert.match(html,/Sale en Instagram, TikTok\. No sale en/);
  assert.match(html,/data-pub-reject-ficha="ig">Rechazar/);
  // sin canales listos: el botón queda deshabilitado con el motivo (nada de botones muertos)
  const solo = fichaHtml(agruparPublicaciones([li])[0],{redesBot:["linkedin"]});
  assert.match(solo,/Histórico · publicada en LinkedIn/);
  const nada = fichaHtml(agruparPublicaciones([registro("p",{red:"LinkedIn",estado:"pendiente",retomable:false})])[0],{redesBot:["linkedin"]});
  assert.match(nada,/<button class="btn pri" disabled aria-describedby="pubTodos-p">Aceptar y publicar en todos los canales<\/button>/);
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
  assert.deepEqual(vivoDeCanal(k.instagram), { fase: "fallo", motivo: "Falta autorizar la cuenta seleccionada." });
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
  const f = fichaDe(registro("YouTube", { estado: "publicada", resultado: JSON.stringify({ url: "https://youtu.be/abc" }) }), registro("Threads", { estado: "pendiente", retomable: true }), registro("Instagram", { estado: "pendiente", retomable: true, motivo: "Falta autorizar la cuenta seleccionada." }));
  const html = fichaHtml(f, { envio: { fase: "enviando", pasos: [{ id: "x", red: "threads", via: "aprobar" }], fuera: [] } });
  assert.match(html, /pub-canal-v-publicada[^]*?Publicada/); assert.match(html, /class="pub-canal-ver" href="https:\/\/youtu\.be\/abc"/);
  assert.match(html, /pub-canal-v-enviando[^]*?pub-anillo[^]*?Enviando…/); assert.match(html, /aria-busy="true"/);
  assert.match(html, /pub-canal-v-fallo[^]*?No salió/); assert.match(html, /No salió en Instagram:<\/b> Falta autorizar la cuenta seleccionada/);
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
test("TikTok sin privacidad: la ficha ofrece elegirla ahí mismo; con otra causa o ya elegida no aparece", () => {
  const sin = registro("TikTok", { estado: "sin-conexion", motivo: "Falta elegir la privacidad de TikTok." });
  const html = fichaHtml(fichaDe(registro("Instagram", { estado: "pendiente", retomable: true }), sin), { conexiones: { tiktok: { estado: "falta", motivo: "Falta la privacidad de TikTok en la tarjeta: elige una de las opciones que devuelve TikTok." } as never } });
  const p = panel(html, "tiktok");
  // 0.37.9: el selector NO ofrece valores fijos: primero consulta a TikTok y después muestra SOLO las opciones que devolvió para la cuenta
  assert.match(p, /pub-tt-priv/); assert.match(p, /Consultando a TikTok/); assert.doesNotMatch(p, /value="PUBLIC_TO_EVERYONE"/);
  opcionesTt.set("can", { estado: "ok", opciones: ["SELF_ONLY"] });
  const con = panel(fichaHtml(fichaDe(registro("Instagram", { estado: "pendiente", retomable: true }), sin), { conexiones: { tiktok: { estado: "falta", motivo: "Falta la privacidad de TikTok en la tarjeta." } as never } } as never), "tiktok");
  assert.match(con, /data-pub-tt-guardar="can"/); assert.match(con, /value="SELF_ONLY"/); assert.doesNotMatch(con, /value="PUBLIC_TO_EVERYONE"/);
  opcionesTt.set("can", { estado: "error", error: "No pude consultar a TikTok" });
  assert.match(panel(fichaHtml(fichaDe(registro("Instagram", { estado: "pendiente", retomable: true }), sin), { conexiones: { tiktok: { estado: "falta", motivo: "Falta la privacidad de TikTok en la tarjeta." } as never } } as never), "tiktok"), /No pude consultar a TikTok/);
  opcionesTt.delete("can");
  assert.doesNotMatch(panel(fichaHtml(fichaDe(registro("TikTok", { estado: "sin-conexion", motivo: "Falta autorizar la cuenta seleccionada." }))), "tiktok"), /pub-tt-priv/);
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
  assert.match(lunita, /<p id="pubJuezNo-lu" class="pub-barra-aviso" role="status">Esta pieza no pasó por el juez: si quieres algo distinto, pídelo con «Pedir un cambio»\.<\/p>/);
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
  assert.match(h3, /class="pub-barra-aviso"[^>]*>Sin observaciones del juez\.<\/p>/);
  // 4) corrección en curso: apagado, pero con el motivo a la vista (no solo para lectores de pantalla)
  const curso = fichaHtml(agruparPublicaciones([registro("cu", { red: "Producción", estado: "ajustes", motivo: "x", ciclo: { usadas: 5, max: 4, estado: "corrigiendo", siguiente: 6, enCola: false, corriendo: true, fallas: [], vueltas: [], bloqueo: "Hay una corrección en curso" } as never })])[0]);
  assert.match(curso, /<button class="btn" disabled aria-describedby="pubJuezNo-cu">Devolver al juez<\/button>/); assert.match(curso, /class="pub-barra-aviso"[^>]*>[^<]*Devolver al juez: Hay una corrección en curso\./);
});
test("0.37.7 · barra: el plan de «publicar en todos» va en fichas cortas por red (motivo al pasar el cursor), no en una frase larga; «Eliminar registro» baja a un menú «⋯» explicado", () => {
  const ig = registro("ig", { red: "Instagram", estado: "pendiente", retomable: true }), li = registro("li", { red: "LinkedIn", estado: "error", motivo: "No sé si salió", medios: [] });
  const html = fichaHtml(agruparPublicaciones([ig, li])[0], { conexiones: { instagram: { estado: "lista" } } });
  assert.match(html, /<ul class="pub-resumen"[^>]*>[^]*pub-rchip pub-rchip-ok" tabindex="0" title="Sale en Instagram al confirmar\."[^>]*>[^]*Instagram · sale/);
  assert.doesNotMatch(html.replace(/<p id="pubTodos-[^>]*class="pub-sr">[^<]*<\/p>/, ""), /No sale en LinkedIn \(/, "la frase larga solo queda para lectores de pantalla");
  assert.match(html, /class="pub-sr">Sale en Instagram[^<]*\. No sale en LinkedIn \(El envío quedó con resultado incierto/);
  assert.match(html, /pub-rchip pub-rchip-no" tabindex="0" title="El envío quedó con resultado incierto[^"]*"[^>]*>[^]*LinkedIn · no sale/);
  assert.doesNotMatch(html, />Eliminar registro</);
  const mas = html.match(/<details class="pub-mas">[^]*?<\/details>/)![0];
  assert.match(mas, /Quita esta revisión de la bandeja\. No borra el video ni lo ya publicado; pide confirmación\./); assert.match(mas, /data-pub-del="[^"]+"/);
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
