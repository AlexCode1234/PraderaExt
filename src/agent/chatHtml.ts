/**
 * El HTML del chat del agente (0.22.2), aparte del panel para poder probarlo sin IDE: se genera con un nonce y las direcciones de los dos scripts sueltos
 * (dist/pedirDatos.js = formulario de datos; dist/cargando.js = estado de carga). El chat conserva su propio estilo.
 */
import { CARGA_CSS } from "../../webview/cargando";
import { LATIDO_CSS } from "../../webview/latido";
import { BASE_VSCODE_CSS } from "../../webview/baseVscode";
import { MODELOS_CHICOS, SUGERENCIA_MODELO } from "./capacidades";

export interface ChatHtmlOpts { nonce: string; cspSource: string; pedirUri: string; cargaUri: string; /** Versión de Pradera con que se genera este HTML (el latido la compara con la del anfitrión). */ version: string }
export function chatHtml(o: ChatHtmlOpts): string {
  return /* html */ `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${o.nonce}' ${o.cspSource};">
<style>
${CARGA_CSS}
${LATIDO_CSS}
${BASE_VSCODE_CSS}
  :root{--vio-ink:#4c35c9;--vio-line:#d9cff5;--vio-soft2:#e2d9ff;--surface:#ffffff;--surface2:#f6f3ee;--stroke2:#bdb3d2;--acc-bg:#ffe9d6;--mono:ui-monospace,Consolas,monospace;--rk:1}
  .ver{font-size:11px;color:var(--mute);font-weight:500}
  .vnew{display:flex;gap:8px;align-items:center;padding:6px 14px;background:var(--vio-soft);border-bottom:1px solid var(--line);font-size:12px;flex-wrap:wrap}
  .vnew[hidden]{display:none}#weak{padding:0 14px 6px;font-size:12px}#weak[hidden]{display:none}
  :root{--bg:#fbf6ef;--card:#fffdf9;--ink:#2b2440;--mute:#7d7691;--line:#e8dfd2;--acc:#ff8a3d;--acc-ink:#8a3d06;--vio:#7a5cff;--vio-soft:#efeaff;--ok:#2f9e6f;--bad:#c2410c}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font:13px/1.5 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column;height:100vh}
  header{display:flex;gap:8px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);background:var(--card);flex-wrap:wrap}
  .brand{font-weight:800;letter-spacing:.02em;font-size:14px;display:flex;align-items:center;gap:7px}.brand i{width:10px;height:10px;border-radius:50%;background:var(--acc);display:inline-block}
  select,button,textarea,input{font:inherit;color:var(--ink);background:#fff;border:1px solid var(--line);border-radius:9px}
  select,button{height:30px;padding:0 10px;cursor:pointer}
  button:hover{border-color:#cfc3b2}button.pri{background:var(--acc);border-color:var(--acc);color:#fff;font-weight:700}button.pri:hover{filter:brightness(.96)}
  button:disabled{opacity:.5;cursor:default}button.ghost{background:transparent}
  :focus-visible{outline:2px solid var(--vio);outline-offset:1px}
  .hint{color:var(--mute);font-size:12px}
  #foco{margin:0;padding:8px 14px 10px;border-bottom:1px solid var(--line);background:var(--vio-soft);display:grid;gap:4px}#foco[hidden]{display:none}
  .foco-cab{display:flex;align-items:center;gap:8px;justify-content:space-between}.foco-cab b{font-size:13px}.foco-cab button{height:28px;min-width:28px;padding:0 8px}
  #foco .hint{margin:0}#focoSug{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
  #focoSug button{height:auto;min-height:32px;padding:4px 12px;border-radius:999px;background:#fff;border:1px solid var(--vio-line);color:var(--vio-ink);font-size:12.5px}
  #focoSug button:hover{border-color:var(--vio)}
  .chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;border:1px solid var(--line);cursor:pointer;color:var(--mute);font-size:12px;background:#fff;user-select:none}
  .chip.on{border-color:var(--vio);color:var(--ink);background:var(--vio-soft)}
  #sub{display:flex;gap:6px;align-items:center;padding:8px 14px;border-bottom:1px solid var(--line);flex-wrap:wrap}
  #msgs{flex:1;overflow:auto;padding:18px 14px;display:flex;flex-direction:column;gap:12px}
  .m{max-width:88%;padding:10px 13px;border-radius:14px;white-space:pre-wrap;overflow-wrap:anywhere}
  .u{align-self:flex-end;background:var(--vio);color:#fff;border-radius:14px 14px 4px 14px}
  .a{align-self:flex-start;background:var(--card);border:1px solid var(--line);border-radius:4px 14px 14px 14px}
  .a.err{border-color:#f0b9a0;color:var(--bad)}
  .note{align-self:center;font-size:12px;color:var(--mute);background:#fff;border:1px dashed var(--line);padding:4px 12px;border-radius:999px;max-width:92%;text-align:center}
  .note.ok{color:var(--ok);border-color:#bfe5d3}.note.warn{color:var(--bad);border-color:#f0b9a0}
  .card{align-self:flex-start;width:min(560px,94%);border:1px solid var(--line);border-radius:14px;background:var(--card);overflow:hidden;box-shadow:0 6px 18px rgba(43,36,64,.06)}
  .card h3{margin:0;padding:11px 13px;font-size:14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
  .tag{font-size:11px;color:var(--acc-ink);background:#ffe9d6;border-radius:999px;padding:1px 8px;font-weight:600}
  .card p{margin:0;padding:0 13px 8px;color:var(--mute);font-size:12px}
  .card ol{margin:0;padding:4px 13px 10px 32px}.card li{margin:4px 0}
  .k{font:600 11px ui-monospace,Consolas,monospace;padding:1px 6px;border-radius:6px;background:var(--vio-soft);color:#4c35c9}
  .k.trigger{background:#ffe9d6;color:var(--acc-ink)}.k.ai,.k.llm{background:#fde7f3;color:#a3246b}.k.notify{background:#dff5ea;color:#1c7350}.k.email,.k.web,.k.http,.k.mcp,.k.conn{background:#e0f0ff;color:#1b5a94}
  .w{color:var(--bad);font-size:11px}
  .acts{display:flex;gap:6px;padding:10px 13px;border-top:1px solid var(--line);flex-wrap:wrap;align-items:center;background:#fff}
  footer{border-top:1px solid var(--line);padding:10px 14px;background:var(--card);display:flex;flex-direction:column;gap:6px}
  textarea{width:100%;resize:none;padding:9px 11px;border-radius:11px}
  .row{display:flex;gap:8px;align-items:center}
  pre{align-self:stretch;background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px;overflow:auto;font-size:11px;max-height:40vh;white-space:pre-wrap}
  #side{position:fixed;inset:0 0 0 auto;width:min(360px,92vw);background:var(--card);border-left:1px solid var(--line);box-shadow:-12px 0 30px rgba(43,36,64,.12);display:none;flex-direction:column;z-index:5}
  #side.on{display:flex}#side h2{margin:0;padding:14px;font-size:15px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line)}
  #sideBody{overflow:auto;padding:10px 14px;display:flex;flex-direction:column;gap:8px}
  .item{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:#fff;display:flex;gap:8px;align-items:flex-start}
  .item.cur{border-color:var(--vio)}.item span{flex:1;overflow-wrap:anywhere}.item button{height:24px;padding:0 7px;font-size:11px}
  .empty{color:var(--mute);text-align:center;padding:18px 8px}
  .sug{display:flex;gap:6px;flex-wrap:wrap}
  .m.sys{align-self:stretch;max-width:100%;background:var(--vio-soft);border:1px dashed var(--line);color:var(--mute);font-size:12px;border-radius:10px}
  .m.sys pre{white-space:pre-wrap;margin:6px 0 0;max-height:260px;overflow:auto;font-size:11px}
  .pedir{padding:12px 14px}.pedir-h{margin:0 0 4px;font-size:14px}.pedir-motivo{margin:0 0 8px;color:var(--mute);padding:0}
  .pedir-row{margin:0 0 12px;display:flex;flex-direction:column;gap:5px}.pedir-lab{font-weight:600}.pedir-nombre{font:600 11px ui-monospace,Consolas,monospace;color:var(--mute)}
  .pedir-line{display:flex;gap:6px}.pedir-line input,.pedir-line select,.pedir-sitio,.pedir-alc{height:30px;padding:0 9px;width:100%}.pedir-ver{width:auto;flex:none}
  .pedir-meta{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pedir-alc{width:auto;min-width:150px}.pedir-expl{color:var(--mute);font-size:11px;flex:1;min-width:180px}
  .pedir-err{color:var(--bad);font-size:12px;margin:4px 0}.pedir-acts{padding:6px 0 0;border:0;background:transparent}.pedir-pie{font-size:11px}
  .pedir-resumen{white-space:pre-wrap;font-size:11px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px;margin:6px 0 0}.pedir.hecho .pedir-estado{color:var(--ok);margin:0;padding:0}
</style></head><body>
<header><span class="brand"><i></i>Agente de Pradera <span class="ver" id="ver" title="Versión de Pradera que está corriendo"></span></span>
  <label class="hint">Conexión <select id="conn" aria-label="Conexión de IA"></select></label>
  <label class="hint">Modelo <select id="model" aria-label="Modelo de la conexión"></select></label>
  <span style="margin-left:auto;display:flex;gap:6px">
    <button id="bConvs" class="ghost">Conversaciones</button><button id="bMem" class="ghost">Memoria</button><button id="bNew">+ Nueva</button>
  </span>
</header>
<div id="vnew" class="vnew" role="status" hidden><span id="vnewTxt"></span><button id="bReload" class="pri">Recargar ahora</button></div>
<div id="sub"><span class="hint">Herramientas MCP que puede usar:</span><span id="servers"></span><button id="bContract" class="ghost" style="margin-left:auto;height:24px;font-size:11px">Ver contrato</button></div>
<div id="weak" class="hint" hidden></div>
<section id="foco" aria-label="Cambio de plantilla" hidden><div class="foco-cab"><b id="focoTit"></b><button id="focoX" class="ghost" aria-label="Quitar este enfoque" title="Quitar este enfoque">×</button></div><p id="focoNota" class="hint"></p><div id="focoSug" role="group" aria-label="Ideas para pedir"></div></section>
<div id="opline" class="opline" role="status" aria-live="polite" hidden></div>
<div id="msgs" aria-live="polite"></div>
<footer>
  <div class="sug" id="sug"></div>
  <textarea id="in" rows="3" aria-label="Mensaje" placeholder="Cuéntame qué quieres automatizar…  (Ctrl+Enter para enviar)"></textarea>
  <div class="row"><span class="hint" id="status">listo</span><span class="hint" id="proc" hidden title="Proceso de la IA: vivo = ya arrancado, los mensajes siguientes responden más rápido; arrancando = el programa tarda unos segundos en iniciar."></span><button class="pri" id="send" style="margin-left:auto">Enviar</button></div>
</footer>
<aside id="side"><h2><span id="sideTitle"></span><button id="sideClose" class="ghost">Cerrar</button></h2><div id="sideBody"></div></aside>
<script nonce="${o.nonce}" src="${o.pedirUri}"></script>
<script nonce="${o.nonce}" src="${o.cargaUri}"></script>
<script nonce="${o.nonce}">
const vscode = acquireVsCodeApi(); const $=s=>document.querySelector(s);
let bots=[], servers=[], facts=[], convs=[], conv=0, skills=[], sideMode='';
const pedidos={}; const pedirWrap={}; const undo={}; let closeSide=false;
const CHICOS=${JSON.stringify(MODELOS_CHICOS)}; const SUGMOD=${JSON.stringify(SUGERENCIA_MODELO)};
const C=window.PraderaCarga.crearCargador({linea:()=>$('#opline')});
const VER=${JSON.stringify(o.version)};
const L=window.PraderaLatido.crearLatido({version:VER,ping:()=>vscode.postMessage({type:'ping'}),onMuerto:(mo,hv)=>window.PraderaLatido.mostrarMuerto(document,VER,mo,hv,()=>{ vscode.postMessage({type:'reabrir'}); setTimeout(()=>L.verificar(),50); }),onVivo:()=>window.PraderaLatido.ocultarMuerto(document)});
function run(op,desc,btn,msg){ L.verificar(); if(!C.iniciar(op,desc,btn||undefined)) return false; vscode.postMessage(Object.assign({op:op},msg)); return true; }
function weak(){ const c=(window.__cs||[]).find(x=>x.id===$('#conn').value); const mod=String($('#model').value||(c&&c.model)||'').toLowerCase(); const w=!!mod&&CHICOS.some(x=>mod.indexOf(x)>=0); $('#weak').hidden=!w; $('#weak').textContent=w?SUGMOD:''; }
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const SUG=['Lee mi correo cada 15 min y deja respuestas en borradores','Cuando llegue un PDF a ~/Pradera/entrada, extrae los datos a un Excel y archívalo','Cada lunes resume las facturas del mes en un PDF','Vigila el precio de una página y avísame si cambia'];
function sel(){ return servers.filter(s=>s.on).map(s=>s.name); }
function renderServers(){ $('#servers').innerHTML = servers.map((s,i)=>'<span class="chip '+(s.on?'on':'')+'" role="button" tabindex="0" data-i="'+i+'">'+esc(s.name)+'</span>').join(' ')||'<span class="hint">ninguna configurada (agrega servidores en Tools y MCP)</span>';
  document.querySelectorAll('#servers .chip').forEach(c=>c.onclick=()=>{servers[c.dataset.i].on=!servers[c.dataset.i].on;renderServers();}); }
function note(text, level){ const d=document.createElement('div'); d.className='note '+(level||''); d.textContent=text; $('#msgs').appendChild(d); $('#msgs').scrollTop=1e9; }
function ctx(){ return {connection:$('#conn').value,servers:sel(),model:$('#model').value||undefined}; }
function pintarPedir(wrap,id,pedido,estado,resumen){ wrap.innerHTML=''; pedirWrap[id]=wrap; wrap.appendChild(window.PraderaPedir.render(document,pedido,{estado:estado,resumen:resumen,
  onGuardar:function(v,a,s){ run('pedir:'+id,'guardar los datos y seguir',null,Object.assign({type:'pedirGuardar',id:id,valores:v,alcances:a,sitios:s},ctx())); },
  onOmitir:function(){ run('omitir:'+id,'seguir sin esos datos',null,Object.assign({type:'pedirOmitir',id:id},ctx())); } })); }
function add(msg){
  const box=$('#msgs'); const ex=msg.extra||{};
  if(ex.informe){ const dt=document.createElement('details'); dt.className='m sys'; const sm=document.createElement('summary'); sm.textContent='Informe de la página que miró el agente (solo lectura)'; const pr=document.createElement('pre'); pr.textContent=msg.text; dt.appendChild(sm); dt.appendChild(pr); box.appendChild(dt); box.scrollTop=box.scrollHeight; return; }
  const d=document.createElement('div'); d.className='m '+(msg.role==='user'?'u':'a')+(msg.error&&!msg.flow?' err':''); d.textContent=msg.text; box.appendChild(d);
  if(ex.pedir){ const wrap=document.createElement('div'); wrap.className='card'; wrap.id='pedir-'+msg.id; pedidos[msg.id]=ex.pedir.pedido; pintarPedir(wrap,msg.id,ex.pedir.pedido,ex.pedir.estado,ex.pedir.resumen); box.appendChild(wrap); }
  if(ex.sesion){ const c=document.createElement('div'); c.className='card'; const h=document.createElement('h3'); h.textContent='Iniciar sesión en '+(function(){try{return new URL(ex.sesion.url).hostname;}catch(e){return ex.sesion.url;}})(); const p=document.createElement('p'); p.textContent='Perfil de navegador: '+ex.sesion.perfil+'. Tú escribes; Pradera no guarda tu clave.'; const a=document.createElement('div'); a.className='acts'; const bt=document.createElement('button'); bt.className='pri'; bt.textContent='Abrir para iniciar sesión'; bt.onclick=function(){ run('sesion:'+msg.id,'abrir la ventana de inicio de sesión',bt,{type:'abrirSesion',id:msg.id}); }; a.appendChild(bt); c.appendChild(h); c.appendChild(p); c.appendChild(a); box.appendChild(c); }
  if(msg.flow){ const f=msg.flow; const c=document.createElement('div'); c.className='card';
    c.innerHTML='<h3>'+esc(f.name)+' <span class="tag">v'+f.version+' · '+f.steps.length+' pasos · válida</span></h3>'+(f.description?'<p>'+esc(f.description)+'</p>':'')
      +'<ol>'+f.steps.map(s=>'<li><span class="k '+esc(s.kind)+'">'+esc(s.kind)+(s.op?'.'+esc(s.op):s.trigger?'.'+esc(s.trigger):'')+'</span> '+esc(s.title)+(s.writes?' <span class="w">escribe</span>':'')+'</li>').join('')+'</ol>'
      +'<div class="acts"><button class="pri" data-act="import">Guardar plantilla</button><select data-act="assign" aria-label="Asignar a"><option value="">Sin asignar</option>'+bots.map(b=>'<option value="'+b.id+'">Asignar a '+esc(b.name)+'</option>').join('')+'<option value="__new__">Asignar a un bot nuevo</option></select><button data-act="dry" class="ghost">Ver plan</button><button data-act="json" class="ghost">JSON</button></div>';
    const bi=c.querySelector('[data-act=import]'); bi.onclick=()=>run('import:'+msg.id,'guardar la plantilla',bi,{type:'import',id:msg.id,assignTo:c.querySelector('[data-act=assign]').value||undefined});
    c.querySelector('[data-act=json]').onclick=()=>vscode.postMessage({type:'showJson',id:msg.id});
    c.querySelector('[data-act=dry]').onclick=()=>vscode.postMessage({type:'dryRun',id:msg.id});
    box.appendChild(c); }
  else if(msg.error&&msg.role==='agent'&&msg.error!=='conexión'){ note('La plantilla venía con un problema: '+msg.error+'. Pídele que la corrija.','warn'); }
  if(msg.mcp){ const c=document.createElement('div'); c.className='card';
    c.innerHTML='<h3>Servidor MCP sugerido: '+esc(msg.mcp.name)+'</h3><p>'+esc(JSON.stringify(msg.mcp.config))+'</p><div class="acts"><button class="pri">Agregar servidor</button></div>';
    const bm=c.querySelector('button'); bm.onclick=()=>run('addMcp:'+msg.id,'agregar el servidor MCP',bm,{type:'addMcp',id:msg.id}); box.appendChild(c); }
  box.scrollTop=box.scrollHeight;
}
function renderSide(){ const b=$('#sideBody');
  if(sideMode==='mem'){ $('#sideTitle').textContent='Memoria del agente';
    b.innerHTML='<div class="hint">Hechos que el agente recuerda entre conversaciones. Se guardan en una base SQLite local.</div>'+(facts.map(f=>'<div class="item"><span>'+esc(f.text)+'</span><button data-id="'+f.id+'">Olvidar</button></div>').join('')||'<div class="empty">Aún no recuerda nada. Lo irá aprendiendo, o agrégalo tú.</div>')
      +'<div class="row"><input id="newFact" placeholder="Ej: mis facturas están en D:/Finanzas" style="flex:1;height:30px;padding:0 9px"><button id="addFact">Agregar</button></div>'
      +'<div class="hint" style="margin-top:8px">Skills cargadas</div>'+skills.map(s=>'<div class="item"><span><b>'+esc(s.name)+'</b><br><span class="hint">'+esc(s.description)+'</span></span></div>').join('');
    b.querySelectorAll('[data-id]').forEach(x=>x.onclick=()=>run('forget:'+x.dataset.id,'olvidar el dato',x,{type:'forget',id:+x.dataset.id}));
    const addF=()=>{const v=b.querySelector('#newFact').value.trim(); if(v) run('addFact','guardar el dato',b.querySelector('#addFact'),{type:'remember',text:v});};
    b.querySelector('#addFact').onclick=addF; b.querySelector('#newFact').onkeydown=e=>{if(e.key==='Enter')addF();};
  } else { $('#sideTitle').textContent='Conversaciones';
    b.innerHTML=convs.map(c=>'<div class="item '+(c.id===conv?'cur':'')+'"><span role="button" tabindex="0" data-open="'+c.id+'" style="cursor:pointer"><b>'+esc(c.title)+'</b><br><span class="hint">'+c.messages+' mensajes · '+esc(String(c.updatedAt).slice(0,16).replace('T',' '))+'</span></span><button data-del="'+c.id+'">Borrar</button></div>').join('')||'<div class="empty">Sin conversaciones.</div>';
    b.querySelectorAll('[data-open]').forEach(x=>x.onclick=()=>{ closeSide=true; if(!run('open:'+x.dataset.open,'abrir la conversación',x,{type:'openConv',id:+x.dataset.open})) closeSide=false; });
    b.querySelectorAll('[data-del]').forEach(x=>x.onclick=()=>borrar(+x.dataset.del));
  } }
function borrar(id){ const snap=convs.slice(), op='del:'+id; if(!run(op,'eliminar la conversación',null,{type:'deleteConv',id:id})) return; undo[op]=()=>{ convs=snap; if($('#side').classList.contains('on')) renderSide(); }; convs=convs.filter(c=>c.id!==id); renderSide(); }
function renderHistory(history){
  const m={history:history};
    $('#msgs').innerHTML=''; if(!m.history.length){ const d=document.createElement('div'); d.className='m a'; d.textContent='Hola. Cuéntame qué tarea repetitiva quieres sacarte de encima y te armo el flujo para un bot: correo, carpetas, Excel, PDF, Word, páginas web, lo que sea. Recuerdo lo que me vayas contando.'; $('#msgs').appendChild(d); }
    m.history.forEach(add);
    $('#sug').innerHTML=m.history.length?'':SUG.map(s=>'<span class="chip" role="button" tabindex="0">'+esc(s)+'</span>').join(''); document.querySelectorAll('#sug .chip').forEach(c=>c.onclick=()=>{ $('#in').value=c.textContent; $('#in').focus(); });
}
function openSide(mode){ sideMode=mode; renderSide(); $('#side').classList.add('on'); }
window.addEventListener('message',e=>{ const m=e.data;
  if(m.type==='init'){ bots=m.bots; const prev=new Set(sel()); servers=m.servers.map(s=>({...s,on:prev.has(s.name)})); facts=m.facts; convs=m.conversations; conv=m.conv; skills=m.skills; renderServers();
    $('#conn').innerHTML=m.connections.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+(c.found?'':' (no disponible)')+'</option>').join(''); $('#conn').value=m.connection; fillModels(m.connections);
    renderHistory(m.history); weak();
    if($('#side').classList.contains('on')) renderSide(); }
  if(m.type==='pong') L.pong(m.v);
  if(m.type==='message'){ $('#sug').innerHTML=''; add(m.msg); }
  if(m.type==='conv'){ conv=m.conv; convs=m.conversations; if(m.history){ renderHistory(m.history); } if(closeSide){ closeSide=false; $('#side').classList.remove('on'); } else if($('#side').classList.contains('on')) renderSide(); }
  if(m.type==='fallo'){ conv=m.conv; convs=m.conversations; if($('#side').classList.contains('on')) renderSide(); delete undo[m.op]; C.error(m.error); }
  if(m.type==='fin'){ C.fin(m.op,m.ok,m.error); if(!m.ok){ closeSide=false; if(undo[m.op]) undo[m.op](); const w=m.op.indexOf('pedir:')===0&&pedirWrap[+m.op.slice(6)]; if(w&&w.firstChild&&w.firstChild.terminar) w.firstChild.terminar(m.error); } delete undo[m.op]; }
  if(m.type==='conns'){ const cur=$('#conn').value; $('#conn').innerHTML=m.connections.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+(c.found?'':' (no disponible)')+'</option>').join(''); $('#conn').value=[...$('#conn').options].some(o=>o.value===cur)?cur:m.connection; fillModels(m.connections); }
  if(m.type==='version'){ $('#ver').textContent='v'+m.actual; $('#vnew').hidden=!m.nueva; $('#vnewTxt').textContent=m.nueva?'Hay una versión más nueva instalada ('+m.nueva+'). Recarga la ventana para usarla.':''; }
  if(m.type==='busy'){ if(m.busy) C.iniciar('send','la respuesta de la IA',$('#send')); else C.fin('send',true); $('#status').textContent=m.busy?(m.label||'pensando…'):'listo'; }
  if(m.type==='proceso'){ const p=$('#proc'); p.hidden=false; p.textContent=m.estado==='vivo'?'· proceso vivo':'· arrancando'; p.dataset.estado=m.estado; }
  if(m.type==='note') note(m.text,m.level);
  if(m.type==='pedirHecho'){ const w=document.getElementById('pedir-'+m.id); if(w&&pedidos[m.id]) pintarPedir(w,m.id,pedidos[m.id],m.estado,m.resumen); }
  if(m.type==='facts'){ facts=m.facts; if(sideMode==='mem') renderSide(); }
  if(m.type==='prefill'){ $('#in').value=m.text; $('#in').focus(); const l=$('#in').value.length; try{ $('#in').setSelectionRange(l,l); }catch(e){} }
  if(m.type==='foco'){ const f=m.foco; $('#focoTit').textContent='Cambiando la plantilla «'+f.plantilla+'» de '+f.bot; $('#focoNota').textContent=f.deFabrica?'Es una plantilla de fábrica: el agente trabaja en una copia propia de '+f.bot+' y no toca la de fábrica. Escribe qué quieres cambiar o elige una idea.':'Escribe qué quieres cambiar o elige una idea; el agente trabaja sobre esa plantilla.'; $('#focoSug').innerHTML=''; f.sugerencias.forEach(function(t){ const b=document.createElement('button'); b.type='button'; b.textContent=t; b.onclick=function(){ const v=$('#in').value, k='Lo que quiero cambiar:', i=v.indexOf(k); const base=i>=0?v.slice(0,i+k.length)+' ':(v&&v.slice(-1)!==' '?v+' ':v); $('#in').value=base+t; $('#in').focus(); }; $('#focoSug').appendChild(b); }); $('#foco').hidden=false; }
  if(m.type==='contract'){ cerrarContrato(); const b=document.createElement('section'); b.id='contractBox'; b.setAttribute('aria-label','Contrato del agente'); b.tabIndex=-1; b.style.cssText='align-self:stretch;display:flex;flex-direction:column;gap:4px';
    const h=document.createElement('div'); h.style.cssText='display:flex;justify-content:space-between;align-items:center'; const t=document.createElement('b'); t.textContent='Contrato'; const x=document.createElement('button'); x.type='button'; x.className='ghost'; x.id='contractClose'; x.setAttribute('aria-label','Cerrar contrato'); x.textContent='×'; x.style.cssText='height:24px;min-width:28px'; x.onclick=cerrarContrato; h.appendChild(t); h.appendChild(x);
    const p=document.createElement('pre'); p.textContent=m.text; b.appendChild(h); b.appendChild(p); $('#msgs').appendChild(b); $('#msgs').scrollTop=1e9; b.focus(); }
});
function fillModels(cs){ cs=cs||window.__cs||[]; window.__cs=cs; const c=cs.find(x=>x.id===$('#conn').value), ms=(c&&c.models)||[]; $('#model').innerHTML='<option value="">'+esc('El de la conexión'+(c&&c.model?' ('+c.model+')':''))+'</option>'+ms.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.label||x.id)+'</option>').join(''); $('#model').parentElement.hidden=!ms.length; weak(); }
function send(){ const t=$('#in').value.trim(); if(!t||$('#send').disabled) return; if(C.activo('send')) return; $('#in').value=''; run('send','la respuesta de la IA',$('#send'),{type:'send',text:t,connection:$('#conn').value,servers:sel(),model:$('#model').value||undefined}); }
$('#focoX').onclick=function(){ $('#foco').hidden=true; $('#in').focus(); }; $('#send').onclick=send; $('#in').addEventListener('keydown',e=>{ if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)) send(); });
$('#conn').onchange=()=>{ vscode.postMessage({type:'connection',id:$('#conn').value}); fillModels(); }; $('#model').onchange=weak;
function cerrarContrato(){ const b=document.getElementById('contractBox'); if(!b) return false; b.remove(); return true; }
$('#bContract').onclick=()=>{ if(cerrarContrato()) return; run('contract','armar el contrato (sondea los servidores MCP marcados)',$('#bContract'),{type:'showContract',servers:sel()}); };      // alterna: un segundo clic lo cierra; nunca hay dos contratos abiertos
const sideAbierto=modo=>$('#side').classList.contains('on')&&sideMode===modo;      // alterna: el mismo botón con el cuadro abierto lo cierra
$('#bMem').onclick=()=>{ if(sideAbierto('mem')){ $('#side').classList.remove('on'); return; } openSide('mem'); run('mem','cargar la memoria',$('#bMem'),{type:'listarMem'}); }; $('#bConvs').onclick=()=>{ if(sideAbierto('convs')){ $('#side').classList.remove('on'); return; } openSide('convs'); run('convs','cargar las conversaciones',$('#bConvs'),{type:'listarConvs'}); }; $('#sideClose').onclick=()=>$('#side').classList.remove('on');
$('#bNew').onclick=()=>{ const snap=convs.slice(); if(!run('newConv','crear la conversación',$('#bNew'),{type:'newConv'})) return; undo.newConv=()=>{ convs=snap; if($('#side').classList.contains('on')) renderSide(); }; convs=[{id:-1,title:'Nueva conversación',messages:0,updatedAt:new Date().toISOString()}].concat(convs); if($('#side').classList.contains('on')) renderSide(); };
$('#bReload').onclick=()=>run('reload','recargar la ventana',$('#bReload'),{type:'recargar'});
window.addEventListener('focus',()=>{ L.verificar(); vscode.postMessage({type:'version'}); });
document.addEventListener('click',e=>{ const t=e.target; const c=document.getElementById('contractBox'); if(c&&!c.contains(t)&&t.id!=='bContract') cerrarContrato(); });      // clic fuera cierra el contrato (Conversaciones y Memoria ya cierran con «Cerrar», Escape y su botón)
document.addEventListener('keydown',e=>{ if(e.key==='Escape'){ if(cerrarContrato()) return; $('#side').classList.remove('on'); } if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('[role=button]')){ e.preventDefault(); e.target.click(); } });
vscode.postMessage({type:'ready'}); L.verificar();
</script></body></html>`;
}
