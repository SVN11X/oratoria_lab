import { rms } from '@oratoria/audio';

/** Preparación exclusiva del reconocedor. Nunca cambia la grabación ni las mediciones de voz. */
export function prepareSpeech(input: Float32Array, rate = 16000) {
  if (!input.length || !Number.isFinite(rate) || rate < 8000) return null;
  const pcm = input.slice();
  let mean = 0;
  for (const x of pcm) {
    if (!Number.isFinite(x)) throw new Error('El micrófono entregó muestras de audio no válidas.');
    mean += x;
  }
  mean /= pcm.length;
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] = pcm[i]! - mean;
    peak = Math.max(peak, Math.abs(pcm[i]!));
  }
  const size = Math.round(rate * 0.02);
  const energy: number[] = [];
  for (let i = 0; i < pcm.length; i += size) energy.push(rms(pcm.subarray(i, i + size)));
  const ordered = [...energy].sort((a, b) => a - b);
  // Umbral de energía conservador, independiente del umbral usado para evaluar la voz.
  // No es un clasificador neuronal: un ruido intenso todavía puede pasar por actividad.
  const floor = ordered[Math.floor(ordered.length * 0.1)] ?? 0;
  const threshold = Math.max(0.0004, Math.min(0.0012, floor * 2.5));
  const active = energy.flatMap((x, i) => (x > threshold ? [i] : []));
  if (active.length * 0.02 < 0.16) return null;
  const first = active[0]!,
    last = active.at(-1)!;
  const start = Math.max(0, first * size - Math.round(rate * 0.2));
  const end = Math.min(pcm.length, (last + 1) * size + Math.round(rate * 0.25));
  const voiceRms = Math.sqrt(active.reduce((sum, i) => sum + energy[i]! ** 2, 0) / active.length);
  const gain = Math.min(8, Math.max(1, 0.05 / voiceRms), 0.95 / Math.max(peak, 1e-6));
  const prepared = pcm.slice(start, end);
  for (let i = 0; i < prepared.length; i++) prepared[i] = prepared[i]! * gain;
  return {
    pcm: prepared,
    offsetSec: start / rate,
    voicedSec: active.length * 0.02,
    gain,
    lowLevel: voiceRms < 0.006,
  };
}

/** Agrupa frases y conserva 300 ms antes del inicio; nunca envía turnos enteros de silencio. */
export class SpeechBuffer {
  private frames: Float32Array[] = [];
  private samples = 0;
  private quiet = 0;
  private rate = 0;
  private startedAt = 0;
  private active = false;

  constructor(private emit: (pcm: Float32Array, rate: number, t: number) => void) {}

  push(frame: Float32Array, rate: number, t: number) {
    if (!frame.length) return;
    if (!Number.isFinite(rate) || rate < 8000) throw new Error('Frecuencia del micrófono no válida.');
    if (this.rate && this.rate !== rate) this.flush();
    this.rate = rate;
    const size = Math.round(rate * 0.02);
    for (let offset = 0; offset < frame.length; offset += size) {
      const part = frame.slice(offset, offset + size);
      const time = t + offset / rate;
      if (!this.samples) this.startedAt = time;
      this.frames.push(part);
      this.samples += part.length;
      if (rms(part) >= 0.0004) {
        this.active = true;
        this.quiet = 0;
      } else this.quiet += part.length;
      if (!this.active) {
        while (this.frames.length > 1 && this.samples > rate * 0.3) {
          const removed = this.frames.shift()!;
          this.samples -= removed.length;
          this.startedAt += removed.length / rate;
        }
        continue;
      }
      const sec = this.samples / rate,
        silence = this.quiet / rate;
      // Las pausas cortas quedan dentro de la frase; 20 s es el límite de memoria/decodificación.
      if (silence >= 1.2 || (sec >= 6 && silence >= 0.8) || sec >= 20) this.flush();
    }
  }

  flush() {
    if (this.active && this.samples) {
      const pcm = new Float32Array(this.samples);
      let offset = 0;
      for (const frame of this.frames) {
        pcm.set(frame, offset);
        offset += frame.length;
      }
      this.emit(pcm, this.rate, this.startedAt);
    }
    this.reset();
  }

  reset() {
    this.frames = [];
    this.samples = 0;
    this.quiet = 0;
    this.active = false;
  }
}

/** Parámetros implementados por Transformers.js 3.8.1; no usa opciones exclusivas de Python. */
export function speechDecodeOptions(seconds: number) {
  return {
    language: 'spanish',
    task: 'transcribe' as const,
    do_sample: false,
    num_beams: 1,
    // Una frase corta no debe generar cientos de palabras; deja margen al habla rápida y siglas.
    max_new_tokens: Math.min(384, Math.max(64, Math.ceil(Math.min(seconds, 30) * 12 + 32))),
    // Permite repeticiones breves; impide reciclar indefinidamente una secuencia larga de tokens.
    no_repeat_ngram_size: 12,
    chunk_length_s: 30,
    stride_length_s: 5,
  };
}

/** WER de una lectura conocida, sin puntuación ni tildes. No estima confianza del reconocedor. */
export function wordErrors(reference: string, recognized: string) {
  const words = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const expected = words(reference),
    actual = words(recognized);
  if (!expected.length) return null;
  let row = Array.from({ length: actual.length + 1 }, (_, i) => i);
  for (let i = 0; i < expected.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < actual.length; j++)
      next.push(Math.min(next[j]! + 1, row[j + 1]! + 1, row[j]! + (expected[i] === actual[j] ? 0 : 1)));
    row = next;
  }
  const edits = row.at(-1)!;
  return { edits, words: expected.length, rate: edits / expected.length };
}
