import assert from 'node:assert/strict';
import {presupuestoDelJuez, presupuestoLlamadasDeCorrecciones, LLAMADAS_DIRECTOR_POR_CORRECCION} from '../src/runner/produccion/episodio';
import {MAX_CORRECCIONES_MONTAJE, filtroReloj, fuenteReloj} from '../src/runner/produccion/juezMontaje';
import {edicionesDeMovimiento} from '../src/runner/produccion/produccion';
import type {MovimientoReal} from '../src/runner/video';
// El juez tiene reserva propia: primer dictamen + uno por corrección, cada uno con su reintento. No depende del tope de la tarjeta.
const reserva=presupuestoDelJuez();
assert.equal(MAX_CORRECCIONES_MONTAJE,4);
assert.equal(reserva.usadas,0);
assert.ok(reserva.max>=1+MAX_CORRECCIONES_MONTAJE);
assert.equal(reserva.max,2*(1+MAX_CORRECCIONES_MONTAJE));
assert.notEqual(presupuestoDelJuez(),reserva);
// Las correcciones de voz/guion/subtítulo que el juez manda a un director tienen reserva propia (no restan a la preproducción ni a la del juez): 8 llamadas por corrección.
const reservaDirectores=presupuestoLlamadasDeCorrecciones();
assert.equal(reservaDirectores.max,LLAMADAS_DIRECTOR_POR_CORRECCION*MAX_CORRECCIONES_MONTAJE);
assert.equal(reservaDirectores.usadas,0);
assert.notEqual(presupuestoLlamadasDeCorrecciones(),reservaDirectores);
// Reloj de la hoja del juez: con fuente explícita no depende de Fontconfig (en Windows drawtext sin fontfile tumba ffmpeg).
assert.equal(fuenteReloj(f=>f.endsWith('segoeui.ttf'),'win32','D:\\Win'),'D:\\Win\\Fonts\\segoeui.ttf');
assert.equal(fuenteReloj(()=>false,'win32'),undefined);
assert.equal(fuenteReloj(f=>f.includes('DejaVuSans'),'linux'),'/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf');
assert.equal(filtroReloj('C:\\Windows\\Fonts\\arial.ttf'),"drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='%{pts\\:hms}':fontsize=15:fontcolor=white:box=1:boxcolor=black@0.85:x=3:y=3");
assert.equal(filtroReloj(undefined).startsWith("drawtext=text='%{pts"),true);
const escena=(n:number,real:number)=>({escena:n,formato:'clip',dur:5,pares:12,activos:Math.round(12*real),real,residual:0,bruto:0});
const m:MovimientoReal={escenas:[escena(4,.87),escena(5,.08),escena(6,.31)],soloCamara:[5,6],pctTiempo:31.5,ok:false,umbral:.02,paso:.4,dt:.2};
assert.deepEqual(edicionesDeMovimiento(m).map(e=>e.escena),[5,6]);
assert.match(edicionesDeMovimiento(m)[0].edicion,/8 %/);
assert.deepEqual(edicionesDeMovimiento({...m,ok:true}),[]);
assert.deepEqual(edicionesDeMovimiento(undefined),[]);
console.log('Reserva propia del juez para 4 correcciones; reloj con fuente explicita; correccion dirigida a escenas 5 y 6.');
