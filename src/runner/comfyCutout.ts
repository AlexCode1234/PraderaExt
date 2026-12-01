import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { renameSeguro } from "../fsSeguro";
import { encolarImagenLocal } from "./imagelocal";

const COMFY = "http://127.0.0.1:8188";
const MODEL = "birefnet.safetensors";
type ImageRef = { filename: string; subfolder: string; type: "output" };
type History = { status?: { status_str?: string; completed?: boolean; messages?: unknown[] }; outputs?: Record<string, { images?: ImageRef[] }> };

function workflow(image: string) {
  return {
    "1": { class_type: "LoadImage", inputs: { image } },
    "2": { class_type: "LoadBackgroundRemovalModel", inputs: { bg_removal_name: MODEL } },
    "3": { class_type: "RemoveBackground", inputs: { image: ["1", 0], bg_removal_model: ["2", 0] } },
    "4": { class_type: "InvertMask", inputs: { mask: ["3", 0] } },
    "5": { class_type: "JoinImageWithAlpha", inputs: { image: ["1", 0], alpha: ["4", 0] } },
    "6": { class_type: "SaveImage", inputs: { images: ["5", 0], filename_prefix: "pradera/recorte" } },
  };
}

export async function recortarConComfy(file: string, dest: string) {
  const out = path.resolve(/\.png$/i.test(dest) ? dest : dest + ".png");
  const filePath = path.resolve(file);
  if ((process.platform === "win32" ? filePath.toLowerCase() === out.toLowerCase() : filePath === out)) {
    throw new Error("El PNG de salida debe tener un nombre distinto de la imagen de entrada.");
  }
  const ext = path.extname(file).toLowerCase();
  if (!/^\.(png|jpe?g|webp)$/.test(ext)) throw new Error("El recorte admite una imagen PNG, JPEG o WebP.");

  return encolarImagenLocal(async () => {
    const t0 = Date.now();
    const signal = AbortSignal.timeout(180_000);
    const req = async (route: string, init?: RequestInit) => {
      let res: Response;
      try { res = await fetch(COMFY + route, { ...init, redirect: "error", signal }); }
      catch {
        if (signal.aborted) throw new Error("Se agotó la espera del recorte en ComfyUI. Revisa su cola antes de repetir.");
        throw new Error("ComfyUI no responde en 127.0.0.1:8188. Abre el servidor local y vuelve a ejecutar.");
      }
      if (!res.ok) {
        const detalle = (await res.text()).slice(0, 500);
        throw new Error(`ComfyUI respondió HTTP ${res.status} en ${route.split("?")[0]}. ${detalle}`);
      }
      return res;
    };

    const form = new FormData();
    form.set("image", new Blob([await fs.readFile(filePath)]), `entrada-${randomUUID()}${ext}`);
    form.set("subfolder", "pradera");
    const subida = await (await req("/upload/image", { method: "POST", body: form })).json() as { name?: string; subfolder?: string };
    if (!subida.name) throw new Error("ComfyUI no devolvió la referencia de la imagen.");
    const input = [subida.subfolder, subida.name].filter(Boolean).join("/");
    const inicio = await (await req("/prompt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: workflow(input) }),
    })).json() as { prompt_id?: string };
    const id = inicio.prompt_id;
    if (!id) throw new Error("ComfyUI no devolvió el ID del recorte.");

    let salida: ImageRef | undefined;
    while (!salida) {
      const historia = await (await req(`/history/${encodeURIComponent(id)}`)).json() as Record<string, History>;
      const trabajo = historia[id];
      if (trabajo?.status?.status_str === "error") {
        const error = trabajo.status.messages?.find(m => Array.isArray(m) && m[0] === "execution_error") as
          | [string, { node_type?: string; exception_message?: string }] | undefined;
        const detalle = error?.[1].exception_message?.trim().slice(0, 350);
        const nodo = error?.[1].node_type;
        const ayuda = nodo === "LoadImage" ? "ComfyUI no pudo abrir la imagen de entrada."
          : nodo === "LoadBackgroundRemovalModel" ? `Revisa que esté instalado ${MODEL}.` : "No se pudo quitar el fondo.";
        throw new Error(`ComfyUI: ${ayuda}${detalle ? ` ${detalle}` : ""}`);
      }
      salida = trabajo?.outputs?.["6"]?.images?.[0];
      if (!salida) {
        if (trabajo?.status?.completed) throw new Error("ComfyUI terminó el recorte sin guardar un PNG.");
        await sleep(750);
      }
    }
    if (!salida.filename || salida.type !== "output") throw new Error("ComfyUI devolvió una referencia de salida inválida.");
    const query = new URLSearchParams({ filename: salida.filename, subfolder: salida.subfolder ?? "", type: salida.type });
    const bytes = Buffer.from(await (await req(`/view?${query}`)).arrayBuffer());
    if (bytes.length < 67 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" || bytes[25] !== 6) {
      throw new Error("La salida de ComfyUI no es un PNG RGBA.");
    }

    await fs.mkdir(path.dirname(out), { recursive: true });
    const temp = path.join(path.dirname(out), `.${randomUUID()}.pradera.png`);
    try {
      await fs.writeFile(temp, bytes);
      await renameSeguro(temp, out);
    } finally {
      await fs.rm(temp, { force: true }).catch(() => {});
    }
    return { archivo: out, ancho: bytes.readUInt32BE(16), alto: bytes.readUInt32BE(20), ms: Date.now() - t0 };
  });
}
