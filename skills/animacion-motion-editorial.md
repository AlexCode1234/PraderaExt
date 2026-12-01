---
name: Motion editorial y tipografía cinética
description: Texto que se lee y pega en un video vertical — tres niveles de jerarquía con tamaños medidos, cuánto dura cada rótulo según sus palabras, entradas por máscara y salidas más cortas, una idea cada 2 a 4 segundos, el golpe visual en la palabra que dice la voz, y un ejemplo en Remotion y otro en canvas con el kit
triggers: tipografía cinética, texto cinético, motion editorial, titular animado, rótulo, cita en pantalla, jerarquía tipográfica, golpe en la palabra, kinetic
---
Sirve en Remotion (kit del estudio) y en canvas (`PK.texto`). La voz completa va en los subtítulos: en pantalla va la IDEA en pocas palabras.

## 1. Jerarquía: tres niveles y nada más (lienzo de 1080 de ancho)
| Nivel | Tamaño | Uso | Máximo |
|---|---|---|---|
| Héroe | 160-240 | la cifra o la palabra que se recuerda | 1 por pantalla, ≤ 8 caracteres |
| Titular | 96-130 | la idea | 4-10 palabras, ≤ 3 líneas, ≤ 16 caracteres por línea |
| Apoyo | 44-56 | fuente, etiqueta, contexto | 1 línea; nada legible bajo 44 |
- Entre un nivel y el siguiente, razón ≥ 1,6: si dos textos miden parecido, compiten. Dos familias como máximo (display para héroe y titular, texto para apoyo).
- El acento es para UNA cosa por pantalla (la palabra o la cifra). Lo demás, color de texto; lo secundario al 55-70 % de opacidad.
- Alinea todo a un mismo eje (izquierda a 100-110 del borde, o centro) y corta líneas por sentido: nunca dejes un artículo o una preposición colgando al final.
- Zonas libres: arriba 14 %, abajo 26 % (subtítulos e interfaz de la red) y 6 % por lado.

## 2. Cuánto dura
- Lectura cómoda: 3 palabras por segundo. Quieto y legible: 0,3 s por palabra + 0,5 s, nunca menos de 1 s (titular de 6 palabras ≈ 2,3 s; una cifra sola ≈ 1 s).
- Una idea cada 2-4 s: si el plano dura más, el texto cambia de estado (se resalta una palabra, entra el dato, sale el contexto), no se queda mirando.
- Nunca dos textos nuevos a la vez: el segundo entra cuando el primero ya está quieto (≥ 6 cuadros después).

## 3. Entradas y salidas (30 fps)
- Entra por palabra o por línea desde una máscara (sube 100-110 % de su alto), 12-16 cuadros con curva que desacelera fuerte (bezier 0.05, 0.7, 0.1, 1 o `expo.out`); escalonado de 3-4 cuadros por palabra, 5-6 por línea.
- Sale en 65-75 % de lo que tardó en entrar, con curva que acelera (bezier 0.3, 0, 0.8, 0.15), hacia el lado contrario o tras la misma máscara. Una salida lenta retrasa la idea siguiente.
- Letra por letra solo en palabras de ≤ 8 letras (2 cuadros por letra). En una frase marea y no se lee.
- Escala de entrada desde 0,96, nunca desde 0. Rotación ≤ 3°. Sin rebote en texto serio; rebote suave (sobrepasa 5-8 %) solo en tono juguetón.

## 4. El golpe en la palabra
- Elige UNA palabra por frase (la cifra, el verbo o el contraste). Cuando la voz la dice, y nunca después (lo ideal: 1-2 cuadros antes), esa palabra pega: pulso de escala 1 → 1,12 → 1 en 4 + 10 cuadros, o una franja de acento que la barre en 8-12 cuadros, y las demás bajan al 55 %.
- Deja 9-15 cuadros sin texto nuevo antes del golpe: el vacío lo hace pesar. El efecto de sonido cae en el mismo cuadro.
- El golpe necesita un cambio GRANDE para que la medición de movimiento lo cuente: la franja o la barra debe cubrir ≥ 50 % del ancho útil.

## 5. Remotion (archivo completo)
```tsx
import React from "react";
import { Zona, useEscena, progreso, ease, FUENTES } from "../../pradera/kit";
const FRASE = ["El", "78 %", "ya", "usa", "IA"], GOLPE = 1, CUADRO = 34;   // la voz dice «78» en el cuadro 34
export const Escena: React.FC = () => {
  const { frame, u, paleta } = useEscena();
  const pulso = progreso(frame, CUADRO, 4) * (1 - progreso(frame, CUADRO + 4, 10)), barre = progreso(frame, CUADRO, 12, ease.inOut);
  return (<Zona gap={28 * u}>
    <div style={{ fontFamily: FUENTES.cuerpo, fontSize: 48 * u, color: paleta.texto, opacity: 0.7 * progreso(frame, 0, 12) }}>ENCUESTA 2026</div>
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "center", gap: 24 * u, width: 900 * u }}>
      {FRASE.map((p, i) => { const e = progreso(frame, 8 + i * 4, 14), es = i === GOLPE;
        return (<div key={i} style={{ overflow: "hidden", paddingBottom: 10 * u }}>
          <div style={{ fontFamily: FUENTES.titular, fontSize: (es ? 210 : 118) * u, lineHeight: 1.05, color: es ? paleta.acento : paleta.texto,
            opacity: es ? 1 : 1 - 0.45 * progreso(frame, CUADRO, 10), translate: `0 ${(1 - e) * 110}%`, scale: String(es ? 1 + 0.12 * pulso : 1) }}>{p}</div></div>); })}
    </div>
    <div style={{ width: 900 * u * barre, height: 28 * u, background: paleta.acento2, alignSelf: "flex-start", marginLeft: 90 * u }} />
  </Zona>);
};
```

## 6. Canvas con el kit (frase, golpe, segunda idea y salida: algo grande cambia cada segundo)
```js
PK.cuadro(ctx, t, w, h, paleta);
var s = w / 1080, F = ["El", "78 %", "ya", "usa", "IA"], G = 1, tg = 1.4, sale = PK.ez("expo.out"), fuera = PK.EZ.i3(PK.seg(t, 4.4, 4.75));
var sube = sale(PK.seg(t, 2.4, 2.85)), x = 110 * s, y = h * 0.44 - sube * 170 * s - fuera * h * 0.5;          // la 2.ª idea empuja a la 1.ª; al final todo sale hacia arriba
ctx.fillStyle = paleta.fondo; ctx.fillRect(0, 0, w, h);
PK.texto("ENCUESTA 2026", x, y - 250 * s, 48 * s, paleta.texto, { al: 0.7 * PK.seg(t, 0, 0.4) });
for (var i = 0; i < F.length; i++) {
  var es = i === G, e = sale(PK.seg(t, 0.27 + i * 0.13, 0.74 + i * 0.13)), pulso = es ? PK.seg(t, tg, tg + 0.13) * (1 - PK.seg(t, tg + 0.13, tg + 0.47)) : 0;
  var tam = (es ? 210 : 118) * s * (1 + 0.12 * pulso), an = PK.anchoTexto(F[i], tam, { fuente: "display" });
  if (x + an > w - 90 * s) { x = 110 * s; y += 190 * s; }
  ctx.save(); ctx.beginPath(); ctx.rect(0, y - tam, w, tam * 1.25); ctx.clip();                              // máscara: la palabra sube desde abajo
  PK.texto(F[i], x, y + (1 - e) * tam * 1.15, tam, es ? paleta.acento : paleta.texto, { fuente: "display", al: es ? 1 : 1 - 0.45 * PK.seg(t, tg, tg + 0.33) });
  ctx.restore(); x += an + 28 * s;
}
var panel = PK.EZ.io(PK.seg(t, 3.4, 3.9));                                                                   // la franja del golpe crece a panel para el cierre
ctx.fillStyle = paleta.acento2 || paleta.acento; ctx.fillRect(110 * s, y + 60 * s, 860 * s * PK.EZ.io(PK.seg(t, tg, tg + 0.4)), (28 + 250 * panel) * s);
PK.texto("y sube cada mes", 150 * s, y + 250 * s + (1 - sube) * 90 * s, 104 * s, panel > 0.5 ? paleta.fondo : paleta.texto, { fuente: "display", al: sube });
```

## 7. No
Párrafos · cuatro tamaños distintos · texto que entra mientras otro todavía se mueve · todo en acento · el golpe después de la voz · texto sobre el sujeto o en el 26 % de abajo · letras de menos de 44 · salidas tan largas como las entradas.
