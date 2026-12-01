export const LI_REDIRECT = "http://127.0.0.1:8766/pradera/linkedin/callback";
export const LI_SCOPES = ["openid", "profile", "w_member_social"] as const;
export const LI_APPS = "https://www.linkedin.com/developers/apps";
export const LI_TOKEN_TOOL = "https://www.linkedin.com/developers/tools/oauth/token-generator";
export interface LinkedInApp { clientId: string; redirectUri?: string }
export interface PedidoCanalLinkedIn { accion: "estado" | "preparar" | "conectar" | "probar"; clientId?: string; redirectUri?: string }

export function pedidoCanalLinkedIn(v: unknown): PedidoCanalLinkedIn {
  if(!v || typeof v!=="object" || Array.isArray(v))throw new Error("La configuración de LinkedIn debe ser un objeto.");
  const p=v as Record<string,unknown>;
  if(Object.keys(p).some(k=>!["accion","clientId","redirectUri"].includes(k)))throw new Error("Solo se admiten accion, clientId y redirectUri. Las claves se guardan en el campo cifrado del IDE.");
  if(!["estado","preparar","conectar","probar"].includes(String(p.accion)))throw new Error("Usa estado, preparar, conectar o probar para LinkedIn.");
  for(const k of ["clientId","redirectUri"])if(p[k]!==undefined && (typeof p[k]!=="string" || (p[k] as string).length>300))throw new Error("La configuración pública de LinkedIn no es válida.");
  if(p.accion!=="preparar" && (p.clientId!==undefined||p.redirectUri!==undefined))throw new Error("Guarda los datos de la app con la acción preparar antes de conectar.");
  return {accion:p.accion as PedidoCanalLinkedIn["accion"],...(typeof p.clientId==="string"?{clientId:p.clientId.trim()}:{}),...(typeof p.redirectUri==="string"?{redirectUri:p.redirectUri.trim()}:{})};
}
