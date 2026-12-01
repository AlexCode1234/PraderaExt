---
name: Sonido y mezcla con números
description: Mezcla profesional de un video corto — sonoridad final y pico, cuántos dB va la música bajo la voz, niveles por capa de efectos, tempo de la música calculado desde la duración de las escenas, golpes en el corte, silencios, y cómo pedir música y efectos a ElevenLabs
triggers: mezcla de audio, sonoridad, lufs, ducking, música bajo la voz, niveles de efectos, tempo y cortes, bpm, prompt de música, masterización
---
El motor ya mezcla, baja la música bajo la voz y normaliza: tu trabajo es entregarle un plan que se pueda medir. Lo que sigue son los números contra los que se revisa el video.

## 1. Objetivos del máster (los mide la revisión)
- Sonoridad integrada −14 LUFS (tolerancia ±2), pico verdadero ≤ −1 dBTP (el motor normaliza a −1,5). Es el nivel al que YouTube normaliza; TikTok e Instagram no publican cifra y este nivel reproduce bien en ambas.
- Voz sobre música: ≥ 8 dB (regla `duck`); el motor apunta a 10 dB midiendo ambas pistas. Si la música tiene melodía protagonista o voces, no alcanza con bajarla: pide otra.
- Golpes en el corte: ≥ 70 % de los cortes con un golpe a ±80 ms (regla `sync`).

## 2. Capas y niveles respecto de la voz (`nivel_voz_db`)
| Capa | Qué es | Nivel | Cuántos |
|---|---|---|---|
| AMB | aire del lugar (oficina, calle, sala de servidores), en bucle | −24 a −18 | 1 por lugar |
| FOL | lo que se mueve y roza (pasos, papel, teclado) | −14 a −10 | 1 por acción visible |
| SFX | golpes, transiciones, aciertos | −8 a −4 | 1 por corte fuerte; a 0 solo el impacto único |
- Máximo 8 efectos generados por video: prioriza SFX de los cortes y el del giro, después el ambiente, al final los roces.
- Dos efectos no caen dentro de los mismos 150 ms: se tapan. El golpe del efecto (no el inicio del archivo) va en el cuadro del corte o de la acción.
- Deja de 0,2 a 0,4 s de vacío (sin efecto nuevo y con la música abajo) antes del giro o del remate: el silencio hace pesar el golpe.

## 3. Música: tempo desde el montaje
- Un corte cae en tiempo fuerte si la escena dura un número entero de pulsos. Tempo = 60 × pulsos / segundos de escena: escenas de 3 s con 6 pulsos = 120; de 2,5 s con 5 pulsos = 120; de 4 s con 8 pulsos = 120; de 3,5 s con 7 pulsos = 120. Con escenas de duración mixta, 120 calza con todo múltiplo de 0,5 s y 96 con todo múltiplo de 0,625 s.
- Curva de energía por escena: gancho alto (entra con presencia desde el primer cuadro), desarrollo bajo (deja oír la voz), giro sube, cierre resuelve. Nunca plana.
- Bajo la voz: sin voces cantadas, sin solista en el rango de la voz hablada, bombo y bajo estables. Con voz densa (más de 2,5 palabras por segundo) pide arreglo mínimo: pulso, bajo y colchón.
- La pista dura el video más 1 s (la cola se funde); el final musical cae en el último corte, no después.

## 4. Pedir música a ElevenLabs (descripción en inglés)
Orden: género y ánimo · instrumentos (3-4, nombrados) · tempo y tonalidad · estructura en orden · exclusiones.
«Minimal electronic underscore, curious and confident. Soft analog synth pulse, warm sub bass, light percussion, glassy plucks. 120 BPM, in D minor. Start with pulse and bass only, add percussion at 6 seconds, lift with plucks at 14 seconds, resolve on a single sustained chord. Instrumental only, no vocals, no lead melody.»
- Pide «instrumental only» siempre que haya locución. Indica tempo y tonalidad con número («120 BPM», «in D minor») y los cambios con el segundo en que ocurren (los de tus cortes).
- Reutiliza: la misma descripción con la misma duración no se vuelve a pagar (caché por contenido). Para una serie, misma tonalidad y tempo en todos los capítulos.

## 5. Pedir efectos (campo `en`, inglés, una línea)
Fuente + material + acción + espacio + distancia: «wooden drawer sliding open, small room, close» · «soft whoosh, fast, airy, short» · «single muted kick impact, dry» · «quiet open-plan office ambience, distant keyboards, loop».
- Duración: golpes 0,5-1 s, roces 1-4 s, ambiente lo que dura la escena en bucle (el servicio acepta 0,5-30 s).
- Un efecto por acción visible, descrito con material y fuerza. «Whoosh» genérico en todos los cortes cansa: alterna golpe seco, deslizamiento y acierto tonal según lo que se ve.

## 6. Voces
- Casting por personaje: edad aparente, timbre, ritmo, actitud. Locución de explicación: 2,3-2,8 palabras por segundo; gancho hasta 3,2; el dato importante, más lento y con 0,3 s de pausa antes.
- Una sola voz por personaje en toda la serie; si viene de la biblioteca, conserva su id.

## 7. Si mezclas fuera del motor (tarjeta Programa con ffmpeg)
```
ffmpeg -i voz.wav -i musica.mp3 -filter_complex "[1:a]volume=0.5[m];[m][0:a]sidechaincompress=threshold=0.05:ratio=8:attack=20:release=600[duck];[0:a][duck]amix=inputs=2:normalize=0,afade=t=out:st=27:d=1[mix]" -map "[mix]" mezcla.wav
ffmpeg -i mezcla.wav -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null -
ffmpeg -i mezcla.wav -af loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=-21.3:measured_TP=-4.1:measured_LRA=6.2:measured_thresh=-31.8:offset=0.4:linear=true -ar 48000 final.wav
```
Ataque corto (15-20 ms) y liberación larga (600-700 ms): la música no «respira» entre palabras. La segunda pasada usa los valores que midió la primera; fija la frecuencia de salida.

## 8. No
Música con letra bajo la locución · todo al mismo nivel · un efecto por cada cosa que se mueve · el mismo efecto en todos los cortes · música que termina antes o después del último cuadro · subir el volumen para «dar energía» (se normaliza igual: la energía viene del arreglo y del contraste).
