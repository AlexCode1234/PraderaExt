import { strict as a } from "node:assert";
import { test } from "node:test";
import { Accounts, type Account, type TikTokOAuthDependencies } from "../src/runner/accounts";
import type { TikTokTokenResult } from "../src/runner/tiktokOAuth";

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

function context() {
  let accounts: Account[] = [];
  const values = new Map<string, string>();
  return {
    ctx: {
      globalState: { get: (_key: string, fallback: Account[] = []) => accounts ?? fallback, update: async (_key: string, value: Account[]) => { accounts = value; } },
      secrets: { get: async (key: string) => values.get(key), store: async (key: string, value: string) => { values.set(key, value); }, delete: async (key: string) => { values.delete(key); } },
    },
    accounts: () => accounts,
    secrets: values,
  };
}

async function prepared() {
  const memory = context();
  const account = new Accounts(memory.ctx as never);
  const created = await account.add({ name: "TikTok race", service: "tiktok", fields: { clientKey: "client-key" } });
  await account.setSecret(created.id, "clientSecret", "client-secret");
  await account.setSecret(created.id, "token", "old-access-token-123456");
  await memory.ctx.secrets.store(`pradera:account:${created.id}:refreshToken`, "old-refresh-token");
  await memory.ctx.globalState.update("accounts", memory.accounts().map(item => ({ ...item, fields: { ...item.fields, userId: "open-42", username: "tucanal_1", tokenExpiresAt: String(Date.now() - 1), refreshExpiresAt: String(Date.now() + 60_000_000) } })));
  return { ...memory, account, created };
}

const renewed: TikTokTokenResult = { accessToken: "new-access-token", refreshToken: "new-refresh-token", expiresAt: Date.now() + 7_200_000, refreshExpiresAt: Date.now() + 100_000_000, openId: "open-42", username: "", displayName: "" };

test("refresh rechaza respuesta vieja si cambiaron token/refresh mientras esperaba y no persiste tokens nuevos", async () => {
  const start = deferred<void>(), finish = deferred<TikTokTokenResult>();
  const oauth: TikTokOAuthDependencies = { refresh: async () => { start.resolve(); return finish.promise; } };
  const { ctx, secrets, account, created } = await prepared();
  const tested = new Accounts(ctx as never, oauth);
  const resolving = tested.resolve(created.id, "tiktok");
  await start.promise;
  await tested.setSecret(created.id, "token", "manually-replaced-access-token-123456");
  finish.resolve(renewed);
  await a.rejects(resolving, /cambiaron durante la renovación/);
  a.equal(secrets.get(`pradera:account:${created.id}:token`), "manually-replaced-access-token-123456");
  a.equal(secrets.has(`pradera:account:${created.id}:refreshToken`), false);
  a.notEqual(secrets.get(`pradera:account:${created.id}:token`), renewed.accessToken);
});

test("refresh no recrea credenciales después de quitar la cuenta durante el request", async () => {
  const start = deferred<void>(), finish = deferred<TikTokTokenResult>();
  const { ctx, secrets, account, created } = await prepared();
  const tested = new Accounts(ctx as never, { refresh: async () => { start.resolve(); return finish.promise; } });
  const resolving = tested.resolve(created.id, "tiktok");
  await start.promise;
  await tested.remove(created.id);
  finish.resolve(renewed);
  await a.rejects(resolving, /se quitó mientras renovábamos/);
  a.equal(tested.get(created.id), undefined);
  a.equal(secrets.has(`pradera:account:${created.id}:token`), false);
  a.equal(secrets.has(`pradera:account:${created.id}:refreshToken`), false);
});

test("connect no guarda el OAuth cuando cambia la app mientras espera el consentimiento", async () => {
  const start = deferred<void>(), finish = deferred<TikTokTokenResult>();
  const { ctx, secrets, account, created } = await prepared();
  const tested = new Accounts(ctx as never, { authorize: async () => { start.resolve(); return finish.promise; } });
  const connecting = tested.conectarTikTok(created.id);
  await start.promise;
  await tested.guardarTikTokClientKey(created.id, "other-client-key");
  finish.resolve({ ...renewed, openId: "open-new", displayName: "Other creator", username: "other_creator" });
  await a.rejects(connecting, /cambiaron durante la autorización/);
  a.equal(secrets.has(`pradera:account:${created.id}:token`), false);
  a.equal(secrets.has(`pradera:account:${created.id}:refreshToken`), false);
  a.equal(tested.get(created.id)?.fields.clientKey, "other-client-key");
});

test("Probar no guarda identidad de TikTok con un token que ya fue reemplazado", async () => {
  const { ctx, account, created } = await prepared();
  await account.setSecret(created.id, "token", "replacement-access-token-123456");
  await a.rejects(account.guardarIdentidad(created.id, { id: "open-old", username: "old_user" }, "old-access-token-123456"), /cambió durante «Probar»/);
  a.equal(account.get(created.id)?.fields.username, "");
});
