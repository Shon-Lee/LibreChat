#!/usr/bin/env node
/**
 * One-time setup for CEO OS voice input (local speech-to-text, no audio leaves the machine).
 *
 * Downloads a Vietnamese Whisper model (PhoWhisper-base by default, ONNX) and copies the ONNX
 * Runtime web files into client/public/ceo-stt/, which the app serves itself. At runtime the browser never
 * fetches a model or runtime file from a third-party host. The folder is gitignored.
 *
 *   npm run ceo:stt-setup                          # PhoWhisper-base, ~77 MB
 *   npm run ceo:stt-setup -- --model small         # more accurate, ~2.5x slower
 *   npm run ceo:stt-setup -- --force               # download again
 */
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'client', 'public', 'ceo-stt');

const MODELS = {
  small: 'huuquyet/PhoWhisper-small',
  base: 'huuquyet/PhoWhisper-base',
};

const FILES = [
  'config.json',
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
];

/** The plain (non-WebGPU) multi-thread WASM build; CEO OS runs speech-to-text on the CPU. */
const ORT_FILES = ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'];

const args = process.argv.slice(2);
const force = args.includes('--force');
const pick = args[args.indexOf('--model') + 1];
const size = args.includes('--model') && pick in MODELS ? pick : 'base';
const repo = MODELS[size];

async function download(url, dest, fresh) {
  if (!fresh && fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    return 'kept';
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`download failed (${res.status}) for ${url}`);
  }
  const tmp = `${dest}.part`;
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, dest);
  return 'downloaded';
}

async function main() {
  const modelDir = path.join(OUT, 'models', 'vi');
  const sourceFile = path.join(modelDir, 'source.json');
  const previous = fs.existsSync(sourceFile)
    ? JSON.parse(fs.readFileSync(sourceFile, 'utf8'))
    : null;
  const fresh = force || (previous != null && previous.repo !== repo);
  console.log(`[stt] model ${repo} -> ${path.relative(ROOT, modelDir)}`);
  for (const file of FILES) {
    const url = `https://huggingface.co/${repo}/resolve/main/${file}`;
    const state = await download(url, path.join(modelDir, file), fresh);
    console.log(`[stt]   ${file}: ${state}`);
  }
  fs.writeFileSync(
    sourceFile,
    `${JSON.stringify({ repo, size, at: new Date().toISOString() }, null, 2)}\n`,
  );

  const ortDist = [
    path.join(ROOT, 'client', 'node_modules', 'onnxruntime-web'),
    path.join(ROOT, 'node_modules', 'onnxruntime-web'),
  ].find((dir) => fs.existsSync(path.join(dir, 'dist', ORT_FILES[1])));
  if (!ortDist) {
    throw new Error('onnxruntime-web is not installed; run npm ci first');
  }
  const ortOut = path.join(OUT, 'ort');
  fs.mkdirSync(ortOut, { recursive: true });
  for (const file of ORT_FILES) {
    fs.copyFileSync(path.join(ortDist, 'dist', file), path.join(ortOut, file));
  }
  console.log(`[stt] runtime files -> ${path.relative(ROOT, ortOut)}`);
  console.log('[stt] ready. Voice input works offline from here.');
}

main().catch((error) => {
  console.error(`[stt] ${error.message}`);
  process.exit(1);
});
