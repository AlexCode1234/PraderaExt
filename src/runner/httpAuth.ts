/** Las credenciales de una tarjeta HTTP se resuelven en el host, desde el almacén del bot. */
export function referenciaClaveHttp(valor: unknown) {
  return typeof valor === "string" ? /^\{\{\s*(vars|global)\.([\w-]+)\s*\}\}$/.exec(valor) : null;
}

export function problemaAuthHttp(auth: unknown, headers: unknown): string | undefined {
  if (auth === undefined) return;
  if (!auth || typeof auth !== "object" || Array.isArray(auth)) return '«auth» debe ser un objeto con type: "basic", username y password.';
  const a = auth as Record<string, unknown>;
  if (a.type !== "basic") return '«auth.type» debe ser "basic". Para otros métodos, usa la cabecera Authorization.';
  if (typeof a.username !== "string" || !a.username.trim()) return "«auth.username» necesita el usuario o correo del servicio.";
  if (!referenciaClaveHttp(a.password)) return "«auth.password» necesita una referencia a una variable secreta, por ejemplo {{global.JIRA_TOKEN}}.";
  if (headers && typeof headers === "object" && Object.keys(headers).some(k => k.toLowerCase() === "authorization")) {
    return "Define la autenticación mediante «auth» o la cabecera Authorization. Usa solo una.";
  }
}
