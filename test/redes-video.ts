import { strict as a } from "node:assert";
import { test } from "node:test";
import { redesVideoApi } from "../src/runner/redesVideo";

const token = { token: "never-in-url-test" };
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const tiktokOk = (data: unknown) => ok({ data, error: { code: "ok", message: "" } });

test("Threads crea video solo con URL HTTPS y no confunde contenedor con publicación", async () => {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  const request: typeof fetch = async (url, init) => {
    const urlText = String(url); calls.push({ url: urlText, method: init?.method ?? "GET", body: init?.body == null ? undefined : String(init.body) });
    if (urlText.includes("/threads_publish")) return ok({ id: "post-77" });
    if (urlText.includes("/post-77?fields=id,permalink")) return ok({ id: "post-77", permalink: "https://www.threads.net/@cuenta/post/post-77" });
    if (urlText.includes("/containers")) return ok({ id: "container-77" });
    if (urlText.endsWith("/container-77?fields=id,status,error_message")) return ok({ id: "container-77", status: "FINISHED" });
    if (urlText.endsWith("/123456789/threads")) return ok({ id: "container-77" });
    throw new Error(`Ruta inesperada: ${urlText}`);
  };
  const result = await redesVideoApi("threads", "publicar", { threadsUserId: "123456789" }, token,
    { videoUrl: "https://media.example/video.mp4", texto: "Clip" }, { expand: x => x, request, wait: async () => undefined });
  a.deepEqual(result, { id: "post-77", url: "https://www.threads.net/@cuenta/post/post-77", estado: "published", publicado: true });
  a.equal(calls.length, 4);
  a.equal(new URL(calls[0].url).searchParams.has("access_token"), false);
  a.equal(calls[0].method, "POST");
  a.match(calls[0].body ?? "", /video_url=https%3A%2F%2Fmedia\.example%2Fvideo\.mp4/);
});

test("Threads nunca convierte ruta local a URL ni vuelve a crear un contenedor al reanudar", async () => {
  let calls = 0;
  const request: typeof fetch = async (url) => {
    calls++;
    a.match(String(url), /container-existing/);
    return ok({ id: "container-existing", status: "IN_PROGRESS" });
  };
  await a.rejects(redesVideoApi("threads", "publicar", { threadsUserId: "1" }, token,
    { video: "C:/local/clip.mp4" }, { expand: x => x, request, wait: async () => undefined }), /videoUrl HTTPS pública/);
  const result = await redesVideoApi("threads", "publicar", { threadsUserId: "1" }, token,
    { continuacion: "container-existing" }, { expand: x => x, request, wait: async () => undefined, pollAttempts: 1 });
  a.equal(calls, 1);
  a.deepEqual(result, { id: "container-existing", estado: "in_progress", publicado: false, continuacion: "container-existing", motivo: "Threads sigue procesando el contenedor." });
});

test("Threads resume un contenedor ya publicado sin devolver su ID como media ni volver a publicarlo", async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; return ok({ id: "container-1", status: "PUBLISHED" }); };
  const result = await redesVideoApi("threads", "publicar", { userId: "1" }, token,
    { publicacion: "container-1" }, { expand: x => x, request });
  a.deepEqual(result, { estado: "published", publicado: true });
  a.equal(calls, 1);
});

test("Instagram Login publica Reel solo con URL pública y confirma media_publish", async () => {
  const urls: string[] = [];
  const request: typeof fetch = async (url, init = {}) => {
    const u = String(url); urls.push(u);
    if (u.endsWith("/123456789/media")) {
      a.equal(init.method, "POST");
      a.match(String(init.body), /media_type=REELS/);
      a.match(String(init.body), /video_url=https%3A%2F%2Fmedia\.example%2Freel\.mp4/);
      return ok({ id: "ig-container" });
    }
    if (u.endsWith("/ig-container?fields=id,status_code,status")) return ok({ id: "ig-container", status_code: "FINISHED" });
    if (u.endsWith("/123456789/media_publish")) return ok({ id: "ig-post" });
    if (u.includes("/ig-post?fields=id,permalink")) return ok({ id: "ig-post", permalink: "https://www.instagram.com/reel/abc/" });
    throw new Error(`Ruta inesperada: ${u}`);
  };
  const result = await redesVideoApi("instagram", "publicar", { userId: "123456789" }, token,
    { videoUrl: "https://media.example/reel.mp4", texto: "Reel" }, { expand: x => x, request, wait: async () => undefined });
  a.deepEqual(result, { id: "ig-post", url: "https://www.instagram.com/reel/abc/", estado: "published", publicado: true });
  a.equal(urls.length, 4);
  await a.rejects(redesVideoApi("instagram", "publicar", { userId: "123456789" }, token,
    { video: "C:/local/reel.mp4" }, { expand: x => x, request }), /videoUrl HTTPS pública/);
});

test("Instagram estado PUBLISHED confirma estado, no confunde el container ID con media ID", async () => {
  const urls: string[] = [];
  const request: typeof fetch = async url => { urls.push(String(url)); return ok({ id: "container-2", status_code: "PUBLISHED" }); };
  const result = await redesVideoApi("instagram", "estado", { userId: "123456789" }, token,
    { publicacion: "container-2" }, { expand: x => x, request });
  a.deepEqual(result, { estado: "published", publicado: true });
  a.equal(urls.length, 1);
});

test("Una operación inválida se rechaza antes de cualquier petición de red", async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; return ok({}); };
  await a.rejects(redesVideoApi("threads", "publicar_directo" as never, { userId: "1" }, token,
    { videoUrl: "https://media.example/v.mp4" }, { expand: x => x, request }), /operación.*no está soportada/i);
  a.equal(calls, 0);
});

test("cuenta devuelve identidad verificable para IG, Threads y creator_info TikTok", async () => {
  const request: typeof fetch = async url => {
    const u = String(url);
    if (u.includes("graph.instagram.com")) return ok({ id: "123", username: "ig_demo" });
    if (u.includes("graph.threads.net")) return ok({ id: "456", username: "threads_demo" });
    return tiktokOk({ creator_username: "tt_demo", creator_nickname: "TikTok demo", privacy_level_options: ["SELF_ONLY"], comment_disabled: true });
  };
  const env = { expand: (x: string) => x, request };
  a.deepEqual(await redesVideoApi("instagram", "cuenta", { userId: "123" }, token, {}, env),
    { id: "123", userId: "123", username: "ig_demo", nombre: "ig_demo", estado: "connected" });
  a.deepEqual(await redesVideoApi("threads", "cuenta", { userId: "456" }, token, {}, env),
    { id: "456", userId: "456", username: "threads_demo", nombre: "threads_demo", estado: "connected" });
  const tt = await redesVideoApi("tiktok", "cuenta", { userId: "open-789" }, token, {}, env);
  a.deepEqual(tt, {
    id: "open-789", userId: "open-789", username: "tt_demo", nombre: "TikTok demo", creator_username: "tt_demo", creator_nickname: "TikTok demo",
    privacy_level_options: ["SELF_ONLY"], comment_disabled: true, duet_disabled: false, stitch_disabled: false, max_video_post_duration_sec: 0, estado: "connected",
  });
});

test("TikTok Direct Post exige creator_info, privacidad y flags explícitos; sube MP4 en chunks y confirma disponibilidad pública", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const bytes = new Uint8Array([0, 1, 2, 3, 4]);
  const request: typeof fetch = async (url, init = {}) => {
    const urlText = String(url); calls.push({ url: urlText, init });
    if (urlText.endsWith("/creator_info/query/")) return tiktokOk({ creator_username: "demo", privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"], comment_disabled: false, duet_disabled: false, stitch_disabled: false });
    if (urlText.endsWith("/video/init/")) {
      const req = JSON.parse(String(init.body));
      a.deepEqual(req.source_info, { source: "FILE_UPLOAD", video_size: 5, chunk_size: 5, total_chunk_count: 1 });
      a.deepEqual(req.post_info, { title: "Clip", privacy_level: "PUBLIC_TO_EVERYONE", disable_comment: false, disable_duet: true, disable_stitch: false, brand_content_toggle: false });
      return tiktokOk({ publish_id: "publish-abc", upload_url: "https://open-upload.tiktokapis.com/video/upload?secret=query" });
    }
    if (urlText.startsWith("https://open-upload.tiktokapis.com/")) {
      a.equal(init.method, "PUT"); a.equal((init.headers as Record<string, string>)["content-range"], "bytes 0-4/5");
      a.deepEqual(new Uint8Array(await new Response(init.body).arrayBuffer()), bytes);
      return new Response(null, { status: 201 });
    }
    if (urlText.endsWith("/status/fetch/")) return tiktokOk({ status: "PUBLISH_COMPLETE", publicaly_available_post_id: ["123456"] });
    throw new Error(`Ruta inesperada: ${urlText}`);
  };
  const result = await redesVideoApi("tiktok", "publicar", { openId: "open-id" }, token, {
    video: "approved.mp4", texto: "Clip", privacy_level: "PUBLIC_TO_EVERYONE", comments_enabled: true, duet_enabled: false, stitch_enabled: true,
  }, { expand: x => x, request, stat: async () => ({ size: bytes.length }), readChunk: async (_path, offset, length) => bytes.slice(offset, offset + length), wait: async () => undefined });
  a.deepEqual(result, { id: "123456", estado: "published_public", publicado: true, continuacion: "publish-abc" });
  a.equal(calls.length, 4);
  a.equal(calls.some(c => c.url.includes(token.token)), false);
});

test("TikTok reanuda consultando el mismo publish_id; nunca vuelve a subir ni crea otro post", async () => {
  let calls = 0;
  const request: typeof fetch = async (url, init) => {
    calls++;
    a.match(String(url), /status\/fetch/);
    a.deepEqual(JSON.parse(String(init?.body)), { publish_id: "saved-publish" });
    return tiktokOk({ status: "PUBLISH_COMPLETE", publicaly_available_post_id: [] });
  };
  const result = await redesVideoApi("tiktok", "publicar", { openId: "open-id" }, token, { continuacion: "saved-publish", privacy_level: "SELF_ONLY" }, { expand: x => x, request });
  a.equal(calls, 1);
  a.deepEqual(result, { id: "saved-publish", estado: "published_nonpublic", publicado: false, motivo: "TikTok completó la publicación sin disponibilidad pública confirmada.", continuacion: "saved-publish" });
});

test("TikTok agrupa el resto en el último tramo y admite el host regional oficial",async()=>{
  const size=21*1024*1024,ranges:string[]=[];let initBody:any;
  const request:typeof fetch=async(u,o={})=>{
    const url=String(u);
    if(url.includes("creator_info"))return tiktokOk({creator_username:"demo",privacy_level_options:["PUBLIC_TO_EVERYONE"]});
    if(url.includes("/video/init/")){initBody=JSON.parse(String(o.body));return tiktokOk({publish_id:"regional-1",upload_url:"https://upload.us.tiktokapis.com/video/"});}
    if(url.startsWith("https://upload.us.tiktokapis.com/")){ranges.push((o.headers as any)["content-range"]);return new Response(null,{status:ranges.length===2?201:206});}
    return tiktokOk({status:"PUBLISH_COMPLETE",publicaly_available_post_id:["123456"]});
  };
  const r=await redesVideoApi("tiktok","publicar",{},token,{video:"clip.mp4",privacidad:"PUBLIC_TO_EVERYONE",comentarios:"no",duetos:"no",stitch:"no"},{expand:p=>p,request,stat:async()=>({size}),readChunk:async(_p,_o,n)=>new Uint8Array(n)});
  a.equal(initBody.source_info.total_chunk_count,2);a.deepEqual(ranges,[`bytes 0-10485759/${size}`,`bytes 10485760-${size-1}/${size}`]);a.equal((r as any).publicado,true);
});
test("TikTok no sube bytes a una URL de carga ajena a sus hosts oficiales", async () => {
  const urls: string[] = [];
  const request: typeof fetch = async (url) => {
    urls.push(String(url));
    if (String(url).endsWith("/creator_info/query/")) return tiktokOk({ creator_username:"tucanal",privacy_level_options: ["SELF_ONLY"] });
    return tiktokOk({ publish_id: "p1", upload_url: "https://attacker.example/upload" });
  };
  const result = await redesVideoApi("tiktok", "publicar", { openId: "open-id" }, token, {
    video: "clip.mp4", privacy_level: "SELF_ONLY", comments_enabled: false, duet_enabled: false, stitch_enabled: false,
  }, { expand: x => x, request, stat: async () => ({ size: 3 }), readChunk: async () => new Uint8Array([1, 2, 3]) });
  a.equal((result as { estado: string }).estado, "upload_failed");
  a.equal(urls.some(url => url.startsWith("https://attacker.example")), false);
});
