# Transcripción y Whisper Large v3 Turbo

La sesión adjunta usó Whisper Tiny. La revisión de repeticiones del parche anterior funcionó dos veces, pero no resuelve frases deformadas sin bucles. Las valoraciones de contenido siguen dependiendo de comprobar primero el texto reconocido.

## Comprobar el micrófono

En la configuración de una práctica hablada aparece **Prueba tu transcripción**. Escribe una frase que puedas leer en veinte segundos, pulsa **Grabar prueba**, léela y pulsa **Terminar prueba**. Escucha el audio y compara el texto. Si la grabación ya llega baja, distorsionada o desde otro micrófono, revisa el dispositivo y su nivel en Configuración y Windows.

El porcentaje mostrado es WER: sustituciones, omisiones y añadidos divididos por las palabras de referencia. Se ignoran puntuación y tildes; no se igualan cifras con números escritos. Puede superar 100 %. Solo tiene sentido si leíste el texto indicado; no es una confianza del modelo.

La prueba usa el mismo motor y micrófono de la práctica. Solo graba al pulsar el botón, se detiene a los veinte segundos y no se guarda en el historial. El reconocimiento en línea del navegador sigue requiriendo elegir esa opción.

**Revisar cada respuesta transcrita** viene activado para comprobarla antes de enviarla al interlocutor y al evaluador. Puedes desactivarlo; queda el botón **Revisar mi respuesta** y el aviso automático de repeticiones. Se conservan original y revisión; ese tiempo no se añade a la respuesta oral.

## Alternativa sin Python

En **Configuración → Modelos de IA**, puedes instalar y elegir Whisper Small multilingüe, ya incluido en el catálogo. Base consume menos. Tiny prioriza rapidez y no dio un resultado aceptable en esta sesión. Compara con tu voz: un modelo mayor no arregla una grabación defectuosa y puede tardar más con WASM en el navegador.

## Instalar el servidor de Turbo

La app sigue siendo estática. El servidor corre aparte en el mismo equipo y recibe fragmentos WAV. No es un modelo de Ollama. La integración sirve para prácticas guiadas, grabaciones libres, audios importados y retranscripción desde el historial.

Se requiere Windows de 64 bits y Python 3.12 de 64 bits con el lanzador `py`. Desde la raíz del repositorio:

```powershell
py -3.12 --version
```

Primera ejecución, con instalación y descarga de pesos solicitadas explícitamente:

```powershell
.\scripts\Iniciar-Transcripcion.ps1 -Instalar -DescargarModelo -Modelo turbo -Dispositivo cpu
```

Se crean `.venv-stt` y `local-models/stt/turbo`, excluidos de Git. No se borran modelos ni se cambian asignaciones de Ollama. Para las ejecuciones posteriores:

```powershell
.\scripts\Iniciar-Transcripcion.ps1 -Modelo turbo -Dispositivo cpu
```

La CPU usa INT8. Es una ruta de compatibilidad: no se promete latencia interactiva con Turbo en el i5-10300H. El modelo permanece cargado. Ctrl+C detiene el servidor.

### Usar la RTX 2060

faster-whisper requiere cuBLAS de CUDA 12 y cuDNN 9 para CUDA 12 en `PATH`. El script no instala controladores ni estas bibliotecas. Una vez preparados:

```powershell
.\scripts\Iniciar-Transcripcion.ps1 -Modelo turbo -Dispositivo cuda
```

Esta opción usa `int8_float16`, una instancia y un trabajo a la vez. No cambia a CPU silenciosamente si CUDA falla. Conserva la salida completa para diagnosticar bibliotecas o memoria.

La RTX 2060 tiene 6 GB y Ollama también puede usarlos. No se ha medido aquí si Turbo cuantizado y Qwen con tu contexto caben juntos. La tabla de OpenAI estima unos 6 GB para Turbo en su implementación; no equivale al consumo de faster-whisper cuantizado. Comprueba con ambos procesos activos:

```powershell
ollama ps
nvidia-smi --query-gpu=memory.total,memory.used,memory.free,utilization.gpu --format=csv
```

Si falta memoria, compara Small en GPU o Turbo en CPU. No hace falta borrar modelos. El script admite `turbo`, `small` y `medium`; otra variante requiere su propia descarga explícita.

## Conectar la app

Mantén el servidor abierto y arranca `pnpm dev` en otra consola. En **Modelos de IA → Servidores locales opcionales**, pulsa **Usar Large v3 Turbo local**. Este botón solo configura la conexión.

| Campo               | Valor                                        |
| ------------------- | -------------------------------------------- |
| Motor               | Servidor de transcripción local              |
| Dirección base      | `http://127.0.0.1:8000/v1`                   |
| Modelo              | `large-v3-turbo`                             |
| Términos opcionales | Por ejemplo, `ROS 2, LiDAR, SLAM, odometría` |

Los términos son pistas de decodificación, no correcciones ni respuestas esperadas. Escribe solo nombres y términos y comprueba el resultado.

Puedes verificar que está listo desde otra consola:

```powershell
Invoke-RestMethod 'http://127.0.0.1:8000/health'
```

Debe informar `ready: true`, `model: large-v3-turbo`, dispositivo y cuantización. Prueba el micrófono antes de hacer otra defensa completa.

El servidor escucha solo en `127.0.0.1`. Autoriza la app en localhost/127.0.0.1, puertos 5173/4173, y orígenes locales de Tauri. Para otro origen se puede arrancar `server.py` directamente con `--origin ORIGEN_EXACTO`. Un sitio publicado puede requerir además permiso del navegador para acceder a la red local; no se verificó ese recorrido desde GitHub Pages.

## Comportamiento y mediciones

- Se conservan 300 ms anteriores a la actividad y se agrupa audio en pausas, con un máximo de veinte segundos por fragmento.
- Se quita componente continua, se conservan márgenes alrededor de la actividad y se aplica ganancia limitada a una copia para STT. No cambia la grabación ni las mediciones de volumen. El filtro de energía del navegador no es un VAD neuronal; un ruido intenso todavía puede pasar.
- Whisper en navegador usa español, generación sin muestreo, tokens limitados según duración y un bloqueo de secuencias repetidas de doce tokens. No demuestra exactitud ni arregla todas las sustituciones.
- El servidor usa Turbo, búsqueda con cinco candidatos, Silero VAD y controles de silencio/probabilidad/compresión. No arrastra el texto de fragmentos anteriores.
- El worker serializa precarga, inferencia y cambio de modelo; libera la instancia anterior al cambiarlo.
- La API nativa devuelve texto sin tiempos por palabra. Las grabaciones completas se guardan con intervalos nulos, sin fabricar marcas.
- Cancelar aborta HTTP y descarta resultados tardíos. Una inferencia ya iniciada puede terminar en el servidor.
- Los nuevos informes guardan el modelo STT configurado. Los datos anteriores se conservan.

El diagnóstico distingue **Transcripción final** —solo lo pendiente al cerrar el turno— de **Reconocimiento de todos los fragmentos**, que suma el trabajo también mientras hablabas. En servidor incluye la ida y vuelta HTTP. **Cola de reconocimiento** incluye la espera del cliente y la preparación local del audio. **Audio enviado al reconocedor** registra la duración del audio preparado. El cociente reconocimiento/audio ayuda a comparar procesamiento por segundo de audio; no es latencia conversacional. No se deben sumar percentiles de fases que se solapan.

Los pesos se descargan desde revisiones concretas en `tools/stt/server.py`. Turbo usa la conversión CTranslate2 de `mobiuslabsgmbh/faster-whisper-large-v3-turbo`; Small y Medium, las de Systran. Repositorio y revisión quedan en `oratoria-model.json`. Son archivos distintos de los ONNX del navegador. Recibir audio nunca dispara la descarga.

## Verificación y límites

```powershell
pnpm format:check
pnpm check
pnpm test:e2e
```

Pruebas opcionales del servidor:

```powershell
.\.venv-stt\Scripts\python.exe -m pip install -r tools\stt\requirements-test.txt
.\.venv-stt\Scripts\python.exe -m unittest discover -s tools\stt -v
```

Se prueban señales conocidas, audio débil entre silencios, preservación de originales/pausas, remuestreo, serialización, cancelación, WER de ejemplos, HTTP y revisión/persistencia en navegador. Silero usa su modelo real incluido sobre silencio; el reconocimiento del servidor se prueba con respuestas controladas. Esto no es una medición de exactitud con tu voz.

Pendiente: WER con audio humano y referencia literal; pesos reales de Turbo; CUDA/cuDNN, memoria compartida y tiempos en la RTX 2060; ejecución de PowerShell y build nativo Windows. No se promete un porcentaje de mejora ni segundos de ahorro antes de medirlos.

## Fuentes y licencias

- [OpenAI Whisper](https://github.com/openai/whisper), MIT; [faster-whisper](https://github.com/SYSTRAN/faster-whisper), MIT.
- [CTranslate2](https://github.com/OpenNMT/CTranslate2), MIT; [Hugging Face Hub](https://github.com/huggingface/huggingface_hub), Apache-2.0.
- [FastAPI](https://github.com/fastapi/fastapi), MIT; [Starlette](https://github.com/Kludex/starlette), BSD-3-Clause; [Uvicorn](https://github.com/Kludex/uvicorn), BSD-3-Clause; [python-multipart](https://github.com/Kludex/python-multipart), Apache-2.0.
- [Transformers.js 3.8.1](https://github.com/huggingface/transformers.js/tree/3.8.1): opciones contrastadas también con el código instalado de esa versión.
