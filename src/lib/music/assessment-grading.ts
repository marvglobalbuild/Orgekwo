/**
 * Pure TypeScript Music Theory & Assessment Grading Engine
 *
 * Mirrored 1:1 with PostgreSQL functions in:
 *   supabase/migrations/0004_quiz_and_examination_studio.sql
 *
 * Rule Version: "orgekwo-v1"
 */

export const GRADING_RULE_VERSION = "orgekwo-v1" as const;

export type StudioQuestionType =
  | "single_choice"
  | "multiple_choice"
  | "multiple_response"
  | "true_false"
  | "short_answer"
  | "written_theory"
  | "numeric_structured"
  | "notation_interpretation"
  | "listening_aural"
  | "written_explanation"
  | "manual_response"
  | "note_entry"
  | "interval_entry"
  | "chord_entry"
  | "rhythm_entry"
  | "ear_training"
  | "free_response";

export type MarkingMode = "auto" | "manual" | "hybrid";

export type MusicGradingDomain =
  "text" | "pitch" | "note" | "interval" | "chord" | "rhythm" | "key_signature";

export interface QuestionGradingConfig {
  musicDomain?: MusicGradingDomain | undefined;
  allowEnharmonic?: boolean | undefined;
  requireOctave?: boolean | undefined;
  requireInversion?: boolean | undefined;
  tolerance?: number | undefined;
  expectedFields?: Record<string, string | number> | undefined;
  unit?: string | undefined;
}

export interface ParsedMusicPitch {
  isValid: boolean;
  letter: string | null;
  accidental: string | null;
  octave: number | null;
  pitchClass: number | null;
  midi: number | null;
}

export interface AssessmentResponsePayload {
  selectedOptionId?: string | null | undefined;
  selectedOptionIds?: string[] | undefined;
  text?: string | undefined;
  answer?: string | undefined;
  number?: number | string | undefined;
  fields?: Record<string, string | number> | undefined;
  notes?: string[] | undefined;
  selectedOptionValue?: string | undefined;
}

export interface GradeableQuestionSpec {
  id: string;
  questionType: StudioQuestionType;
  points: number;
  markingMode: MarkingMode;
  partialCreditEnabled: boolean;
  gradingConfig: QuestionGradingConfig;
  correctOptionId?: string | null | undefined;
  acceptedAnswers: unknown[];
}

export interface GradedQuestionOutcome {
  isCorrect: boolean | null;
  pointsAwarded: number | null;
  manualStatus: "not_applicable" | "pending" | "draft" | "finalized";
  requiresManualReview: boolean;
  gradingRuleVersion: string;
}

export interface ExplanationVisibilityInput {
  attemptStatus: "in_progress" | "submitted" | "graded" | "expired";
  dueAt?: string | null | undefined;
  maxAttempts?: number | null | undefined;
  completedAttemptsCount: number;
  adminExplanationsReleased?: boolean | undefined;
  viewerIsEducatorOrAdmin?: boolean | undefined;
  nowMs?: number | undefined;
}

export interface ExplanationVisibilityResult {
  released: boolean;
  reason:
    | "educator_access"
    | "admin_override"
    | "closed_and_attempts_completed"
    | "attempt_not_graded"
    | "before_close_date"
    | "no_close_date"
    | "attempts_remaining";
}

const LETTER_BASE_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export function hashStringToUint32(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWithSeed<T>(items: readonly T[], seedInput: string): T[] {
  const result = [...items];
  const rand = mulberry32(hashStringToUint32(seedInput));
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = result[i];
    const swap = result[j];
    if (tmp !== undefined && swap !== undefined) {
      result[i] = swap;
      result[j] = tmp;
    }
  }
  return result;
}

export function normalizeAssessmentText(raw: string | null | undefined): string {
  return (raw ?? "")
    .replace(/♯/g, "#")
    .replace(/♭/g, "b")
    .replace(/𝄪/g, "##")
    .replace(/𝄫/g, "bb")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseAssessmentPitch(
  rawToken: string | null | undefined,
  requireOctave = true,
): ParsedMusicPitch {
  const invalid: ParsedMusicPitch = {
    isValid: false,
    letter: null,
    accidental: null,
    octave: null,
    pitchClass: null,
    midi: null,
  };

  let cleaned = normalizeAssessmentText(rawToken).replace(/\s+/g, "");
  cleaned = cleaned.replace(/^([A-Ga-g])x/, "$1##");

  const match = /^([A-Ga-g])(#{1,2}|b{1,2})?([0-9])?$/.exec(cleaned);
  if (!match) {
    return invalid;
  }

  const rawLetter = match[1];
  if (!rawLetter) return invalid;
  const letter = rawLetter.toUpperCase();
  const accidental = match[2] ?? "";
  const octText = match[3] ?? null;

  if (requireOctave && octText === null) {
    return invalid;
  }

  const baseSemis = LETTER_BASE_SEMITONE[letter];
  if (baseSemis === undefined) {
    return invalid;
  }

  let accOffset = 0;
  for (const ch of accidental) {
    if (ch === "#") accOffset += 1;
    else if (ch === "b") accOffset -= 1;
  }

  const octave = octText !== null ? Number.parseInt(octText, 10) : null;
  const pitchClass = (((baseSemis + accOffset) % 12) + 12) % 12;
  const midi = octave !== null ? (octave + 1) * 12 + baseSemis + accOffset : null;

  return {
    isValid: true,
    letter,
    accidental,
    octave,
    pitchClass,
    midi,
  };
}

export function normalizeIntervalToken(rawToken: string | null | undefined): string {
  let raw = normalizeAssessmentText(rawToken);
  if (!raw) return "";

  let dir = "";
  const lower = raw.toLowerCase();
  if (/\b(ascending|asc|up)\b/.test(lower)) {
    dir = ":asc";
    raw = raw.replace(/\b(ascending|asc|up)\b/gi, "").trim();
  } else if (/\b(descending|desc|down)\b/.test(lower)) {
    dir = ":desc";
    raw = raw.replace(/\b(descending|desc|down)\b/gi, "").trim();
  }

  const compactMatch = /^([PMmAd])(1[0-5]|[1-9])$/.exec(normalizeAssessmentText(raw));
  if (compactMatch) {
    const qMap: Record<string, string> = {
      P: "perfect",
      M: "major",
      m: "minor",
      A: "augmented",
      d: "diminished",
    };
    const q = compactMatch[1] ? qMap[compactMatch[1]] : undefined;
    const size = compactMatch[2];
    if (q && size) {
      return `${q}:${size}${dir}`;
    }
  }

  let cleaned = raw
    .toLowerCase()
    .replace(/(\d+)(st|nd|rd|th)\b/g, "$1")
    .replace(/\bunison\b/g, "1")
    .replace(/\boctave\b/g, "8")
    .replace(/\bperf\s+/g, "perfect ")
    .replace(/\bmaj\s+/g, "major ")
    .replace(/\bmin\s+/g, "minor ")
    .replace(/\baug\s+/g, "augmented ")
    .replace(/\bdim\s+/g, "diminished ")
    .replace(/\s+/g, " ")
    .trim();

  const verboseMatch = /^(perfect|major|minor|augmented|diminished)\s+(1[0-5]|[1-9])$/.exec(
    cleaned,
  );
  if (verboseMatch) {
    cleaned = `${verboseMatch[1]}:${verboseMatch[2]}`;
  }

  return `${cleaned}${dir}`;
}

export function normalizeRhythmPattern(rawToken: string | null | undefined): string {
  return normalizeAssessmentText(rawToken)
    .toLowerCase()
    .replace(/[,;|]+/g, " ")
    .replace(/\bwhole\b/g, "w")
    .replace(/\bhalf\b/g, "h")
    .replace(/\bquarter\b/g, "q")
    .replace(/\beighth\b/g, "e")
    .replace(/\bsixteenth\b/g, "s")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeKeySignature(rawToken: string | null | undefined): string {
  return normalizeAssessmentText(rawToken)
    .toLowerCase()
    .replace(/\bmajor\b/g, "maj")
    .replace(/\bminor\b/g, "min")
    .replace(/\s+/g, " ")
    .trim();
}

export function compareMusicAnswer(
  submittedValue: string,
  expectedValue: string,
  config: QuestionGradingConfig = {},
): boolean {
  const domain = config.musicDomain ?? "text";
  const allowEnharmonic = config.allowEnharmonic ?? false;
  const requireOctave = config.requireOctave ?? true;
  const requireInversion = config.requireInversion ?? false;

  const subNorm = normalizeAssessmentText(submittedValue).toLowerCase();
  const expNorm = normalizeAssessmentText(expectedValue).toLowerCase();

  if (!subNorm || !expNorm) return false;

  if (domain === "pitch" || domain === "note") {
    const subPitch = parseAssessmentPitch(submittedValue, requireOctave);
    const expPitch = parseAssessmentPitch(expectedValue, requireOctave);
    if (subPitch.isValid && expPitch.isValid) {
      if (allowEnharmonic) {
        return requireOctave
          ? subPitch.midi === expPitch.midi
          : subPitch.pitchClass === expPitch.pitchClass;
      }
      if (requireOctave) {
        return (
          subPitch.letter === expPitch.letter &&
          subPitch.accidental === expPitch.accidental &&
          subPitch.octave === expPitch.octave
        );
      }
      return subPitch.letter === expPitch.letter && subPitch.accidental === expPitch.accidental;
    }
    return subNorm === expNorm;
  }

  if (domain === "interval") {
    return normalizeIntervalToken(submittedValue) === normalizeIntervalToken(expectedValue);
  }

  if (domain === "rhythm") {
    return normalizeRhythmPattern(submittedValue) === normalizeRhythmPattern(expectedValue);
  }

  if (domain === "key_signature") {
    return normalizeKeySignature(submittedValue) === normalizeKeySignature(expectedValue);
  }

  if (domain === "chord") {
    const subTokens = normalizeAssessmentText(submittedValue)
      .replace(/[,;|]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const expTokens = normalizeAssessmentText(expectedValue)
      .replace(/[,;|]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (subTokens.length >= 2 && expTokens.length >= 2) {
      const subParsed = subTokens.map((tok) => parseAssessmentPitch(tok, false));
      const expParsed = expTokens.map((tok) => parseAssessmentPitch(tok, false));

      if (subParsed.every((p) => p.isValid) && expParsed.every((p) => p.isValid)) {
        const formatPitch = (p: ParsedMusicPitch): string =>
          allowEnharmonic ? String(p.pitchClass) : `${p.letter ?? ""}${p.accidental ?? ""}`;

        const subSet = subParsed.map(formatPitch);
        const expSet = expParsed.map(formatPitch);

        if (requireInversion && subSet[0] !== expSet[0]) {
          return false;
        }

        const uniqueSub = [...new Set(subSet)].sort();
        const uniqueExp = [...new Set(expSet)].sort();
        return (
          uniqueSub.length === uniqueExp.length &&
          uniqueSub.every((val, index) => val === uniqueExp[index])
        );
      }
    }
    return subNorm === expNorm;
  }

  return subNorm === expNorm;
}

export function isManualQuestionType(
  questionType: StudioQuestionType,
  markingMode: MarkingMode,
): boolean {
  return (
    markingMode === "manual" ||
    questionType === "free_response" ||
    questionType === "written_explanation" ||
    questionType === "manual_response"
  );
}

function extractAcceptedString(item: unknown): string {
  if (typeof item === "string") return item;
  if (typeof item === "number" || typeof item === "boolean") return String(item);
  if (item && typeof item === "object") {
    const obj = item as Record<string, unknown>;
    const raw = obj["optionId"] ?? obj["id"] ?? obj["value"] ?? obj["text"] ?? "";
    return typeof raw === "string" || typeof raw === "number" ? String(raw) : "";
  }
  return "";
}

export function isQuestionResponseAnswered(item: {
  selectedOptionId: string | null;
  responsePayload: AssessmentResponsePayload | null;
}): boolean {
  if (item.selectedOptionId) return true;
  const p = item.responsePayload;
  if (!p) return false;
  if (Array.isArray(p.selectedOptionIds) && p.selectedOptionIds.length > 0) return true;
  if (p.number != null && String(p.number).trim() !== "") return true;
  if (p.text != null && p.text.trim() !== "") return true;
  if (p.answer != null && p.answer.trim() !== "") return true;
  if (Array.isArray(p.notes) && p.notes.length > 0) return true;
  return false;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function gradeQuestionResponse(
  question: GradeableQuestionSpec,
  response: {
    selectedOptionId?: string | null | undefined;
    payload?: AssessmentResponsePayload | null | undefined;
  } | null,
): GradedQuestionOutcome {
  if (isManualQuestionType(question.questionType, question.markingMode)) {
    return {
      isCorrect: null,
      pointsAwarded: null,
      manualStatus: "pending",
      requiresManualReview: true,
      gradingRuleVersion: GRADING_RULE_VERSION,
    };
  }

  const payload = response?.payload ?? {};
  const selectedOptionId = response?.selectedOptionId ?? payload.selectedOptionId ?? null;
  const submittedText =
    payload.text ??
    payload.answer ??
    payload.selectedOptionValue ??
    (Array.isArray(payload.notes) ? payload.notes.join(" ") : "");

  const isBlank =
    selectedOptionId === null &&
    normalizeAssessmentText(submittedText) === "" &&
    (!Array.isArray(payload.selectedOptionIds) || payload.selectedOptionIds.length === 0) &&
    payload.number === undefined &&
    payload.fields === undefined;

  if (isBlank) {
    return {
      isCorrect: false,
      pointsAwarded: 0,
      manualStatus: "not_applicable",
      requiresManualReview: false,
      gradingRuleVersion: GRADING_RULE_VERSION,
    };
  }

  if (
    question.questionType === "single_choice" ||
    question.questionType === "multiple_choice" ||
    question.questionType === "true_false"
  ) {
    let matched = false;
    if (selectedOptionId && question.correctOptionId) {
      matched = selectedOptionId === question.correctOptionId;
    } else if (submittedText) {
      matched = question.acceptedAnswers.some(
        (ans) =>
          normalizeAssessmentText(submittedText).toLowerCase() ===
          normalizeAssessmentText(extractAcceptedString(ans)).toLowerCase(),
      );
    }

    return {
      isCorrect: matched,
      pointsAwarded: matched ? question.points : 0,
      manualStatus: "not_applicable",
      requiresManualReview: false,
      gradingRuleVersion: GRADING_RULE_VERSION,
    };
  }

  if (question.questionType === "multiple_response") {
    const selectedSet = new Set<string>(
      Array.isArray(payload.selectedOptionIds) && payload.selectedOptionIds.length > 0
        ? payload.selectedOptionIds
        : selectedOptionId
          ? [selectedOptionId]
          : [],
    );

    const expectedSet = new Set<string>(
      question.acceptedAnswers.map(extractAcceptedString).filter(Boolean),
    );

    if (expectedSet.size === 0) {
      return {
        isCorrect: false,
        pointsAwarded: 0,
        manualStatus: "not_applicable",
        requiresManualReview: false,
        gradingRuleVersion: GRADING_RULE_VERSION,
      };
    }

    let hits = 0;
    let wrong = 0;
    for (const sel of selectedSet) {
      if (expectedSet.has(sel)) hits += 1;
      else wrong += 1;
    }

    const exact = hits === expectedSet.size && wrong === 0;
    let awarded = 0;
    if (exact) {
      awarded = question.points;
    } else if (question.partialCreditEnabled) {
      const ratio = (hits - wrong) / expectedSet.size;
      awarded = Math.max(0, Math.min(question.points, roundTwo(ratio * question.points)));
    }

    return {
      isCorrect: exact,
      pointsAwarded: awarded,
      manualStatus: "not_applicable",
      requiresManualReview: false,
      gradingRuleVersion: GRADING_RULE_VERSION,
    };
  }

  if (question.questionType === "numeric_structured") {
    if (payload.fields && question.gradingConfig.expectedFields) {
      const expectedEntries = Object.entries(question.gradingConfig.expectedFields);
      if (expectedEntries.length === 0) {
        return {
          isCorrect: false,
          pointsAwarded: 0,
          manualStatus: "not_applicable",
          requiresManualReview: false,
          gradingRuleVersion: GRADING_RULE_VERSION,
        };
      }
      let matchedFields = 0;
      for (const [key, expVal] of expectedEntries) {
        const subVal = payload.fields[key];
        if (
          subVal !== undefined &&
          normalizeAssessmentText(String(subVal)).toLowerCase() ===
            normalizeAssessmentText(String(expVal)).toLowerCase()
        ) {
          matchedFields += 1;
        }
      }
      const allCorrect = matchedFields === expectedEntries.length;
      const awarded = allCorrect
        ? question.points
        : question.partialCreditEnabled
          ? roundTwo((matchedFields / expectedEntries.length) * question.points)
          : 0;

      return {
        isCorrect: allCorrect,
        pointsAwarded: awarded,
        manualStatus: "not_applicable",
        requiresManualReview: false,
        gradingRuleVersion: GRADING_RULE_VERSION,
      };
    }

    const tolerance = question.gradingConfig.tolerance ?? 0;
    const rawNum = payload.number ?? submittedText;
    const subNum = typeof rawNum === "number" ? rawNum : Number.parseFloat(String(rawNum));
    if (!Number.isFinite(subNum)) {
      return {
        isCorrect: false,
        pointsAwarded: 0,
        manualStatus: "not_applicable",
        requiresManualReview: false,
        gradingRuleVersion: GRADING_RULE_VERSION,
      };
    }

    const matched = question.acceptedAnswers.some((ans) => {
      const expNum = typeof ans === "number" ? ans : Number.parseFloat(extractAcceptedString(ans));
      return Number.isFinite(expNum) && Math.abs(subNum - expNum) <= tolerance;
    });

    return {
      isCorrect: matched,
      pointsAwarded: matched ? question.points : 0,
      manualStatus: "not_applicable",
      requiresManualReview: false,
      gradingRuleVersion: GRADING_RULE_VERSION,
    };
  }

  let matched = false;
  if (selectedOptionId && question.correctOptionId) {
    matched = selectedOptionId === question.correctOptionId;
  } else if (submittedText) {
    matched = question.acceptedAnswers.some((ans) =>
      compareMusicAnswer(submittedText, extractAcceptedString(ans), question.gradingConfig),
    );
  }

  if (question.markingMode === "hybrid" && !matched) {
    return {
      isCorrect: null,
      pointsAwarded: null,
      manualStatus: "pending",
      requiresManualReview: true,
      gradingRuleVersion: GRADING_RULE_VERSION,
    };
  }

  return {
    isCorrect: matched,
    pointsAwarded: matched ? question.points : 0,
    manualStatus: "not_applicable",
    requiresManualReview: false,
    gradingRuleVersion: GRADING_RULE_VERSION,
  };
}

export function computeExplanationVisibility(
  input: ExplanationVisibilityInput,
): ExplanationVisibilityResult {
  if (input.viewerIsEducatorOrAdmin) {
    return { released: true, reason: "educator_access" };
  }
  if (input.attemptStatus !== "graded") {
    return { released: false, reason: "attempt_not_graded" };
  }
  if (input.adminExplanationsReleased) {
    return { released: true, reason: "admin_override" };
  }
  if (!input.dueAt) {
    return { released: false, reason: "no_close_date" };
  }
  const nowMs = input.nowMs ?? Date.now();
  const dueMs = new Date(input.dueAt).getTime();
  if (Number.isNaN(dueMs) || nowMs < dueMs) {
    return { released: false, reason: "before_close_date" };
  }
  if (!input.maxAttempts || input.completedAttemptsCount < input.maxAttempts) {
    return { released: false, reason: "attempts_remaining" };
  }
  return { released: true, reason: "closed_and_attempts_completed" };
}

export function getQuestionTypeLabel(questionType: StudioQuestionType): string {
  switch (questionType) {
    case "single_choice":
    case "multiple_choice":
      return "Single choice";
    case "multiple_response":
      return "Multiple response";
    case "true_false":
      return "True / false";
    case "short_answer":
      return "Short answer";
    case "written_theory":
      return "Written music theory";
    case "numeric_structured":
      return "Numeric / structured";
    case "notation_interpretation":
      return "Music notation interpretation";
    case "listening_aural":
    case "ear_training":
      return "Listening & aural identification";
    case "written_explanation":
      return "Written explanation (manual)";
    case "manual_response":
    case "free_response":
      return "Manually marked response";
    case "note_entry":
      return "Note entry";
    case "interval_entry":
      return "Interval entry";
    case "chord_entry":
      return "Chord entry";
    case "rhythm_entry":
      return "Rhythm entry";
  }
}
