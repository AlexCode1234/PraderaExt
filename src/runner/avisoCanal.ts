/**
 * Envío a una persona por el canal que indique el destino: correo si trae «@», WhatsApp si no. Pieza común de «avisar» (engine: compositor web que
 * pide sesión/CAPTCHA) y del aviso de ayuda del Modo Objetivo. Pura (sin VS Code): el Notifier entra por parámetro. Lanza si el canal no está
 * configurado o el envío falla; quien llama decide qué hacer con el error.
 */
export interface CanalAviso { email(to: string, subject: string, message: string): Promise<string>; whatsapp(to: string, message: string): Promise<string> }
export type TipoCanal = "correo" | "whatsapp";
export const tipoCanal = (avisarA: string): TipoCanal => (avisarA.includes("@") ? "correo" : "whatsapp");
export async function enviarPorCanal(n: CanalAviso, avisarA: string, asunto: string, mensaje: string): Promise<TipoCanal> {
  const c = tipoCanal(avisarA);
  if (c === "correo") await n.email(avisarA, asunto, mensaje); else await n.whatsapp(avisarA, mensaje);
  return c;
}
