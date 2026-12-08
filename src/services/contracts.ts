/**
 * Service contracts — the integration boundary for the future Supabase backend.
 *
 * The UI depends only on these interfaces. Today every implementation lives in
 * ./preview.ts and performs no network or database calls. When Supabase is
 * connected, add real implementations (e.g. ./supabase/*.ts) and swap them in
 * ./index.ts; no UI component should need to change.
 */
import type { AcademyLessonContent, AcademyLevel } from "@/content/academy/types";
import type { LearningLevel, LevelId } from "@/content/learning-paths";
import type {
  AssessmentResponsePayload,
  MarkingMode,
  QuestionGradingConfig,
  StudioQuestionType,
} from "@/lib/music/assessment-grading";

/** Returned by every preview implementation when live persistence/auth is not yet active. */
export interface Unavailable {
  status: "unavailable";
  message: string;
}

export type ServiceResult<T> = { status: "ok"; data: T } | Unavailable;

export type UserRole = "independent_learner" | "student" | "lecturer" | "administrator";

/** Account intent chosen on the sign-up screen; privileged lecturer access still requires DB/admin approval. */
export type RegistrationAccountType = "student" | "lecturer";

export type AccountStatus = "active" | "suspended" | "archived";

export type AuthErrorCode =
  | "invalid_credentials"
  | "email_not_confirmed"
  | "email_already_registered"
  | "weak_password"
  | "validation_error"
  | "account_inactive"
  | "rate_limited"
  | "session_missing"
  | "auth_error";

export type AuthServiceResult<T> =
  | { status: "ok"; data: T }
  | { status: "error"; code: AuthErrorCode; message: string }
  | Unavailable;

export interface AuthSession {
  userId: string;
  email: string;
  role: UserRole;
  roles: UserRole[];
  displayName: string;
  preferredLevel: LevelId;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  profileComplete: boolean;
}

export interface SignUpOutcome {
  session: AuthSession | null;
  requiresEmailConfirmation: boolean;
  email: string;
  requestedAccountType: RegistrationAccountType;
}

export type AuthStateChangeEvent =
  | "INITIAL_SESSION"
  | "SIGNED_IN"
  | "SIGNED_OUT"
  | "TOKEN_REFRESHED"
  | "USER_UPDATED"
  | "PASSWORD_RECOVERY";

export interface AuthService {
  signIn(credentials: { email: string; password: string }): Promise<AuthServiceResult<AuthSession>>;
  signUp(details: {
    email: string;
    password: string;
    name: string;
    accountType?: RegistrationAccountType;
  }): Promise<AuthServiceResult<SignUpOutcome>>;
  signOut(): Promise<AuthServiceResult<null>>;
  getSession(): Promise<AuthServiceResult<AuthSession | null>>;
  requestPasswordReset(email: string): Promise<AuthServiceResult<{ sent: true }>>;
  updatePassword(newPassword: string): Promise<AuthServiceResult<{ updated: true }>>;
  verifyEmail(tokenHash: string): Promise<AuthServiceResult<{ verified: true }>>;
  resendVerification(email: string): Promise<AuthServiceResult<{ sent: true }>>;
  onAuthStateChange(
    callback: (event: AuthStateChangeEvent, session: AuthSession | null) => void,
  ): () => void;
}

export interface UserProfile {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  roles: UserRole[];
  level: LevelId;
  accountStatus: AccountStatus;
}

export interface UserProfileService {
  getProfile(userId: string): Promise<AuthServiceResult<UserProfile>>;
  updateProfile(
    userId: string,
    changes: Partial<Pick<UserProfile, "displayName" | "level">>,
  ): Promise<AuthServiceResult<UserProfile>>;
}

export interface TopicProgress {
  levelId: LevelId;
  topicTitle: string;
  completedAt: string | null;
  score: number | null;
}

export interface LearningProgressService {
  getProgress(userId: string): Promise<ServiceResult<TopicProgress[]>>;
  recordProgress(userId: string, progress: TopicProgress): Promise<ServiceResult<TopicProgress>>;
}

export interface CourseContentService {
  listLevels(): Promise<ServiceResult<LearningLevel[]>>;
  getLevel(id: LevelId): Promise<ServiceResult<LearningLevel>>;
}

export interface AssessmentQuestion {
  id: string;
  prompt: string;
  options: string[];
}

export interface AssessmentService {
  getAssessment(levelId: LevelId): Promise<ServiceResult<AssessmentQuestion[]>>;
  submitAnswers(
    userId: string,
    levelId: LevelId,
    answers: Record<string, string>,
  ): Promise<ServiceResult<{ score: number }>>;
}

export type FeedbackReleasePolicy =
  "strict_after_close_and_attempts" | "immediate_scores_only" | "manual_release";

export type StudioContentStatus = "draft" | "published" | "archived";

export type StudioAttemptStatus = "in_progress" | "submitted" | "graded" | "expired";

export type ManualMarkingStatus = "not_applicable" | "pending" | "draft" | "finalized";

export interface QuestionNotationSpec {
  clef?: "treble" | "bass" | "alto" | "tenor" | undefined;
  keySignature?: string | undefined;
  timeSignature?: string | undefined;
  chords?: string[][] | undefined;
  label?: string | undefined;
}

export interface QuestionAudioStepSpec {
  notes: string[];
  durationSeconds?: number | undefined;
  label?: string | undefined;
}

export interface QuestionAudioSpec {
  steps?: QuestionAudioStepSpec[] | undefined;
  tempoBpm?: number | undefined;
  storageBucket?: string | undefined;
  storageObjectPath?: string | undefined;
  mimeType?: string | undefined;
}

export interface QuestionOptionRecord {
  id: string;
  questionId: string;
  optionLabel: string;
  optionValue: string;
  notationData: QuestionNotationSpec | null;
  sortOrder: number;
}

export interface QuestionAnswerKeyRecord {
  correctOptionId: string | null;
  acceptedAnswers: unknown[];
  rubric: string | null;
  explanation: string | null;
}

export interface QuestionRecord {
  id: string;
  prompt: string;
  questionType: StudioQuestionType;
  level: LevelId;
  topic: string;
  notationData: QuestionNotationSpec | null;
  audioData: QuestionAudioSpec | null;
  points: number;
  sortOrder: number;
  status: StudioContentStatus;
  markingMode: MarkingMode;
  partialCreditEnabled: boolean;
  gradingConfig: QuestionGradingConfig;
  gradingInstructions: string | null;
  isPlatformApproved: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  options: QuestionOptionRecord[];
  answerKey?: QuestionAnswerKeyRecord | undefined;
}

export interface SaveQuestionOptionInput {
  id?: string | undefined;
  optionLabel: string;
  optionValue: string;
  notationData?: QuestionNotationSpec | null | undefined;
  sortOrder: number;
}

export interface SaveQuestionInput {
  id?: string | undefined;
  prompt: string;
  questionType: StudioQuestionType;
  level: LevelId;
  topic: string;
  notationData?: QuestionNotationSpec | null | undefined;
  audioData?: QuestionAudioSpec | null | undefined;
  points: number;
  status?: StudioContentStatus | undefined;
  markingMode: MarkingMode;
  partialCreditEnabled: boolean;
  gradingConfig: QuestionGradingConfig;
  gradingInstructions?: string | null | undefined;
  options: SaveQuestionOptionInput[];
  correctOptionIndex?: number | null | undefined;
  correctOptionIndexes?: number[] | undefined;
  acceptedAnswers: unknown[];
  rubric?: string | null | undefined;
  explanation?: string | null | undefined;
}

export interface EducatorClassOption {
  id: string;
  name: string;
  code: string;
  level: LevelId;
}

export interface AssessmentSummaryRecord {
  id: string;
  courseId: string | null;
  classId: string | null;
  className?: string | null | undefined;
  createdBy: string | null;
  title: string;
  description: string;
  instructions: string;
  learningObjectives: string[];
  level: LevelId;
  durationMinutes: number | null;
  maxAttempts: number | null;
  passScorePercent: number;
  availableFrom: string | null;
  dueAt: string | null;
  deadlineOverrideReason?: string | null | undefined;
  randomizeQuestions: boolean;
  shuffleOptions: boolean;
  feedbackReleasePolicy: FeedbackReleasePolicy;
  adminExplanationsReleased: boolean;
  status: StudioContentStatus;
  questionCount?: number | undefined;
  totalPoints?: number | undefined;
  createdAt: string;
  updatedAt: string;
}

export interface AssessmentQuestionItem {
  id: string;
  assessmentId: string;
  questionId: string;
  sortOrder: number;
  points: number;
  question: QuestionRecord;
}

export interface AssessmentDetailRecord extends AssessmentSummaryRecord {
  questions: AssessmentQuestionItem[];
}

export interface SaveAssessmentInput {
  id?: string | undefined;
  classId: string | null;
  courseId?: string | null | undefined;
  title: string;
  description: string;
  instructions: string;
  learningObjectives: string[];
  level: LevelId;
  durationMinutes: number | null;
  maxAttempts: number | null;
  passScorePercent: number;
  availableFrom: string | null;
  dueAt: string | null;
  deadlineOverrideReason?: string | null | undefined;
  randomizeQuestions: boolean;
  shuffleOptions: boolean;
  feedbackReleasePolicy: FeedbackReleasePolicy;
  items: Array<{
    questionId: string;
    points: number;
    sortOrder: number;
  }>;
}

export interface AssessmentAttemptSummary {
  id: string;
  assessmentId: string;
  assessmentTitle?: string | undefined;
  assessmentLevel?: LevelId | undefined;
  userId: string;
  studentName?: string | null | undefined;
  attemptNumber: number;
  status: StudioAttemptStatus;
  startedAt: string;
  submittedAt: string | null;
  gradedAt: string | null;
  expiresAt: string | null;
  lastSavedAt: string | null;
  manualReviewRequired: boolean;
  scorePoints: number | null;
  maxPoints: number | null;
  scorePercent: number | null;
  passScorePercentSnapshot: number | null;
  passed: boolean | null;
  regradedAt: string | null;
  regradeReason: string | null;
}

export interface ActiveAttemptQuestionItem {
  assessmentQuestionId: string;
  questionId: string;
  sortOrder: number;
  points: number;
  prompt: string;
  questionType: StudioQuestionType;
  topic: string;
  notationData: QuestionNotationSpec | null;
  audioData: QuestionAudioSpec | null;
  markingMode: MarkingMode;
  partialCreditEnabled: boolean;
  gradingConfig: QuestionGradingConfig;
  options: QuestionOptionRecord[];
  selectedOptionId: string | null;
  responsePayload: AssessmentResponsePayload | null;
  isFlagged: boolean;
  answeredAt: string | null;
}

export interface ActiveAttemptBundle {
  attempt: AssessmentAttemptSummary & { remainingSeconds: number | null };
  assessment: {
    id: string;
    title: string;
    description: string;
    instructions: string;
    learningObjectives: string[];
    level: LevelId;
    durationMinutes: number | null;
    maxAttempts: number | null;
    passScorePercent: number;
    dueAt: string | null;
  };
  questions: ActiveAttemptQuestionItem[];
}

export interface AttemptReviewItem extends ActiveAttemptQuestionItem {
  responseId: string | null;
  isCorrect: boolean | null;
  pointsAwarded: number | null;
  manualStatus: ManualMarkingStatus;
  graderFeedback: string | null;
  gradingRuleVersion: string | null;
  rubric: string | null;
  explanation: string | null;
  correctOptionId: string | null;
  acceptedAnswers: unknown[];
}

export interface AttemptReviewBundle {
  attempt: AssessmentAttemptSummary;
  assessment: {
    id: string;
    title: string;
    classId: string | null;
    dueAt: string | null;
    maxAttempts: number | null;
    adminExplanationsReleased: boolean;
  };
  explanationsReleased: boolean;
  items: AttemptReviewItem[];
}

export interface AssessmentAnalyticsBundle {
  summary: {
    assessmentId: string;
    title: string;
    totalAttempts: number;
    uniqueParticipants: number;
    completedAttempts: number;
    gradedAttempts: number;
    pendingManualAttempts: number;
    averageScorePercent: number | null;
    minScorePercent: number | null;
    maxScorePercent: number | null;
    passRatePercent: number | null;
  };
  questionBreakdown: Array<{
    questionId: string;
    prompt: string;
    topic: string;
    questionType: StudioQuestionType;
    totalSeen: number;
    unansweredCount: number;
    correctCount: number;
    averageAwardedPercent: number | null;
  }>;
  topicBreakdown: Array<{
    topic: string;
    responses: number;
    averageAwardedPercent: number | null;
  }>;
}

export interface GradingAuditEntry {
  id: string;
  attemptId: string;
  responseId: string | null;
  eventType: "auto_grade" | "manual_draft" | "manual_finalize" | "regrade" | "explanation_release";
  actorId: string | null;
  actorRole: string;
  previousPoints: number | null;
  newPoints: number | null;
  previousStatus: string | null;
  newStatus: string | null;
  gradingRuleVersion: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AssessmentStudioService extends AssessmentService {
  // Question Bank & Authoring
  listQuestions(filters?: {
    level?: LevelId | undefined;
    topic?: string | undefined;
    questionType?: StudioQuestionType | undefined;
    status?: StudioContentStatus | undefined;
  }): Promise<ServiceResult<QuestionRecord[]>>;
  saveQuestion(input: SaveQuestionInput): Promise<ServiceResult<QuestionRecord>>;
  deleteQuestion(questionId: string): Promise<ServiceResult<void>>;
  setQuestionStatus(
    questionId: string,
    status: StudioContentStatus,
  ): Promise<ServiceResult<QuestionRecord>>;
  setQuestionPlatformApproval(
    questionId: string,
    approved: boolean,
  ): Promise<ServiceResult<QuestionRecord>>;

  // Assessments Management & Discovery
  listAccessibleAssessments(): Promise<ServiceResult<AssessmentSummaryRecord[]>>;
  listManagedAssessments(
    includePlatform?: boolean,
  ): Promise<ServiceResult<AssessmentSummaryRecord[]>>;
  getAssessmentDetail(assessmentId: string): Promise<ServiceResult<AssessmentDetailRecord>>;
  saveAssessment(input: SaveAssessmentInput): Promise<ServiceResult<AssessmentDetailRecord>>;
  setAssessmentStatus(
    assessmentId: string,
    status: StudioContentStatus,
  ): Promise<ServiceResult<AssessmentSummaryRecord>>;
  toggleAssessmentExplanationRelease(
    assessmentId: string,
    released: boolean,
  ): Promise<ServiceResult<AssessmentSummaryRecord>>;
  updateAssessmentDeadline(
    assessmentId: string,
    newDueAt: string | null,
    reason: string,
  ): Promise<ServiceResult<AssessmentSummaryRecord>>;
  listEducatorClasses(): Promise<ServiceResult<EducatorClassOption[]>>;

  // Audio Attachment Storage Helper
  resolveListeningAudioUrl(audio: QuestionAudioSpec | null): Promise<ServiceResult<string | null>>;
  uploadListeningAudio(
    userId: string,
    file: File,
  ): Promise<ServiceResult<{ storageBucket: string; storageObjectPath: string; mimeType: string }>>;

  // Learner Examination Lifecycle
  startAttempt(assessmentId: string): Promise<ServiceResult<AssessmentAttemptSummary>>;
  getActiveAttemptBundle(attemptId: string): Promise<ServiceResult<ActiveAttemptBundle>>;
  saveResponse(input: {
    attemptId: string;
    assessmentQuestionId: string;
    selectedOptionId?: string | null | undefined;
    responsePayload?: AssessmentResponsePayload | null | undefined;
    isFlagged?: boolean | undefined;
  }): Promise<ServiceResult<{ answeredAt: string }>>;
  submitAttempt(attemptId: string): Promise<ServiceResult<AssessmentAttemptSummary>>;
  listMyAttempts(
    assessmentId?: string | undefined,
  ): Promise<ServiceResult<AssessmentAttemptSummary[]>>;
  getAttemptReview(attemptId: string): Promise<ServiceResult<AttemptReviewBundle>>;

  // Educator Manual Marking, Regrading & Analytics
  listAttemptsForAssessment(
    assessmentId: string,
  ): Promise<ServiceResult<AssessmentAttemptSummary[]>>;
  listPendingManualAttempts(): Promise<ServiceResult<AssessmentAttemptSummary[]>>;
  manualGradeResponse(input: {
    responseId: string;
    pointsAwarded: number;
    isCorrect?: boolean | null | undefined;
    graderFeedback?: string | null | undefined;
    finalize: boolean;
  }): Promise<ServiceResult<{ manualStatus: ManualMarkingStatus; pointsAwarded: number }>>;
  regradeAttempt(
    attemptId: string,
    reason?: string | undefined,
  ): Promise<ServiceResult<AssessmentAttemptSummary>>;
  getAssessmentAnalytics(assessmentId: string): Promise<ServiceResult<AssessmentAnalyticsBundle>>;
  listAttemptAuditLog(attemptId: string): Promise<ServiceResult<GradingAuditEntry[]>>;
}

export interface LearnerCourseSummary {
  id: string;
  levelId: LevelId;
  title: string;
  moduleCount: number;
  completedModules: number;
  nextLesson: string;
  estimatedMinutes: number;
}

export interface ActivityEntry {
  id: string;
  title: string;
  category: "Lesson" | "Practice" | "Ear Training" | "Assessment";
  detail: string;
  dateLabel: string;
}

export interface LearnerDashboardSnapshot {
  isDemonstration: true;
  learnerName: string;
  currentLevel: LevelId;
  lessonsCompleted: number;
  totalLessons: number;
  practiceMinutesWeek: number;
  earAccuracyPercent: number;
  continueLearning: {
    courseTitle: string;
    lessonTitle: string;
    levelName: string;
    progressPercent: number;
    summary: string;
  };
  courses: LearnerCourseSummary[];
  recentActivity: ActivityEntry[];
}

export interface LecturerClassSummary {
  id: string;
  code: string;
  title: string;
  level: string;
  studentCount: number;
  schedule: string;
  completionPercent: number;
}

export interface LecturerWorkspaceSnapshot {
  isDemonstration: true;
  lecturerName: string;
  institutionLabel: string;
  classes: LecturerClassSummary[];
  activeAssignmentsCount: number;
  pendingReviewsCount: number;
}

export interface AdminWorkspaceSnapshot {
  isDemonstration: true;
  totalUsersLabel: string;
  activeLecturersLabel: string;
  curriculumStages: number;
  publishedLessons: number;
}

export interface WorkspacePreviewService {
  getLearnerSnapshot(): Promise<ServiceResult<LearnerDashboardSnapshot>>;
  getLecturerSnapshot(): Promise<ServiceResult<LecturerWorkspaceSnapshot>>;
  getAdminSnapshot(): Promise<ServiceResult<AdminWorkspaceSnapshot>>;
}

export type AcademyProgressStatus = "not_started" | "in_progress" | "completed";

export interface AcademyLessonProgress {
  id: string;
  lessonId: string;
  status: AcademyProgressStatus;
  progressPercent: number;
  practiceSeconds: number;
  lastScore: number | null;
  startedAt: string | null;
  completedAt: string | null;
  lastAccessedAt: string;
}

export interface AcademyLesson extends AcademyLessonContent {
  /** Database UUID when backed by Supabase `public.lessons`; null in unseeded syllabus mode. */
  dbId: string | null;
  pathTitle: string;
  pathNumeral: string;
  courseTitle: string;
  moduleTitle: string;
  previousLessonSlug: string | null;
  previousLessonTitle: string | null;
  nextLessonSlug: string | null;
  nextLessonTitle: string | null;
}

export interface AcademyModule {
  id: string;
  dbId: string | null;
  slug: string;
  courseSlug: string;
  learningPathSlug: string;
  title: string;
  summary: string;
  sortOrder: number;
  lessons: AcademyLesson[];
}

export interface AcademyCourse {
  id: string;
  dbId: string | null;
  slug: string;
  learningPathSlug: string;
  learningPathTitle: string;
  learningPathNumeral: string;
  title: string;
  description: string;
  level: AcademyLevel;
  sortOrder: number;
  estimatedMinutes: number;
  modules: AcademyModule[];
  lessonCount: number;
}

export interface AcademyLearningPath {
  id: string;
  dbId: string | null;
  slug: string;
  numeral: string;
  title: string;
  summary: string;
  level: AcademyLevel;
  sortOrder: number;
  courses: AcademyCourse[];
  lessonCount: number;
  totalEstimatedMinutes: number;
}

export type AcademyCatalogSource = "supabase" | "fallback_empty_db" | "fallback_unconfigured";

export interface AcademyCatalog {
  source: AcademyCatalogSource;
  persistenceAvailable: boolean;
  statusNotice: string | null;
  paths: AcademyLearningPath[];
  courses: AcademyCourse[];
  lessons: AcademyLesson[];
  progressByLessonKey: Record<string, AcademyLessonProgress>;
  resumeLesson: AcademyLesson | null;
}

export type AcademyQueryResult<T> =
  { status: "ok"; data: T } | { status: "error"; message: string };

export interface AcademyService {
  getCatalog(userId?: string | null): Promise<AcademyQueryResult<AcademyCatalog>>;
  recordLessonVisit(input: {
    userId: string | null | undefined;
    lesson: Pick<AcademyLesson, "dbId" | "slug">;
    existingProgress?: AcademyLessonProgress | null | undefined;
  }): Promise<ServiceResult<AcademyLessonProgress>>;
  markLessonCompleted(input: {
    userId: string | null | undefined;
    lesson: Pick<AcademyLesson, "dbId" | "slug">;
    completed: boolean;
    score?: number | null | undefined;
    existingProgress?: AcademyLessonProgress | null | undefined;
  }): Promise<ServiceResult<AcademyLessonProgress>>;
}

export type MusicJobType =
  | "audio_analysis"
  | "instrument_detection"
  | "source_separation"
  | "pitch_extraction"
  | "music_transcription"
  | "audio_rendering";

export type MusicJobStatus = "queued" | "processing" | "completed" | "failed" | "cancelled";

export type SupportedAudioFormat =
  | "wav"
  | "mp3"
  | "flac"
  | "m4a"
  | "aac"
  | "ogg"
  | "opus"
  | "webm"
  | "mp4"
  | "mov"
  | "mkv"
  | "avi"
  | "mid"
  | "midi";

export type SupportedMediaCategory = "audio" | "video" | "midi";

export interface AudioSourceRef {
  storage_backend: "supabase" | "local";
  bucket: string;
  object_path: string;
  asset_id?: string | null;
  original_filename?: string | null;
  declared_mime_type?: string | null;
  declared_size_bytes?: number | null;
}

export interface TrimWindow {
  start_ms: number;
  end_ms?: number | null;
}

export interface VerifiedAudioMetadata {
  detected_format: SupportedAudioFormat;
  mime_type: string;
  media_category?: SupportedMediaCategory;
  size_bytes: number;
  sha256_checksum: string;
  duration_ms: number;
  sample_rate_hz: number;
  channels: number;
  codec_name: string;
  bit_rate_bps: number | null;
  bit_depth: number | null;
  original_preserved: boolean;
  video_extracted?: boolean;
  midi_track_count?: number | null;
  midi_note_count?: number | null;
}

export interface MusicEngineErrorDetail {
  code: string;
  message: string;
  retryable: boolean;
  details: Record<string, unknown>;
}

export interface MusicEngineHealth {
  status: "ok" | "degraded";
  service: string;
  version: string;
  environment: string;
  uptime_seconds: number;
  timestamp: string;
  storage_backend: string;
  job_repository_backend: string;
  active_jobs: number;
  dependencies: {
    ffmpeg_available: boolean;
    ffprobe_available: boolean;
    supabase_auth_configured: boolean;
    supabase_storage_configured: boolean;
    supabase_db_configured: boolean;
  };
}

export interface MusicEngineCapabilities {
  service: string;
  version: string;
  phase: string;
  supported_formats: Array<{
    format: SupportedAudioFormat;
    mime_types: string[];
    decode_supported: boolean;
    export_supported: boolean;
  }>;
  limits: {
    max_file_size_bytes: number;
    max_duration_seconds: number;
    max_audio_file_size_bytes?: number;
    max_video_file_size_bytes?: number;
    max_midi_file_size_bytes?: number;
    max_audio_duration_seconds?: number;
    max_video_duration_seconds?: number;
    max_midi_duration_seconds?: number;
    max_concurrent_jobs_per_user: number;
    target_internal_sample_rate_hz: number;
    realistic_sample_playback_required: boolean;
  };
  job_types: Array<{
    job_type: MusicJobType;
    studio_consumers: string[];
    status: "ready" | "awaiting_model_integration";
    model_integrated: boolean;
    required_interfaces: string[];
    active_provider: string | null;
    description: string;
  }>;
  processing_interfaces: Array<{
    interface_name: string;
    stage: string;
    readiness: "implemented" | "interface_only";
    description: string;
    model_integrated: boolean;
    notes: string | null;
  }>;
}

export interface JobArtifactRef {
  artifact_type: string;
  storage_backend: string;
  bucket: string | null;
  object_path: string;
  mime_type: string;
  size_bytes: number | null;
}

export interface CreateMusicJobRequest {
  job_type: MusicJobType;
  source_audio: AudioSourceRef;
  trim_window?: TrimWindow | null;
  parameters?: Record<string, unknown>;
  studio_context?: string | null;
  idempotency_key?: string | null;
}

export interface MusicProcessingJob {
  job_id: string;
  user_id: string;
  job_type: MusicJobType;
  status: MusicJobStatus;
  progress_percent: number;
  stage: string;
  source_audio: AudioSourceRef;
  trim_window: TrimWindow | null;
  parameters: Record<string, unknown>;
  studio_context: string | null;
  audio_metadata: VerifiedAudioMetadata | null;
  artifacts: JobArtifactRef[];
  result: Record<string, unknown> | null;
  error: MusicEngineErrorDetail | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface CancelMusicJobResponse {
  job_id: string;
  status: MusicJobStatus;
  cancelled: boolean;
  message: string;
  job: MusicProcessingJob;
}

export type InstrumentFamily = "piano" | "strings" | "bass" | "brass" | "woodwinds" | "drums";

export type ExportFormat = "wav" | "flac" | "mp3";

export interface InstrumentSpec {
  instrument_id: string;
  family: InstrumentFamily;
  display_name: string;
  gm_program: number;
  default_channel: number;
  is_percussion: boolean;
  min_midi: number;
  max_midi: number;
  default_volume: number;
  default_pan: number;
}

export interface SoundLibraryStatus {
  available: boolean;
  soundfont_path: string | null;
  soundfont_name: string | null;
  format: "sf2" | "sf3" | "unknown";
  size_bytes: number | null;
  license_name: string | null;
  missing_reason: string | null;
  install_instructions: string | null;
}

export interface InstrumentDiagnostics {
  fluidsynth_available: boolean;
  fluidsynth_executable: string | null;
  sound_library: SoundLibraryStatus;
  supported_families: InstrumentFamily[];
  instruments: InstrumentSpec[];
}

export interface AudioUploadResponse {
  valid: boolean;
  asset_reference: AudioSourceRef | null;
  metadata: VerifiedAudioMetadata;
  warnings: string[];
}

export interface ArtifactSignedUrlResponse {
  job_id: string;
  object_path: string;
  mime_type: string;
  filename: string;
  storage_backend: string;
  access_mode: "signed_url" | "authenticated_stream" | string;
  signed_url: string | null;
  download_path: string;
  expires_in_seconds: number;
}

export interface DownloadedArtifactPayload {
  blob: Blob;
  filename: string;
  mimeType: string;
  objectPath: string;
}

export interface BeatMarker {
  time_ms: number;
  beat_number: number;
  bar_number: number;
  is_downbeat: boolean;
}

export interface ChordEvent {
  start_ms: number;
  end_ms: number;
  symbol: string;
  root: string;
  quality: string;
  confidence: number;
}

export interface ChromaSummary {
  pitch_classes: Record<string, number>;
  hop_ms: number;
  frame_count: number;
  mean_energy: number;
}

export interface PitchPoint {
  time_ms: number;
  frequency_hz: number | null;
  midi_note: number | null;
  confidence: number;
  voiced: boolean;
}

export interface TimeRegion {
  start_ms: number;
  end_ms: number;
  mean_confidence: number;
}

export interface NoteEvent {
  start_ms: number;
  end_ms: number;
  midi_pitch: number;
  velocity: number;
  voice: string;
  clef_hint: "treble" | "bass" | "alto" | "tenor";
  confidence: number;
}

export interface PitchExtractionResult {
  mode: "monophonic" | "polyphonic";
  hop_ms: number;
  contours: PitchPoint[];
  voiced_regions: TimeRegion[];
  unvoiced_regions: TimeRegion[];
  note_events: NoteEvent[];
  note_event_count?: number;
  voiced_frame_count: number;
  total_frame_count: number;
  voiced_ratio: number;
  mean_confidence: number;
  pitch_range_midi: [number, number] | null;
  audio_duration_ms: number;
  sample_rate_hz: number;
  extractor_method: string;
  monophonic_only_notice: string;
  warnings: string[];
}

export interface AudioAnalysisResult {
  tempo_bpm: number | null;
  tempo_confidence: number;
  tempo_stability: "steady" | "moderate_variation" | "rubato_or_uncertain" | "unavailable";
  time_signature: string | null;
  estimated_key: string | null;
  key_root: string | null;
  scale: string | null;
  key_confidence: number;
  tuning_offset_cents: number | null;
  beats: BeatMarker[];
  chords: ChordEvent[];
  chroma_summary: ChromaSummary | null;
  audio_duration_ms: number;
  sample_rate_hz: number;
  reliability: "high" | "medium" | "low" | "unreliable";
  reliability_score: number;
  analysis_method: string;
  is_heuristic: boolean;
  instrument_tags: string[];
  warnings: string[];
  vocal_pitch?: PitchExtractionResult | null;
}

export interface LoudnessMeasurement {
  integrated_lufs: number | null;
  sample_peak_linear: number;
  sample_peak_dbfs: number | null;
  true_peak_linear: number;
  true_peak_dbtp: number | null;
  rms_dbfs: number | null;
  crest_factor_db: number | null;
  is_silent: boolean;
  true_peak_method: string;
}

export interface MasteringReport {
  target_lufs: number;
  true_peak_ceiling_dbtp: number;
  max_limiting_db: number;
  true_peak_method: string;
  loudness_method: string;
  input_metrics: LoudnessMeasurement;
  output_metrics: LoudnessMeasurement;
  applied_gain_db: number;
  limiting_applied: boolean;
  limiting_gain_reduction_db: number;
  clipping_detected: boolean;
  target_lufs_achieved: boolean;
  true_peak_compliant: boolean;
  dynamic_range_preserved: boolean;
  warnings: string[];
  notes: string[];
}

export interface ExportArtifactSummary {
  format: ExportFormat;
  filename: string;
  object_path: string;
  mime_type: string;
  size_bytes: number;
  sample_rate_hz: number;
  channels: number;
  duration_ms: number;
  bit_depth: number | null;
  bitrate_kbps: number | null;
  codec_name: string;
  ffprobe_verified: boolean;
  soundfile_verified: boolean;
  peak_amplitude: number | null;
  metadata_written: Record<string, string>;
}

export interface StemRenderSummary {
  instrument_id: string;
  track_name: string;
  gm_program: number;
  channel: number;
  object_path: string;
  duration_ms: number;
  peak_amplitude: number | null;
  rms_amplitude: number | null;
  size_bytes: number;
}

export type AudioEngineResult<T> =
  | { status: "ok"; data: T }
  | {
      status: "error";
      code: string;
      message: string;
      httpStatus?: number;
      retryable: boolean;
      details?: Record<string, unknown>;
    }
  | Unavailable;

export interface AudioUploadOptions {
  onProgress?: (percent: number) => void;
}

export interface AudioEngineService {
  isConfigured(): boolean;
  getHealth(): Promise<AudioEngineResult<MusicEngineHealth>>;
  getCapabilities(): Promise<AudioEngineResult<MusicEngineCapabilities>>;
  getInstruments(): Promise<AudioEngineResult<InstrumentDiagnostics>>;
  uploadAudio(
    file: File,
    options?: AudioUploadOptions,
  ): Promise<AudioEngineResult<AudioUploadResponse>>;
  createJob(request: CreateMusicJobRequest): Promise<AudioEngineResult<MusicProcessingJob>>;
  listJobs(limit?: number): Promise<AudioEngineResult<MusicProcessingJob[]>>;
  getJob(jobId: string): Promise<AudioEngineResult<MusicProcessingJob>>;
  cancelJob(jobId: string, reason?: string): Promise<AudioEngineResult<CancelMusicJobResponse>>;
  getArtifactSignedUrl(
    jobId: string,
    objectPath: string,
    expiresInSeconds?: number,
  ): Promise<AudioEngineResult<ArtifactSignedUrlResponse>>;
  downloadArtifactBlob(
    jobId: string,
    objectPath: string,
  ): Promise<AudioEngineResult<DownloadedArtifactPayload>>;
}
