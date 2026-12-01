/**
 * Plazos de las pruebas. Se importa PRIMERO en test/harness.ts (antes que cualquier módulo de src/, que lee estas variables al cargarse).
 * Arrancar un navegador o abrir una página local puede tardar mucho con el equipo cargado (antivirus, otros programas, varios trabajadores a la vez):
 * los plazos de ARRANQUE y NAVEGACIÓN suben a 60-120 s (no se espera de más cuando todo anda bien: son techos, no pausas). Los plazos que una prueba
 * pone a propósito para comprobar que algo se detiene (p. ej. «sin respuesta en 3 s») no se tocan.
 */
process.env.PRADERA_PLAZO_PASO_MS ??= "60000";
process.env.PRADERA_NAVEGADOR_ABRIR_MS ??= "90000";
process.env.PRADERA_RENDER_STALL_MS ??= "120000";
