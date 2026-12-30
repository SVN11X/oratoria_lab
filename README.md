[Read this page in English](README.en.md)

# Oratoria Lab

Practica tu defensa de tesis o una entrevista con una comisión simulada, y recibe un informe con ejercicios.

![Cargas tu documento, una comisión simulada te pregunta y recibes un informe con ejercicios.](docs/images/practice.es.svg)

## La idea en un minuto

En tres semanas defiendes tu tesis. Has leído tu documento muchas veces, pero nadie te ha hecho preguntas difíciles sobre él.

Con Oratoria Lab ensayas antes:

1. **📄 Carga.** Sube tu tesis o tus láminas en PDF, Word, PowerPoint o texto.
2. **👥 Configura.** Elige quién te pregunta, con qué dificultad y con qué trato.
3. **🎙️ Responde.** Hablando o escribiendo. Las preguntas citan la página o lámina.
4. **📝 Revisa.** El informe muestra cada criterio con frases tuyas como prueba.

También sirve para una entrevista de trabajo, un debate, una exposición o una conversación difícil.

## Palabras que vas a encontrar

| Palabra      | Qué significa                                                        |
| ------------ | -------------------------------------------------------------------- |
| Comisión     | El grupo de personas simuladas que te hace preguntas.                |
| Modelo de IA | Un archivo que permite a tu computador escribir o entender lenguaje. |
| Ollama       | Un programa gratuito que ejecuta modelos de IA en tu computador.     |
| Whisper      | Un modelo que convierte la voz en texto.                             |

## Inicio rápido

Necesitas [Git](https://git-scm.com/downloads) y [Node.js](https://nodejs.org/) 22.12 o superior, el programa que ejecuta el proyecto. Escribe esto en una terminal, la ventana donde se dan órdenes con texto:

```bash
git clone https://github.com/SVN11X/oratoria_lab
cd oratoria_lab
npm install --global pnpm@11.25.0
pnpm install --frozen-lockfile
pnpm dev
```

La última línea muestra una dirección local, normalmente `http://localhost:5173`. Ábrela en Chrome, Edge o Firefox. Sin modelos de IA ya puedes practicar: las preguntas salen de reglas y respondes escribiendo.

## Un paso más: qué pasa por dentro

![El navegador guarda tus sesiones, Ollama puede dar voz propia a la comisión y Whisper puede pasar tu voz a texto.](docs/images/local.es.svg)

El navegador guarda tus sesiones en tu equipo, sin cuentas. Si instalas [Ollama](https://ollama.com/download), un modelo redacta las preguntas de la comisión. Con Whisper, tu voz se convierte en texto. Ningún modelo se descarga sin que lo pidas. Usar un servicio en línea para reconocer la voz o un servidor externo requiere que lo elijas.

Las notas de voz, mirada y postura son estimaciones para practicar. No juzgan a la persona y no se han validado con evaluadores.

## Para profundizar

| Si quieres                                  | Lee                                  |
| ------------------------------------------- | ------------------------------------ |
| Ver todas las funciones, comandos y límites | [Referencia](docs/reference.md)      |
| Saber qué está probado y qué no             | [Estado](docs/STATUS.md)             |
| Saber qué equipo necesitas                  | [Requisitos](docs/HARDWARE.md)       |
| Saber qué datos se guardan                  | [Privacidad](docs/PRIVACY.md)        |
| Entender el código                          | [Arquitectura](docs/ARCHITECTURE.md) |

## Contribuir

No hay una guía de contribución. Antes de proponer un cambio, ejecuta las comprobaciones de la [referencia](docs/reference.md).

## Licencia

El código usa la licencia [MIT](LICENSE), que permite usarlo y modificarlo. Una pieza de las voces, eSpeak NG, usa la licencia GPL-3.0. Los detalles están en [licencias](docs/LICENSES.md).
