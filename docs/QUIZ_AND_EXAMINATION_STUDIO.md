# ORGEKWO — Music Quiz and Examination Studio

## 1. Purpose and Scope

The Music Quiz and Examination Studio integrates end-to-end question authoring, timed and open examinations, server-authoritative attempt management, deterministic music-theory auto-grading, rubric-guided manual marking, controlled feedback/explanation release, audit logging, and analytics inside ORGEKWO.

**Explicitly excluded scope:** Automated vocal or acoustic instrument performance grading remains out of scope. Written subjective and manual analytical responses remain exclusively educator-marked.

---

## 2. Approved Access & Governance Decisions

| Policy Decision | Database / RLS Enforcement (`0004_quiz_and_examination_studio.sql`) | Frontend Studio Scope |
|---|---|---|
| **1. Independent learners & published platform exams** | `public.can_access_assessment(uuid)` allows any authenticated active learner/student (`a.status = 'published' AND a.class_id IS NULL`) to discover and take published platform examinations, while class examinations require `is_active_class_member(a.class_id)`. | `/learn/assessments` lists eligible published platform and enrolled-class examinations. |
| **2. Lecturers create examinations only for classes they own** | `assessments_insert_lecturer_or_admin` / `assessments_update_lecturer_or_admin` and `validate_assessment_before_publish()` reject `class_id IS NULL` or classes not owned via `is_class_lecturer(class_id)`. Cross-lecturer private question usage is blocked by `assessment_questions_insert_lecturer_or_admin`; lecturers may reuse only their own questions or admin-approved `is_platform_approved = true` published platform items. | `/teach/assessments` (`ExamBuilderPanel isAdmin={false}`) limits cohort selection strictly to `listEducatorClasses()`. |
| **3. Only administrators access & mark platform-level attempts** | `public.is_attempt_lecturer(uuid)` returns `TRUE` **only** when `a.class_id IS NOT NULL AND public.is_class_lecturer(a.class_id)`. Platform exam (`class_id IS NULL`) attempts, analytics, audit logs, and `manual_grade_assessment_response` remain isolated to `is_admin()`. | `/admin/assessments` (`StudioManagementView isAdmin`) exposes platform approval, platform exams, manual marking, regrading, and analytics; `/teach/assessments` scopes exclusively to lecturer classes. |
| **4. Controlled worked-explanation release** | `public.is_attempt_explanation_released(uuid)` requires BOTH `(a.due_at IS NOT NULL AND now() >= a.due_at)` AND `(a.max_attempts IS NOT NULL AND completed_attempts >= a.max_attempts)` before `get_graded_attempt_review(uuid)` reveals explanations or answer keys, unless `admin_explanations_released = true` is explicitly toggled for open-ended assessments lacking a close date/limit. | `AttemptReviewView` renders withheld-notice banners when `explanationsReleased === false` and displays solution keys + worked explanations only once released. |

---

## 3. Question Categories & Deterministic Music Grading (`orgekwo-v1`)

10 studio categories are supported in PostgreSQL (`public.question_type` additive extension) and mirrored 1:1 between PL/pgSQL (`grade_assessment_attempt`) and pure TypeScript (`src/lib/music/assessment-grading.ts`):

1. `single_choice` / `multiple_choice` — exact selected option match against `correct_option_id_snapshot`.
2. `multiple_response` — unordered option-ID set comparison; optional penalized partial credit `(hits - wrong) / expected_count * points` clamped to `[0, points]`.
3. `true_false` — canonical option/boolean match.
4. `short_answer` — normalized whitespace and Unicode accidental (`♯`/`♭`/`𝄪`/`𝄫`) matching.
5. `written_theory` — music-domain rules (`musicDomain`):
   - `pitch` / `note`: configurable `allowEnharmonic` (`false` enforces exact spelling e.g. `F#4 !== Gb4`) and `requireOctave`.
   - `interval`: normalizes compact (`M3`, `P5`, `d5`, `A4`) and prose intervals with optional direction (`ascending`/`descending`).
   - `chord`: pitch-class vs exact spelling set check, with configurable `requireInversion` bass-note validation.
   - `rhythm`: normalizes duration tokens (`w`, `h`, `q`, `e`, `s`, prose names).
   - `key_signature`: normalized major/minor canonical form.
6. `numeric_structured` — numeric parsing with configurable `tolerance`, plus structured multi-field matching with optional proportional partial credit.
7. `notation_interpretation` — renders VexFlow staff examples via `<Staff />` and grades objective choice or music-domain text inputs.
8. `listening_aural` — renders optional Tone.js phrase playback (`usePiano().playPhrase`) or signed Supabase Storage audio attachments (`orgekwo-audio` / `sonora-audio`), never auto-grading audio performance.
9. `written_explanation` — strictly educator-marked against saved rubrics; blank submissions explicitly remain `manual_status = 'pending'`.
10. `manual_response` — strictly educator-marked open theoretical/analytical responses with fractional mark support and feedback.

---

## 4. Technical Standards & Integrity Controls

- **1EdTech QTI 3.0 Alignment:** Separating immutable candidate-facing item snapshots (`assessment_attempt_snapshots`) from score declarations, outcome processing, partial-credit response mappings, and rubric instructions aligns conceptually with QTI 3.0 item vs. response-processing boundaries.
- **PostgreSQL `SECURITY DEFINER` Hardening:** Every trusted RPC sets `SET search_path = pg_catalog, public, auth, pg_temp`, uses transaction-scoped `pg_advisory_xact_lock(hashtext(assessment_id), hashtext(user_id))` + partial unique index `uq_assessment_attempts_user_active` to guarantee single active attempt concurrency, revokes direct `INSERT` on `assessment_attempts` from `authenticated`, freezes core assessment/question definitions after first attempt, and logs grading/regrading transitions into append-only `assessment_grading_audit_log`.
- **WCAG 2.2 AA Accessibility:** Distraction-free exam runner (`AttemptRunnerView`) uses accessible `<fieldset>`/`<legend>` option groups, keyboard-navigable Question Palette (`aria-current="step"`), polite `aria-live` autosave states, accessible countdown label, confirmation dialog prior to submission, and fixed interactive `<Staff />` overlays from `role="img"` to `role="group"`.

---

## 5. Implementation & Test Traceability Map

- **Database Migration & Seed:** `supabase/migrations/0004_quiz_and_examination_studio.sql`, `supabase/seeds/assessments_seed.sql`
- **Pure Music Grading Engine:** `src/lib/music/assessment-grading.ts`
- **Service Contract & Adapter:** `src/services/contracts.ts`, `src/services/supabase-assessments.ts`, `src/services/index.ts`
- **UI Studio & Routes:**
  - `src/components/assessments/QuestionMediaDisplay.tsx`
  - `src/components/assessments/QuestionResponseInput.tsx`
  - `src/components/assessments/AttemptRunnerView.tsx`
  - `src/components/assessments/AttemptReviewView.tsx`
  - `src/components/assessments/QuestionBankManager.tsx`
  - `src/components/assessments/ExamBuilderPanel.tsx`
  - `src/components/assessments/ManualMarkingWorkspace.tsx`
  - `src/components/assessments/ExamAnalyticsPanel.tsx`
  - `src/components/assessments/StudioManagementView.tsx`
  - `src/routes/learn/assessments/index.tsx` & `src/routes/learn/assessments/$assessmentId.tsx`
  - `src/routes/teach/assessments.tsx`
  - `src/routes/admin/assessments.tsx`
- **Automated Tests:**
  - `services/music-engine/tests/test_supabase_migration_0004.py`
  - `src/test/assessment-grading.test.ts`
  - `src/test/assessments-studio.test.tsx`

---

## 6. Applying to Live Supabase (When Authorized)

Do **not** modify `0001`, `0002`, or `0003`. Execute in order in the Supabase SQL Editor or via authenticated Supabase CLI:

1. `supabase/migrations/0004_quiz_and_examination_studio.sql`
2. `supabase/seeds/assessments_seed.sql`
