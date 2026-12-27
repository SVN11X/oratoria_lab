import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../components';
import { useAi } from '../ai/settings';
import { usePreferences } from '../state';
import type { Stt } from '../voice/stt';
import { wordErrors } from '../voice/speech-audio';
import { makeStt, STT_TEXT } from './engines';
import { MediaSensors } from './sensors';

/** Prueba con el mismo micrófono y motor de la práctica, iniciada explícitamente por la persona. */
export function SttCheck({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const ai = useAi();
  const preferences = usePreferences();
  const [phase, setPhase] = useState<'idle' | 'loading' | 'recording' | 'processing' | 'done'>('idle');
  const [reference, setReference] = useState(
    'Durante la prueba el robot recorrió dos metros. Medimos la distancia y registramos el error de navegación.',
  );
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [label, setLabel] = useState('');
  const [mic, setMic] = useState('');
  const [audio, setAudio] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const alive = useRef(true),
    sensors = useRef<MediaSensors | null>(null),
    stt = useRef<Stt | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const url = useRef(''),
    stopping = useRef(false),
    parts = useRef<string[]>([]);
  const busy = phase === 'loading' || phase === 'recording' || phase === 'processing';
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearInterval(timer.current);
      stt.current?.stop();
      void sensors.current?.stop();
      if (url.current) URL.revokeObjectURL(url.current);
      onBusyChange(false);
    };
  }, [onBusyChange]);

  async function finish() {
    if (stopping.current || !sensors.current) return;
    stopping.current = true;
    clearInterval(timer.current);
    if (alive.current) setPhase('processing');
    stt.current?.setListening(false, sensors.current.now());
    // Cierra el micrófono antes de esperar la inferencia pendiente.
    const blob = await sensors.current.stop();
    sensors.current = null;
    await stt.current?.flush();
    stt.current?.stop();
    stt.current = null;
    if (!alive.current) return;
    if (blob?.size) {
      url.current = URL.createObjectURL(blob);
      setAudio(url.current);
    }
    setText(parts.current.join(' '));
    setPhase('done');
    onBusyChange(false);
  }

  async function start() {
    setError('');
    setNotice('');
    setText('');
    setAudio('');
    setSeconds(0);
    setLevel(0);
    parts.current = [];
    stopping.current = false;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = '';
    setPhase('loading');
    onBusyChange(true);
    setLabel(STT_TEXT[ai.stt] ?? ai.stt);
    try {
      const result = await makeStt(
        {
          onFinal: (value) => {
            if (!alive.current) return;
            parts.current.push(value);
            setText(parts.current.join(' '));
          },
          onError: (message) => alive.current && setError(message),
          onNotice: (message) => alive.current && setNotice(message),
        },
        () => sensors.current?.now() ?? 0,
      );
      if (!alive.current) {
        result.stt?.stop();
        return;
      }
      if (!result.stt)
        throw new Error(result.warning || 'Elige un motor de reconocimiento en Modelos de IA para probarlo.');
      stt.current = result.stt;
      const opened = await MediaSensors.open({
        camera: false,
        record: true,
        threshold: preferences.threshold,
        deviceId: preferences.micId,
        onLive: (value) => alive.current && setLevel(value.level),
        ...(!result.stt.live
          ? { onPcm: (pcm: Float32Array, rate: number, t: number) => stt.current?.feed?.(pcm, rate, t) }
          : {}),
      });
      if (!alive.current) {
        await opened.engine.stop();
        return;
      }
      sensors.current = opened.engine;
      setMic(opened.engine.stream.getAudioTracks()[0]?.label || 'Micrófono seleccionado');
      opened.engine.setPhase('respuesta');
      result.stt.start();
      result.stt.setListening(true, 0);
      setPhase('recording');
      timer.current = setInterval(() => {
        const elapsed = sensors.current?.now() ?? 0;
        if (alive.current) setSeconds(Math.floor(elapsed));
        if (elapsed >= 20) void finish();
      }, 250);
    } catch (cause) {
      stt.current?.stop();
      stt.current = null;
      await sensors.current?.stop();
      sensors.current = null;
      if (alive.current) {
        setError(cause instanceof Error ? cause.message : 'No se pudo probar el micrófono.');
        setPhase('idle');
        onBusyChange(false);
      }
    }
  }

  const comparison = phase === 'done' && !error ? wordErrors(reference, text) : null;
  return (
    <section className="panel" aria-label="Prueba de micrófono y transcripción">
      <h2>Prueba tu transcripción</h2>
      <p className="caption">
        Lee esta frase de ejemplo o escribe una con tus términos técnicos. Después escucha el audio y compara
        el texto. La prueba no se guarda en tu historial.
      </p>
      <label className="field">
        Texto que vas a leer
        <textarea
          rows={4}
          maxLength={1000}
          value={reference}
          disabled={busy}
          onChange={(event) => setReference(event.target.value)}
        />
      </label>
      {ai.stt === 'whisper-tiny' && (
        <Alert tone="warn">
          Tiny prioriza rapidez. Para español técnico prueba Whisper Small; Base es una alternativa más
          ligera. Puedes instalarlos y elegirlos en{' '}
          <Link className="text-link" to="/settings/models">
            Modelos de IA
          </Link>
          .
        </Alert>
      )}
      {ai.stt === 'navegador' && (
        <p className="caption">
          Elegiste reconocimiento en línea: el servicio del navegador puede enviar tu voz para transcribirla.
        </p>
      )}
      {phase === 'recording' ? (
        <>
          <p role="status">
            Grabando prueba: {seconds} de 20 s · {mic}
          </p>
          <div className="mini-meter" aria-label="Nivel de entrada del micrófono">
            <span style={{ width: `${Math.round(level * 100)}%` }} />
          </div>
          <button className="button secondary" onClick={() => void finish()}>
            Terminar prueba
          </button>
        </>
      ) : (
        <button className="button secondary" disabled={busy} onClick={() => void start()}>
          {phase === 'loading'
            ? 'Preparando prueba…'
            : phase === 'processing'
              ? 'Transcribiendo prueba…'
              : 'Grabar prueba (máx. 20 s)'}
        </button>
      )}
      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="warn">{notice}</Alert>}
      {phase === 'done' && (
        <>
          <p className="caption">
            Motor probado: {label} · {mic}
          </p>
          {audio && (
            <audio controls src={audio} aria-label="Escuchar grabación de prueba" style={{ width: '100%' }} />
          )}
          <p>
            <strong>Texto reconocido:</strong>{' '}
            {text || 'No se obtuvo texto. Revisa el micrófono, su volumen y el motor elegido.'}
          </p>
          {comparison && (
            <p className="caption">
              Errores de palabras respecto a la frase: {Math.round(comparison.rate * 100)} % (
              {comparison.edits} cambios / {comparison.words} palabras). Menor es mejor; se ignoran puntuación
              y tildes. Solo vale si leíste el texto indicado.
            </p>
          )}
        </>
      )}
    </section>
  );
}
