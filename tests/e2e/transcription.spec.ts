import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { presetAi, trackExternal, fixtureWav } from './helpers';

const reference =
  'Durante la prueba el robot recorrió dos metros. Medimos la distancia y registramos el error de navegación.';
async function microphone(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { probeStreams: MediaStream[] };
    state.probeStreams = [];
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      await context.resume();
      const tone = context.createOscillator();
      const target = context.createMediaStreamDestination();
      tone.connect(target);
      tone.start();
      state.probeStreams.push(target.stream);
      return target.stream;
    };
  });
}

test('prueba el micrófono con el motor configurado, compara la lectura y libera las pistas', async ({
  page,
}) => {
  await presetAi(page, {
    stt: 'servidor',
    sttServer: { baseUrl: 'http://127.0.0.1:8000/v1', model: 'large-v3-turbo' },
    tts: 'texto',
    useLlm: false,
    assign: { conversacion: 'conservar', evaluacion: 'conservar' },
  });
  await microphone(page);
  let calls = 0;
  await page.route('http://127.0.0.1:8000/v1/audio/transcriptions', async (route) => {
    calls++;
    expect(route.request().postDataBuffer()!.includes(Buffer.from('large-v3-turbo'))).toBe(true);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ text: reference }),
    });
  });
  await page.goto('/#/practice/tesis');
  await page.getByLabel('Título de la tesis').fill('Ensayo de audio');
  const probe = page.getByRole('region', { name: 'Prueba de micrófono y transcripción' });
  await probe.getByRole('button', { name: 'Grabar prueba (máx. 20 s)' }).click();
  await expect(probe.getByText(/Grabando prueba: 1 de/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar a la simulación' })).toBeDisabled();
  await probe.getByRole('button', { name: 'Terminar prueba' }).click();
  await expect(probe.getByText(`Texto reconocido: ${reference}`, { exact: true })).toBeVisible();
  await expect(probe.getByText(/Errores de palabras respecto a la frase: 0 %/)).toBeVisible();
  await expect(page.getByLabel('Escuchar grabación de prueba')).toHaveAttribute('src', /^blob:/);
  await expect(page.getByRole('button', { name: 'Entrar a la simulación' })).toBeEnabled();
  expect(calls).toBe(1);
  expect(
    await page.evaluate(() =>
      (window as unknown as { probeStreams: MediaStream[] }).probeStreams.every((stream) =>
        stream.getTracks().every((track) => track.readyState === 'ended'),
      ),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('oratoria-ai-v1')!).state.assign.conversacion),
  ).toBe('conservar');
});

test('revisa una frase sin bucles antes de evaluarla y conserva el modelo STT y sus tiempos completos', async ({
  page,
}) => {
  const original = 'El robot no me va bien.';
  await presetAi(page, {
    stt: 'servidor',
    sttServer: { baseUrl: 'http://127.0.0.1:8000/v1', model: 'large-v3-turbo' },
    tts: 'texto',
    useLlm: false,
  });
  await microphone(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      'oratoria-practice-v1',
      JSON.stringify({
        state: {
          setups: {
            tesis: {
              inputMode: 'voz',
              openingMinutes: 0,
              questions: 2,
              followUps: false,
              interruptions: false,
              camera: false,
              record: false,
              avatars: 'ilustrados',
              autoEnd: 0,
            },
          },
        },
        version: 0,
      }),
    ),
  );
  await page.route('http://127.0.0.1:8000/v1/audio/transcriptions', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ text: original }),
    });
  });
  await page.goto('/#/practice/tesis');
  await expect(page.getByLabel('Revisar cada respuesta transcrita', { exact: false })).toBeChecked();
  await page.getByLabel('Título de la tesis').fill('Prueba de transcripción técnica');
  await page.getByRole('button', { name: 'Entrar a la simulación' }).click();
  await expect(page.getByText('Hablando', { exact: true })).toBeVisible({ timeout: 30000 });
  // El micrófono suena también durante la pregunta: la respuesta empieza cuando aparece el botón.
  await expect(page.getByRole('button', { name: 'Terminé mi respuesta' })).toBeVisible({ timeout: 30000 });
  // La app descarta menos de 0,16 s de voz: en una máquina lenta el clic llegaba antes que el audio.
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Terminé mi respuesta' }).click();
  const review = page.getByLabel('Revisa la transcripción antes de enviarla');
  await expect(review).toHaveValue(original);
  await review.fill(reference);
  await page.getByRole('button', { name: 'Enviar transcripción revisada' }).click();
  await expect(review).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Terminé mi respuesta' })).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'Terminar la práctica ahora' }).click();
  await expect(page.getByRole('heading', { name: 'Lo que se observó' })).toBeVisible({ timeout: 30000 });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Datos (JSON)' }).click();
  const record = JSON.parse(await readFile((await (await download).path())!, 'utf8'));
  expect(record.transcriptReviews[0]).toMatchObject({ original, accepted: reference, action: 'corrected' });
  expect(record.engines.sttModel).toBe('large-v3-turbo');
  const times = record.diagnostics.turns.find(
    (turn: { timings: { recognitionMs?: number } }) => turn.timings.recognitionMs !== undefined,
  ).timings;
  expect(times.recognitionMs).toBeGreaterThanOrEqual(190);
  expect(times.recognitionAudioMs).toBeGreaterThan(0);
  expect(JSON.stringify(record.diagnostics)).not.toContain(original);
});

test('configura Turbo local con una acción explícita y no inicia instalaciones ni solicitudes externas', async ({
  page,
}) => {
  const external = trackExternal(page);
  await page.goto('/#/settings/models');
  await page.getByText('Servidores locales opcionales de voz y transcripción', { exact: true }).click();
  await page.getByRole('button', { name: 'Usar Large v3 Turbo local' }).click();
  await expect(page.getByLabel('Transcripción: dirección base')).toHaveValue('http://127.0.0.1:8000/v1');
  await expect(page.getByLabel('Transcripción: modelo')).toHaveValue('large-v3-turbo');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('oratoria-ai-v1')!).state.stt)).toBe(
    'servidor',
  );
  expect(external).toEqual([]);
});

test('un audio importado usa Turbo del servidor, se guarda y conserva su procedencia al recargar', async ({
  page,
}) => {
  await presetAi(page, {
    stt: 'servidor',
    sttServer: { baseUrl: 'http://127.0.0.1:8000/v1', model: 'large-v3-turbo', vocabulary: 'ROS 2, LiDAR' },
    tts: 'texto',
    useLlm: false,
  });
  await page.route('http://127.0.0.1:8000/v1/audio/transcriptions', (route) => {
    expect(route.request().postDataBuffer()!.includes(Buffer.from('ROS 2, LiDAR'))).toBe(true);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ text: reference }),
    });
  });
  await page.goto('/#/practice/analizar');
  await page
    .getByLabel('Importar audio', { exact: true })
    .setInputFiles({ name: 'prueba.wav', mimeType: 'audio/wav', buffer: fixtureWav() });
  await page.getByRole('button', { name: 'Analizar audio', exact: true }).click();
  await page.getByRole('button', { name: 'Transcribir con servidor large-v3-turbo' }).click();
  await expect(page.getByText(reference, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar en historial', exact: true }).click();
  await page.getByRole('button', { name: 'Transcripción', exact: true }).click();
  await expect(page.getByText(/Servidor STT · revisión 1/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Transcripción', exact: true }).click();
  await expect(page.getByLabel('Texto del segmento 1')).toHaveValue(reference);
});
