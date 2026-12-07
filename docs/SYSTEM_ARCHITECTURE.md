# ORGEKWO — System & Technical Architecture

This document describes **ORGEKWO**'s production architecture across the TanStack Start/React frontend, Supabase Auth/PostgreSQL/Storage layer, and shared Python Audio & Music Processing Engine (`services/music-engine`).

---

## 1. Frontend Application

- **Framework & Build:** React 19 + TypeScript + Vite + TanStack Start / TanStack Router (`src/routes/`) + Tailwind CSS v4 (`@theme inline` design tokens).
- **Performance Architecture (`/`):**
  - Hero copy, primary actions, and LCP photo render immediately without animation clipping (`Reveal` / `WordReveal`).
  - Hero C-major arpeggio uses a lightweight static interactive SVG; full **VexFlow** (`790 KB`) loads on `/` only when the interactive `#experience` instrument section scrolls near viewport or inside Music Labs.
  - `@supabase/supabase-js` authentication services are dynamically imported by `src/lib/auth-context.tsx` so public visitors do not download auth bundles on initial homepage load.
  - Self-hosted Latin `.woff2` fonts (`Bodoni Moda` and `Manrope`) and responsive WebP photography eliminate external render-blocking font requests.
- **Music Logic & Browser Synthesis:**
  - Pure music theory engine (`src/lib/music/theory.ts`) and per-lab pure engines (`*-lab.ts`).
  - Dynamic browser-only **Tone.js** synthesis (`src/lib/music/audio.ts`) loaded on demand with main-thread yield before reverb impulse construction.
  - Reusable browser audio components (`src/components/audio/AudioRecorder.tsx`, `src/components/audio/AudioWaveform.tsx`) and helpers (`src/lib/audio/recording-helpers.ts`).
- **Service Contracts (`src/services/`):**
  - `supabase-auth.ts`, `supabase-academy.ts`, and `audio-engine.ts` behind `src/services/contracts.ts`.

---

## 2. Backend, Authentication & Data Layer (Supabase)

ORGEKWO uses one unified Supabase project:
- **Client Integration (`src/lib/supabase.ts`):** Uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` cleanly.
- **Schema:**
  - `supabase/migrations/0001_initial_schema.sql` — Identity, RBAC, classes, curriculum, assessments, progress, notifications.
  - `supabase/migrations/0002_music_intelligence_storage_and_jobs.sql` — `audio_assets` and `processing_jobs` tables + private bucket RLS (historical migration preserved immutable).
  - `supabase/migrations/0003_orgekwo_realignment.sql` — Additive migration prepared (unapplied pending live verification) to extend bucket/format compatibility (`orgekwo-audio`, `opus`, video/MIDI) cleanly without modifying applied migrations.

---

## 3. Shared Python Audio & Music Processing Engine (`services/music-engine/`)

- **FastAPI Intake (`app/main.py`) & ARQ Worker (`app/worker.py`):** Validates Supabase JWTs, owner storage isolation, magic bytes, FFprobe integrity, durable retry/cancellation, and owner-scoped artifact URLs.
- **Preserved Shared Processing Capabilities:**
  - `AudioIngestionInterface` / `FFmpegAudioDecoder` — canonical 44.1 kHz PCM decoding & video audio extraction.
  - `LibrosaMusicalAnalyzer` (`app/processing/analysis.py`) — tempo, beat grid, key, chroma, chord estimation.
  - `LibrosaPyinPitchExtractor` (`app/processing/pitch.py`) — monophonic pitch contour & note events for Instrument Practice Companion.
  - `MidoMIDIBuilder` (`app/processing/midi.py`) & `FluidSynthRenderer` (`app/processing/synthesis.py` + `MuseScore_General.sf3`) — multi-track Standard MIDI and SoundFont WAV synthesis for Composition Studio (`JobType.AUDIO_RENDERING`).
  - `OrgekwoAudioMixerAndMaster` (`app/processing/mixing.py`), `LoudnessMasterProcessor` (`app/processing/mastering.py`), and `AudioFormatExporter` (`app/processing/exporter.py`) — ITU-R BS.1770-4 loudness normalization and WAV/FLAC/MP3 export.
  - `AudioValidation` (`app/audio/validation.py`) — Magic-byte container verification, SHA-256 checksums, non-destructive trim windows, and 44.1 kHz canonical WAV preparation.

---

## 4. Deployment Topology (Vercel Frontend + Dedicated Music Engine Host)

- **Frontend / SSR (`/` and TanStack Start routes) -> Vercel:**
  - Configured via `nitro: { preset: "vercel" }` in `vite.config.ts` (emits Vercel Build Output API v3 into `.vercel/output`; Lovable sandbox builds automatically override internally with `cloudflare-module`).
  - Required frontend environment variables on Vercel: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_MUSIC_ENGINE_URL` (pointing to the deployed HTTPS FastAPI Music Engine origin).
  - Never expose `SUPABASE_SERVICE_ROLE_KEY` or server secrets in client/`VITE_*` variables.
- **Python Audio & Music Processing Engine (`services/music-engine/`) -> Separate Container/Worker Host:**
  - **Cannot** run on Vercel Serverless Functions because it requires OS-level native binaries (`ffmpeg`, `ffprobe`, `fluidsynth`), an external MIT SoundFont (`MuseScore_General.sf3`), stateful temp audio workspaces, and long-running background jobs (`librosa`, FluidSynth rendering, FFmpeg encoding) exceeding serverless execution limits.
  - Deploy separately (e.g. Railway, Render, Fly.io, or Cloud Run/VM with Docker) as two processes backed by managed Valkey/Redis:
    1. HTTP API intake: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
    2. Durable background worker: `arq app.worker.WorkerSettings` (`MUSIC_ENGINE_QUEUE_BACKEND=arq`)
  - Required host environment variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` (or JWKS/remote verification), `MUSIC_ENGINE_CORS_ORIGINS` (including the Vercel production/preview origins), `MUSIC_ENGINE_REDIS_URL`, `MUSIC_ENGINE_SOUNDFONT_PATH` / `MUSIC_ENGINE_SOUNDFONT_DIR`, `FFMPEG_BIN`, `FFPROBE_BIN`, and `FLUIDSYNTH_BIN`.
