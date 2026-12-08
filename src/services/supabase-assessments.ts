import type { SupabaseClient } from "@supabase/supabase-js";

import type { LevelId } from "@/content/learning-paths";
import type {
  AssessmentResponsePayload,
  MarkingMode,
  QuestionGradingConfig,
  StudioQuestionType,
} from "@/lib/music/assessment-grading";
import { supabase } from "@/lib/supabase";
import type {
  ActiveAttemptBundle,
  ActiveAttemptQuestionItem,
  AssessmentAnalyticsBundle,
  AssessmentAttemptSummary,
  AssessmentDetailRecord,
  AssessmentQuestion,
  AssessmentQuestionItem,
  AssessmentStudioService,
  AssessmentSummaryRecord,
  AttemptReviewBundle,
  AttemptReviewItem,
  EducatorClassOption,
  FeedbackReleasePolicy,
  GradingAuditEntry,
  ManualMarkingStatus,
  QuestionAnswerKeyRecord,
  QuestionAudioSpec,
  QuestionNotationSpec,
  QuestionOptionRecord,
  QuestionRecord,
  SaveAssessmentInput,
  SaveQuestionInput,
  ServiceResult,
  StudioAttemptStatus,
  StudioContentStatus,
} from "./contracts";

const DEFAULT_AUDIO_BUCKET = "orgekwo-audio";
const FALLBACK_AUDIO_BUCKET = "sonora-audio";
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/ogg",
  "audio/flac",
  "audio/aac",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/webm",
]);

const MIME_TO_EXTENSION: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/aac": "aac",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/webm": "webm",
};

/**
 * Produces an ASCII-safe `<stem>.<ext>` filename that strictly complies with
 * database `is_valid_user_audio_path` regex and path-traversal guards.
 */
export function normalizeListeningFilename(rawName: string, mimeType?: string): string {
  const nfkd = (rawName || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const leaf = nfkd.split(/[\\/]/).pop() ?? "";
  const dotIdx = leaf.lastIndexOf(".");
  const rawStem = dotIdx > 0 ? leaf.slice(0, dotIdx) : leaf;
  const rawExt = dotIdx > 0 ? leaf.slice(dotIdx + 1) : "";

  const cleanExtRaw = rawExt
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8);
  const fallbackExt = (mimeType && MIME_TO_EXTENSION[mimeType.toLowerCase()]) || "audio";
  const ext = cleanExtRaw.length > 0 ? cleanExtRaw : fallbackExt;

  const cleanStem = rawStem
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 64);

  const stem = cleanStem.length > 0 ? cleanStem : "audio-prompt";
  return `${stem}.${ext}`;
}

function buildListeningObjectPath(userId: string, rawName: string, mimeType?: string): string {
  const randomSuffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const normalized = normalizeListeningFilename(rawName, mimeType);
  return `${userId}/assessment-audio/${Date.now()}-${randomSuffix}-${normalized}`.slice(0, 240);
}

interface RawOptionRow {
  id?: string;
  question_id?: string;
  option_label?: string;
  option_value?: string;
  notation_data?: QuestionNotationSpec | null;
  sort_order?: number;
}

interface RawKeyRow {
  correct_option_id?: string | null;
  accepted_answers?: unknown[];
  rubric?: string | null;
  explanation?: string | null;
}

interface RawQuestionRow {
  id?: string;
  prompt?: string;
  question_type?: string;
  level?: string;
  topic?: string;
  notation_data?: QuestionNotationSpec | null;
  audio_data?: QuestionAudioSpec | null;
  points?: number;
  sort_order?: number;
  status?: string;
  marking_mode?: string;
  partial_credit_enabled?: boolean;
  grading_config?: QuestionGradingConfig;
  grading_instructions?: string | null;
  is_platform_approved?: boolean;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
  question_options?: RawOptionRow[];
  question_answer_keys?: RawKeyRow | RawKeyRow[];
}

interface RawAssessmentRow {
  id?: string;
  course_id?: string | null;
  class_id?: string | null;
  classes?: { name?: string | null } | null;
  created_by?: string | null;
  title?: string;
  description?: string;
  instructions?: string;
  learning_objectives?: unknown[];
  level?: string;
  duration_minutes?: number | null;
  max_attempts?: number | null;
  pass_score_percent?: number;
  available_from?: string | null;
  due_at?: string | null;
  randomize_questions?: boolean;
  shuffle_options?: boolean;
  feedback_release_policy?: string;
  admin_explanations_released?: boolean;
  status?: string;
  assessment_questions?: Array<{ id?: string; points?: number }>;
  created_at?: string;
  updated_at?: string;
}

interface RawAttemptRow {
  id?: string;
  assessment_id?: string;
  assessments?: { title?: string; level?: string } | null;
  user_id?: string;
  profiles?: { display_name?: string | null } | null;
  attempt_number?: number;
  status?: string;
  started_at?: string;
  submitted_at?: string | null;
  graded_at?: string | null;
  expires_at?: string | null;
  last_saved_at?: string | null;
  remaining_seconds?: number | null;
  manual_review_required?: boolean;
  score_points?: number | null;
  max_points?: number | null;
  score_percent?: number | null;
  pass_score_percent_snapshot?: number | null;
  passed?: boolean | null;
  regraded_at?: string | null;
  regrade_reason?: string | null;
}

interface RawRpcQuestionItem {
  response_id?: string | null;
  assessment_question_id?: string;
  question_id?: string;
  sort_order?: number;
  points?: number;
  prompt?: string;
  question_type?: string;
  topic?: string;
  notation_data?: QuestionNotationSpec | null;
  audio_data?: QuestionAudioSpec | null;
  marking_mode?: string;
  partial_credit_enabled?: boolean;
  grading_config?: QuestionGradingConfig;
  options?: RawOptionRow[];
  selected_option_id?: string | null;
  response_payload?: AssessmentResponsePayload | null;
  is_flagged?: boolean;
  answered_at?: string | null;
  is_correct?: boolean | null;
  points_awarded?: number | null;
  manual_status?: string;
  grader_feedback?: string | null;
  grading_rule_version?: string | null;
  rubric?: string | null;
  explanation?: string | null;
  correct_option_id?: string | null;
  accepted_answers?: unknown[];
}

function unavailable(message: string): { status: "unavailable"; message: string } {
  return { status: "unavailable", message };
}

function mapSupabaseError(error: { code?: string; message: string }, fallback: string): string {
  const raw = error.message || fallback;
  if (
    error.code === "42P01" ||
    raw.includes("schema cache") ||
    raw.includes("Could not find the function") ||
    raw.includes("does not exist")
  ) {
    return `${fallback} Apply supabase/migrations/0004_quiz_and_examination_studio.sql first.`;
  }
  return raw;
}

function asLevelId(raw: unknown): LevelId {
  if (raw === "elementary" || raw === "intermediate" || raw === "advanced") return raw;
  return "beginner";
}

function asContentStatus(raw: unknown): StudioContentStatus {
  if (raw === "published" || raw === "archived") return raw;
  return "draft";
}

function asAttemptStatus(raw: unknown): StudioAttemptStatus {
  if (raw === "submitted" || raw === "graded" || raw === "expired") return raw;
  return "in_progress";
}

function asMarkingMode(raw: unknown): MarkingMode {
  if (raw === "manual" || raw === "hybrid") return raw;
  return "auto";
}

function asManualStatus(raw: unknown): ManualMarkingStatus {
  if (raw === "pending" || raw === "draft" || raw === "finalized") return raw;
  return "not_applicable";
}

function asFeedbackPolicy(raw: unknown): FeedbackReleasePolicy {
  if (raw === "immediate_scores_only" || raw === "manual_release") return raw;
  return "strict_after_close_and_attempts";
}

function asOptionRecord(row: RawOptionRow, questionIdFallback = ""): QuestionOptionRecord {
  return {
    id: String(row.id ?? ""),
    questionId: String(row.question_id ?? questionIdFallback),
    optionLabel: String(row.option_label ?? ""),
    optionValue: String(row.option_value ?? ""),
    notationData: row.notation_data ?? null,
    sortOrder: Number(row.sort_order ?? 0),
  };
}

function mapQuestionRow(row: RawQuestionRow): QuestionRecord {
  const qid = String(row.id ?? "");
  const options = (Array.isArray(row.question_options) ? row.question_options : [])
    .map((opt) => asOptionRecord(opt, qid))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const rawKey = Array.isArray(row.question_answer_keys)
    ? row.question_answer_keys[0]
    : row.question_answer_keys;

  const answerKey: QuestionAnswerKeyRecord | undefined = rawKey
    ? {
        correctOptionId: rawKey.correct_option_id ? String(rawKey.correct_option_id) : null,
        acceptedAnswers: Array.isArray(rawKey.accepted_answers) ? rawKey.accepted_answers : [],
        rubric: rawKey.rubric ? String(rawKey.rubric) : null,
        explanation: rawKey.explanation ? String(rawKey.explanation) : null,
      }
    : undefined;

  const record: QuestionRecord = {
    id: qid,
    prompt: String(row.prompt ?? ""),
    questionType: String(row.question_type ?? "single_choice") as StudioQuestionType,
    level: asLevelId(row.level),
    topic: String(row.topic ?? "general"),
    notationData: row.notation_data ?? null,
    audioData: row.audio_data ?? null,
    points: Number(row.points ?? 1),
    sortOrder: Number(row.sort_order ?? 0),
    status: asContentStatus(row.status),
    markingMode: asMarkingMode(row.marking_mode),
    partialCreditEnabled: Boolean(row.partial_credit_enabled),
    gradingConfig: row.grading_config ?? {},
    gradingInstructions: row.grading_instructions ? String(row.grading_instructions) : null,
    isPlatformApproved: Boolean(row.is_platform_approved),
    createdBy: row.created_by ? String(row.created_by) : null,
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
    options,
  };

  if (answerKey) {
    record.answerKey = answerKey;
  }

  return record;
}

function mapAssessmentSummary(row: RawAssessmentRow): AssessmentSummaryRecord {
  const aqRows = Array.isArray(row.assessment_questions) ? row.assessment_questions : null;
  const objectives = Array.isArray(row.learning_objectives)
    ? row.learning_objectives.map((item) => String(item))
    : [];

  return {
    id: String(row.id ?? ""),
    courseId: row.course_id ? String(row.course_id) : null,
    classId: row.class_id ? String(row.class_id) : null,
    className: row.classes?.name ? String(row.classes.name) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    instructions: String(row.instructions ?? ""),
    learningObjectives: objectives,
    level: asLevelId(row.level),
    durationMinutes: row.duration_minutes != null ? Number(row.duration_minutes) : null,
    maxAttempts: row.max_attempts != null ? Number(row.max_attempts) : null,
    passScorePercent: Number(row.pass_score_percent ?? 70),
    availableFrom: row.available_from ? String(row.available_from) : null,
    dueAt: row.due_at ? String(row.due_at) : null,
    randomizeQuestions: Boolean(row.randomize_questions),
    shuffleOptions: Boolean(row.shuffle_options),
    feedbackReleasePolicy: asFeedbackPolicy(row.feedback_release_policy),
    adminExplanationsReleased: Boolean(row.admin_explanations_released),
    status: asContentStatus(row.status),
    questionCount: aqRows ? aqRows.length : undefined,
    totalPoints: aqRows
      ? aqRows.reduce((sum, item) => sum + Number(item.points ?? 0), 0)
      : undefined,
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

function mapAttemptSummary(row: RawAttemptRow): AssessmentAttemptSummary {
  return {
    id: String(row.id ?? ""),
    assessmentId: String(row.assessment_id ?? ""),
    assessmentTitle: row.assessments?.title ? String(row.assessments.title) : undefined,
    assessmentLevel: row.assessments?.level ? asLevelId(row.assessments.level) : undefined,
    userId: String(row.user_id ?? ""),
    studentName: row.profiles?.display_name ? String(row.profiles.display_name) : null,
    attemptNumber: Number(row.attempt_number ?? 1),
    status: asAttemptStatus(row.status),
    startedAt: String(row.started_at ?? ""),
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
    gradedAt: row.graded_at ? String(row.graded_at) : null,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    lastSavedAt: row.last_saved_at ? String(row.last_saved_at) : null,
    manualReviewRequired: Boolean(row.manual_review_required),
    scorePoints: row.score_points != null ? Number(row.score_points) : null,
    maxPoints: row.max_points != null ? Number(row.max_points) : null,
    scorePercent: row.score_percent != null ? Number(row.score_percent) : null,
    passScorePercentSnapshot:
      row.pass_score_percent_snapshot != null ? Number(row.pass_score_percent_snapshot) : null,
    passed: row.passed != null ? Boolean(row.passed) : null,
    regradedAt: row.regraded_at ? String(row.regraded_at) : null,
    regradeReason: row.regrade_reason ? String(row.regrade_reason) : null,
  };
}

export function createSupabaseAssessmentService(
  client: SupabaseClient | null = supabase,
): AssessmentStudioService {
  const notConfigured = (feature: string) =>
    unavailable(`${feature} requires an active Supabase connection.`);

  return {
    async getAssessment(levelId: LevelId): Promise<ServiceResult<AssessmentQuestion[]>> {
      if (!client) return notConfigured("Assessments");
      const { data: assessRows, error } = await client
        .from("assessments")
        .select("id")
        .eq("level", levelId)
        .eq("status", "published")
        .limit(1);

      if (error) {
        return unavailable(mapSupabaseError(error, "Unable to query assessments."));
      }
      const firstId = (assessRows?.[0] as { id?: string } | undefined)?.id;
      if (!firstId) {
        return unavailable("No published assessment exists for this stage yet.");
      }

      const { data: aqRows, error: aqError } = await client
        .from("assessment_questions")
        .select("id, sort_order, questions(id, prompt, question_options(option_label, sort_order))")
        .eq("assessment_id", firstId)
        .order("sort_order", { ascending: true });

      if (aqError) {
        return unavailable(mapSupabaseError(aqError, "Unable to load assessment questions."));
      }

      const mapped: AssessmentQuestion[] = (aqRows ?? []).map((item) => {
        const q = (item as { id?: string; questions?: RawQuestionRow | null }).questions;
        const opts = Array.isArray(q?.question_options)
          ? [...q.question_options]
              .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
              .map((o) => String(o.option_label ?? ""))
          : [];
        return {
          id: String(q?.id ?? (item as { id?: string }).id ?? ""),
          prompt: String(q?.prompt ?? ""),
          options: opts,
        };
      });

      return { status: "ok", data: mapped };
    },

    async submitAnswers(): Promise<ServiceResult<{ score: number }>> {
      return unavailable(
        "Use startAttempt(), saveResponse(), and submitAttempt() for server-validated examination attempts.",
      );
    },

    async listQuestions(filters) {
      if (!client) return notConfigured("Question bank");

      let query = client
        .from("questions")
        .select(
          "*, question_options(*), question_answer_keys(correct_option_id, accepted_answers, rubric, explanation)",
        )
        .order("updated_at", { ascending: false });

      if (filters?.level) query = query.eq("level", filters.level);
      if (filters?.topic && filters.topic !== "all") query = query.eq("topic", filters.topic);
      if (filters?.questionType) query = query.eq("question_type", filters.questionType);
      if (filters?.status) query = query.eq("status", filters.status);

      const { data, error } = await query;
      if (error) return unavailable(mapSupabaseError(error, "Unable to load question bank."));

      return {
        status: "ok",
        data: (data ?? []).map((row) => mapQuestionRow(row as RawQuestionRow)),
      };
    },

    async saveQuestion(input: SaveQuestionInput) {
      if (!client) return notConfigured("Question authoring");

      const {
        data: { user },
      } = await client.auth.getUser();
      if (!user) {
        return unavailable("Sign in as an authorized lecturer or administrator to save questions.");
      }

      const basePayload = {
        prompt: input.prompt.trim(),
        question_type: input.questionType,
        level: input.level,
        topic: input.topic.trim() || "general",
        notation_data: input.notationData ?? null,
        audio_data: input.audioData ?? null,
        points: Math.max(1, Math.round(input.points)),
        marking_mode: input.markingMode,
        partial_credit_enabled: input.partialCreditEnabled,
        grading_config: input.gradingConfig ?? {},
        grading_instructions: input.gradingInstructions?.trim() || null,
      };

      let questionId = input.id;
      if (!questionId) {
        const { data: created, error: createErr } = await client
          .from("questions")
          .insert({
            ...basePayload,
            status: "draft",
            created_by: user.id,
          })
          .select("id")
          .single();

        if (createErr || !created) {
          return unavailable(
            mapSupabaseError(
              createErr ?? { message: "Insert failed" },
              "Unable to create question.",
            ),
          );
        }
        questionId = String((created as { id: string }).id);
      } else {
        const { error: updateErr } = await client
          .from("questions")
          .update(basePayload)
          .eq("id", questionId);

        if (updateErr) {
          return unavailable(mapSupabaseError(updateErr, "Unable to update question."));
        }
      }

      const { error: delOptErr } = await client
        .from("question_options")
        .delete()
        .eq("question_id", questionId);
      if (delOptErr) {
        return unavailable(mapSupabaseError(delOptErr, "Unable to reset question options."));
      }

      let insertedOptions: Array<{ id: string; option_value: string }> = [];
      if (input.options.length > 0) {
        const optRows = input.options.map((opt, idx) => ({
          question_id: questionId,
          option_label: opt.optionLabel.trim(),
          option_value: opt.optionValue.trim() || opt.optionLabel.trim(),
          notation_data: opt.notationData ?? null,
          sort_order: idx,
        }));
        const { data: optData, error: optErr } = await client
          .from("question_options")
          .insert(optRows)
          .select("id, option_value")
          .order("sort_order", { ascending: true });

        if (optErr) {
          return unavailable(mapSupabaseError(optErr, "Unable to save answer options."));
        }
        insertedOptions = (optData ?? []).map((o) => {
          const item = o as { id: string; option_value: string };
          return { id: String(item.id), option_value: String(item.option_value) };
        });
      }

      const correctOptionId =
        input.correctOptionIndex != null && insertedOptions[input.correctOptionIndex]
          ? insertedOptions[input.correctOptionIndex]!.id
          : null;

      let finalAccepted = [...input.acceptedAnswers];
      if (
        input.questionType === "multiple_response" &&
        input.correctOptionIndexes &&
        input.correctOptionIndexes.length > 0
      ) {
        finalAccepted = input.correctOptionIndexes
          .map((idx) => insertedOptions[idx]?.id)
          .filter((id): id is string => Boolean(id));
      }

      const keyPayload = {
        question_id: questionId,
        correct_option_id: correctOptionId,
        accepted_answers: finalAccepted,
        rubric: input.rubric?.trim() || null,
        explanation: input.explanation?.trim() || null,
      };

      const { error: keyErr } = await client
        .from("question_answer_keys")
        .upsert(keyPayload, { onConflict: "question_id" });

      if (keyErr) {
        return unavailable(mapSupabaseError(keyErr, "Unable to save question answer key/rubric."));
      }

      if (input.status && input.status !== "draft") {
        const { error: pubErr } = await client
          .from("questions")
          .update({ status: input.status })
          .eq("id", questionId);

        if (pubErr) {
          return unavailable(
            mapSupabaseError(pubErr, "Question saved as draft, but could not be published."),
          );
        }
      }

      const { data: fullRow, error: reloadErr } = await client
        .from("questions")
        .select(
          "*, question_options(*), question_answer_keys(correct_option_id, accepted_answers, rubric, explanation)",
        )
        .eq("id", questionId)
        .single();

      if (reloadErr || !fullRow) {
        return unavailable(
          mapSupabaseError(
            reloadErr ?? { message: "Reload failed" },
            "Question saved but reload failed.",
          ),
        );
      }

      return { status: "ok", data: mapQuestionRow(fullRow as RawQuestionRow) };
    },

    async deleteQuestion(questionId) {
      if (!client) return notConfigured("Question deletion");
      const { error } = await client.from("questions").delete().eq("id", questionId);
      if (error) return unavailable(mapSupabaseError(error, "Unable to delete question."));
      return { status: "ok", data: undefined };
    },

    async setQuestionStatus(questionId, status) {
      if (!client) return notConfigured("Question status");
      const { data, error } = await client
        .from("questions")
        .update({ status })
        .eq("id", questionId)
        .select(
          "*, question_options(*), question_answer_keys(correct_option_id, accepted_answers, rubric, explanation)",
        )
        .single();
      if (error || !data) {
        return unavailable(
          mapSupabaseError(
            error ?? { message: "Update failed" },
            "Unable to change question status.",
          ),
        );
      }
      return { status: "ok", data: mapQuestionRow(data as RawQuestionRow) };
    },

    async setQuestionPlatformApproval(questionId, approved) {
      if (!client) return notConfigured("Platform question approval");
      const { data, error } = await client
        .from("questions")
        .update({ is_platform_approved: approved })
        .eq("id", questionId)
        .select(
          "*, question_options(*), question_answer_keys(correct_option_id, accepted_answers, rubric, explanation)",
        )
        .single();
      if (error || !data) {
        return unavailable(
          mapSupabaseError(
            error ?? { message: "Approval failed" },
            "Only administrators may approve platform library questions.",
          ),
        );
      }
      return { status: "ok", data: mapQuestionRow(data as RawQuestionRow) };
    },

    async listAccessibleAssessments() {
      if (!client) return notConfigured("Accessible examinations");
      const { data, error } = await client
        .from("assessments")
        .select("*, classes(name), assessment_questions(id, points)")
        .eq("status", "published")
        .order("level", { ascending: true })
        .order("created_at", { ascending: false });

      if (error) return unavailable(mapSupabaseError(error, "Unable to load examinations."));
      return {
        status: "ok",
        data: (data ?? []).map((r) => mapAssessmentSummary(r as RawAssessmentRow)),
      };
    },

    async listManagedAssessments(includePlatform = true) {
      if (!client) return notConfigured("Managed examinations");
      let query = client
        .from("assessments")
        .select("*, classes(name), assessment_questions(id, points)")
        .order("updated_at", { ascending: false });

      if (!includePlatform) {
        query = query.not("class_id", "is", null);
      }

      const { data, error } = await query;

      if (error) return unavailable(mapSupabaseError(error, "Unable to load examinations."));
      return {
        status: "ok",
        data: (data ?? []).map((r) => mapAssessmentSummary(r as RawAssessmentRow)),
      };
    },

    async getAssessmentDetail(assessmentId) {
      if (!client) return notConfigured("Examination details");
      const { data: assessRow, error } = await client
        .from("assessments")
        .select("*, classes(name)")
        .eq("id", assessmentId)
        .single();

      if (error || !assessRow) {
        return unavailable(
          mapSupabaseError(error ?? { message: "Not found" }, "Examination not found."),
        );
      }

      const { data: aqRows, error: aqErr } = await client
        .from("assessment_questions")
        .select(
          "id, assessment_id, question_id, sort_order, points, questions(*, question_options(*))",
        )
        .eq("assessment_id", assessmentId)
        .order("sort_order", { ascending: true });

      if (aqErr) {
        return unavailable(mapSupabaseError(aqErr, "Unable to load examination questions."));
      }

      const items: AssessmentQuestionItem[] = (aqRows ?? []).map((raw) => {
        const row = raw as {
          id: string;
          assessment_id: string;
          question_id: string;
          sort_order: number;
          points: number;
          questions: RawQuestionRow;
        };
        return {
          id: String(row.id),
          assessmentId: String(row.assessment_id),
          questionId: String(row.question_id),
          sortOrder: Number(row.sort_order),
          points: Number(row.points),
          question: mapQuestionRow(row.questions),
        };
      });

      const summary = mapAssessmentSummary(assessRow as RawAssessmentRow);
      summary.questionCount = items.length;
      summary.totalPoints = items.reduce((s, item) => s + item.points, 0);

      return {
        status: "ok",
        data: { ...summary, questions: items },
      };
    },

    async saveAssessment(input: SaveAssessmentInput) {
      if (!client) return notConfigured("Examination authoring");
      const {
        data: { user },
      } = await client.auth.getUser();
      if (!user) {
        return unavailable("Sign in to create or update examinations.");
      }

      const payload = {
        class_id: input.classId,
        course_id: input.courseId ?? null,
        title: input.title.trim(),
        description: input.description.trim(),
        instructions: input.instructions.trim(),
        learning_objectives: input.learningObjectives.filter((o) => o.trim().length > 0),
        level: input.level,
        duration_minutes: input.durationMinutes,
        max_attempts: input.maxAttempts,
        pass_score_percent: input.passScorePercent,
        available_from: input.availableFrom,
        due_at: input.dueAt,
        randomize_questions: input.randomizeQuestions,
        shuffle_options: input.shuffleOptions,
        feedback_release_policy: input.feedbackReleasePolicy,
      };

      let assessmentId = input.id;
      if (!assessmentId) {
        const { data: created, error: createErr } = await client
          .from("assessments")
          .insert({
            ...payload,
            status: "draft",
            created_by: user.id,
          })
          .select("id")
          .single();

        if (createErr || !created) {
          return unavailable(
            mapSupabaseError(
              createErr ?? { message: "Insert failed" },
              "Unable to create examination.",
            ),
          );
        }
        assessmentId = String((created as { id: string }).id);
      } else {
        if (input.deadlineOverrideReason?.trim()) {
          const { error: deadlineErr } = await client.rpc("admin_update_assessment_deadline", {
            p_assessment_id: assessmentId,
            p_new_due_at: payload.due_at,
            p_reason: input.deadlineOverrideReason.trim(),
          });
          if (deadlineErr) {
            return unavailable(
              mapSupabaseError(deadlineErr, "Unable to override examination deadline."),
            );
          }
        }

        const { error: updErr } = await client
          .from("assessments")
          .update(payload)
          .eq("id", assessmentId);

        if (updErr) {
          return unavailable(mapSupabaseError(updErr, "Unable to update examination settings."));
        }
      }

      let shouldSyncItems = input.items.length > 0;
      if (shouldSyncItems && input.id) {
        const { data: existingItems, error: existingErr } = await client
          .from("assessment_questions")
          .select("question_id, sort_order, points")
          .eq("assessment_id", assessmentId)
          .order("sort_order", { ascending: true });

        if (!existingErr && Array.isArray(existingItems)) {
          const sameLength = existingItems.length === input.items.length;
          const allMatch =
            sameLength &&
            existingItems.every((row, idx) => {
              const r = row as { question_id?: string; sort_order?: number; points?: number };
              const next = input.items[idx];
              return (
                next &&
                String(r.question_id) === next.questionId &&
                Number(r.sort_order) === idx &&
                Number(r.points) === Math.max(1, Math.round(next.points))
              );
            });
          if (allMatch) {
            shouldSyncItems = false;
          }
        }
      }

      if (shouldSyncItems) {
        const { error: delAqErr } = await client
          .from("assessment_questions")
          .delete()
          .eq("assessment_id", assessmentId);

        if (delAqErr) {
          return unavailable(
            mapSupabaseError(
              delAqErr,
              "Examination structure cannot be modified once student attempts exist.",
            ),
          );
        }

        const aqInsertRows = input.items.map((item, idx) => ({
          assessment_id: assessmentId,
          question_id: item.questionId,
          sort_order: idx,
          points: Math.max(1, Math.round(item.points)),
        }));

        const { error: insAqErr } = await client.from("assessment_questions").insert(aqInsertRows);

        if (insAqErr) {
          return unavailable(
            mapSupabaseError(insAqErr, "Unable to attach questions to examination."),
          );
        }
      }

      return this.getAssessmentDetail(assessmentId);
    },

    async setAssessmentStatus(assessmentId, status) {
      if (!client) return notConfigured("Examination status");
      const { data, error } = await client
        .from("assessments")
        .update({ status })
        .eq("id", assessmentId)
        .select("*, classes(name), assessment_questions(id, points)")
        .single();

      if (error || !data) {
        return unavailable(
          mapSupabaseError(
            error ?? { message: "Update failed" },
            "Unable to update examination status.",
          ),
        );
      }
      return { status: "ok", data: mapAssessmentSummary(data as RawAssessmentRow) };
    },

    async toggleAssessmentExplanationRelease(assessmentId, released) {
      if (!client) return notConfigured("Explanation release control");
      const { data, error } = await client
        .from("assessments")
        .update({ admin_explanations_released: released })
        .eq("id", assessmentId)
        .select("*, classes(name), assessment_questions(id, points)")
        .single();

      if (error || !data) {
        return unavailable(
          mapSupabaseError(
            error ?? { message: "Update failed" },
            "Unable to change explanation release state.",
          ),
        );
      }
      return { status: "ok", data: mapAssessmentSummary(data as RawAssessmentRow) };
    },

    async updateAssessmentDeadline(assessmentId, newDueAt, reason) {
      if (!client) return notConfigured("Deadline override");
      const trimmedReason = reason.trim();
      if (!trimmedReason) {
        return unavailable("An audit reason is required to modify an examination deadline.");
      }
      const { data, error } = await client.rpc("admin_update_assessment_deadline", {
        p_assessment_id: assessmentId,
        p_new_due_at: newDueAt,
        p_reason: trimmedReason,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(
            error ?? { message: "Deadline update failed" },
            "Unable to override examination deadline.",
          ),
        );
      }
      return { status: "ok", data: mapAssessmentSummary(data as RawAssessmentRow) };
    },

    async listEducatorClasses(): Promise<ServiceResult<EducatorClassOption[]>> {
      if (!client) return notConfigured("Classes");
      const { data, error } = await client
        .from("classes")
        .select("id, name, code, level, status")
        .eq("status", "active")
        .order("name", { ascending: true });

      if (error) return unavailable(mapSupabaseError(error, "Unable to list educator classes."));

      return {
        status: "ok",
        data: (data ?? []).map((raw) => {
          const row = raw as { id: string; name: string; code: string; level: string };
          return {
            id: String(row.id),
            name: String(row.name),
            code: String(row.code),
            level: asLevelId(row.level),
          };
        }),
      };
    },

    async resolveListeningAudioUrl(audio) {
      if (!audio?.storageObjectPath) return { status: "ok", data: null };
      if (!client) return notConfigured("Listening audio playback");

      const bucket = audio.storageBucket || DEFAULT_AUDIO_BUCKET;
      const { data, error } = await client.storage
        .from(bucket)
        .createSignedUrl(audio.storageObjectPath, 900);

      if (!error && data?.signedUrl) {
        return { status: "ok", data: data.signedUrl };
      }

      if (!audio.storageBucket && bucket !== FALLBACK_AUDIO_BUCKET) {
        const fb = await client.storage
          .from(FALLBACK_AUDIO_BUCKET)
          .createSignedUrl(audio.storageObjectPath, 900);
        if (!fb.error && fb.data?.signedUrl) {
          return { status: "ok", data: fb.data.signedUrl };
        }
      }

      return unavailable(
        mapSupabaseError(
          error ?? { message: "Signed URL error" },
          "Unable to load listening audio.",
        ),
      );
    },

    async uploadListeningAudio(userId, file) {
      if (!client) return notConfigured("Listening audio upload");
      const {
        data: { user },
      } = await client.auth.getUser();
      if (!user) {
        return unavailable("Sign in before uploading listening prompt audio.");
      }
      if (userId && userId !== user.id) {
        return unavailable("Audio uploads must target the signed-in educator's folder.");
      }
      if (!ALLOWED_AUDIO_MIMES.has(file.type)) {
        return unavailable(
          "Unsupported audio format. Upload WAV, MP3, OGG, FLAC, AAC, M4A, or WebM audio.",
        );
      }
      if (file.size > 50 * 1024 * 1024) {
        return unavailable("Listening prompt audio exceeds 50 MB.");
      }

      const objectPath = buildListeningObjectPath(user.id, file.name, file.type);

      const { error } = await client.storage.from(DEFAULT_AUDIO_BUCKET).upload(objectPath, file, {
        contentType: file.type,
        upsert: false,
      });

      if (error) {
        return unavailable(mapSupabaseError(error, "Unable to upload audio attachment."));
      }

      return {
        status: "ok",
        data: {
          storageBucket: DEFAULT_AUDIO_BUCKET,
          storageObjectPath: objectPath,
          mimeType: file.type,
        },
      };
    },

    async startAttempt(assessmentId) {
      if (!client) return notConfigured("Starting examination attempt");
      const { data, error } = await client.rpc("start_assessment_attempt", {
        target_assessment_id: assessmentId,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(
            error ?? { message: "RPC failed" },
            "Unable to start examination attempt.",
          ),
        );
      }
      return { status: "ok", data: mapAttemptSummary(data as RawAttemptRow) };
    },

    async getActiveAttemptBundle(attemptId) {
      if (!client) return notConfigured("Examination session");
      const { data, error } = await client.rpc("get_attempt_questions", {
        target_attempt_id: attemptId,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(error ?? { message: "RPC failed" }, "Unable to load attempt session."),
        );
      }

      const raw = data as {
        attempt?: RawAttemptRow;
        assessment?: RawAssessmentRow;
        questions?: RawRpcQuestionItem[];
      };
      const att = raw.attempt ?? {};
      const assess = raw.assessment ?? {};
      const rawQuestions = Array.isArray(raw.questions) ? raw.questions : [];

      const questions: ActiveAttemptQuestionItem[] = rawQuestions.map((q) => {
        const qId = String(q.question_id ?? "");
        const rawOpts = Array.isArray(q.options) ? q.options : [];
        return {
          assessmentQuestionId: String(q.assessment_question_id ?? ""),
          questionId: qId,
          sortOrder: Number(q.sort_order ?? 0),
          points: Number(q.points ?? 1),
          prompt: String(q.prompt ?? ""),
          questionType: String(q.question_type ?? "single_choice") as StudioQuestionType,
          topic: String(q.topic ?? "general"),
          notationData: q.notation_data ?? null,
          audioData: q.audio_data ?? null,
          markingMode: asMarkingMode(q.marking_mode),
          partialCreditEnabled: Boolean(q.partial_credit_enabled),
          gradingConfig: q.grading_config ?? {},
          options: rawOpts.map((opt) => asOptionRecord(opt, qId)),
          selectedOptionId: q.selected_option_id ? String(q.selected_option_id) : null,
          responsePayload: q.response_payload ?? null,
          isFlagged: Boolean(q.is_flagged),
          answeredAt: q.answered_at ? String(q.answered_at) : null,
        };
      });

      const bundle: ActiveAttemptBundle = {
        attempt: {
          ...mapAttemptSummary(att),
          remainingSeconds: att.remaining_seconds != null ? Number(att.remaining_seconds) : null,
        },
        assessment: {
          id: String(assess.id ?? ""),
          title: String(assess.title ?? ""),
          description: String(assess.description ?? ""),
          instructions: String(assess.instructions ?? ""),
          learningObjectives: Array.isArray(assess.learning_objectives)
            ? assess.learning_objectives.map((o) => String(o))
            : [],
          level: asLevelId(assess.level),
          durationMinutes: assess.duration_minutes != null ? Number(assess.duration_minutes) : null,
          maxAttempts: assess.max_attempts != null ? Number(assess.max_attempts) : null,
          passScorePercent: Number(assess.pass_score_percent ?? 70),
          dueAt: assess.due_at ? String(assess.due_at) : null,
        },
        questions,
      };

      return { status: "ok", data: bundle };
    },

    async saveResponse(input) {
      if (!client) return notConfigured("Autosave");
      const { data, error } = await client.rpc("save_assessment_response", {
        target_attempt_id: input.attemptId,
        target_assessment_question_id: input.assessmentQuestionId,
        p_selected_option_id: input.selectedOptionId ?? null,
        p_response_payload: input.responsePayload ?? null,
        p_is_flagged: input.isFlagged ?? false,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(error ?? { message: "Autosave failed" }, "Unable to save response."),
        );
      }

      const row = data as { answered_at?: string };
      return {
        status: "ok",
        data: { answeredAt: String(row.answered_at ?? new Date().toISOString()) },
      };
    },

    async submitAttempt(attemptId) {
      if (!client) return notConfigured("Attempt submission");
      const { data, error } = await client.rpc("submit_assessment_attempt", {
        target_attempt_id: attemptId,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(error ?? { message: "Submit failed" }, "Unable to submit attempt."),
        );
      }
      return { status: "ok", data: mapAttemptSummary(data as RawAttemptRow) };
    },

    async listMyAttempts(assessmentId) {
      if (!client) return notConfigured("Attempt history");
      const {
        data: { user },
      } = await client.auth.getUser();
      if (!user) return unavailable("Sign in to inspect your examination attempts.");

      let query = client
        .from("assessment_attempts")
        .select("*, assessments(title, level)")
        .eq("user_id", user.id)
        .order("started_at", { ascending: false });

      if (assessmentId) {
        query = query.eq("assessment_id", assessmentId);
      }

      const { data, error } = await query;
      if (error) return unavailable(mapSupabaseError(error, "Unable to load attempt history."));

      return {
        status: "ok",
        data: (data ?? []).map((r) => mapAttemptSummary(r as RawAttemptRow)),
      };
    },

    async getAttemptReview(attemptId) {
      if (!client) return notConfigured("Attempt review");
      const { data, error } = await client.rpc("get_graded_attempt_review", {
        target_attempt_id: attemptId,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(error ?? { message: "Review failed" }, "Unable to load attempt review."),
        );
      }

      const raw = data as {
        attempt?: RawAttemptRow;
        assessment?: RawAssessmentRow;
        explanations_released?: boolean;
        items?: RawRpcQuestionItem[];
      };
      const att = raw.attempt ?? {};
      const assess = raw.assessment ?? {};
      const rawItems = Array.isArray(raw.items) ? raw.items : [];

      const items: AttemptReviewItem[] = rawItems.map((it) => {
        const qId = String(it.question_id ?? "");
        const rawOpts = Array.isArray(it.options) ? it.options : [];
        return {
          responseId: it.response_id ? String(it.response_id) : null,
          assessmentQuestionId: String(it.assessment_question_id ?? ""),
          questionId: qId,
          sortOrder: Number(it.sort_order ?? 0),
          points: Number(it.points ?? 1),
          prompt: String(it.prompt ?? ""),
          questionType: String(it.question_type ?? "single_choice") as StudioQuestionType,
          topic: String(it.topic ?? "general"),
          notationData: it.notation_data ?? null,
          audioData: it.audio_data ?? null,
          markingMode: asMarkingMode(it.marking_mode),
          partialCreditEnabled: Boolean(it.partial_credit_enabled),
          gradingConfig: it.grading_config ?? {},
          options: rawOpts.map((opt) => asOptionRecord(opt, qId)),
          selectedOptionId: it.selected_option_id ? String(it.selected_option_id) : null,
          responsePayload: it.response_payload ?? null,
          isFlagged: false,
          answeredAt: null,
          isCorrect: it.is_correct != null ? Boolean(it.is_correct) : null,
          pointsAwarded: it.points_awarded != null ? Number(it.points_awarded) : null,
          manualStatus: asManualStatus(it.manual_status),
          graderFeedback: it.grader_feedback ? String(it.grader_feedback) : null,
          gradingRuleVersion: it.grading_rule_version ? String(it.grading_rule_version) : null,
          rubric: it.rubric ? String(it.rubric) : null,
          explanation: it.explanation ? String(it.explanation) : null,
          correctOptionId: it.correct_option_id ? String(it.correct_option_id) : null,
          acceptedAnswers: Array.isArray(it.accepted_answers) ? it.accepted_answers : [],
        };
      });

      const bundle: AttemptReviewBundle = {
        attempt: mapAttemptSummary(att),
        assessment: {
          id: String(assess.id ?? ""),
          title: String(assess.title ?? ""),
          classId: assess.class_id ? String(assess.class_id) : null,
          dueAt: assess.due_at ? String(assess.due_at) : null,
          maxAttempts: assess.max_attempts != null ? Number(assess.max_attempts) : null,
          adminExplanationsReleased: Boolean(assess.admin_explanations_released),
        },
        explanationsReleased: Boolean(raw.explanations_released),
        items,
      };

      return { status: "ok", data: bundle };
    },

    async listAttemptsForAssessment(assessmentId) {
      if (!client) return notConfigured("Assessment attempts list");
      const { data, error } = await client
        .from("assessment_attempts")
        .select(
          "*, assessments(title, level), profiles!assessment_attempts_user_id_fkey(display_name)",
        )
        .eq("assessment_id", assessmentId)
        .order("started_at", { ascending: false });

      if (error) return unavailable(mapSupabaseError(error, "Unable to list assessment attempts."));
      return {
        status: "ok",
        data: (data ?? []).map((r) => mapAttemptSummary(r as RawAttemptRow)),
      };
    },

    async listPendingManualAttempts() {
      if (!client) return notConfigured("Manual marking queue");
      const { data, error } = await client
        .from("assessment_attempts")
        .select(
          "*, assessments(title, level), profiles!assessment_attempts_user_id_fkey(display_name)",
        )
        .eq("manual_review_required", true)
        .in("status", ["submitted", "expired"])
        .order("submitted_at", { ascending: true });

      if (error) return unavailable(mapSupabaseError(error, "Unable to load marking queue."));
      return {
        status: "ok",
        data: (data ?? []).map((r) => mapAttemptSummary(r as RawAttemptRow)),
      };
    },

    async manualGradeResponse(input) {
      if (!client) return notConfigured("Manual grading");
      const { data, error } = await client.rpc("manual_grade_assessment_response", {
        target_response_id: input.responseId,
        p_points_awarded: input.pointsAwarded,
        p_is_correct: input.isCorrect ?? null,
        p_grader_feedback: input.graderFeedback ?? null,
        p_finalize: input.finalize,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(error ?? { message: "Grading failed" }, "Unable to save manual grade."),
        );
      }
      const row = data as { manual_status?: string; points_awarded?: number };
      return {
        status: "ok",
        data: {
          manualStatus: asManualStatus(row.manual_status),
          pointsAwarded: Number(row.points_awarded ?? 0),
        },
      };
    },

    async regradeAttempt(attemptId, reason) {
      if (!client) return notConfigured("Administrative regrading");
      const { data, error } = await client.rpc("admin_regrade_assessment_attempt", {
        target_attempt_id: attemptId,
        reason: reason ?? null,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(error ?? { message: "Regrade failed" }, "Unable to regrade attempt."),
        );
      }
      return { status: "ok", data: mapAttemptSummary(data as RawAttemptRow) };
    },

    async getAssessmentAnalytics(assessmentId) {
      if (!client) return notConfigured("Assessment analytics");
      const { data, error } = await client.rpc("get_assessment_analytics", {
        target_assessment_id: assessmentId,
      });

      if (error || !data) {
        return unavailable(
          mapSupabaseError(error ?? { message: "Analytics failed" }, "Unable to load analytics."),
        );
      }

      const raw = data as {
        summary?: {
          assessment_id?: string;
          title?: string;
          total_attempts?: number;
          unique_participants?: number;
          completed_attempts?: number;
          graded_attempts?: number;
          pending_manual_attempts?: number;
          average_score_percent?: number | null;
          min_score_percent?: number | null;
          max_score_percent?: number | null;
          pass_rate_percent?: number | null;
        };
        question_breakdown?: Array<{
          question_id?: string;
          prompt?: string;
          topic?: string;
          question_type?: string;
          total_seen?: number;
          unanswered_count?: number;
          correct_count?: number;
          average_awarded_percent?: number | null;
        }>;
        topic_breakdown?: Array<{
          topic?: string;
          responses?: number;
          average_awarded_percent?: number | null;
        }>;
      };
      const s = raw.summary ?? {};
      const qRows = Array.isArray(raw.question_breakdown) ? raw.question_breakdown : [];
      const tRows = Array.isArray(raw.topic_breakdown) ? raw.topic_breakdown : [];

      const bundle: AssessmentAnalyticsBundle = {
        summary: {
          assessmentId: String(s.assessment_id ?? assessmentId),
          title: String(s.title ?? ""),
          totalAttempts: Number(s.total_attempts ?? 0),
          uniqueParticipants: Number(s.unique_participants ?? 0),
          completedAttempts: Number(s.completed_attempts ?? 0),
          gradedAttempts: Number(s.graded_attempts ?? 0),
          pendingManualAttempts: Number(s.pending_manual_attempts ?? 0),
          averageScorePercent:
            s.average_score_percent != null ? Number(s.average_score_percent) : null,
          minScorePercent: s.min_score_percent != null ? Number(s.min_score_percent) : null,
          maxScorePercent: s.max_score_percent != null ? Number(s.max_score_percent) : null,
          passRatePercent: s.pass_rate_percent != null ? Number(s.pass_rate_percent) : null,
        },
        questionBreakdown: qRows.map((q) => ({
          questionId: String(q.question_id ?? ""),
          prompt: String(q.prompt ?? ""),
          topic: String(q.topic ?? "general"),
          questionType: String(q.question_type ?? "single_choice") as StudioQuestionType,
          totalSeen: Number(q.total_seen ?? 0),
          unansweredCount: Number(q.unanswered_count ?? 0),
          correctCount: Number(q.correct_count ?? 0),
          averageAwardedPercent:
            q.average_awarded_percent != null ? Number(q.average_awarded_percent) : null,
        })),
        topicBreakdown: tRows.map((t) => ({
          topic: String(t.topic ?? "general"),
          responses: Number(t.responses ?? 0),
          averageAwardedPercent:
            t.average_awarded_percent != null ? Number(t.average_awarded_percent) : null,
        })),
      };

      return { status: "ok", data: bundle };
    },

    async listAttemptAuditLog(attemptId) {
      if (!client) return notConfigured("Grading audit log");
      const { data, error } = await client
        .from("assessment_grading_audit_log")
        .select("*")
        .eq("attempt_id", attemptId)
        .order("created_at", { ascending: false });

      if (error) return unavailable(mapSupabaseError(error, "Unable to load grading audit log."));

      return {
        status: "ok",
        data: (data ?? []).map((raw) => {
          const row = raw as {
            id: string;
            attempt_id: string;
            response_id?: string | null;
            event_type: GradingAuditEntry["eventType"];
            actor_id?: string | null;
            actor_role?: string;
            previous_points?: number | null;
            new_points?: number | null;
            previous_status?: string | null;
            new_status?: string | null;
            grading_rule_version?: string | null;
            reason?: string | null;
            created_at?: string;
          };
          return {
            id: String(row.id),
            attemptId: String(row.attempt_id),
            responseId: row.response_id ? String(row.response_id) : null,
            eventType: row.event_type,
            actorId: row.actor_id ? String(row.actor_id) : null,
            actorRole: String(row.actor_role ?? ""),
            previousPoints: row.previous_points != null ? Number(row.previous_points) : null,
            newPoints: row.new_points != null ? Number(row.new_points) : null,
            previousStatus: row.previous_status ? String(row.previous_status) : null,
            newStatus: row.new_status ? String(row.new_status) : null,
            gradingRuleVersion: row.grading_rule_version ? String(row.grading_rule_version) : null,
            reason: row.reason ? String(row.reason) : null,
            createdAt: String(row.created_at ?? ""),
          };
        }),
      };
    },
  };
}

export const supabaseAssessmentService = createSupabaseAssessmentService();
