# ORGEKWO Audio & Music Processing Engine

Separate Python FastAPI microservice and dedicated ARQ durable worker providing shared audio ingestion, format/integrity validation, non-destructive FFmpeg decoding, durable asynchronous job orchestration, CPU-only musical analysis (`librosa`), monophonic pitch extraction (`librosa.pyin`), Standard MIDI generation (`mido`), multi-sampled SoundFont rendering (`FluidSynth`), non-destructive track mixing, ITU-R BS.1770-4 loudness normalization (`pyloudnorm`), 4x oversampled true-peak protection, and FFprobe-validated WAV/FLAC/MP3 export.

## Shared Capabilities for ORGEKWO Principal Features

1. **Durable Worker Infrastructure (`app/jobs/queue.py`, `app/worker.py`)**
   - FastAPI HTTP intake (`app/main.py`) validates Supabase JWTs, object ownership, and audio bounds, persists authoritative state in Supabase `public.processing_jobs`, and enqueues job IDs to Valkey/Redis via ARQ.
   - Dedicated worker process (`app/worker.py`) runs audio workloads outside HTTP handlers with controlled retries + exponential backoff, per-job timeouts, cross-process cooperative cancellation, `X-Request-ID` correlation logging, temp workspace cleanup, and startup recovery for orphaned `processing` jobs.
   - Retains `in_process` queue mode for lightweight local development and unit tests.
2. **Musical Analysis (`app/processing/analysis.py`)**
   - Implements `AudioAnalysisInterface` via `LibrosaMusicalAnalyzer` (`librosa`, `numpy`, `scipy`, `soundfile`).
   - Extracts tempo, beat grid, Krumhansl-Schmuckler key & scale, 12-bin chroma summary, tuning offset (`librosa.estimate_tuning`), and basic triad chord estimates with explicit confidence/reliability scores and warnings (reusable by **Instrument Practice Companion** and **Conducting Practice Studio**).
3. **Monophonic Pitch Extraction (`app/processing/pitch.py`)**
   - Implements `PitchExtractionInterface` via `LibrosaPyinPitchExtractor` (`librosa.pyin`).
   - Extracts frame-level F0 (`Hz`), continuous MIDI pitch, voiced probability/confidence, voiced/unvoiced regions, and note events (reusable by **Instrument Practice Companion**).
4. **MIDI Processing & FluidSynth SoundFont Rendering (`app/processing/midi.py`, `app/processing/synthesis.py`, `app/processing/instruments.py`)**
   - Implements `MIDIProcessingInterface` via `MidoMIDIBuilder` and `InstrumentPlaybackInterface` via `FluidSynthRenderer` using verified MIT/CC0 SF3 SoundFonts (`MuseScore_General.sf3`) — ready for **Composition Studio** playback and score export.
5. **Mixing, Loudness Mastering & Export (`app/processing/mixing.py`, `app/processing/mastering.py`, `app/processing/exporter.py`)**
   - Implements `MixingAndRenderingInterface` via `OrgekwoAudioMixerAndMaster`, ITU-R BS.1770-4 LUFS normalization (`pyloudnorm`), 4x oversampled polyphase true-peak protection, and FFprobe-validated WAV (16/24-bit), FLAC, and MP3 export.
   - Wired into `JobType.AUDIO_RENDERING` for MIDI/stem audio rendering and export.

## Endpoints

- `GET /health` — Service readiness, FFmpeg/FFprobe/FluidSynth/SoundFont availability, Supabase config, active queue backend, and Valkey/Redis broker reachability.
- `GET /api/v1/capabilities` — Supported media formats, limits, job types (`audio_analysis`, `pitch_extraction`, and `audio_rendering` ready; `source_separation`, `music_transcription`, and `instrument_detection` `awaiting_model_integration`), and all 10 processing interfaces.
- `GET /api/v1/instruments` — Supported GM instrument families, program mappings, FluidSynth executable check, and verified SoundFont status.
- `POST /api/v1/jobs` — Authenticated job submission (`queued` -> `processing` -> `completed` | `failed` | `cancelled`).
- `GET /api/v1/jobs` & `GET /api/v1/jobs/{job_id}` — Strictly owner-scoped job listing and inspection.
- `POST /api/v1/jobs/{job_id}/cancel` — Cross-process cooperative cancellation (strictly owner-scoped).
- `POST /api/v1/audio/validate` — Multipart audio validation (magic bytes, size limits, FFprobe integrity, SHA-256).

## System Dependencies

- **Python**: `>=3.11`
- **FFmpeg & FFprobe**: required on `PATH` (or set `FFMPEG_BIN` / `FFPROBE_BIN`)
- **FluidSynth**: required on `PATH` (or set `FLUIDSYNTH_BIN`), e.g. `apt-get install fluidsynth`
- **Verified SoundFont (stored read-only outside repo and outside user uploads)**: e.g. `apt-get install musescore-general-soundfont` (`/usr/share/sounds/sf3/MuseScore_General.sf3`, MIT License); configure `MUSIC_ENGINE_SOUNDFONT_DIR` or `MUSIC_ENGINE_SOUNDFONT_PATH`
- **libsndfile**: bundled in `soundfile` manylinux wheels; install OS `libsndfile1` on non-bundled platforms
- **Valkey or Redis**: required external broker when `MUSIC_ENGINE_QUEUE_BACKEND=arq`

## Running Locally

```bash
cd services/music-engine
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env

# Single-process dev mode (MUSIC_ENGINE_QUEUE_BACKEND=in_process)
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# Durable multi-process mode (MUSIC_ENGINE_QUEUE_BACKEND=arq, MUSIC_ENGINE_REDIS_URL=redis://localhost:6379/0)
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
.venv/bin/arq app.worker.WorkerSettings
# or: .venv/bin/python -m app.worker
```

## Running Tests

```bash
cd services/music-engine
.venv/bin/pytest -v
```
