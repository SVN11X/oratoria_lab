import { afterEach, expect, it, vi } from 'vitest';
import { rms } from '@oratoria/audio';
import {
  prepareSpeech,
  SpeechBuffer,
  speechDecodeOptions,
  wordErrors,
} from '../../apps/web/src/voice/speech-audio';
vi.stubGlobal('location', new URL('http://localhost/'));
const { ServerStt } = await import('../../apps/web/src/voice/stt');
afterEach(() => vi.unstubAllGlobals());
const tone = (seconds: number, amplitude = 0.002, rate = 16000) =>
  Float32Array.from(
    { length: seconds * rate },
    (_, i) => amplitude * Math.sin((2 * Math.PI * 200 * i) / rate),
  );

it('rescata voz débil entre silencios sin modificar el original ni la pausa interna', () => {
  const input = new Float32Array(16000 * 12);
  input.set(tone(1), 16000 * 2);
  input.set(tone(1), 16000 * 3.5);
  const original = input.slice();
  expect(rms(input)).toBeLessThan(0.004); // El filtro anterior descartaba todo el fragmento.
  const prepared = prepareSpeech(input)!;
  expect(prepared).not.toBeNull();
  expect(prepared.offsetSec).toBeCloseTo(1.8, 2);
  expect(prepared.pcm.length / 16000).toBeCloseTo(2.95, 2);
  expect(prepared.gain).toBe(8);
  expect(prepared.lowLevel).toBe(true);
  expect(rms(prepared.pcm.subarray(16000 * 1.3, 16000 * 1.6))).toBeLessThan(0.00001);
  expect(input).toEqual(original);
});
it('silencio, desplazamiento DC y un clic breve no se convierten en texto', () => {
  expect(prepareSpeech(new Float32Array(16000))).toBeNull();
  expect(prepareSpeech(new Float32Array(16000).fill(0.05))).toBeNull();
  const click = new Float32Array(16000);
  click.set(tone(0.04, 0.3), 3000);
  expect(prepareSpeech(click)).toBeNull();
  expect(() => prepareSpeech(new Float32Array([NaN]))).toThrow();
});
it('la ganancia conserva el límite digital y no amplifica por encima de ocho', () => {
  const prepared = prepareSpeech(tone(2, 0.999))!;
  expect(Math.max(...prepared.pcm)).toBeLessThanOrEqual(0.950001);
  expect(prepared.gain).toBeLessThanOrEqual(8);
});
it('no acumula silencios iniciales y entrega el habla con margen anterior y posterior', () => {
  const emit = vi.fn();
  const buffer = new SpeechBuffer(emit);
  buffer.push(new Float32Array(16000 * 30), 16000, 0);
  expect(emit).not.toHaveBeenCalled();
  buffer.push(tone(2), 16000, 30);
  buffer.push(new Float32Array(16000 * 2), 16000, 32);
  expect(emit).toHaveBeenCalledTimes(1);
  expect(emit.mock.calls[0]![0].length / 16000).toBeLessThan(3.6);
  expect(emit.mock.calls[0]![2]).toBeCloseTo(29.7, 1);
  buffer.flush();
  expect(emit).toHaveBeenCalledTimes(1);
});
it('un cambio de frecuencia separa trabajos y el máximo de 20 s no pierde muestras de voz continua', () => {
  const emit = vi.fn();
  const buffer = new SpeechBuffer(emit);
  buffer.push(tone(22, 0.1), 16000, 0);
  buffer.push(tone(1, 0.1, 48000), 48000, 22);
  buffer.flush();
  expect(emit.mock.calls.map((call) => [call[0].length, call[1]])).toEqual([
    [320000, 16000],
    [32000, 16000],
    [48000, 48000],
  ]);
});
it('envía voz débil normalizada como WAV de 16 kHz y mide todo el trabajo aunque flush sea inmediato', async () => {
  let wav!: Blob;
  const fetcher = vi.fn(async (_url: unknown, init: RequestInit) => {
    const form = init.body as FormData;
    wav = form.get('file') as Blob;
    expect(form.get('model')).toBe('large-v3-turbo');
    await new Promise((resolve) => setTimeout(resolve, 30));
    return new Response(JSON.stringify({ text: 'El robot usa ROS (dos) y el sensor [láser].' }));
  });
  vi.stubGlobal('fetch', fetcher);
  const onFinal = vi.fn(),
    onNotice = vi.fn();
  const stt = new ServerStt(
    { baseUrl: 'http://127.0.0.1:8000/v1', model: 'large-v3-turbo' },
    { onFinal, onNotice },
  );
  stt.setListening(true, 0);
  stt.feed(tone(2, 0.002, 48000), 48000, 0);
  stt.feed(new Float32Array(48000 * 1.3), 48000, 2);
  await vi.waitFor(() => expect(onFinal).toHaveBeenCalled());
  await stt.flush();
  const data = new DataView(await wav.arrayBuffer());
  expect(data.getUint32(24, true)).toBe(16000);
  expect(data.getUint16(22, true)).toBe(1);
  expect(data.getInt16(44 + 40, true)).toBeGreaterThan(200);
  expect(onFinal.mock.calls[0]![0]).toContain('ROS (dos)');
  expect(onFinal.mock.calls[0]![0]).toContain('[láser]');
  expect(onNotice).toHaveBeenCalled();
  expect(stt.model).toBe('large-v3-turbo');
  const metrics = stt.takeMetrics();
  expect(metrics.recognitionMs).toBeGreaterThanOrEqual(25);
  expect(metrics.recognitionAudioMs).toBeGreaterThan(1900);
  expect(stt.takeMetrics().recognitionMs).toBe(0);
});
it('la lectura conocida cuenta sustituciones, omisiones y añadidos sin confundir WER con confianza', () => {
  expect(wordErrors('Navegación, láser.', 'navegacion laser')).toMatchObject({ rate: 0 });
  expect(wordErrors('el robot usa un sensor', 'el robot mide sensor nuevo')).toMatchObject({
    edits: 3,
    words: 5,
    rate: 0.6,
  });
  expect(wordErrors('robot', '')).toMatchObject({ rate: 1 });
  expect(wordErrors('robot', 'uno dos tres')).toMatchObject({ rate: 3 });
  expect(wordErrors('', 'robot')).toBeNull();
});
it('limita tokens por fragmento y permite repeticiones breves sin opciones de Python inexistentes', () => {
  expect(speechDecodeOptions(1)).toMatchObject({
    language: 'spanish',
    task: 'transcribe',
    do_sample: false,
    max_new_tokens: 64,
    no_repeat_ngram_size: 12,
  });
  expect(speechDecodeOptions(20).max_new_tokens).toBeGreaterThan(200);
  expect(speechDecodeOptions(600).max_new_tokens).toBe(384);
});
