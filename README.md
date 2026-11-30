# suara-dari-sumur-tua-render

Parallel render of **"Suara dari Sumur Tua"** — a 34.89 s vertical horror stickman
short (1080x1920, 30 fps, 1047 frames, 13 shots), built with the
kaomei/stickman-video-director B4 runtime. Narrator: Fenrir (Gemini via Speko),
music bed supplied by the user.

## How it works

- The film is split into **20 frame-range chunks** (1047 frames / 20:
  chunks 0–6 = 53 frames, chunks 7–19 = 52 frames). Frames are a pure
  function of absolute time in the B4 painter, so a chunk boundary can fall
  anywhere — even mid-shot / mid-crossfade — with no frame lost or duplicated.
- GitHub Actions renders all 20 chunks in parallel (one matrix job each),
  mute video only. The VM only pulls the artifacts and muxes the audio.
- `scripts/render-chunk.mjs` uses the stock director runtime
  (`loadProject` + `painter`) without modifying any skill file. Its encoder
  settings mirror `autopilot-render.mjs encode()` exactly (libx264, preset
  fast, crf 20, yuv420p), so chunks concat without re-encode — the same way
  the native renderer concats its per-shot clips.

## Layout

- `director/` — minimal B4 runtime copy: `scripts/`, `references/`,
  `assets/fonts/`, and the B4 style-lock files under `assets/b4/`.
  (No `node_modules`, no other styles' bulk assets.)
- `project/` — the film project: `project.json`, 22 scene PNGs, VO +
  ambience + music + SFX audio. No approval files are needed: the chunk
  renderer calls the painter directly.
- `scripts/render-chunk.mjs` — the chunk renderer.
