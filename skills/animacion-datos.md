---
name: Datos que cuentan una cifra
description: Visualizaciones para video vertical que dejan UNA cifra en la memoria — qué forma usar según lo que se compara, la cifra héroe que cuenta y aterriza exacta cuando la voz la dice, barras que parten de cero, resalte único, formato chileno de números y ejemplos en canvas con el kit y en Remotion
triggers: visualización de datos, gráfico animado, gráfico de barras, cifra, porcentaje, estadística, comparación de cifras, contador animado, dataviz
---
Un gráfico de video no se explora: se entiende en 2 s. Decide primero la FRASE («A es el doble de B») y dibuja solo lo que la prueba. Las cifras salen del dossier o del guion, nunca inventadas; lo conceptual se rotula «ilustrativo».

## 1. Qué forma para qué mensaje
| Quieres decir | Forma | Regla |
|---|---|---|
| un número importa | cifra héroe 160-240 + etiqueta de 44-56 | cuenta 0,8-1,4 s y queda quieta ≥ 1 s |
| A contra B | 2 barras que crecen juntas + razón («×2,3») | misma base, mismo ancho; la ganadora en acento |
| un ranking | 3-5 barras horizontales ordenadas | una resaltada, el resto neutro al 45-60 % |
| parte de un todo | 10 × 10 puntos que se llenan, o barra única al 100 % | sin torta: en vertical se lee mal |
| cambio en el tiempo | línea que se dibuja de izquierda a derecha en 1,2-2 s | punto y etiqueta solo en el extremo; ≤ 2 series |
| antes y después | la misma barra que cambia de largo y de color | no dos gráficos separados |
Más de 5 elementos no se leen en un teléfono: agrupa en «otros» o parte en dos planos.

## 2. Honestidad y lectura
- Las barras parten de CERO y su largo es proporcional al valor: la razón de largos es la razón de las cifras. Compara por largo, no por área ni por radio.
- Etiqueta directa sobre o junto a cada barra (categoría de 44-56, valor de 64-96). Sin leyenda aparte, sin rejilla, a lo más una línea de base.
- Formato chileno: miles con punto y decimal con coma (1.234,5), espacio antes de % (78 %), moneda delante ($ 12.990). Dos cifras significativas en pantalla (2,3 millones, no 2.317.482); el número exacto lo dice la fuente en el apoyo.
- Una sola cosa en acento. Si todo resalta, nada resalta.

## 3. Movimiento con sentido
- La cifra cuenta con curva que desacelera y aterriza EXACTA en el valor (redondea el último cuadro); no «baila» después. Si la voz dice la cifra en el segundo 1,6, el conteo termina ahí ±2 cuadros.
- Las barras crecen desde la base en 14-20 cuadros con resorte suave (sobrepasan 3-5 %), escalonadas 4-5 cuadros; la resaltada entra última y remata con un pulso o un brillo que la barre.
- Después del dato, algo sigue cambiando hasta el final del plano: se acerca el encuadre a la barra ganadora, entra la razón, se llena la cuadrícula. Un gráfico terminado y quieto falla la medición de movimiento.
- El elemento de datos ocupa ≥ 50 % del ancho útil; el título del gráfico es una frase con verbo («La mitad ya paga con el teléfono»), no un rótulo («Medios de pago»).

## 4. Canvas con el kit: A contra B, la razón y la diferencia (el dato sigue cambiando hasta el final)
```js
PK.cuadro(ctx, t, w, h, paleta);
var s = w / 1080, D = [{ n: "2023", v: 31 }, { n: "2026", v: 72 }], max = 72, base = h * 0.62, alto = 620 * s, bw = 300 * s, sale = PK.ez("power3.out");
var junta = PK.EZ.io(PK.seg(t, 2.5, 3.1)), dif = PK.seg(t, 3.5, 3.9), cierre = PK.EZ.io(PK.seg(t, 4.2, 4.7));      // 2023 se mete bajo 2026 y aparece la diferencia
ctx.fillStyle = paleta.fondo; ctx.fillRect(0, 0, w, h);
PK.texto("Se duplicó en tres años", 110 * s, h * 0.2, 84 * s, paleta.texto, { frac: PK.seg(t, 0.1, 0.7) });
for (var i = 1; i >= 0; i--) {                                                                                  // primero la ganadora; la otra se dibuja encima
  var u = PK.mover(0.5 + i * 0.17, 0, 1, PK.RESORTE.suave), gana = i === 1, x = (gana ? 590 : PK.lerp(190, 590, junta)) * s, bh = alto * D[i].v / max * u;
  ctx.fillStyle = gana ? paleta.acento : PK.mezclaColor(paleta.texto, paleta.fondo, 0.4); ctx.fillRect(x, base - bh, bw, bh);
  if (gana) { ctx.globalAlpha = dif; ctx.fillStyle = paleta.acento2 || paleta.texto; ctx.fillRect(x, base - bh, bw, bh * (1 - 31 / 72)); ctx.globalAlpha = 1; }
  PK.texto(Math.round(D[i].v * Math.min(1, u)) + " %", x + bw / 2, base - bh - 28 * s, (gana ? 150 : 96) * s, gana ? paleta.acento : paleta.texto, { fuente: "display", align: "center", al: gana ? 1 : 1 - junta });
  PK.texto(D[i].n, x + bw / 2, base + 80 * s, 52 * s, paleta.texto, { align: "center", al: gana ? 0.7 : 0.7 * (1 - junta) });
}
ctx.fillStyle = paleta.texto; ctx.fillRect(150 * s, base, 780 * s, 6 * s);                                       // línea de base
PK.texto("+" + Math.round(41 * dif) + " pts", 340 * s, base - alto * 0.55 + (1 - dif) * 80 * s, 130 * s, paleta.acento2 || paleta.texto, { fuente: "display", align: "center", al: dif });
var r = sale(PK.seg(t, 1.5, 2.0));                                                                              // la razón entra tras el dato y remata al cierre
PK.texto("×" + (72 / 31).toFixed(1).replace(".", ","), w / 2, base + 300 * s - (1 - r) * 60 * s - cierre * 60 * s, (200 + 70 * cierre) * s, paleta.acento, { fuente: "display", align: "center", al: r });
```

## 5. Remotion: ranking con resalte y cifra héroe (archivo completo)
```tsx
import React from "react";
import { Zona, Contador, TextoAjustado, useEscena, resorte, progreso, springs, FUENTES } from "../../pradera/kit";
const DATOS = [{ n: "Tarjeta", v: 48 }, { n: "Teléfono", v: 31 }, { n: "Efectivo", v: 21 }], MAX = 48, GANA = 0;
export const Escena: React.FC = () => {
  const { frame, fps, u, paleta } = useEscena();
  return (<Zona gap={30 * u}>
    <TextoAjustado texto="Casi la mitad paga con tarjeta" ancho={880} />
    {DATOS.map((d, i) => { const c = resorte(frame, fps, 14 + (i === GANA ? DATOS.length : i) * 5, springs.suave), es = i === GANA;
      return (<div key={d.n} style={{ width: 880 * u, opacity: es ? 1 : 0.6 }}>
        <div style={{ fontFamily: FUENTES.cuerpo, fontSize: 50 * u, color: paleta.texto }}>{d.n} · {Math.round(d.v * Math.min(1, c))} %</div>
        <div style={{ height: 70 * u, width: 880 * u * (d.v / MAX) * c, background: es ? paleta.acento : paleta.texto, borderRadius: 12 * u }} /></div>); })}
    <div style={{ opacity: progreso(frame, 50, 12) }}><Contador valor={48} sufijo=" %" etiqueta="de las compras" retraso={50} /></div>
  </Zona>);
};
```
Con las plantillas: `<Grafico etiquetas valores resalta={i} />` para el ranking y `<Contador valor prefijo sufijo etiqueta />` para la cifra; cámbialas, no las reescribas.

## 6. No
Torta o dona · eje que no parte de cero · seis barras · leyenda con colores · cifras con cinco dígitos · conteo que termina después de la voz · gráfico quieto la mitad del plano · dos resaltes · datos sin fuente presentados como reales.
