# Sources

## Libraries

| What | Version | Source | Licence | How it is used |
| --- | --- | --- | --- | --- |
| three.js | r181 (`three@0.181.0`) | <https://github.com/mrdoob/three.js> — npm package `three` | MIT (© 2010–2025 three.js authors) | Rendering, geometry, post-processing. Vendored, not fetched at runtime. |

The vendored copy lives in `vendor/three/` and was produced by `npm run vendor`
(`tools/vendor.mjs`), which copies the modules the project actually imports out
of `node_modules/three` and rewrites their bare `three` imports to relative
paths. That is why the page runs from any static server with no build step, no
import maps and no network access. `vendor/three/LICENSE.txt` carries the MIT
licence text and records the provenance.

Vendored modules (17 files, listed below, plus the licence):

```
build/three.module.js                  build/three.core.js
postprocessing/EffectComposer.js       postprocessing/Pass.js
postprocessing/RenderPass.js           postprocessing/ShaderPass.js
postprocessing/MaskPass.js             postprocessing/OutputPass.js
postprocessing/GTAOPass.js             postprocessing/UnrealBloomPass.js
shaders/CopyShader.js                 shaders/GTAOShader.js
shaders/LuminosityHighPassShader.js   shaders/OutputShader.js
shaders/PoissonDenoiseShader.js       utils/BufferGeometryUtils.js
math/SimplexNoise.js
```

(17 modules plus `LICENSE.txt`. The `shaders/`, `math/` and `utils/` files are
pulled in transitively by the entry points listed in `tools/vendor.mjs`.)

`three` is listed as a **devDependency** pinned to exactly `0.181.0` in
`package.json` / `package-lock.json`; it is only needed to re-run the vendoring
script, never to run the page.

## Assets

**None.** There is no `assets/` directory and no downloaded texture, HDR map,
font or model.

- Every surface texture (wood grain, end grain, brushed brass, turned brass,
  tarnish, the sun's surface, the engraved cartouche) is drawn procedurally on
  a 2D canvas at startup — see `brushed()`, `turned()`, `tarnish()`,
  `woodGrain()`, `woodEndGrain()`, `sunSurface()` and `cartouche()` in
  `src/materials.js`.
- The environment map is a small equirectangular studio built the same way
  (`studioEquirect()`), not a downloaded HDR.
- The UI uses the system font stack; no web font is loaded.
