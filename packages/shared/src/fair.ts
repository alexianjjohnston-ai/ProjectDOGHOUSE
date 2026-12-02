/**
 * Provably fair core.
 *
 * Every bet is derived from three inputs:
 *   - serverSeed: 32 random bytes chosen by the server. Only its SHA-256 hash is shown
 *     until the player rotates seeds, after which the raw seed is revealed.
 *   - clientSeed: chosen (and changeable) by the player.
 *   - nonce: increments by one for every bet made with the current seed pair.
 *
 * Random floats are produced by HMAC-SHA256(key = serverSeed, msg = `${clientSeed}:${nonce}:${round}`).
 * Each 32-byte digest yields 8 floats (4 bytes each); `round` increments when more are needed.
 * This file has no Node-only dependencies so the browser can run the exact same verification.
 */
import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';

export function hashServerSeed(serverSeed: string): string {
  return bytesToHex(sha256(utf8ToBytes(serverSeed)));
}

function digest(serverSeed: string, clientSeed: string, nonce: number, round: number): Uint8Array {
  return hmac(sha256, utf8ToBytes(serverSeed), utf8ToBytes(`${clientSeed}:${nonce}:${round}`));
}

function bytesToFloat(b: Uint8Array, offset: number): number {
  // Sum of bytes / 256^(i+1): a uniform float in [0, 1) with 32 bits of entropy.
  let f = 0;
  for (let i = 0; i < 4; i++) f += (b[offset + i] as number) / 256 ** (i + 1);
  return f;
}

/** A lazily-expanding stream of provably fair floats in [0, 1). */
export type FloatStream = () => number;

export function createFloatStream(serverSeed: string, clientSeed: string, nonce: number): FloatStream {
  let round = 0;
  let buf = digest(serverSeed, clientSeed, nonce, round);
  let pos = 0;
  return () => {
    if (pos >= 8) {
      round += 1;
      buf = digest(serverSeed, clientSeed, nonce, round);
      pos = 0;
    }
    const f = bytesToFloat(buf, pos * 4);
    pos += 1;
    return f;
  };
}

export function generateFloats(serverSeed: string, clientSeed: string, nonce: number, count: number): number[] {
  const next = createFloatStream(serverSeed, clientSeed, nonce);
  return Array.from({ length: count }, () => next());
}

/** Deterministic non-cryptographic PRNG, used only for offline RTP simulation. */
export function createSimStream(seed: number): FloatStream {
  let s = seed >>> 0 || 1;
  return () => {
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick k distinct indices from 0..n-1 (partial Fisher–Yates driven by the stream). */
export function pickDistinct(next: FloatStream, n: number, k: number): number[] {
  const pool = Array.from({ length: n }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < k; i++) {
    const idx = Math.floor(next() * pool.length);
    out.push(pool.splice(idx, 1)[0] as number);
  }
  return out;
}
