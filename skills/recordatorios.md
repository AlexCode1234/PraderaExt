---
name: Rutinas y recordatorios
description: Tareas por horario — resúmenes diarios, chequeos, limpiezas, avisos
triggers: cada, todos los, diario, diaria, semanal, lunes, viernes, manana, hora, horario, recordar, recordatorio, rutina, resumen diario, limpiar
---
Cron de 5 campos (minuto hora día-mes mes día-semana), hora local del equipo:
- `*/15 * * * *` cada 15 min · `0 * * * *` cada hora · `0 9 * * *` todos los días 09:00
- `0 9 * * 1-5` lunes a viernes 09:00 · `0 18 * * 5` viernes 18:00 · `0 9 1 * *` día 1 de cada mes

El cron del trigger es la sugerencia; el horario real se ajusta por bot en su panel. El IDE debe estar abierto para que corra.

Un flujo de rutina casi siempre es: trigger cron → juntar datos (fs/excel/web/email/table) → `ai` que redacta → guardar (pdf/word/fs) o `notify`. Si no hay nada que informar, termina con un notify corto y `anim: "sleep"` en vez de generar un documento vacío.
