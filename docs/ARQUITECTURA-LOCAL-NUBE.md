# Modelos y cuellos de botella

Revisión del 24 de octubre de 2026 para el equipo indicado: i5-10300H, unos 64 GB de RAM y RTX 2060 de 6 GB. Un modelo instalado no es necesariamente el más adecuado para cada función.

## Evidencia de la última sesión

El JSON registra trece respuestas, dos revisiones de bucles, Qwen3.5 4B para conversación/evaluación, Whisper Tiny, Piper y visión activada. También hay frases deformadas sin repeticiones: el detector de bucles no mide fidelidad. Estos adjuntos no incluyen audio y referencia humana para calcular WER.

Medianas sobre las mediciones presentes:

| Medición                      | Muestras |  Mediana |   Máximo |
| ----------------------------- | -------: | -------: | -------: |
| Recuperación documental       |       13 |  0,238 s |  3,338 s |
| Generación del interlocutor   |       13 |  6,060 s | 12,125 s |
| Prompt de Ollama              |       13 |  2,711 s |  3,213 s |
| Hasta el primer audio         |       15 |  9,521 s | 20,929 s |
| Inferencia acumulada de Piper |       15 | 10,514 s | 38,383 s |
| Síntesis total acumulada      |       15 | 11,926 s | 38,416 s |
| Transcripción final pendiente |       13 |  1,161 s | 12,884 s |

Ollama registró una mediana de 34,14 tokens/s. La síntesis acumulada incluye trabajo durante la reproducción; la transcripción final solo mide lo pendiente al cerrar el turno. Los tiempos se solapan y sus percentiles no se suman. No se midieron CPU/GPU para atribuir cambios a memoria, temperatura o contención.

## Reparto propuesto

| Función                   | Primer cambio                                                                                                                                                        | Cuándo comparar nube                                                                                       |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Reconocimiento            | Probar Turbo con faster-whisper/Silero fuera de WASM. Small en navegador es una alternativa sencilla.                                                                | Si con audio limpio persisten errores o no sigue el ritmo sin perjudicar Ollama.                           |
| Voz                       | Comparar voz local del sistema y Piper con el mismo texto. Un servidor nativo de TTS es otra prueba.                                                                 | Si la síntesis sigue dominando la espera y una voz remota mejora latencia/naturalidad con coste aceptable. |
| Conversación              | Mantener inicialmente Qwen3.5 4B para aislar STT; recortar contexto innecesario antes de aumentar tamaño.                                                            | Si con texto fiel y buenas fuentes persisten problemas de pertinencia o rigor.                             |
| Evaluación final          | Corregir primero el texto; después comparar el 4B con el Qwen3.5 9B ya instalado, con la misma sesión y citas. El 9B puede tardar más y usar RAM si no cabe en VRAM. | Si la calidad sigue siendo insuficiente. Se puede tolerar más demora que entre turnos.                     |
| Documentos/embeddings     | Conservar extracción y recuperación local. Confirmar la asignación: estar instalado no demuestra que se esté usando.                                                 | Ante fallos medidos de extracción/recuperación que no se resuelvan localmente.                             |
| Cámara/métricas acústicas | Mantener local.                                                                                                                                                      | Esta sesión no aporta una razón para enviarlas a nube.                                                     |

Esta entrega añade el servidor STT local de [TRANSCRIPCION.md](TRANSCRIPCION.md). Las otras rutas son opciones para comparar; no se activa ni implementa una migración de proveedor.

## ¿Estamos usando los mejores modelos?

Whisper Tiny no está dando un resultado aceptable aquí. Large v3 Turbo es un candidato sólido y compatible, no un ganador medido con tu voz. OpenAI lo describe como una versión más rápida de Large v3 con una pequeña pérdida de calidad. Los aproximadamente 6 GB de su tabla pertenecen a su implementación; no equivalen a faster-whisper INT8/FP16. Hay que medir cómo comparte VRAM con Ollama.

También existen **Qwen3-ASR 0.6B y 1.7B**, con español. Son modelos de audio diferentes de los Qwen3.5 de conversación instalados. Requieren otro adaptador/runtime; escribir su nombre en faster-whisper no los integra. Merecen una comparación posterior con una grabación fija y referencia humana. No se instalaron ni evaluaron aquí.

En nube, el catálogo actual de OpenAI ofrece **GPT-Transcribe** para archivos/turnos completos y **GPT-Live-Transcribe** para texto durante el habla con baja latencia, con ayudas de contexto y vocabulario. **Deepgram Nova-3 Multilingual** es otro candidato en español. No se afirma que uno gane para tu acento o términos sin probar la misma grabación.

La nube libera recursos locales y puede aportar mejores modelos/streaming, pero añade subida de audio, red y facturación. Una captura defectuosa sigue siendo un problema. Las claves de proveedor deben quedar en un backend, fuera del código estático y del repositorio. No se enviaron audios o documentos a esos servicios.

## Cómo decidir

1. Grabar una muestra con audífonos y preparar una referencia literal revisada: habla normal, términos técnicos, cifras y pausas.
2. Usar el mismo audio para cada motor y cambiar una función a la vez; sesiones distintas no aíslan el efecto del modelo.
3. Separar carga inicial de ejecución con modelo cargado. Medir errores de palabras, cifras/siglas, texto inventado durante silencios, procesamiento por segundo de audio y espera al terminar de hablar.
4. Comprobar `ollama ps` y `nvidia-smi` con STT y conversación activos, crecimiento de cola y recargas.
5. Para TTS usar las mismas preguntas y medir primer audio, además de escuchar pronunciación, pausas y ritmo.
6. Elegir local, nube o una mezcla según esas medidas. Una mezcla inicial razonable mantiene documentos/cámara locales y compara STT/TTS remotos por separado del LLM.

## Fuentes primarias

- [OpenAI Whisper](https://github.com/openai/whisper) y [Turbo](https://huggingface.co/openai/whisper-large-v3-turbo).
- [faster-whisper: cuantización, CUDA y Silero](https://github.com/SYSTRAN/faster-whisper).
- [Qwen3-ASR 1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B), idiomas y runtimes. Las cifras publicadas por su autor no sustituyen una prueba con tu voz.
- [GPT-Transcribe](https://developers.openai.com/api/docs/models/gpt-transcribe) y [GPT-Live-Transcribe](https://developers.openai.com/api/docs/models/gpt-live-transcribe).
- [Deepgram: modelos e idiomas](https://developers.deepgram.com/docs/models-languages-overview).

El reparto propuesto es una inferencia a partir de las fuentes y el diagnóstico, no el resultado de una comparación local/nube ya ejecutada.
