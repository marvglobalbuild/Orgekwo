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
