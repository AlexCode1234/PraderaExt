/**
 * CIFRADO Y FIRMAS: hash, HMAC (con verificación en tiempo constante), base64 y cifrado simétrico AES-256-GCM. Solo `node:crypto`.
 *  - La clave NUNCA es un campo de la tarjeta: llega como dato desde una cuenta «Clave de cifrado y firmas» (SecretStorage) y no se imprime jamás.
 *  - AES-GCM: la clave de 256 bits sale de la frase con scrypt y una sal nueva por mensaje; IV de 12 bytes al azar; formato propio
 *    «PRC1 | sal(16) | iv(12) | etiqueta(16) | cifrado». Si algo no cuadra (clave mala o datos alterados) el error NO distingue cuál de las dos.
 * Sin VS Code: se prueba solo.
 */
import { createHash, createHmac, createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export type CryptoOp = "hash" | "hmac" | "b64enc" | "b64dec" | "encrypt" | "decrypt";
export const CRYPTO_OPS: CryptoOp[] = ["hash", "hmac", "b64enc", "b64dec", "encrypt", "decrypt"];
export const HASH_ALGS = ["sha256", "sha512", "sha1", "md5"] as const;
export const HMAC_ALGS = ["sha256", "sha512", "sha1"] as const;
export const MIN_KEY_CHARS = 8, MIN_AES_CHARS = 12, MAGIC = Buffer.from("PRC1"), SALT = 16, IV = 12, TAG = 16;
export const CRYPTO_MAX_BYTES = 200 * 1024 * 1024;
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

export function hashOf(data: Buffer | string, alg = "sha256", out: "hex" | "base64" = "hex"): string {
  if (!(HASH_ALGS as readonly string[]).includes(alg)) throw new Error(`Algoritmo de hash desconocido «${alg}» (${HASH_ALGS.join(", ")}).`);
  return createHash(alg).update(data).digest(out);
}

/** Clave del HMAC según cómo la entrega el servicio: texto tal cual (lo normal), base64 o hex. */
export function hmacKey(secret: string, format = "texto"): Buffer {
  if (secret.length < MIN_KEY_CHARS) throw new Error(`La clave de firma es muy corta (mínimo ${MIN_KEY_CHARS} caracteres): revisa la cuenta «Clave de cifrado y firmas».`);
  if (format === "base64") { const b = Buffer.from(secret, "base64"); if (!b.length) throw new Error("La clave no es base64 válido."); return b; }
  if (format === "hex") { if (!/^([0-9a-f]{2})+$/i.test(secret)) throw new Error("La clave no es hexadecimal válido."); return Buffer.from(secret, "hex"); }
  return Buffer.from(secret, "utf8");
}
export function hmacOf(data: Buffer | string, secret: string, alg = "sha256", out: "hex" | "base64" = "hex", format = "texto"): string {
  if (!(HMAC_ALGS as readonly string[]).includes(alg)) throw new Error(`Algoritmo de firma desconocido «${alg}» (${HMAC_ALGS.join(", ")}).`);
  return createHmac(alg, hmacKey(secret, format)).update(data).digest(out);
}
/** Compara una firma recibida con la calculada en tiempo constante. Acepta prefijos «sha256=» y mayúsculas en hex. */
export function sameSignature(expected: string, actual: string, out: "hex" | "base64" = "hex"): boolean {
  const clean = (s: string) => { let t = String(s ?? "").trim().replace(/^(sha256|sha1|sha512)=/i, ""); if (out === "hex") t = t.toLowerCase(); return t; };
  const a = Buffer.from(clean(expected)), b = Buffer.from(clean(actual));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function b64enc(data: Buffer | string, urlSafe = false): string {
  const s = Buffer.from(data as never).toString("base64");
  return urlSafe ? s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : s;
}
export function b64dec(text: string): Buffer {
  const t = String(text ?? "").trim().replace(/\s+/g, "");
  if (!t) return Buffer.alloc(0);
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(t)) throw new Error("Eso no es base64 válido (trae caracteres que no corresponden).");
  return Buffer.from(t.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function aesKey(pass: string, salt: Buffer): Buffer {
  if (pass.length < MIN_AES_CHARS) throw new Error(`La frase de la cuenta «Clave de cifrado y firmas» es muy corta para cifrar (mínimo ${MIN_AES_CHARS} caracteres).`);
  return scryptSync(pass.normalize("NFC"), salt, 32, SCRYPT);
}
export function encryptBytes(plain: Buffer, pass: string): Buffer {
  if (plain.length > CRYPTO_MAX_BYTES) throw new Error(`Eso pesa demasiado para cifrarlo aquí (máximo ${CRYPTO_MAX_BYTES / 1048576} MB).`);
  const salt = randomBytes(SALT), iv = randomBytes(IV), c = createCipheriv("aes-256-gcm", aesKey(pass, salt), iv);
  c.setAAD(MAGIC);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}
export const DECRYPT_FAIL = "No se pudo descifrar: la clave no es la correcta o los datos fueron alterados (o no los cifró Pradera).";
export function decryptBytes(blob: Buffer, pass: string): Buffer {
  if (blob.length < MAGIC.length + SALT + IV + TAG || !blob.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error(DECRYPT_FAIL);
  const salt = blob.subarray(4, 4 + SALT), iv = blob.subarray(4 + SALT, 4 + SALT + IV), tag = blob.subarray(4 + SALT + IV, 4 + SALT + IV + TAG), body = blob.subarray(4 + SALT + IV + TAG);
  try {
    const d = createDecipheriv("aes-256-gcm", aesKey(pass, salt), iv); d.setAAD(MAGIC); d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]);
  } catch (e) { if (/muy corta/.test((e as Error).message)) throw e; throw new Error(DECRYPT_FAIL); }
}
export const encryptText = (text: string, pass: string): string => b64enc(encryptBytes(Buffer.from(text, "utf8"), pass));
export const decryptText = (b64: string, pass: string): string => decryptBytes(b64dec(b64), pass).toString("utf8");
