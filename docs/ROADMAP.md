# ORGEKWO — Official Development Roadmap

This roadmap governs the sequential delivery of **ORGEKWO**. Each layer is verified with automated tests and production builds before subsequent features build on top.

---

## Roadmap Sequence

| Phase | Milestone | Status & Scope |
| --- | --- | --- |
| **1** | **ORGEKWO Realignment, Rebranding & Performance Foundation** | Complete brand transition (`THEORYLAB` / `SONORA` → `ORGEKWO`), removal of discontinued Accompaniment & Music Intelligence Studio workflows, extraction of shared audio/MIDI/FluidSynth infrastructure, and homepage Core Web Vitals optimization (`/`). |
| **2** | **Authentication, Curriculum & Academy Stability** | Verify live Supabase grants (`public` schema), role-aware routing (`/learn`, `/teach`, `/admin`), and Theory Academy curriculum stability. |
| **3** | **Six Preserved Interactive Music Labs** | Ongoing preservation of Notation Lab, Virtual Keyboard, Scales & Intervals Studio, Harmony Studio, Rhythm Laboratory, and Ear Training Studio + pure music theory engine. |
| **4** | **Principal Features I — Music Quiz & Examination Studio + Academic Assignment Studio** | Expand `/learn/assessments` and `/teach/assessments` with interactive VexFlow/Piano/Audio items; add `/learn/assignments` learner submissions & rubric grading extending `class_assignments`. |
| **5** | **Principal Feature II — Instrument Practice Companion** | Deliver `/learn/practice-companion` uniting browser `AudioRecorder`, `AudioWaveform`, metronome, and shared `librosa.pyin` / `analysis.py` pitch & timing feedback. |
| **6** | **Principal Feature III — Composition Studio** | Deliver `/learn/composition` combining multi-staff VexFlow notation, `theory.ts`, `mido` MIDI authoring/export, and server-side FluidSynth SoundFont audio rendering (`AUDIO_RENDERING`). |
| **7** | **Principal Features IV & V — Music History Explorer + Conducting Practice Studio** | Build synchronized Music History Explorer (`/learn/history`) and beat/tempo-driven Conducting Practice Studio (`/learn/conducting`). |
| **8** | **Integration Testing, Additive DB Migration & Production Verification** | Verify live Supabase additive schema (`0003_orgekwo_realignment.sql` + feature tables), end-to-end tests across roles, and production deployment telemetry. |
