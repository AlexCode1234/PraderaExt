/** Mensajes visibles de una pantalla que espera una acción humana. */
const avisos = [
  /^(?:please )?verify (?:that )?you(?: are|'re) (?:a )?(?:human|real person)\b/i,
  /^(?:are you (?:a )?human|robot or human|checking your browser|complete the security check|security verification required)\b/i,
  /^(?:comprueba|verifica|confirma) que eres (?:un humano|una persona)\b/i,
  /^no soy un robot\b/i,
  /^drag (?:the )?(?:puzzle piece|slider) (?:into place|to fit)\b/i,
  /^arrastra (?:el control deslizante|la pieza del rompecabezas)\b/i,
  /^enter (?:your |the )?(?:verification|one-time) code\b/i,
  /^introduce (?:tu |el )?código de verificación\b/i,
];
export function esVerificacionVisible({ widget, texto }: { widget: boolean; texto: string }): boolean {
  if (widget) return true;
  if (texto.length >= 1500) return false;
  return texto.split(/[\r\n]+/).some(line => avisos.some(aviso => aviso.test(line.trim())));
}
