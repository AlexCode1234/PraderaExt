import { test } from "node:test";
import assert from "node:assert/strict";
import { esVerificacionVisible } from "../src/runner/verificacionVisible.ts";

test("un artículo sobre CAPTCHA o 2FA no interrumpe la lectura pública", () => {
  assert.equal(esVerificacionVisible({ widget: false, texto: "Seguridad en 2FA\nPara qué sirve un captcha" }), false);
});
test("pantalla con instrucciones visibles y sin widget reconocible", () => {
  assert.equal(esVerificacionVisible({ widget: false, texto: "TikTok\nDrag the puzzle piece into place" }), true);
});
test("un desafío visible sobre una página larga sigue requiriendo a la persona", () => {
  assert.equal(esVerificacionVisible({ widget: true, texto: "Artículo ".repeat(300) }), true);
});
