import { generateKeyPairSync, createPrivateKey, createPublicKey, sign } from "node:crypto";

export function crearClaveLector(): string {
  return generateKeyPairSync("ed25519").privateKey.export({ type:"pkcs8", format:"pem" }).toString();
}
export function clavePublicaLector(privada: string): string {
  return createPublicKey(createPrivateKey(privada)).export({type:"spki",format:"der"}).toString("base64");
}
export function firmarPedidoLectura(privada: string, pedido: Record<string, unknown>) {
  const contenido = JSON.stringify(pedido);
  return { contenido, firma: sign(null,Buffer.from(contenido),createPrivateKey(privada)).toString("base64") };
}
