[Lee esta página en español](README.md)

# Oratoria Lab

Practice your thesis defense or a job interview with a simulated committee, and get a report with exercises.

![You load your document, a simulated committee asks you questions and you get a report with exercises.](docs/images/practice.en.svg)

## The idea in one minute

You defend your thesis in three weeks. You have read your document many times, but nobody has asked you hard questions about it.

With Oratoria Lab you rehearse first:

1. **📄 Load.** Add your thesis or your slides as PDF, Word, PowerPoint or text.
2. **👥 Set up.** Choose who asks you, how hard and in what manner.
3. **🎙️ Answer.** By speaking or typing. The questions quote the page or slide.
4. **📝 Review.** The report shows each criterion with your own sentences as proof.

It also works for a job interview, a debate, a class talk or a difficult conversation. The app itself is in Spanish.

## Words you will find

| Word      | What it means                                                |
| --------- | ------------------------------------------------------------ |
| Committee | The group of simulated people who ask you questions.         |
| AI model  | A file that lets your computer write or understand language. |
| Ollama    | A free program that runs AI models on your computer.         |
| Whisper   | A model that turns speech into text.                         |

## Quick start

You need [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org/) 22.12 or later, the program that runs the project. Type this in a terminal, the window where you give orders with text:

```bash
git clone https://github.com/SVN11X/oratoria_lab
cd oratoria_lab
npm install --global pnpm@11.25.0
pnpm install --frozen-lockfile
pnpm dev
```

The last line shows a local address, normally `http://localhost:5173`. Open it in Chrome, Edge or Firefox. You can already practice without AI models: the questions come from rules and you answer by typing.

## One step further: what happens inside

![The browser keeps your sessions, Ollama can give the committee its own words and Whisper can turn your speech into text.](docs/images/local.en.svg)

The browser keeps your sessions on your computer, with no account. If you install [Ollama](https://ollama.com/download), a model writes the questions of the committee. With Whisper, your speech becomes text. No model is downloaded unless you ask. Using an online service to recognize speech, or an external server, needs your choice.

The notes on voice, gaze and posture are estimates for practice. They do not judge the person and were not validated with examiners.

## Go deeper

The documents are in Spanish, and some have English names.

| If you want to                        | Read                                 |
| ------------------------------------- | ------------------------------------ |
| See every function, command and limit | [Reference](docs/reference.md)       |
| Know what is tested and what is not   | [Status](docs/STATUS.md)             |
| Know what computer you need           | [Requirements](docs/HARDWARE.md)     |
| Know what data is kept                | [Privacy](docs/PRIVACY.md)           |
| Understand the code                   | [Architecture](docs/ARCHITECTURE.md) |

## Contributing

There is no contributing guide. Before you propose a change, run the checks of the [reference](docs/reference.md).

## License

The code uses the [MIT](LICENSE) license, which allows using and changing it. One part of the voices, eSpeak NG, uses the GPL-3.0 license. The details are in [licenses](docs/LICENSES.md).
