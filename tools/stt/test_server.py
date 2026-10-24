import io
import unittest
import wave
from types import SimpleNamespace
from unittest.mock import Mock
from unittest.mock import patch, PropertyMock
from tempfile import TemporaryDirectory
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient
from server import Settings, create_app, decode_wav, load_model, download_weights, MODEL_SOURCES


def wav(seconds=1, rate=16000):
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(rate)
        audio.writeframes((np.sin(np.arange(int(seconds * rate)) * 0.1) * 1000).astype("<i2").tobytes())
    return output.getvalue()


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.recognizer = Mock()
        self.recognizer.transcribe.return_value = (iter([SimpleNamespace(text=" El robot recorre dos metros.")]), None)
        self.client = TestClient(create_app(Settings(), self.recognizer))

    def request(self, **overrides):
        return self.client.post("/v1/audio/transcriptions", files={"file": ("turno.wav", wav(), "audio/wav")},
                                data={"model": "large-v3-turbo", "language": "es", "response_format": "json", **overrides},
                                headers={"Origin": "http://localhost:5173"})

    def test_contract_and_neural_vad(self):
        response = self.request()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["text"], "El robot recorre dos metros.")
        self.assertEqual(response.json()["model"], "large-v3-turbo")
        self.assertEqual(response.json()["audio_seconds"], 1)
        options = self.recognizer.transcribe.call_args.kwargs
        self.assertEqual(options["beam_size"], 5)
        self.assertEqual(options["language"], "es")
        self.assertTrue(options["vad_filter"])
        self.assertFalse(options["condition_on_previous_text"])
        self.assertEqual(response.headers["access-control-allow-origin"], "http://localhost:5173")

    def test_mismatched_model_does_not_infer(self):
        self.assertEqual(self.request(model="whisper-1").status_code, 400)
        self.recognizer.transcribe.assert_not_called()

    def test_optional_vocabulary_is_a_decoding_hint(self):
        self.assertEqual(self.request(prompt="ROS 2, LiDAR, SLAM").status_code, 200)
        self.assertEqual(self.recognizer.transcribe.call_args.kwargs["hotwords"], "ROS 2, LiDAR, SLAM")

    def test_silero_uses_bundled_real_model_and_rejects_silence(self):
        from faster_whisper.vad import get_speech_timestamps, VadOptions
        self.assertEqual(get_speech_timestamps(np.zeros(16000, dtype=np.float32), VadOptions()), [])

    def test_invalid_audio_and_duration(self):
        for payload in [b"not a wav", wav(31), wav(rate=48000), wav()[:-100]]:
            with self.assertRaises(ValueError):
                decode_wav(payload)

    def test_foreign_origin_is_rejected_before_inference(self):
        response = self.client.post("/v1/audio/transcriptions", headers={"Origin": "https://unrelated.example"})
        self.assertEqual(response.status_code, 403)
        self.recognizer.transcribe.assert_not_called()

    def test_health_and_private_network_preflight(self):
        self.assertEqual(self.client.get("/health").json()["compute_type"], "int8")
        response = self.client.options("/v1/audio/transcriptions", headers={
            "Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Private-Network": "true"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["access-control-allow-private-network"], "true")

    def test_missing_model_does_not_download(self):
        with self.assertRaisesRegex(RuntimeError, "no está instalado"):
            load_model(Settings(model="not-installed-for-unit-test"))

    def test_explicit_download_uses_pinned_revision_and_current_sdk_contract(self):
        import inspect
        import huggingface_hub
        signature = inspect.signature(huggingface_hub.snapshot_download)
        def download(**kwargs):
            signature.bind(**kwargs)
            self.assertEqual(kwargs["revision"], MODEL_SOURCES["turbo"][1])
            self.assertEqual(kwargs["repo_id"], MODEL_SOURCES["turbo"][0])
        with TemporaryDirectory() as directory, patch.object(Settings, "directory", new_callable=PropertyMock, return_value=Path(directory)), patch.object(huggingface_hub, "snapshot_download", side_effect=download) as call:
            download_weights(Settings())
            call.assert_called_once()
            self.assertTrue((Path(directory) / "oratoria-model.json").is_file())


if __name__ == "__main__":
    unittest.main()
