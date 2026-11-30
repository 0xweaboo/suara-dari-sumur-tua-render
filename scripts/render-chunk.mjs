#!/usr/bin/env node
// Render ONE frame-range chunk of the Suara dari Sumur Tua film (mute video).
//
// Uses the stock director runtime (loadProject + painter) without modifying
// any skill file. The encoder settings mirror autopilot-render.mjs encode()
// exactly (libx264, preset fast, crf 20, yuv420p, raw RGBA pipe), so chunks
// concat without re-encode — the same way the native renderer concats its
// per-shot clips. Frames are a pure function of absolute time, so a chunk
// boundary can fall anywhere (even mid-shot / mid-crossfade) without any
// frame lost or duplicated.
//
// Usage:
//   node scripts/render-chunk.mjs project/project.json --chunk 3 --chunks 20 --out chunk-03.mp4
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {loadProject, FFMPEG} from '../director/scripts/autopilot-core.mjs';
import {painter} from '../director/scripts/autopilot-render.mjs';

const sha256File = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const args = process.argv.slice(2);
const projectArg = args[0];
const opt = (flag, fallback) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback);
const chunk = Number(opt('--chunk'));
const chunks = Number(opt('--chunks', 20));
const out = path.resolve(opt('--out', `chunk-${String(chunk).padStart(2, '0')}.mp4`));
if (!projectArg) throw new Error('Project path required');
if (!Number.isInteger(chunk) || chunk < 0 || chunk >= chunks) throw new Error(`--chunk must be an integer in [0, ${chunks})`);
if (!Number.isInteger(chunks) || chunks < 1 || chunks > 1000) throw new Error('--chunks must be an integer in [1, 1000]');

const p = loadProject(path.resolve(projectArg));
// Same frame count formula as autopilot-render.mjs render().
const count = Math.ceil(p.duration * p.fps - 1e-6);
// Even split: the first (count % chunks) chunks get one extra frame.
const base = Math.floor(count / chunks), extra = count % chunks;
const first = chunk * base + Math.min(chunk, extra);
const frames = base + (chunk < extra ? 1 : 0);
const last = first + frames; // exclusive
if (frames <= 0) throw new Error(`Chunk ${chunk} is empty (total ${count} frames / ${chunks} chunks)`);

async function encodeChunk() {
  const frame = await painter(p, {boundedAssets: true});
  const child = spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${p.width}x${p.height}`, '-framerate', String(p.fps), '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', out], {stdio: ['pipe', 'ignore', 'pipe']});
  let error = '';
  child.stderr.on('data', b => { error = (error + b).slice(-2400); });
  child.stdin.on('error', () => {});
  const completion = new Promise((resolve, reject) => { child.on('error', reject); child.on('close', code => (code === 0 ? resolve() : reject(new Error(`Encode failed: ${error}`)))); });
  completion.catch(() => {});
  try {
    for (let i = 0; i < frames; i++) {
      const time = (first + i) / p.fps;
      await frame.prepare?.([time]);
      const data = frame(time).data();
      if (!child.stdin.write(data)) await Promise.race([once(child.stdin, 'drain'), completion.then(() => { throw new Error('Encoder closed early'); })]);
    }
    child.stdin.end();
    await completion;
  } catch (e) {
    child.kill();
    await completion.catch(() => {});
    throw e;
  }
}

fs.mkdirSync(path.dirname(out), {recursive: true});
await encodeChunk();
const sidecar = {
  chunk, chunks, total_frames: count, first_frame: first, last_frame_exclusive: last, frames,
  fps: p.fps, width: p.width, height: p.height,
  start_seconds: first / p.fps, duration_seconds: frames / p.fps,
  file: path.basename(out), bytes: fs.statSync(out).size, sha256: sha256File(out),
  project_fingerprint: p.fingerprint,
};
fs.writeFileSync(`${out}.json`, JSON.stringify(sidecar, null, 2) + '\n');
console.log(JSON.stringify(sidecar));
