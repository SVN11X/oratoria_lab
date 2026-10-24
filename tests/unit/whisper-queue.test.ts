import { expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({
  active: 0,
  max: 0,
  loads: [] as string[],
  disposals: 0,
  options: [] as Record<string, unknown>[],
}));
vi.mock('../../apps/web/node_modules/@huggingface/transformers', () => ({
  env: { backends: { onnx: { wasm: {} } } },
  pipeline: async (_task: string, model: string) => {
    state.loads.push(model);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const run = Object.assign(
      async (_pcm: Float32Array, options: Record<string, unknown>) => {
        state.options.push(options);
        state.max = Math.max(state.max, ++state.active);
        await new Promise((resolve) => setTimeout(resolve, 10));
        state.active--;
        return { text: 'Texto de prueba.' };
      },
      {
        dispose: async () => {
          expect(state.active).toBe(0);
          state.disposals++;
        },
      },
    );
    return run;
  },
}));
vi.mock('@oratoria/model-manager', () => ({
  managed: (id: string) => ({ kind: 'stt', cache: id, dir: id }),
  verifyManaged: async () => true,
  managedKey: () => '',
}));
it('Whisper serializa precarga, decodificación y cambio de modelo y aplica los límites reales de generación', async () => {
  const worker = {
    location: { origin: 'http://localhost' },
    onmessage: null as null | ((event: unknown) => void),
    postMessage: vi.fn(),
  };
  vi.stubGlobal('self', worker);
  vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined }) });
  try {
    await import('../../apps/web/src/voice/whisper.worker');
    const request = { model: 'whisper-tiny', base: '/', pcm: new Float32Array(16000) };
    worker.onmessage!({ data: { id: 1, ...request, pcm: undefined } });
    worker.onmessage!({ data: { id: 2, ...request } });
    worker.onmessage!({ data: { id: 3, ...request, timestamps: true } });
    worker.onmessage!({ data: { id: 4, ...request, model: 'whisper-small' } });
    await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledTimes(4));
    expect(state.max).toBe(1);
    expect(state.loads).toEqual(['whisper-tiny', 'whisper-small']);
    expect(state.disposals).toBe(1);
    expect(
      state.options.every((options) => options.no_repeat_ngram_size === 12 && options.max_new_tokens === 64),
    ).toBe(true);
    expect(state.options[1]!.return_timestamps).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
