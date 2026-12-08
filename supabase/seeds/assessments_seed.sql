-- ============================================================================
-- ORGEKWO / TheoryLab — Idempotent Platform Assessments & Question Bank Seed
--
-- Prerequisites:
--   Run AFTER supabase/migrations/0001_initial_schema.sql .. 0004_quiz_and_examination_studio.sql
--   and supabase/seeds/curriculum_seed.sql.
--
-- Features:
--   - Seeds 16 platform-approved questions spanning all 10 studio categories,
--     all 4 ORGEKWO Theory Academy levels (beginner, elementary, intermediate, advanced),
--     VexFlow notation specs, and listening audio phrases.
--   - Seeds 4 published platform-level examinations (class_id IS NULL) accessible
--     to independent learners and enrolled students, plus 1 draft mixed exam.
--   - Strictly follows draft -> options/answer keys -> publish ordering to satisfy
--     publish integrity triggers.
-- ============================================================================

begin;

-- Deterministic UUID namespace for platform studio seed entities
-- Questions:      10000000-0000-4000-8000-000000000001 .. 0016
-- Options:        20000000-0000-4000-8000-000000000101 ..
-- Answer keys:    30000000-0000-4000-8000-000000000001 .. 0016
-- Assessments:    40000000-0000-4000-8000-000000000001 .. 0004

insert into public.questions (
  id, prompt, question_type, level, topic, notation_data, audio_data,
  points, sort_order, status, marking_mode, partial_credit_enabled,
  grading_config, grading_instructions, is_platform_approved
) values
  -- 1. Single Choice (Beginner)
  (
    '10000000-0000-4000-8000-000000000001',
    'Identify the pitch notated on the second line from the bottom of the treble staff.',
    'single_choice', 'beginner', 'Pitch & Staff Notation',
    '{"clef":"treble","chords":[["g/4"]],"label":"Treble staff second line"}'::jsonb,
    null,
    2, 1, 'draft', 'auto', false,
    '{"musicDomain":"pitch","allowEnharmonic":false,"requireOctave":true}'::jsonb,
    null, true
  ),
  -- 2. True / False (Beginner)
  (
    '10000000-0000-4000-8000-000000000002',
    'True or false: Middle C (C4) sits on the first ledger line below the treble staff and the first ledger line above the bass staff.',
    'true_false', 'beginner', 'Pitch & Staff Notation',
    '{"clef":"treble","chords":[["c/4"]],"label":"Middle C on treble ledger line"}'::jsonb,
    null,
    1, 2, 'draft', 'auto', false,
    '{}'::jsonb,
    null, true
  ),
  -- 3. Notation Interpretation (Beginner)
  (
    '10000000-0000-4000-8000-000000000003',
    'Read the bass clef example and enter the exact note name with octave (e.g., F3).',
    'notation_interpretation', 'beginner', 'Clefs & Ledger Lines',
    '{"clef":"bass","chords":[["f/3"]],"label":"Bass staff fourth line"}'::jsonb,
    null,
    2, 3, 'draft', 'auto', false,
    '{"musicDomain":"pitch","allowEnharmonic":false,"requireOctave":true}'::jsonb,
    null, true
  ),
  -- 4. Numeric / Structured (Beginner)
  (
    '10000000-0000-4000-8000-000000000004',
    'How many sharps appear in the key signature of D major?',
    'numeric_structured', 'beginner', 'Key Signatures & Scales',
    '{"clef":"treble","keySignature":"D","chords":[["d/4"]],"label":"D major key signature"}'::jsonb,
    null,
    2, 4, 'draft', 'auto', false,
    '{"tolerance":0}'::jsonb,
    null, true
  ),
  -- 5. Listening & Aural Identification (Beginner)
  (
    '10000000-0000-4000-8000-000000000005',
    'Listen to the two-note ascending melodic interval and identify its exact quality and size.',
    'listening_aural', 'beginner', 'Intervals & Ear Training',
    null,
    '{"steps":[{"notes":["C4"],"durationSeconds":0.75,"label":"Root"},{"notes":["G4"],"durationSeconds":0.95,"label":"Target"}],"tempoBpm":80}'::jsonb,
    2, 5, 'draft', 'auto', false,
    '{"musicDomain":"interval"}'::jsonb,
    null, true
  ),
  -- 6. Multiple Response with Partial Credit (Intermediate)
  (
    '10000000-0000-4000-8000-000000000006',
    'Select every triad below that contains a minor third above its root in root position.',
    'multiple_response', 'intermediate', 'Triads & Seventh Chords',
    null, null,
    3, 6, 'draft', 'auto', true,
    '{}'::jsonb,
    'Award fractional credit proportionally while penalizing incorrect distractors.', true
  ),
  -- 7. Short Answer / Exact Spelling (Intermediate)
  (
    '10000000-0000-4000-8000-000000000007',
    'Enter the enharmonic pitch of F#4 in flat spelling with octave.',
    'short_answer', 'intermediate', 'Enharmonic Spelling',
    '{"clef":"treble","chords":[["f#/4"]],"label":"F#4 prompt"}'::jsonb,
    null,
    2, 7, 'draft', 'auto', false,
    '{"musicDomain":"pitch","allowEnharmonic":false,"requireOctave":true}'::jsonb,
    null, true
  ),
  -- 8. Written Music Theory — Harmonic Minor Dominant (Intermediate)
  (
    '10000000-0000-4000-8000-000000000008',
    'Spell the leading tone raised in A harmonic minor (with octave 4).',
    'written_theory', 'intermediate', 'Minor Modes & Leading Tones',
    '{"clef":"treble","chords":[["a/4"]],"label":"A minor tonic"}'::jsonb,
    null,
    2, 8, 'draft', 'auto', false,
    '{"musicDomain":"pitch","allowEnharmonic":false,"requireOctave":true}'::jsonb,
    null, true
  ),
  -- 9. Written Explanation — Manual Rubric Marking (Intermediate)
  (
    '10000000-0000-4000-8000-000000000009',
    'Explain why an authentic cadence (V -> I) creates stronger harmonic closure than a half cadence ending on V.',
    'written_explanation', 'intermediate', 'Cadences & Voice Leading',
    '{"clef":"treble","chords":[["g/4","b/4","d/5"],["c/4","e/4","g/4"]],"label":"V to I cadence"}'::jsonb,
    '{"steps":[{"notes":["G4","B4","D5"],"durationSeconds":0.9},{"notes":["C4","E4","G4"],"durationSeconds":1.2}],"tempoBpm":72}'::jsonb,
    4, 9, 'draft', 'manual', false,
    '{}'::jsonb,
    'Full marks (4): identifies leading-tone resolution (ti->do), root motion by fifth/octave, and contrast with dominant harmonic tension in a half cadence.',
    true
  ),
  -- 10. Written Theory — Chord Spelling with Root Position Check (Advanced)
  (
    '10000000-0000-4000-8000-000000000010',
    'Enter the four pitches of a root-position G7 (G dominant seventh) chord separated by spaces, lowest to highest.',
    'written_theory', 'advanced', 'Seventh Chords & Inversions',
    '{"clef":"treble","chords":[["g/4"]],"label":"G7 root prompt"}'::jsonb,
    null,
    3, 10, 'draft', 'auto', false,
    '{"musicDomain":"chord","allowEnharmonic":false,"requireInversion":true}'::jsonb,
    null, true
  ),
  -- 11. Listening & Aural — Chord Quality (Advanced)
  (
    '10000000-0000-4000-8000-000000000011',
    'Listen to the arpeggiated chord and block harmony, then select its triad quality.',
    'listening_aural', 'advanced', 'Aural Harmony Recognition',
    null,
    '{"steps":[{"notes":["C4"],"durationSeconds":0.4},{"notes":["Eb4"],"durationSeconds":0.4},{"notes":["Gb4"],"durationSeconds":0.4},{"notes":["C4","Eb4","Gb4"],"durationSeconds":1.3}],"tempoBpm":84}'::jsonb,
    2, 11, 'draft', 'auto', false,
    '{}'::jsonb,
    null, true
  ),
  -- 12. Manual Response — Species Counterpoint Diagnosis (Advanced)
  (
    '10000000-0000-4000-8000-000000000012',
    'Examine the two-bar progression and propose a contrapuntal resolution explaining any voice-leading errors (parallel fifths/octaves or unresolved dissonances).',
    'manual_response', 'advanced', 'Counterpoint & Voice Leading',
    '{"clef":"treble","chords":[["c/4","g/4"],["d/4","a/4"]],"label":"Evaluate C-G to D-A"}'::jsonb,
    null,
    5, 12, 'draft', 'manual', false,
    '{}'::jsonb,
    'Award up to 5 marks: 2 marks for spotting parallel fifths (C4-G4 to D4-A4), 2 marks for proposing contrary/oblique alternative (e.g., D4-F4 or D4-B4), 1 mark for stylistic justification.',
    true
  ),
  -- 13. Notation Interpretation — Rhythm / Meter Pattern (Elementary)
  (
    '10000000-0000-4000-8000-000000000013',
    'Transcribe the 4/4 rhythm shown using shorthand tokens (w=whole, h=half, q=quarter, e=eighth) separated by spaces.',
    'notation_interpretation', 'elementary', 'Rhythm & Meter',
    '{"clef":"treble","timeSignature":"4/4","chords":[["c/4"],["c/4"],["c/4"]],"label":"Half note followed by two quarter notes"}'::jsonb,
    '{"steps":[{"notes":["C4"],"durationSeconds":1.0},{"notes":["C4"],"durationSeconds":0.5},{"notes":["C4"],"durationSeconds":0.5}],"tempoBpm":120}'::jsonb,
    2, 13, 'draft', 'auto', false,
    '{"musicDomain":"rhythm"}'::jsonb,
    null, true
  ),
  -- 14. Single Choice (Advanced — Secondary Dominant)
  (
    '10000000-0000-4000-8000-000000000014',
    'In C major, which Roman numeral denotes the chord D–F#–A functioning as the dominant of G?',
    'single_choice', 'advanced', 'Chromatic Harmony',
    '{"clef":"treble","chords":[["d/4","f#/4","a/4"]],"label":"Secondary dominant in C major"}'::jsonb,
    null,
    2, 14, 'draft', 'auto', false,
    '{}'::jsonb,
    null, true
  ),
  -- 15. Numeric / Structured — Semitone Count (Elementary)
  (
    '10000000-0000-4000-8000-000000000015',
    'How many semitones separate C4 and G#4 in equal temperament?',
    'numeric_structured', 'elementary', 'Intervals & Semitones',
    '{"clef":"treble","chords":[["c/4"],["g#/4"]],"label":"C4 to G#4"}'::jsonb,
    null,
    2, 15, 'draft', 'auto', false,
    '{"tolerance":0}'::jsonb,
    null, true
  ),
  -- 16. Single Choice (Advanced — Neapolitan Sixth)
  (
    '10000000-0000-4000-8000-000000000016',
    'In C minor, what is the standard bass pitch of the Neapolitan sixth chord (N6 / bII6)?',
    'single_choice', 'advanced', 'Chromatic Harmony & Form',
    '{"clef":"treble","keySignature":"Cm","chords":[["f/4","ab/4","db/5"]],"label":"Neapolitan sixth in C minor"}'::jsonb,
    null,
    2, 16, 'draft', 'auto', false,
    '{}'::jsonb,
    null, true
  )
on conflict (id) do nothing;

-- Answer options
insert into public.question_options (id, question_id, option_label, option_value, sort_order) values
  -- Q1
  ('20000000-0000-4000-8000-000000000101', '10000000-0000-4000-8000-000000000001', 'E4', 'E4', 0),
  ('20000000-0000-4000-8000-000000000102', '10000000-0000-4000-8000-000000000001', 'G4', 'G4', 1),
  ('20000000-0000-4000-8000-000000000103', '10000000-0000-4000-8000-000000000001', 'B4', 'B4', 2),
  ('20000000-0000-4000-8000-000000000104', '10000000-0000-4000-8000-000000000001', 'F4', 'F4', 3),
  -- Q2
  ('20000000-0000-4000-8000-000000000201', '10000000-0000-4000-8000-000000000002', 'True', 'true', 0),
  ('20000000-0000-4000-8000-000000000202', '10000000-0000-4000-8000-000000000002', 'False', 'false', 1),
  -- Q6
  ('20000000-0000-4000-8000-000000000601', '10000000-0000-4000-8000-000000000006', 'Minor triad (1–b3–5)', 'minor_triad', 0),
  ('20000000-0000-4000-8000-000000000602', '10000000-0000-4000-8000-000000000006', 'Major triad (1–3–5)', 'major_triad', 1),
  ('20000000-0000-4000-8000-000000000603', '10000000-0000-4000-8000-000000000006', 'Diminished triad (1–b3–b5)', 'diminished_triad', 2),
  ('20000000-0000-4000-8000-000000000604', '10000000-0000-4000-8000-000000000006', 'Augmented triad (1–3–#5)', 'augmented_triad', 3),
  -- Q11
  ('20000000-0000-4000-8000-000000001101', '10000000-0000-4000-8000-000000000011', 'Major triad', 'major', 0),
  ('20000000-0000-4000-8000-000000001102', '10000000-0000-4000-8000-000000000011', 'Minor triad', 'minor', 1),
  ('20000000-0000-4000-8000-000000001103', '10000000-0000-4000-8000-000000000011', 'Diminished triad', 'diminished', 2),
  ('20000000-0000-4000-8000-000000001104', '10000000-0000-4000-8000-000000000011', 'Augmented triad', 'augmented', 3),
  -- Q14
  ('20000000-0000-4000-8000-000000001401', '10000000-0000-4000-8000-000000000014', 'V/V', 'V/V', 0),
  ('20000000-0000-4000-8000-000000001402', '10000000-0000-4000-8000-000000000014', 'V/IV', 'V/IV', 1),
  ('20000000-0000-4000-8000-000000001403', '10000000-0000-4000-8000-000000000014', 'ii', 'ii', 2),
  ('20000000-0000-4000-8000-000000001404', '10000000-0000-4000-8000-000000000014', 'vii°/vi', 'viio/vi', 3),
  -- Q16
  ('20000000-0000-4000-8000-000000001601', '10000000-0000-4000-8000-000000000016', 'Db (root position)', 'Db', 0),
  ('20000000-0000-4000-8000-000000001602', '10000000-0000-4000-8000-000000000016', 'F (third of Db major in the bass)', 'F', 1),
  ('20000000-0000-4000-8000-000000001603', '10000000-0000-4000-8000-000000000016', 'Ab (fifth in the bass)', 'Ab', 2),
  ('20000000-0000-4000-8000-000000001604', '10000000-0000-4000-8000-000000000016', 'G (dominant pitch)', 'G', 3)
on conflict (id) do nothing;

-- Restricted answer keys & explanations
insert into public.question_answer_keys (id, question_id, correct_option_id, accepted_answers, rubric, explanation) values
  (
    '30000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000102', '["G4"]'::jsonb, null,
    'The treble (G) clef curls around the second line from the bottom, designating G4 above middle C.'
  ),
  (
    '30000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000201', '["true"]'::jsonb, null,
    'Middle C sits identically between both staves on the first ledger line below treble and first ledger line above bass.'
  ),
  (
    '30000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000003',
    null, '["F3"]'::jsonb, null,
    'The bass (F) clef places its dots around the fourth line from the bottom, which sounds F3.'
  ),
  (
    '30000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000004',
    null, '[2]'::jsonb, null,
    'D major carries F# and C# — two sharps in total.'
  ),
  (
    '30000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000005',
    null, '["Perfect 5th", "P5", "perfect 5th ascending"]'::jsonb, null,
    'C4 to G4 spans seven semitones and five letter names (C-D-E-F-G), making a Perfect 5th (P5).'
  ),
  (
    '30000000-0000-4000-8000-000000000006',
    '10000000-0000-4000-8000-000000000006',
    null, '["20000000-0000-4000-8000-000000000601", "20000000-0000-4000-8000-000000000603"]'::jsonb, null,
    'Both minor triads (1-b3-5) and diminished triads (1-b3-b5) stack a minor third immediately above the root.'
  ),
  (
    '30000000-0000-4000-8000-000000000007',
    '10000000-0000-4000-8000-000000000007',
    null, '["Gb4"]'::jsonb, null,
    'In equal temperament, F#4 and Gb4 sound the identical pitch class; Gb4 is the flat spelling.'
  ),
  (
    '30000000-0000-4000-8000-000000000008',
    '10000000-0000-4000-8000-000000000008',
    null, '["G#4"]'::jsonb, null,
    'A harmonic minor raises the seventh degree (G) by one semitone to G#, creating a half-step leading tone to A.'
  ),
  (
    '30000000-0000-4000-8000-000000000009',
    '10000000-0000-4000-8000-000000000009',
    null, '[]'::jsonb,
    'Full marks (4): identifies leading-tone resolution (ti->do), root motion by fifth to tonic I, and contrast with half cadence tension on V.',
    'An authentic cadence resolves V directly to I with root motion by fifth and leading-tone resolution, whereas a half cadence rests inconclusively on V.'
  ),
  (
    '30000000-0000-4000-8000-000000000010',
    '10000000-0000-4000-8000-000000000010',
    null, '["G B D F"]'::jsonb, null,
    'A root-position G dominant seventh chord stacks Major 3rd (G-B), Perfect 5th (G-D), and Minor 7th (G-F).'
  ),
  (
    '30000000-0000-4000-8000-000000000011',
    '10000000-0000-4000-8000-000000000011',
    '20000000-0000-4000-8000-000000001103', '["diminished"]'::jsonb, null,
    'C-Eb-Gb pairs two stacked minor thirds (a diminished fifth from C to Gb), defining a diminished triad.'
  ),
  (
    '30000000-0000-4000-8000-000000000012',
    '10000000-0000-4000-8000-000000000012',
    null, '[]'::jsonb,
    'Award 2 marks for identifying parallel fifths C4-G4 -> D4-A4, 2 marks for proposing valid contrary/oblique motion, 1 mark for rationale.',
    'Moving C-G directly upward in parallel to D-A produces forbidden parallel fifths in strict two-voice counterpoint; resolve via contrary motion to D-F or D-B.'
  ),
  (
    '30000000-0000-4000-8000-000000000013',
    '10000000-0000-4000-8000-000000000013',
    null, '["h q q"]'::jsonb, null,
    'One half note (2 beats) plus two quarter notes (1 + 1 beats) completes a 4/4 measure: h q q.'
  ),
  (
    '30000000-0000-4000-8000-000000000014',
    '10000000-0000-4000-8000-000000000014',
    '20000000-0000-4000-8000-000000001401', '["V/V"]'::jsonb, null,
    'D-F#-A is the major triad built on the fifth of G (V in C major), hence V/V.'
  ),
  (
    '30000000-0000-4000-8000-000000000015',
    '10000000-0000-4000-8000-000000000015',
    null, '[8]'::jsonb, null,
    'C4 (MIDI 60) to G#4 (MIDI 68) is 8 semitones (an augmented fifth).'
  ),
  (
    '30000000-0000-4000-8000-000000000016',
    '10000000-0000-4000-8000-000000000016',
    '20000000-0000-4000-8000-000000001602', '["F"]'::jsonb, null,
    'The Neapolitan triad (Db-F-Ab in C minor) routinely appears in first inversion (bII6) with F—scale degree 4—in the bass.'
  )
on conflict (id) do nothing;

-- Publish approved platform questions after options & answer keys are in place
update public.questions
set status = 'published',
    is_platform_approved = true
where id in (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000005',
  '10000000-0000-4000-8000-000000000006',
  '10000000-0000-4000-8000-000000000007',
  '10000000-0000-4000-8000-000000000008',
  '10000000-0000-4000-8000-000000000009',
  '10000000-0000-4000-8000-000000000010',
  '10000000-0000-4000-8000-000000000011',
  '10000000-0000-4000-8000-000000000012',
  '10000000-0000-4000-8000-000000000013',
  '10000000-0000-4000-8000-000000000014',
  '10000000-0000-4000-8000-000000000015',
  '10000000-0000-4000-8000-000000000016'
)
and status = 'draft';

-- Platform-level assessments (class_id IS NULL -> independent learners + students)
insert into public.assessments (
  id, course_id, class_id, created_by, title, description, instructions,
  learning_objectives, level, duration_minutes, max_attempts, pass_score_percent,
  randomize_questions, shuffle_options, feedback_release_policy, status
) values
  (
    '40000000-0000-4000-8000-000000000001',
    null, null, null,
    'Beginner Stage Examination: Notation, Rhythm & Intervals',
    'Core assessment covering treble and bass clefs, key signatures, rhythm shorthand, and aural interval identification.',
    'Complete all six questions before the timer expires. Exact octave notation (e.g., F3, G4) is required where stated.',
    '["Identify treble and bass clef pitches with octaves","State key signature accidentals accurately","Recognize ascending melodic intervals by ear","Transcribe simple 4/4 rhythm patterns"]'::jsonb,
    'beginner', 15, 2, 70.00, true, true, 'strict_after_close_and_attempts', 'draft'
  ),
  (
    '40000000-0000-4000-8000-000000000002',
    null, null, null,
    'Intermediate Stage Examination: Triads, Enharmonics & Cadences',
    'Blended examination pairing automated triad and enharmonic grading with educator-marked harmonic analysis.',
    'Objective items score immediately on submission; written cadence explanations enter administrator marking review.',
    '["Differentiate triad qualities above the root","Spell enharmonic equivalents accurately","Analyze harmonic minor leading tones","Explain authentic vs. half cadence closure"]'::jsonb,
    'intermediate', 25, 2, 70.00, false, true, 'strict_after_close_and_attempts', 'draft'
  ),
  (
    '40000000-0000-4000-8000-000000000003',
    null, null, null,
    'Advanced Stage Examination: Seventh Chords, Chromaticism & Aural Harmony',
    'Evaluates seventh-chord inversions, secondary dominants, and ear recognition of diminished sonority.',
    'Spell chord tones in ascending root-position order separated by spaces when asked for full voicing.',
    '["Spell root-position dominant seventh chords","Identify diminished triads by ear","Classify secondary dominant Roman numerals"]'::jsonb,
    'advanced', 25, 2, 75.00, true, true, 'strict_after_close_and_attempts', 'draft'
  ),
  (
    '40000000-0000-4000-8000-000000000004',
    null, null, null,
    'Elementary Stage Examination: Rhythm Notation & Semitones',
    'Consolidates elementary clef reading, simple rhythm shorthand transcription, and semitone interval counting.',
    'Complete each rhythm shorthand and interval count carefully before submitting.',
    '["Transcribe 4/4 rhythm patterns using shorthand tokens","Measure intervals accurately in semitones","Recognize pitch distance across accidentals"]'::jsonb,
    'elementary', 15, 2, 70.00, false, true, 'strict_after_close_and_attempts', 'draft'
  )
on conflict (id) do nothing;

-- Attach questions to assessments before publishing
insert into public.assessment_questions (assessment_id, question_id, sort_order, points) values
  -- Beginner Exam (Q1..Q5, Q13)
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 0, 2),
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 1, 1),
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 2, 2),
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 3, 2),
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 4, 2),
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000013', 5, 2),
  -- Intermediate Exam (Q6..Q9)
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000006', 0, 3),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000007', 1, 2),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000008', 2, 2),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000009', 3, 4),
  -- Advanced Exam (Q10, Q11, Q14)
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000010', 0, 3),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000011', 1, 2),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000014', 2, 2),
  -- Mastery Exam (Q12, Q15, Q16)
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000015', 0, 2),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000016', 1, 2),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000012', 2, 5)
on conflict (assessment_id, question_id) do nothing;

-- Publish seeded platform examinations
update public.assessments
set status = 'published'
where id in (
  '40000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',
  '40000000-0000-4000-8000-000000000003',
  '40000000-0000-4000-8000-000000000004'
)
and status = 'draft';

commit;
