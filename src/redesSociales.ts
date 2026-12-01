import type { AccountInfo, AccountService } from "./services";

export const REDES_CON_CUENTA = ["instagram", "threads", "tiktok", "youtube", "linkedin"] as const;
export type RedConCuenta = typeof REDES_CON_CUENTA[number];
/** Las plantillas antiguas pueden especificar una red o solo el dominio del compositor. */
export function esDestinoSocialAPI(red?: string, url?: string): boolean {
  if (REDES_CON_CUENTA.some(r => r === red?.trim().toLowerCase())) return true;
  try {
    const host = new URL(url || "").hostname.toLowerCase();
    return ["instagram.com","threads.com","threads.net","tiktok.com","linkedin.com","youtube.com","youtu.be"]
      .some(d => host === d || host.endsWith("." + d));
  } catch { return false; }
}
export const URL_COMPOSITOR = {
  linkedin: "https://www.linkedin.com/feed/?shareActive=true",
  facebook: "https://www.facebook.com/",
  instagram: "https://www.instagram.com/",
  tiktok: "https://www.tiktok.com/tiktokstudio/upload",
  youtube: "https://studio.youtube.com/",
  threads: "https://www.threads.com/",
} as const;
export const GUIAS_REDES: Record<RedConCuenta, { nombre: string; url: string; pasos: string[] }> = {
  linkedin: { nombre: "LinkedIn", url: "https://www.linkedin.com/developers/apps", pasos: ["Agrega una conexión con un nombre para este perfil. El canal anterior también aparece en Cuentas.", "Pulsa Conectar LinkedIn y autoriza el perfil correcto. Pulsa Probar y elige la conexión en la tarjeta Publicar en LinkedIn."] },
  instagram: { nombre: "Instagram", url: "https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login", pasos: ["Usa una cuenta profesional Creator o Business.", "En tu app Meta configura Instagram Login y autoriza instagram_business_basic e instagram_business_content_publish.", "Guarda la autorización en esta cuenta de Pradera y pulsa Probar; nunca pegues la clave en el chat.", "Para MP4 locales, selecciona almacenamiento S3/R2 en tu marca o tarjeta. También se admite la URL HTTPS del video."] },
  threads: { nombre: "Threads", url: "https://developers.facebook.com/documentation/threads/get-started", pasos: ["Configura el caso de uso Threads en una app Meta y agrega tu cuenta como tester si la app está en desarrollo.", "Autoriza threads_basic y threads_content_publish con el usuario que publicará.", "Guarda el token en Pradera y pulsa Probar para comprobar la identidad.", "Para un MP4 local, selecciona almacenamiento S3/R2 en tu marca o tarjeta. Pradera genera un enlace temporal, espera el procesamiento y publica."] },
  tiktok: { nombre: "TikTok", url: "https://developers.tiktok.com/docs/content-posting-api-get-started", pasos: ["En TikTok for Developers activa Content Posting API y Direct Post.", "Autoriza video.publish mediante Login Kit con la cuenta que publicará.", "Guarda el token en Pradera y pulsa Probar. La privacidad y los ajustes se obtienen de Creator Info.", "La publicación pública por API requiere la auditoría de TikTok. Upload al inbox deja un borrador; no se cuenta como publicación."] },
  youtube: { nombre: "YouTube", url: "https://console.cloud.google.com/apis/library/youtube.googleapis.com", pasos: ["Activa YouTube Data API v3 y crea un cliente OAuth de aplicación de escritorio.", "Carga su JSON desde Definir JSON del cliente OAuth y pulsa Conectar YouTube.", "Autoriza el canal correcto en Google. Pradera conserva la autorización cifrada.", "Configura la visibilidad en la tarjeta; Homura usa Público y lo muestra en la revisión de este flujo. Solo termina al confirmar el procesamiento y la visibilidad."] },
};

export function redesSolicitadas(redes?: readonly string[]): RedConCuenta[] {
  const elegidas = redes?.length ? redes : REDES_CON_CUENTA;
  if (elegidas.some(r => !(REDES_CON_CUENTA as readonly string[]).includes(r))) throw new Error("Red desconocida: elige Instagram, Threads, TikTok, YouTube o LinkedIn.");
  return [...new Set(elegidas)] as RedConCuenta[];
}

export function resumenCuentasRedes(cuentas: readonly AccountInfo[], redes?: readonly string[]) {
  return redesSolicitadas(redes).map(red => {
    const candidatas = cuentas.filter(a => a.service === (red as AccountService) || red === "instagram" && a.service === "meta");
    const a = candidatas.length === 1 ? candidatas[0] : undefined;
    return { red, cuentas: candidatas.map(a => ({ id:a.id, nombre:a.name, lista:a.ready })), nombre: GUIAS_REDES[red].nombre, cuenta: a?.id ?? null, conectada: a?.ready ?? false,
      identidad: a?.fields.username ?? a?.fields.channelName ?? a?.fields.userId ?? null,
      estado: candidatas.length > 1 ? "elige la cuenta de esta marca en la tarjeta" : a?.ready ? "configurada; comprobar antes de publicar" : a ? "falta autorizar" : "falta crear la cuenta local",
      guia: GUIAS_REDES[red] };
  });
}
