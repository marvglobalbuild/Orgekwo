import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Loader2,
  Save,
  Send,
} from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  getQuestionTypeLabel,
  isQuestionResponseAnswered,
  type AssessmentResponsePayload,
} from "@/lib/music/assessment-grading";
import { assessmentService } from "@/services";
import type { ActiveAttemptBundle, ActiveAttemptQuestionItem } from "@/services/contracts";

import { QuestionMediaDisplay } from "./QuestionMediaDisplay";
import { QuestionResponseInput } from "./QuestionResponseInput";

function formatCountdown(seconds: number | null): string {
  if (seconds === null) return "Untimed";
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface AttemptRunnerViewProps {
  bundle: ActiveAttemptBundle;
  onSubmitted: (attemptId: string) => void;
}

export function AttemptRunnerView({ bundle, onSubmitted }: AttemptRunnerViewProps) {
  const [questions, setQuestions] = useState<ActiveAttemptQuestionItem[]>(bundle.questions);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(
    bundle.attempt.lastSavedAt ? new Date(bundle.attempt.lastSavedAt).toLocaleTimeString() : null,
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showReviewPanel, setShowReviewPanel] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const initialRemaining = bundle.attempt.remainingSeconds;
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(initialRemaining);
  const timerStartWallRef = useRef<number>(Date.now());
  const autoSubmittedRef = useRef(false);
  const debounceRef = useRef<number | null>(null);

  const currentQuestion = questions[currentIndex];
  const answeredCount = useMemo(
    () => questions.filter((q) => isQuestionResponseAnswered(q)).length,
    [questions],
  );
  const flaggedCount = useMemo(() => questions.filter((q) => q.isFlagged).length, [questions]);

  const persistItem = useCallback(
    async (item: ActiveAttemptQuestionItem) => {
      setSaveState("saving");
      setSaveError(null);
      const res = await assessmentService.saveResponse({
        attemptId: bundle.attempt.id,
        assessmentQuestionId: item.assessmentQuestionId,
        selectedOptionId: item.selectedOptionId,
        responsePayload: item.responsePayload,
        isFlagged: item.isFlagged,
      });

      if (res.status === "ok") {
        setSaveState("saved");
        setLastSavedLabel(new Date(res.data.answeredAt).toLocaleTimeString());
      } else {
        setSaveState("error");
        setSaveError(res.message);
      }
    },
    [bundle.attempt.id],
  );

  const handleFinalizeSubmit = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const res = await assessmentService.submitAttempt(bundle.attempt.id);
    if (res.status === "ok") {
      setConfirmOpen(false);
      onSubmitted(bundle.attempt.id);
    } else {
      setSubmitting(false);
      setSubmitError(res.message);
    }
  }, [bundle.attempt.id, onSubmitted, submitting]);

  // Countdown synchronized to server remainingSeconds
  useEffect(() => {
    if (initialRemaining === null) return undefined;
    timerStartWallRef.current = Date.now();

    const interval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - timerStartWallRef.current) / 1000);
      const next = Math.max(0, initialRemaining - elapsed);
      setRemainingSeconds(next);

      if (next <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleFinalizeSubmit();
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [handleFinalizeSubmit, initialRemaining]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const updateCurrentQuestion = (
    updater: (prev: ActiveAttemptQuestionItem) => ActiveAttemptQuestionItem,
    immediate = false,
  ) => {
    setQuestions((prev) => {
      const target = prev[currentIndex];
      if (!target) return prev;
      const updated = updater(target);
      const nextList = [...prev];
      nextList[currentIndex] = updated;

      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }

      if (immediate) {
        void persistItem(updated);
      } else {
        setSaveState("saving");
        debounceRef.current = window.setTimeout(() => {
          void persistItem(updated);
        }, 550);
      }

      return nextList;
    });
  };

  const navigateTo = (targetIndex: number) => {
    if (targetIndex < 0 || targetIndex >= questions.length) return;
    if (debounceRef.current !== null && currentQuestion) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
      void persistItem(currentQuestion);
    }
    setShowReviewPanel(false);
    setCurrentIndex(targetIndex);
  };

  if (!currentQuestion) {
    return (
      <div className="rounded-[2px] border border-border bg-paper p-6 text-sm text-muted-foreground">
        No questions are configured in this attempt snapshot.
      </div>
    );
  }

  const timeCritical = remainingSeconds !== null && remainingSeconds <= 120;

  return (
    <div className="space-y-6">
      {/* Top Distraction-Free Session Header */}
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 rounded-[2px] border border-border bg-paper/95 px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-lg font-medium text-foreground">
              {bundle.assessment.title}
            </h1>
            <Badge variant="outline">Attempt #{bundle.attempt.attemptNumber}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {answeredCount} of {questions.length} answered
            {flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Visible Autosave State */}
          <div className="flex items-center gap-1.5 text-xs" role="status" aria-live="polite">
            {saveState === "saving" && (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                <span className="text-muted-foreground">Saving response...</span>
              </>
            )}
            {saveState === "saved" && (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                <span className="text-emerald-800">
                  Saved{lastSavedLabel ? ` · ${lastSavedLabel}` : ""}
                </span>
              </>
            )}
            {saveState === "error" && (
              <span className="text-destructive" title={saveError ?? undefined}>
                Save error — retry
              </span>
            )}
            {saveState === "idle" && lastSavedLabel && (
              <span className="text-muted-foreground">Last saved {lastSavedLabel}</span>
            )}
          </div>

          {/* Server-authoritative Timer */}
          <div
            className={`flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-xs font-medium ${
              timeCritical
                ? "border-destructive/50 bg-destructive/10 text-destructive"
                : "border-border bg-card text-foreground"
            }`}
            aria-label={
              remainingSeconds === null
                ? "Untimed examination"
                : `Time remaining ${formatCountdown(remainingSeconds)}`
            }
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{formatCountdown(remainingSeconds)}</span>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowReviewPanel((v) => !v)}
          >
            {showReviewPanel ? "Back to Question" : "Review Summary"}
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => setConfirmOpen(true)}
            disabled={submitting}
          >
            <Send className="mr-1.5 h-3.5 w-3.5" />
            Submit Exam
          </Button>
        </div>
      </div>

      {bundle.assessment.instructions && (
        <div className="rounded-[2px] border border-border bg-card px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Instructions: </span>
          {bundle.assessment.instructions}
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="rounded-[2px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {submitError}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_17rem]">
        {/* Main Question Card OR Pre-Submission Review */}
        {showReviewPanel ? (
          <section
            aria-label="Pre-submission review"
            className="space-y-4 rounded-[2px] border border-border bg-paper p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="type-display-md text-foreground">Pre-Submission Review</h2>
                <p className="text-sm text-muted-foreground">
                  Inspect answered, unanswered, and flagged questions before final submission.
                </p>
              </div>
              <Button type="button" onClick={() => setConfirmOpen(true)} disabled={submitting}>
                Finalize & Submit
              </Button>
            </div>

            <div className="divide-y divide-border rounded-[2px] border border-border bg-card">
              {questions.map((item, idx) => {
                const answered = isQuestionResponseAnswered(item);
                return (
                  <div
                    key={item.assessmentQuestionId}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">
                        Q{idx + 1}. {item.prompt}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {item.points} {item.points === 1 ? "mark" : "marks"} ·{" "}
                        {getQuestionTypeLabel(item.questionType)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.isFlagged && (
                        <Badge variant="outline" className="border-amber-500/50 text-amber-800">
                          Flagged
                        </Badge>
                      )}
                      <Badge variant={answered ? "secondary" : "destructive"}>
                        {answered ? "Answered" : "Unanswered"}
                      </Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => navigateTo(idx)}
                      >
                        Jump
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          <section
            aria-label={`Question ${currentIndex + 1} of ${questions.length}`}
            className="space-y-5 rounded-[2px] border border-border bg-paper p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold tracking-wider text-primary uppercase">
                  Question {currentIndex + 1} / {questions.length}
                </span>
                <Badge variant="outline">
                  {getQuestionTypeLabel(currentQuestion.questionType)}
                </Badge>
                <Badge variant="secondary">{currentQuestion.topic}</Badge>
                <span className="text-xs text-muted-foreground">
                  {currentQuestion.points} {currentQuestion.points === 1 ? "mark" : "marks"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant={currentQuestion.isFlagged ? "default" : "outline"}
                  size="sm"
                  aria-pressed={currentQuestion.isFlagged}
                  onClick={() =>
                    updateCurrentQuestion((q) => ({ ...q, isFlagged: !q.isFlagged }), true)
                  }
                >
                  <Flag className="mr-1.5 h-3.5 w-3.5" />
                  {currentQuestion.isFlagged ? "Flagged" : "Flag"}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void persistItem(currentQuestion)}
                  disabled={saveState === "saving"}
                >
                  <Save className="mr-1 h-3.5 w-3.5" />
                  Save
                </Button>
              </div>
            </div>

            <h2 className="font-serif text-xl leading-snug font-medium text-foreground">
              {currentQuestion.prompt}
            </h2>

            <QuestionMediaDisplay
              notationData={currentQuestion.notationData}
              audioData={currentQuestion.audioData}
            />

            <QuestionResponseInput
              questionId={currentQuestion.questionId}
              questionType={currentQuestion.questionType}
              gradingConfig={currentQuestion.gradingConfig}
              options={currentQuestion.options}
              selectedOptionId={currentQuestion.selectedOptionId}
              responsePayload={currentQuestion.responsePayload}
              disabled={submitting}
              onChange={(next: {
                selectedOptionId: string | null;
                responsePayload: AssessmentResponsePayload | null;
              }) => {
                const isInstant =
                  currentQuestion.questionType === "single_choice" ||
                  currentQuestion.questionType === "multiple_choice" ||
                  currentQuestion.questionType === "true_false" ||
                  currentQuestion.questionType === "multiple_response";
                updateCurrentQuestion(
                  (q) => ({
                    ...q,
                    selectedOptionId: next.selectedOptionId,
                    responsePayload: next.responsePayload,
                  }),
                  isInstant,
                );
              }}
            />

            <div className="flex items-center justify-between border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigateTo(currentIndex - 1)}
                disabled={currentIndex === 0}
              >
                <ChevronLeft className="mr-1 h-4 w-4" />
                Previous
              </Button>

              {currentIndex < questions.length - 1 ? (
                <Button type="button" onClick={() => navigateTo(currentIndex + 1)}>
                  Next Question
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              ) : (
                <Button type="button" onClick={() => setShowReviewPanel(true)}>
                  Review Answers
                </Button>
              )}
            </div>
          </section>
        )}

        {/* Question Navigator Palette */}
        <aside
          aria-label="Question navigator"
          className="h-fit space-y-4 rounded-[2px] border border-border bg-paper p-4"
        >
          <p className="type-eyebrow text-muted-foreground">Question Palette</p>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((item, idx) => {
              const answered = isQuestionResponseAnswered(item);
              const isCurrent = idx === currentIndex && !showReviewPanel;
              return (
                <button
                  key={item.assessmentQuestionId}
                  type="button"
                  onClick={() => navigateTo(idx)}
                  aria-current={isCurrent ? "step" : undefined}
                  aria-label={`Question ${idx + 1}, ${answered ? "answered" : "unanswered"}${
                    item.isFlagged ? ", flagged" : ""
                  }`}
                  className={`relative flex h-9 items-center justify-center rounded-[2px] border text-xs font-medium transition-colors ${
                    isCurrent
                      ? "border-primary bg-primary text-primary-foreground"
                      : answered
                        ? "border-emerald-600/40 bg-emerald-500/10 text-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-foreground/50"
                  }`}
                >
                  {idx + 1}
                  {item.isFlagged && (
                    <span
                      className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-amber-500"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <div className="space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
            <div className="flex items-center justify-between">
              <span>Answered</span>
              <span className="font-mono text-foreground">{answeredCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Unanswered</span>
              <span className="font-mono text-foreground">{questions.length - answeredCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Flagged</span>
              <span className="font-mono text-foreground">{flaggedCount}</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Confirmation Dialog */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit examination attempt?</AlertDialogTitle>
            <AlertDialogDescription>
              Once submitted, answers are locked and objective items are scored immediately. You
              have answered {answeredCount} of {questions.length} questions
              {questions.length - answeredCount > 0
                ? ` (${questions.length - answeredCount} unanswered)`
                : ""}
              {flaggedCount > 0 ? `, with ${flaggedCount} marked for review` : ""}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {questions.length - answeredCount > 0 && (
            <div className="flex items-start gap-2 rounded-[2px] border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                You still have unanswered questions. Click Cancel to return and finish them, or
                continue to submit now.
              </span>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={submitting}
              onClick={(e) => {
                e.preventDefault();
                void handleFinalizeSubmit();
              }}
            >
              {submitting ? "Submitting..." : "Confirm Submission"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
