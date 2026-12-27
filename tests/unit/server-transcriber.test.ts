import { afterEach, expect, it, vi } from 'vitest';
vi.stubGlobal('location', new URL('http://localhost/'));
const { ServerTranscriber } = await import('../../apps/web/src/services');
afterEach(() => vi.unstubAllGlobals());
const config = { baseUrl: 'http://127.0.0.1:8000/v1', model: 'large-v3-turbo' };
const pcm = (seconds: number) =>
  Float32Array.from({ length: seconds * 16000 }, (_, i) => 0.03 * Math.sin((i * 2 * Math.PI * 200) / 16000));

it('una grabación completa usa el servidor elegido, conserva el orden y no inventa marcas de tiempo', async () => {
  let calls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ text: `Fragmento ${++calls}.` }))),
  );
  const result = await new ServerTranscriber(config).transcribe(
    pcm(25),
    'es',
    new AbortController().signal,
    vi.fn(),
  );
  expect(calls).toBe(2);
  expect(result).toMatchObject({
    source: 'stt-server',
    model: 'large-v3-turbo',
    segments: [{ text: 'Fragmento 1. Fragmento 2.', start: null, end: null }],
  });
});
it('un fallo intermedio devuelve el motivo del servidor y no presenta el texto parcial como completo', async () => {
  let calls = 0;
  vi.stubGlobal('fetch', async () =>
    ++calls === 1
      ? new Response(JSON.stringify({ text: 'Primer fragmento.' }))
      : new Response(JSON.stringify({ detail: 'Modelo no cargado.' }), { status: 400 }),
  );
  await expect(
    new ServerTranscriber(config).transcribe(pcm(25), 'es', new AbortController().signal, vi.fn()),
  ).rejects.toThrow('Modelo no cargado');
});
it('cancelar una grabación aborta la petición HTTP y no entrega una transcripción parcial', async () => {
  const controller = new AbortController();
  let requestedSignal!: AbortSignal;
  vi.stubGlobal(
    'fetch',
    (_url: string, options: RequestInit) =>
      new Promise((_resolve, reject) => {
        requestedSignal = options.signal!;
        requestedSignal.addEventListener('abort', () => reject(new DOMException('Cancelado', 'AbortError')));
      }),
  );
  const result = new ServerTranscriber(config).transcribe(pcm(2), 'es', controller.signal, vi.fn());
  const check = expect(result).rejects.toThrow();
  await vi.waitFor(() => expect(requestedSignal).toBeDefined());
  controller.abort();
  await check;
  expect(requestedSignal.aborted).toBe(true);
});
