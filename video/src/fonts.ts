import { continueRender, delayRender, staticFile } from "remotion";

// Fonts are bundled in public/fonts, so renders never depend on the network.
const faces: [string, string, string][] = [
  ["Nunito", "fonts/Nunito-900.woff2", "200 1000"],
  ["Figtree", "fonts/Figtree-500.woff2", "500"],
  ["Figtree", "fonts/Figtree-700.woff2", "700"],
  ["Caveat", "fonts/Caveat-600.woff2", "400 700"],
];

let started = false;
export const loadFonts = () => {
  if (started || typeof document === "undefined") return;
  started = true;
  const handle = delayRender("fonts");
  Promise.all(
    faces.map(async ([family, path, weight]) => {
      const f = new FontFace(family, `url(${staticFile(path)}) format("woff2")`, { weight });
      await f.load();
      document.fonts.add(f);
    }),
  )
    .then(() => continueRender(handle))
    .catch((e) => {
      console.error(e);
      continueRender(handle);
    });
};
