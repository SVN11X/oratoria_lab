"""STT opcional de Oratoria Lab. Inferencia local; descargas solo con --download.

Expone el subconjunto usado por la app: WAV mono PCM16/16 kHz -> JSON con texto.
Los modelos se conservan fuera de las cachés y asignaciones de Ollama.
"""
from __future__ import annotations

import argparse
import io
import json
import threading
import time
import wave
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ORIGINS = (
    "http://localhost:5173", "http://127.0.0.1:5173",
    "http://localhost:4173", "http://127.0.0.1:4173",
    "http://tauri.localhost", "tauri://localhost",
)
MAX_BYTES = 2 * 1024 * 1024
MODEL_SOURCES = {
    "turbo": ("mobiuslabsgmbh/faster-whisper-large-v3-turbo", "0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf"),
    "small": ("Systran/faster-whisper-small", "536b0662742c02347bc0e980a01041f333bce120"),
    "medium": ("Systran/faster-whisper-medium", "08e178d48790749d25932bbc082711ddcfdfbc4f"),
}


@dataclass(frozen=True)
class Settings:
    model: str = "turbo"
    device: str = "cpu"
    compute_type: str = "int8"
    cpu_threads: int = 4
    origins: tuple[str, ...] = DEFAULT_ORIGINS

    @property
    def directory(self) -> Path:
        return ROOT / "local-models" / "stt" / self.model

    @property
    def model_id(self) -> str:
        return "large-v3-turbo" if self.model == "turbo" else self.model


def decode_wav(data: bytes) -> np.ndarray:
    try:
        with wave.open(io.BytesIO(data), "rb") as audio:
            if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate(), audio.getcomptype()) != (1, 2, 16000, "NONE"):
                raise ValueError("Se requiere WAV mono PCM16 a 16 kHz.")
            count = audio.getnframes()
            if count == 0 or count > 30 * 16000:
                raise ValueError("Cada fragmento debe durar más de cero y hasta 30 segundos.")
            raw = audio.readframes(count)
            if len(raw) != count * 2:
                raise ValueError("El fragmento WAV está incompleto.")
    except (wave.Error, EOFError) as error:
        raise ValueError("El archivo no es un WAV válido.") from error
    return np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768


def load_model(settings: Settings):
    from faster_whisper import WhisperModel
    if not all((settings.directory / name).is_file() for name in ("model.bin", "config.json", "tokenizer.json")):
        raise RuntimeError("El modelo no está instalado. Ejecuta el script con -DescargarModelo una vez; el servidor nunca descarga pesos al recibir audio.")
    return WhisperModel(
        str(settings.directory), device=settings.device, compute_type=settings.compute_type,
        cpu_threads=settings.cpu_threads, num_workers=1, local_files_only=True,
    )


def download_weights(settings: Settings):
    from huggingface_hub import snapshot_download
    repo, revision = MODEL_SOURCES[settings.model]
    settings.directory.mkdir(parents=True, exist_ok=True)
    print(f"Descarga explícita de {settings.model_id} a {settings.directory}", flush=True)
    # API del Hub actual: no pasa local_dir_use_symlinks, retirado en Hub 2.x.
    snapshot_download(repo_id=repo, revision=revision, local_dir=str(settings.directory),
                      allow_patterns=["config.json", "preprocessor_config.json", "model.bin", "tokenizer.json", "vocabulary.*"],
                      max_workers=2)
    (settings.directory / "oratoria-model.json").write_text(
        json.dumps({"engine": "faster-whisper", "version": "1.2.1", "model": settings.model_id,
                    "repository": repo, "revision": revision}, indent=2), encoding="utf-8")


def create_app(settings: Settings, recognizer=None) -> FastAPI:
    recognizer = recognizer if recognizer is not None else load_model(settings)
    lock = threading.Lock()
    app = FastAPI(title="Oratoria Lab: transcripción local", docs_url=None, redoc_url=None)
    app.add_middleware(
        CORSMiddleware, allow_origins=list(settings.origins), allow_credentials=False,
        allow_methods=["GET", "POST"], allow_headers=["Content-Type"], allow_private_network=True,
    )

    @app.middleware("http")
    async def local_requests(request: Request, call_next):
        origin = request.headers.get("origin")
        if origin and origin not in settings.origins:
            from starlette.responses import JSONResponse
            return JSONResponse({"detail": "Origen no autorizado para este servidor local."}, status_code=403)
        length = request.headers.get("content-length", "0")
        if not length.isdigit() or int(length) > MAX_BYTES:
            from starlette.responses import JSONResponse
            return JSONResponse({"detail": "Fragmento demasiado grande."}, status_code=413)
        response = await call_next(request)
        return response

    @app.get("/health")
    def health():
        return {"ready": True, "engine": "faster-whisper", "model": settings.model_id,
                "device": settings.device, "compute_type": settings.compute_type}

    def transcribe(pcm: np.ndarray, vocabulary: str):
        with lock:
            started = time.perf_counter()
            segments, _ = recognizer.transcribe(
                pcm, language="es", task="transcribe", beam_size=5, temperature=0,
                condition_on_previous_text=False, vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 700, "speech_pad_ms": 300},
                no_speech_threshold=0.6, log_prob_threshold=-1.0,
                compression_ratio_threshold=2.4,
                hotwords=vocabulary or None,
            )
            # El generador debe consumirse dentro de la misma sección serializada.
            text = " ".join(segment.text.strip() for segment in segments).strip()
            elapsed = (time.perf_counter() - started) * 1000
        return {"text": text, "model": settings.model_id, "language": "es",
                "audio_seconds": len(pcm) / 16000, "processing_ms": round(elapsed, 2)}

    @app.post("/v1/audio/transcriptions")
    async def transcription(
        file: UploadFile = File(...), model: str = Form(...), language: str = Form("es"),
        response_format: str = Form("json"),
        prompt: str = Form("", max_length=400),
    ):
        aliases = {settings.model, settings.model_id, f"whisper-{settings.model_id}"}
        if model not in aliases:
            raise HTTPException(400, f"Este servidor tiene cargado {settings.model_id}; elige ese modelo en Oratoria Lab.")
        if language != "es" or response_format != "json":
            raise HTTPException(400, "Esta integración admite español y respuesta JSON.")
        try:
            data = await file.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                raise HTTPException(413, "Fragmento demasiado grande.")
            pcm = decode_wav(data)
        except ValueError as error:
            raise HTTPException(400, str(error)) from error
        finally:
            await file.close()
        try:
            return await run_in_threadpool(transcribe, pcm, prompt.strip())
        except Exception as error:
            raise HTTPException(503, "Falló el reconocimiento local. Revisa la consola del servidor y la memoria disponible.") from error

    return app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=["turbo", "small", "medium"], default="turbo")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--cpu-threads", type=int, default=4)
    parser.add_argument("--origin", action="append", default=[])
    parser.add_argument("--download", action="store_true", help="Descarga explícitamente los pesos y termina.")
    args = parser.parse_args()
    settings = Settings(args.model, args.device, "int8_float16" if args.device == "cuda" else "int8",
                        args.cpu_threads, (*DEFAULT_ORIGINS, *args.origin))
    if args.download:
        download_weights(settings)
        return
    print(f"Cargando {settings.model_id}, {settings.device}, {settings.compute_type}. No se descargan pesos.", flush=True)
    app = create_app(settings)
    import uvicorn
    print(f"Listo: http://127.0.0.1:{args.port}/v1 · modelo {settings.model_id}", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=args.port, access_log=False)


if __name__ == "__main__":
    main()
