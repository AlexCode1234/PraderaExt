---
name: Manga animado · continuidad entre poses
description: Convierte un plano ilustrado en acciones legibles con poses, oclusiones y sombras sincronizadas.
triggers: animación manga, manga, animatic, celdas, anime
---
Traza una acción con tres dibujos: anticipación, contacto y recuperación. Para explicar una idea, deja que los ojos lleguen primero al dato y que la pata lo señale después. Mantén inmóviles los apoyos mientras sostienen peso. Conserva tamaño de gafas, manchas, grosor de trazo y luz entre dibujos.

Separa fondo, sujeto, utilería y primer plano sólo si van a cambiar. Anima la sombra de contacto con la misma curva que la pata; la del micrófono fijo permanece anclada al tablero. En poses sustitutivas, activa una sola boca o mano por instante. Registra los puntos de apoyo en la misma cuadrícula antes del movimiento de cámara. Compara anticipación, contacto y salida con piel de cebolla, y reproduce primero sin audio para detectar deslizamiento.

Referencias de trabajo: https://docs.krita.org/en/user_manual/animation.html y https://docs.krita.org/en/reference_manual/dockers/onion_skin.html

## Celdas en el kit PK
Fondo vacío y poses PNG con alfa (GPT-Image), con el registro conservado. Tras `PK.cuadro(ctx, t, w, h, paleta)`, `PK.multiplano({ x, y, zoom }, capas)` dibuja de atrás hacia delante; cada capa `{ profundidad, dibuja }`, profundidad 0 = fija. `var c = PK.exposicion([{ cuadro: 0, src: "pose.png" }, { cuadro: 18, src: null }], t, 30)` elige UNA pose por pista (cuadros en orden, `hasta` exclusivo) y la dibujas con `if (c && c.src) PK.dibujarImagen(c.src, x, y, ancho, alto, { ajuste: "contener" })`. La boca va en su propia pista: `PK.bocaAlineacion(alineacion, t - entradaVoz)` con tiempos por carácter; sin ellos, apertura por amplitud y boca cerrada en las pausas. Expón en dos (cada 2 cuadros) la actuación y en uno (cada cuadro) la cámara y lo que cae.
