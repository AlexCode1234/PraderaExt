/**
 * Registro de baterías de la suite (el cuerpo de motor/video/conocimiento vive en test/base.ts; cada lote en su archivo test/<lote>.ts).
 * Pruebas entrada→salida del motor, sin IDE: `npm test` (en paralelo, test/correr.mjs) o `npm run test:serie`.
 */
import "./entorno";
import * as path from "node:path";
import { controlTests } from "./control";
import { conectoresTests } from "./conectores";
import { audioTests } from "./audio";
import { ocrTests } from "./ocr";
import { seguridadTests } from "./seguridad";
import { editorTests } from "./editor";
import { temasTests } from "./temas";
import { codigoTests } from "./codigo";
import { guionesTests } from "./guiones";
import { lote018Tests } from "./lote018";
import { objetivoTests } from "./objetivo";
import { objetivoRutasTests } from "./objetivo-rutas";
import { linkedinTests } from "./linkedin";
import { metaTests } from "./meta";
import { praderasTests } from "./praderas";
import { observaTests } from "./observa";
import { dashboardsTests } from "./dashboards";
import { marcasTableroTests } from "./marcas-tablero";
import { modoLimpioTests } from "./modo-limpio";
import { lienzoTests } from "./lienzo";
import { navegacionTests } from "./navegacion";
import { conexionesCliTests } from "./conexiones-cli";
import { probarConexionTests } from "./probar-conexion";
import { plantillasCajonTests } from "./plantillas-cajon";
import { anchosTests } from "./anchos";
import { retomarTests } from "./retomar";
import { entradasTests } from "./entradas";
import { elevenLabsTests, formatosImagenTests, publicacionWebTests, higieneTests } from "./elevenlabs";
import { direccionTests, direccionParte1Director, direccionParte3, direccionParte5 } from "./direccion";
import { historiasTests, historiasParte3 } from "./historias";
import { rotacionTests } from "./rotacion";
import { sonidoTests } from "./sonido";
import { navegadorTests } from "./navegador";
import { redesWebTests } from "./redes-web";
import { chatTests } from "./chat";
import { cliVivoTests } from "./cli-vivo";
import { panelMarkupTests } from "./panel-markup";
import { baseTests, baseVideoTests, baseKbTests } from "./base";
import { type Bateria, correrHarness } from "./medidor";

const root = path.resolve(__dirname, "..", "..");

/** Registro de baterías: nombre (el que acepta test:rapido), archivo fuente, función. El orden es el de la corrida en serie. */
const BATERIAS: Bateria[] = [
  { nombre: "base", archivo: "test/base.ts", fn: baseTests },
  { nombre: "base-video", archivo: "test/base.ts", fn: baseVideoTests },
  { nombre: "base-kb", archivo: "test/base.ts", fn: baseKbTests },
  { nombre: "control", archivo: "test/control.ts", fn: (ok, eq, tmp, root) => controlTests(ok, eq, tmp, root) },
  { nombre: "seguridad", archivo: "test/seguridad.ts", fn: (ok, eq, tmp, root) => seguridadTests(ok, eq) },
  { nombre: "editor", archivo: "test/editor.ts", fn: (ok, eq, tmp, root) => editorTests(ok, eq, root) },
  { nombre: "ocr", archivo: "test/ocr.ts", fn: (ok, eq, tmp, root) => ocrTests(ok, eq, tmp, root) },
  { nombre: "audio", archivo: "test/audio.ts", fn: (ok, eq, tmp, root) => audioTests(ok, eq, tmp, root) },
  { nombre: "temas", archivo: "test/temas.ts", fn: (ok, eq, tmp, root) => temasTests(ok, eq, tmp, root) },
  { nombre: "guiones", archivo: "test/guiones.ts", fn: (ok, eq, tmp, root) => guionesTests(ok, eq, tmp, root) },
  { nombre: "eleven-labs", archivo: "test/elevenlabs.ts", fn: (ok, eq, tmp, root) => elevenLabsTests(ok, eq, tmp, root) },
  { nombre: "formatos-imagen", archivo: "test/elevenlabs.ts", fn: (ok, eq, tmp, root) => formatosImagenTests(ok, eq, tmp, root) },
  { nombre: "publicacion-web", archivo: "test/elevenlabs.ts", fn: (ok, eq, tmp, root) => publicacionWebTests(ok, eq, tmp, root) },
  { nombre: "higiene", archivo: "test/elevenlabs.ts", fn: (ok, eq, tmp, root) => higieneTests(ok, eq, tmp, root) },
  { nombre: "conectores", archivo: "test/conectores.ts", fn: (ok, eq, tmp, root) => conectoresTests(ok, eq, tmp, root) },
  { nombre: "codigo", archivo: "test/codigo.ts", fn: (ok, eq, tmp, root) => codigoTests(ok, eq, tmp, root) },
  { nombre: "lote018", archivo: "test/lote018.ts", fn: (ok, eq, tmp, root) => lote018Tests(ok, eq, tmp, root) },
  { nombre: "objetivo", archivo: "test/objetivo.ts", fn: (ok, eq, tmp, root) => objetivoTests(ok, eq, tmp, root) },
  { nombre: "objetivo-rutas", archivo: "test/objetivo-rutas.ts", fn: (ok, eq, tmp, root) => objetivoRutasTests(ok, eq, tmp, root) },
  { nombre: "praderas", archivo: "test/praderas.ts", fn: (ok, eq, tmp, root) => praderasTests(ok, eq, tmp, root) },
  { nombre: "observa", archivo: "test/observa.ts", fn: (ok, eq, tmp, root) => observaTests(ok, eq, tmp, root) },
  { nombre: "dashboards", archivo: "test/dashboards.ts", fn: (ok, eq) => dashboardsTests(ok, eq) },
  { nombre: "marcas-tablero", archivo: "test/marcas-tablero.ts", fn: (ok, eq) => marcasTableroTests(ok, eq) },
  { nombre: "modo-limpio", archivo: "test/modo-limpio.ts", fn: (ok, eq) => modoLimpioTests(ok, eq) },
  { nombre: "lienzo", archivo: "test/lienzo.ts", fn: (ok, eq, tmp, root) => lienzoTests(ok, eq, tmp, root) },
  { nombre: "navegacion", archivo: "test/navegacion.ts", fn: (ok, eq, tmp, root) => navegacionTests(ok, eq, tmp, root) },
  { nombre: "conexiones-cli", archivo: "test/conexiones-cli.ts", fn: (ok, eq, tmp, root) => conexionesCliTests(ok, eq, tmp, root) },
  { nombre: "probar-conexion", archivo: "test/probar-conexion.ts", fn: (ok, eq, tmp, root) => probarConexionTests(ok, eq, tmp, root) },
  { nombre: "plantillas-cajon", archivo: "test/plantillas-cajon.ts", fn: (ok, eq, tmp, root) => plantillasCajonTests(ok, eq, tmp, root) },
  { nombre: "anchos", archivo: "test/anchos.ts", fn: (ok, eq, tmp, root) => anchosTests(ok, eq, tmp, root) },
  { nombre: "retomar", archivo: "test/retomar.ts", fn: (ok, eq, tmp, root) => retomarTests(ok, eq, tmp, root) },
  { nombre: "entradas", archivo: "test/entradas.ts", fn: (ok, eq, tmp, root) => entradasTests(ok, eq, tmp, root) },
  { nombre: "linkedin", archivo: "test/linkedin.ts", fn: (ok, eq, tmp, root) => linkedinTests(ok, eq, tmp, root) },
  { nombre: "meta", archivo: "test/meta.ts", fn: (ok, eq, tmp, root) => metaTests(ok, eq, tmp, root) },
  { nombre: "direccion", archivo: "test/direccion.ts", fn: (ok, eq, tmp, root) => direccionTests(ok, eq, tmp, root) },
  { nombre: "direccion-director", archivo: "test/direccion.ts", fn: (ok, eq, tmp, root) => direccionParte1Director(ok, eq, tmp, root) },
  { nombre: "direccion-022", archivo: "test/direccion.ts", fn: (ok, eq, tmp, root) => direccionParte3(ok, eq, tmp, root) },
  { nombre: "direccion-0221", archivo: "test/direccion.ts", fn: (ok, eq, tmp, root) => direccionParte5(ok, eq, tmp, root) },
  { nombre: "rotacion", archivo: "test/rotacion.ts", fn: (ok, eq, tmp, root) => rotacionTests(ok, eq, tmp, root) },
  { nombre: "historias", archivo: "test/historias.ts", fn: (ok, eq, tmp, root) => historiasTests(ok, eq, tmp, root) },
  { nombre: "historias-022", archivo: "test/historias.ts", fn: (ok, eq, tmp, root) => historiasParte3(ok, eq, tmp, root) },
  { nombre: "sonido", archivo: "test/sonido.ts", fn: (ok, eq, tmp, root) => sonidoTests(ok, eq, tmp, root) },
  { nombre: "navegador", archivo: "test/navegador.ts", fn: (ok, eq, tmp, root) => navegadorTests(ok, eq, tmp, root) },
  { nombre: "redes-web", archivo: "test/redes-web.ts", fn: (ok, eq, tmp) => redesWebTests(ok, eq, tmp) },
  { nombre: "panel-markup", archivo: "test/panel-markup.ts", fn: (ok, eq, tmp, root) => panelMarkupTests(ok, eq, tmp, root) },
  { nombre: "chat", archivo: "test/chat.ts", fn: (ok, eq, tmp, root) => chatTests(ok, eq, tmp, root) },
  { nombre: "cli-vivo", archivo: "test/cli-vivo.ts", fn: (ok, eq, tmp, root) => cliVivoTests(ok, eq, tmp, root) },
];

correrHarness(BATERIAS, root);
