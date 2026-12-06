# Asset Sources

This project downloads no textures, HDR environment maps, fonts, or models.
Everything visible is generated at runtime:

- **Textures** (wood grain, brushed and turned brass, planet enamels,
  Saturn's engraved ring, maker's cartouche, sun glow): drawn procedurally on
  2D canvases in `src/textures.js`.
- **Environment map**: a small studio scene built in code in `src/main.js`
  (`makeStudioEnvironment`) and prefiltered with three.js `PMREMGenerator`.

## npm packages (installed locally, pinned in `package-lock.json`)

| Package | Version | Licence | Use |
|---|---|---|---|
| `three` | 0.180.0 | MIT | WebGL 2 rendering |
| `vite` | 7.1.5 | MIT | Local dev server only |

Tests use Node's built-in `node:test` runner (no dependency).