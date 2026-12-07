# ORGEKWO

**Understand Music. Read Music. Hear Music. Create Music.**

ORGEKWO is an interactive music theory, musicianship, composition, and academic study platform for independent learners, students, lecturers, and administrators — built with React, TypeScript, Vite, TanStack Start/Router, Tailwind CSS, Tone.js, VexFlow, and Supabase, alongside a shared Python/FastAPI audio & MIDI processing engine (`services/music-engine`).

## Approved Product Structure

### Six Principal Features (Active Roadmap)
1. **Music Quiz and Examination Studio** *(foundations live under `/learn/assessments`, `/learn/practice`, `/teach/assessments`)*
2. **Instrument Practice Companion** *(planned; shared mic capture, waveform, pitch & analysis infrastructure ready)*
3. **Composition Studio** *(planned; distinct from discontinued studios — powered by shared VexFlow, `mido`, and FluidSynth rendering)*
4. **Music History Explorer** *(planned)*
5. **Conducting Practice Studio** *(planned)*
6. **Academic Assignment Studio** *(lecturer scaffold & `class_assignments` schema present; student submission workflow planned)*

### Six Preserved Music Labs (Interactive & Tested)
1. Music Notation Lab (`/learn/notation`)
2. Virtual Keyboard (`/learn/keyboard`)
3. Scales and Intervals Studio (`/learn/scales-intervals`)
4. Harmony Studio (`/learn/harmony`)
5. Rhythm Laboratory (`/learn/rhythm`)
6. Ear Training Studio (`/learn/ear-training`)

## Documentation

Official product, architecture, and roadmap specifications live under `/docs`:

- [Master Product Requirements (`docs/PRODUCT_REQUIREMENTS.md`)](./docs/PRODUCT_REQUIREMENTS.md) — Core educational positioning, user roles, six Music Labs, and six Principal Features.
- [Module & Navigation Architecture (`docs/MODULE_AND_NAVIGATION_ARCHITECTURE.md`)](./docs/MODULE_AND_NAVIGATION_ARCHITECTURE.md) — Route map, role boundaries, and ORGEKWO workspace navigation.
- [System & Technical Architecture (`docs/SYSTEM_ARCHITECTURE.md`)](./docs/SYSTEM_ARCHITECTURE.md) — Frontend stack, Supabase Auth/PostgreSQL/RLS design, and shared Python audio/MIDI engine.
- [Official Development Roadmap (`docs/ROADMAP.md`)](./docs/ROADMAP.md) — Sequenced delivery roadmap for ORGEKWO.

## Local Development

```sh
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and supply your Supabase project's public `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` before testing live authentication.
