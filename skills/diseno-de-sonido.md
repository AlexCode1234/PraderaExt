---
name: Diseño de sonido para video dirigido
description: Criterio para planear el sonido de una pieza dirigida: capas, prompt de cada efecto, impactos, recetas de moto, metal, espadas y ambientes, niveles respecto de la voz y silencio reportado
triggers: diseno de sonido, capas de sonido, foley, prompt de efecto, efecto de sonido de moto, sonido de impacto, sonido de espada, ambiente en loop, mezcla de audio, ducking, plan de sonido, audio.sonido
---
Cada acción que se ve necesita su sonido en su cuadro. Los campos (`audio.sonido`, `audio.musica`) los trae el prompt del Director; aquí va el criterio.

**Capas.** `capa` es AMB, FOL o SFX. RT (tono de sala) es un AMB con `loop` que nunca calla. AMB da lugar y hora; FOL, cuerpo y objeto (pasos, tela, armadura); SFX, golpes y puntuales; MUS vive en `audio.musica`. RT y AMB cruzan los cortes; FOL y SFX caen sobre la acción.

**Prompt de un efecto** (inglés, hasta 60 caracteres por campo): `fuente` + `material` + `accion` + `espacio` + `distancia` + `intensidad`; la cola va dentro de `espacio` («stone hall, long tail»). Un evento por efecto, sin artistas.

**Impacto grande en 4 capas**, con el mismo `at`: transiente (chasquido seco), cuerpo (el material), cola (reverberación) y sub (golpe grave). Solo en el golpe principal.

**Recetas** (fuente · acción · espacio):
- Moto en ralentí: `motorcycle engine` · `idles, low rumble` · `open road`, AMB con `loop`. Aceleración: `sport motorcycle` · `revs up, rising pitch`. Cambio de marcha: `motorcycle gearbox` · `clunk, engine dips`.
- Paso con Doppler: `sport motorcycle` · `passes by fast, doppler shift` · `open highway`, con el punto más cercano sobre el corte.
- Metal: `steel blade` · `scrapes along armor plate` (raspón); `steel sword` · `hits steel shield, ringing` (golpe); `metal sheet` · `hums after impact` (vibración, `soft`).
- Armaduras y espadas: `plate armor` · `footsteps, creaking joints` (FOL, `stone hall`); `steel sword` · `unsheathes from leather scabbard`.
- Ambiente en `loop`: viento, lluvia, fuego o multitud sin eventos puntuales.

```json sonido
[{"escena":1,"capa":"AMB","fuente":"motorcycle engine","material":"steel exhaust","accion":"idles, low rumble","espacio":"open road","distancia":"mid","intensidad":"soft","nivel_voz_db":-22,"loop":true},{"escena":2,"capa":"SFX","fuente":"sport motorcycle","material":"asphalt","accion":"passes by fast, doppler shift","espacio":"open highway","distancia":"close","intensidad":"hard","nivel_voz_db":-8,"at":4.2}]
```

**Niveles** (`nivel_voz_db`): AMB de -24 a -18, FOL de -18 a -12, SFX de -12 a -6. La voz manda: `audio.musica.ganancia` baja y `energia` baja en las `secciones` con voz; la hoja pide la voz 8 dB sobre la música (`duck`) y unos -14 LUFS (`lufs`), sin tocar la voz.

**Sin sonido adecuado = silencio reportado.** Si no puedes nombrar fuente, material y acción, no rellenes con un efecto genérico: acepta el aviso `sfx-faltante`.

Base: DirectorSKILL y Clipwing real-sfx (MIT); recetas propias.
