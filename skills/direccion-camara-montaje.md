---
name: Cámara, luz y montaje
description: Criterio de cámara, luz y montaje para una pieza dirigida: tamaños de plano y lentes, movimiento con motivo (paralaje, foco, empuje-dato, dolly-zoom, paneo-inercia, seguimiento, temblor-mano) y encuadre por escena, reglas de 180° y 30°, luz motivada, duración por energía, corte a golpe o compás, cortes J y L, match cut y respiro antes del clímax
triggers: paralaje, foco, empuje-dato, dolly-zoom, paneo-inercia, seguimiento, temblor-mano, encuadre, tamano de plano, lente, regla de 180, regla de 30, luz motivada, contraste de luz, ritmo de montaje, cortar en la accion, corte a golpe, corte j, corte l, match cut, respiro antes del climax, persecucion, escena de accion, movimiento de camara con motivo
---
## Cámara
- **Tamaño = lo que debe sentir.** General: dónde y qué escala. Medio: acción y relación. Primer plano: emoción. Detalle: la pista o la consecuencia. Cambia de escala entre escenas seguidas.
- **Lente.** 24 mm escala, 35 mm natural, 50 mm neutro, 85 mm aísla, 135 mm o más comprime. Ángulo bajo = poder; alto = fragilidad.
- **Movimiento con motivo** (revelar, seguir, tensar, separar); si no cabe en cuatro palabras, `camara` en `ninguna`. Empieza cuando algo cambia en el cuadro y luego descansa ≥ 1 s. `acercar` tensa, `alejar` revela, `izquierda`/`derecha` acompañan, `arriba`/`abajo` dan escala, `orbita` glorifica, `sacudida` solo 0,3-1 s sobre un impacto.
- **La cámara no es acción**: `movimiento-real` descuenta paneo y zoom; una escena donde solo se mueve la cámara falla. Pide siempre un sujeto que actúe.
- **Movimientos con capas** (`camara`; uno por escena, sin repetir en dos seguidas): `paralaje` sitúa, `foco` pasa del contexto al protagonista, `empuje-dato` remata una cifra, `dolly-zoom` una revelación (una vez por video), `paneo-inercia` enumera, `seguimiento` acompaña lo que se mueve, `temblor-mano` da cercanía sin texto denso.
- **Encuadre** (`encuadre`): `general` ubica, `medio` explica, `detalle` remata; cierra en `detalle` o `empuje-dato`.
- **180°**: la línea entre dos sujetos o el eje de la marcha fija el lado; para cruzarla, un plano frontal neutro. **30°**: entre dos planos del mismo sujeto, 30° o un escalón de tamaño.
- **Luz motivada**: fuente visible y dirección; una principal y un contorno, misma dirección entre planos relacionados (`atmosfera.luz`, `direccion.luz`). Miedo o duelo: clave baja y un acento. Calma: luz suave. Épica: contraluz.

## Montaje
- **Duración por energía**: acción 0,5-1,5 s, explicación 2-3,5 s, contemplación 3-5 s. El motor mide `golpes` de 2 a 3,5 s (1,2 a 1,6 con `direccion.ritmo` en `rapido` o `tira-film`).
- **Corta en la acción**, a mitad del gesto, con el movimiento hacia el mismo lado; **ancla el corte** a un golpe o compás (`dur` múltiplo de 240 ÷ `audio.musica.bpm` s).
- **J y L**: J = el sonido siguiente entra 0,2-0,5 s antes del corte (`at`); L = el anterior sigue sobre la imagen nueva.
- **Match cut**: el objeto hilo termina un plano en la forma, posición o movimiento con que empieza el otro.
- **Respiro antes del clímax**: una o dos escenas de baja densidad y el golpe más fuerte en el compás siguiente.

Basado en DirectorSKILL (MIT), reescrito.

## Trayectorias y actuación de personajes
- **Seguimiento lateral**: acompaña pasos o desplazamiento, conserva el lado de avance y el espacio de mirada. **Revelado lateral**: usa un elemento cercano como oclusión inicial, desplázate hasta descubrir al personaje. En 2D es un deslizamiento; la separación de planos es la que produce profundidad.
- **Órbita**: cambia la perspectiva alrededor de un sujeto volumétrico; usa un arco corto si debe mantener legible su cara. **Giro cenital**: la toma empieza casi vertical y rota alrededor del eje óptico. Úsalo en `capa3d` con un modelo y sin cámara ya asignada, o como instrucción para un generador que acepte una vista inicial cenital. En material 2D, parte de arte ya visto desde arriba.
- **Dirección de actores**: anota posición inicial, mirada, desplazamiento, contacto con el objeto, reacción y pose de salida por actor. Separa el movimiento del personaje del movimiento de cámara. En diálogo fija primero la voz final y usa sincronización labial en planos con boca visible; alterna esos planos con reacción, manos y ambiente. Da a cada toma una acción clara y guarda el plano de salida para dar continuidad a la toma siguiente.

En [DÁKITI a 0:30](https://www.youtube.com/watch?v=TmKh7lAwnBI&t=30s) el horizonte hace legible la escala; a [1:00](https://www.youtube.com/watch?v=TmKh7lAwnBI&t=60s) la sobreimpresión enlaza rostros y a [2:45](https://www.youtube.com/watch?v=TmKh7lAwnBI&t=165s) el perfil llena el cuadro. En VÆLUNE compara [la consola completa](https://www.youtube.com/watch?v=Nip249hBI8Y&t=4s), [la interpretación con el micrófono como utilería](https://www.youtube.com/watch?v=Nip249hBI8Y&t=23s) y [la coreografía con el escenario como referencia](https://www.youtube.com/watch?v=zh4Q8irWyrg&t=24s).
