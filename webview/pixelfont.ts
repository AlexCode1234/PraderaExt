/**
 * Tipografía de píxeles PROPIA de Pradera: glifos de 5×7 dibujados a mano para este proyecto (no es una fuente de terceros ni lleva licencia ajena).
 * Se usa solo para títulos cortos (el «Pradera» de la barra) y en mayúsculas; el texto corrido de la interfaz sigue en la fuente del sistema.
 * `pixelMask` devuelve una imagen (data URL) que se usa como `mask-image`: así el color sale del tema y no hace falta archivo ni red.
 * Cada glifo son 7 filas de 5 casillas (`#` = píxel encendido), separadas por espacios.
 */
export const GLYPHS: Record<string, string> = {
  A: ".###. #...# #...# ##### #...# #...# #...#", B: "####. #...# #...# ####. #...# #...# ####.", C: ".#### #.... #.... #.... #.... #.... .####",
  D: "####. #...# #...# #...# #...# #...# ####.", E: "##### #.... #.... ####. #.... #.... #####", F: "##### #.... #.... ####. #.... #.... #....",
  G: ".#### #.... #.... #.### #...# #...# .###.", H: "#...# #...# #...# ##### #...# #...# #...#", I: "##### ..#.. ..#.. ..#.. ..#.. ..#.. #####",
  J: "..### ...#. ...#. ...#. ...#. #..#. .##..", K: "#...# #..#. #.#.. ##... #.#.. #..#. #...#", L: "#.... #.... #.... #.... #.... #.... #####",
  M: "#...# ##.## #.#.# #.#.# #...# #...# #...#", N: "#...# ##..# #.#.# #..## #...# #...# #...#", O: ".###. #...# #...# #...# #...# #...# .###.",
  P: "####. #...# #...# ####. #.... #.... #....", Q: ".###. #...# #...# #...# #.#.# #..#. .##.#", R: "####. #...# #...# ####. #.#.. #..#. #...#",
  S: ".#### #.... #.... .###. ....# ....# ####.", T: "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..", U: "#...# #...# #...# #...# #...# #...# .###.",
  V: "#...# #...# #...# #...# #...# .#.#. ..#..", W: "#...# #...# #...# #.#.# #.#.# ##.## #...#", X: "#...# #...# .#.#. ..#.. .#.#. #...# #...#",
  Y: "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..", Z: "##### ....# ...#. ..#.. .#... #.... #####",
  "0": ".###. #...# #..## #.#.# ##..# #...# .###.", "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.", "2": ".###. #...# ....# ...#. ..#.. .#... #####",
  "3": "####. ....# ....# .###. ....# ....# ####.", "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.", "5": "##### #.... ####. ....# ....# #...# .###.",
  "6": ".###. #.... #.... ####. #...# #...# .###.", "7": "##### ....# ...#. ..#.. .#... .#... .#...", "8": ".###. #...# #...# .###. #...# #...# .###.",
  "9": ".###. #...# #...# .#### ....# ....# .###.",
  ".": "..... ..... ..... ..... ..... .##.. .##..", ":": "..... .##.. .##.. ..... .##.. .##.. .....", "-": "..... ..... ..... ##### ..... ..... .....",
  "!": "..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..", "?": ".###. #...# ....# ...#. ..#.. ..... ..#..", " ": "..... ..... ..... ..... ..... ..... .....",
};
const BLANK = ".....";
/** Las 7 filas de un carácter (en mayúsculas; lo que no tiene glifo queda en blanco). */
export const glyphRows = (c: string): string[] => { const g = GLYPHS[c.toUpperCase()]; return g ? g.split(" ") : Array(7).fill(BLANK); };

export interface PixelMask { url: string; width: number; height: number }
/** Dibuja `text` con los glifos propios: `scale` píxeles de pantalla por píxel de arte (× la densidad de píxeles del equipo, para que el borde quede exacto). */
export function pixelMask(text: string, scale = 3, dpr = 1): PixelMask | null {
  const chars = [...text.toUpperCase()]; if (!chars.length) return null;
  const d = Math.max(1, Math.round(dpr)), k = Math.max(1, Math.round(scale)) * d, cols = chars.length * 6 - 1;
  const c = document.createElement("canvas"); c.width = cols * k; c.height = 7 * k;
  const g = c.getContext("2d"); if (!g) return null;
  g.fillStyle = "#000";
  chars.forEach((ch, i) => glyphRows(ch).forEach((row, y) => { for (let x = 0; x < 5; x++) if (row[x] === "#") g.fillRect((i * 6 + x) * k, y * k, k, k); }));
  return { url: c.toDataURL("image/png"), width: c.width / d, height: c.height / d };
}
