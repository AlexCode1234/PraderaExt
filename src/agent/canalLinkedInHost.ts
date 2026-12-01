import * as vscode from "vscode";
import type { Notifier } from "../runner/notify";
import { LI_APPS, pedidoCanalLinkedIn, type PedidoCanalLinkedIn } from "../runner/linkedinOAuth";

/** Misma operación para MCP y modelos de bloques de texto. El resultado nunca incluye credenciales. */
export async function canalLinkedInHost(n: Notifier, raw: PedidoCanalLinkedIn, permitida = true): Promise<string> {
  if(!permitida)return "Este perfil no permite configurar_linkedin. Revisa sus herramientas permitidas antes de continuar.";
  const p=pedidoCanalLinkedIn(raw);
  if(p.accion==="estado")return n.estadoLinkedIn();
  if(p.accion==="probar")return n.linkedinProbar();
  if(p.accion==="conectar")return n.conectarLinkedIn();
  const estado=await n.prepararLinkedIn(p);
  if(!n.config.linkedin?.clientId)await vscode.env.openExternal(vscode.Uri.parse(LI_APPS));
  return estado;
}
