# Orreries

Mechanical brass orreries for the web, built by small language models running locally on one home computer, from written specifications.

**Live page:** https://jtompuri.github.io/orreries/

An orrery is a clockwork model of the solar system. In these, one hand-cranked drive shaft turns six gear pairs, each pair turns a nested tube, and each tube carries an arm with a planet. Nothing moves unless the drive shaft moves. Every number (gear teeth, sizes, heights) is fixed in the specification; how to build it is up to the model.

## The two versions in this repository

The goal was the best possible outcome. The model could choose any libraries and tools, take screenshots of its own work and look at them, search the web, and fix problems over several rounds of feedback from me. Both versions were built by Qwen4-35B-A3B from the same specification, [SPEC.md](SPEC.md); the difference is how long the model was allowed to think.

| | [qwen4-xhigh](qwen4-xhigh/) | [qwen4-high](qwen4-high/) |
|---|---|---|
| Thinking level | xhigh (deep) | high (standard) |
| First build | 2 hours, stopped by the time limit | 30 minutes |
| Fix rounds | 2 (54 and 59 minutes) | 3 (9, 36 and 15 minutes) |
| Runs as | plain static files (Three.js vendored) | Vite project, built for the web |
| Tests | `npm test` (25 tests) | `npm test` (12 tests) |

### What the fix rounds fixed

**qwen4-xhigh**
- Round 1: playing did not turn the mechanism, dragging the crank made the planets jump back, the readout went negative, the pillars did not touch the plates.
- Round 2: gaps at both ends of the pillars and a recessed base, the section view left the pillars and the plaque floating, the dome was invisible from inside, a seam line in the base trim.

**qwen4-high**
- Round 1: the maker's plaque was turned 90 degrees, tracing a planet made the other parts disappear instead of dimming them, odd circles in the wood grain.
- Round 2: the section view left pillar parts floating, ghost copies of the planets and sun seen through the glass, a rounded plaque that should be rectangular, glass artifacts at low camera angles.
- Round 3: the first view was too close and the first zoom jumped, the crank turned the wrong way and moved jumpily, the camera could go inside the dome, the panel changed size with the readout, screws that fastened nothing, and a new button to minimise the panel on phones.

### Hand edits

All other code was written by the model. Hand edits are marked `Hand edit` in the code.

- **qwen4-xhigh:** a button that minimises the control panel, and a Glass button that hides the dome (lighter on the GPU).
- **qwen4-high:** the first view no longer jumps on the first drag (the camera now aims at the right point from the start), and a narrower control panel with a two-row readout. `package.json` has `build` and `dev` scripts for publishing.

## How they were made

- **Model:** Qwen4-35B-A3B, a mixture-of-experts model with about 3B active parameters, 4-bit GGUF, running with llama.cpp on one RTX 3090.
- **Agent:** the [Pi](https://pi.dev) coding agent, without approval prompts, in its own user account on the same machine.
- **Tools:** headless Chromium screenshots with real mouse input, which the model looked at with its own vision; web search; a syntax check after every file edit; and its own automated tests.
- **Feedback:** I tested each version in a desktop browser and gave the model my notes and screenshots for each fix round.

## Earlier experiments

Single-file pages from an earlier, stricter specification (one HTML file, no downloaded assets), each in its own repository:

- [Brass orrery (Qwen4)](https://jtompuri.github.io/brass-orrery-qwen4/): [repository](https://github.com/jtompuri/brass-orrery-qwen4)
- [Brass orrery (Inkling 2 Mini)](https://jtompuri.github.io/brass-orrery/): [repository](https://github.com/jtompuri/brass-orrery)
- [Tycho orrery (Inkling 2 Mini)](https://jtompuri.github.io/tycho-orrery/), Tycho Brahe's geo-heliocentric system: [repository](https://github.com/jtompuri/tycho-orrery)

## Run locally

```sh
# qwen4-xhigh: static files, any local web server
cd qwen4-xhigh && npm start          # or: python3 -m http.server 8080
npm test

# qwen4-high: Vite
cd qwen4-high && npm ci
npm run dev                          # development server
npm test
npm run build                        # static site in dist/
```

On every push, a GitHub Actions workflow runs both test suites, builds `qwen4-high` and deploys the site to GitHub Pages.

## Controls

- Drag to orbit the view, scroll or pinch to zoom.
- Play/pause, reverse and speed are in the control panel, and the crank knob turns the mechanism by hand.
- The section slider cuts the model open down to the central axis, showing the nested tubes.
- Click a planet to trace its gear train. Click empty space to clear it.

Both pages are demanding: on a large high-resolution screen they keep the GPU busy. A smaller browser window helps, and so does the Glass button in `qwen4-xhigh`.

## Licence

MIT, see [LICENSE](LICENSE). Three.js is used under its own MIT licence (`qwen4-xhigh/vendor/three/LICENSE.txt`).
