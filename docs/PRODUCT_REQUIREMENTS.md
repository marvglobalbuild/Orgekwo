# ORGEKWO — Master Product Requirements Document (PRD)

**Status:** Realigned ORGEKWO Foundation Baseline  
**Product Name:** ORGEKWO  
**Tagline:** *Understand Music. Read Music. Hear Music. Create Music.*

---

## 1. Product Vision & Core Positioning

ORGEKWO is an interactive music theory, musicianship, practice, composition, and academic study platform built for independent learners, enrolled students, institutional lecturers, and platform administrators. It combines an editorial aesthetic with browser-based music engraving, audio playback, structured curriculum stages, and educator workflows.

### Discontinued Legacy Scope
- The former **AI Accompaniment Studio** and **Music Intelligence Studio** (Song Analysis, Instrument Analysis, AI Arrangement) have been discontinued and removed from the active ORGEKWO product.
- Reusable browser/server audio capabilities (microphone capture, waveform rendering, pitch detection, musical analysis, MIDI parsing/serialization, SoundFont rendering, and export) are preserved strictly as shared platform infrastructure for ORGEKWO's approved studios.

---

## 2. Visual Identity & Design System

- **Brand Name:** **ORGEKWO** (displayed as a single wordmark paired with the three-staff-line and sapphire notehead motif)
- **Brand Palette:**
  - Deep ink navy: `#0F1B33`
  - Sapphire: `#1F3A93`
  - Crimson: `#C8102E`
- **Typography:** Self-hosted *Bodoni Moda* serif display and *Manrope* sans UI typography using `type-*` utilities.
- **Public Landing Experience (`/`):** Fast, editorial scrolling landing page introducing ORGEKWO's interactive instrument preview, learning paths, six Music Labs, six Principal Features, and lecturer workflows without hiding above-the-fold content behind entrance masks.

---

## 3. User Roles & Permissions Summary

1. **Independent Learner (`independent_learner`)** — Default role granted securely on self-registration; accesses Learner Studio (`/learn`).
2. **Student (`student`)** — Enrolled learner linked to lecturer-managed classes (`class_memberships`); accesses `/learn` curriculum, quizzes, and assignments.
3. **Lecturer (`lecturer`)** — Administrator-approved educator role; accesses `/teach` for classes, student rosters, assignments, assessments, resources, and performance tracking.
4. **Administrator (`administrator`)** — Protected governance role; accesses `/admin` for user directory, lecturer approvals, curriculum, lessons, assessments, analytics, and settings.

---

## 4. Approved ORGEKWO Product Structure (Twelve Core Modules)

### A. Six Existing Music Labs (Preserved & Operational)
1. **Music Notation Lab (`/learn/notation`)** — Engraved staff reading, clef placement, pitch identification, and exercises.
2. **Virtual Keyboard (`/learn/keyboard`)** — Playable multi-octave piano with Tone.js playback, enharmonic spelling, and drills.
3. **Scales and Intervals Studio (`/learn/scales-intervals`)** — Scale formulas, interval construction, ear/theory comparison.
4. **Harmony Studio (`/learn/harmony`)** — Triads, chord inversions, Roman numeral analysis, progressions, and SATB voice leading.
5. **Rhythm Laboratory (`/learn/rhythm`)** — Metronome, rhythm constructor, beat visualizer, dictation, and tap evaluation.
6. **Ear Training Studio (`/learn/ear-training`)** — Pitch, interval, chord recognition, harmonic listening, and melodic dictation.

### B. Six Principal Features (Development Roadmap)
1. **Music Quiz and Examination Studio** *(foundations live in `0001_initial_schema.sql`, `/learn/assessments`, `/learn/practice`, `/teach/assessments`, `/admin/assessments`; interactive question expansion planned)*
2. **Instrument Practice Companion** *(planned; backed by preserved `AudioRecorder`, `AudioWaveform`, `pitch.py`, and `analysis.py`)*
3. **Composition Studio** *(planned — distinct from discontinued AI studios; backed by VexFlow `<Staff />`, `theory.ts`, `midi.py`, and FluidSynth `MuseScore_General.sf3`)*
4. **Music History Explorer** *(planned)*
5. **Conducting Practice Studio** *(planned)*
6. **Academic Assignment Studio** *(lecturer scaffold live in `/teach/assignments` + `class_assignments`; full learner submission and rubric workflow planned)*
