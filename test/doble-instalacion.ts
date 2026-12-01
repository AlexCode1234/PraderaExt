import { test } from "node:test";
import assert from "node:assert/strict";
import { otrasPraderas, textoDobleInstalacion } from "../src/dobleInstalacion";

const ext = (id: string, name: string) => ({ id, packageJSON: { name } });

test("detecta otra Pradera con id distinto y no cuenta la propia ni extensiones ajenas", () => {
  const todas = [ext("pradera.pradera", "pradera"), ext("otro.pradera", "pradera"), ext("x.otra", "otra")];
  assert.deepEqual(otrasPraderas(todas, "pradera.pradera"), ["otro.pradera"]);
  assert.deepEqual(otrasPraderas(todas, "OTRO.pradera"), ["pradera.pradera"]);
});

test("una sola Pradera no genera aviso", () => {
  assert.deepEqual(otrasPraderas([ext("pradera.pradera", "pradera"), ext("PRADERA.PRADERA", "pradera")], "pradera.pradera"), []);
});

test("el aviso nombra las dos y pide desinstalar una", () => {
  assert.equal(textoDobleInstalacion("a.pradera", ["b.pradera"]),
    "Hay dos Pradera instaladas (a.pradera y b.pradera). Usan datos separados y se mezclan en pantalla: desinstala una y recarga la ventana.");
});
