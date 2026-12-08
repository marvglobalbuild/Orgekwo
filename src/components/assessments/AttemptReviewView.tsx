import { Lock, RotateCcw, Unlock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { getQuestionTypeLabel } from "@/lib/music/assessment-grading";
import type { AttemptReviewBundle, AttemptReviewItem } from "@/services/contracts";

import { QuestionMediaDisplay } from "./QuestionMediaDisplay";

function formatSubmittedAnswer(item: AttemptReviewItem): string {
  if (item.selectedOptionId) {
    const matched = item.options.find((o) => o.id === item.selectedOptionId);
    if (matched) return matched.optionLabel;
  }
  const p = item.responsePayload;
  if (!p) return "No response submitted";
  if (Array.isArray(p.selectedOptionIds) && p.selectedOptionIds.length > 0) {
    return p.selectedOptionIds
      .map((id) => item.options.find((o) => o.id === id)?.optionLabel ?? id)
      .join(", ");
  }
  if (p.number != null) return String(p.number);
  if (p.text != null && p.text.trim() !== "") return p.text;
  if (p.answer != null && p.answer.trim() !== "") return p.answer;
  if (Array.isArray(p.notes) && p.notes.length > 0) return p.notes.join(" ");
  return "No response submitted";
}

function formatAcceptedKey(item: AttemptReviewItem): string {
  if (item.correctOptionId) {
    const matched = item.options.find((o) => o.id === item.correctOptionId);
    if (matched) return matched.optionLabel;
  }
  if (item.acceptedAnswers.length === 0) return "Marked against educator rubric";
  return item.acceptedAnswers
    .map((ans) => {
      if (typeof ans === "string" || typeof ans === "number") {
        const optionMatch = item.options.find((o) => o.id === String(ans));
        return optionMatch ? optionMatch.optionLabel : String(ans);
      }
      return JSON.stringify(ans);
    })
    .join(" / ");
}

interface AttemptReviewViewProps {
  review: AttemptReviewBundle;
}

export function AttemptReviewView({ review }: AttemptReviewViewProps) {
  const { attempt, assessment, explanationsReleased, items } = review;

  const statusBadge =
    attempt.status === "graded" ? (
      attempt.passed ? (
        <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">Passed</Badge>
      ) : (
        <Badge variant="destructive">Did Not Pass</Badge>
      )
    ) : attempt.manualReviewRequired ? (
      <Badge variant="secondary">Pending Manual Marking</Badge>
    ) : (
      <Badge variant="outline">{attempt.status}</Badge>
    );

  return (
    <div className="space-y-6">
      {/* Score Summary Card */}
      <div className="rounded-[2px] border border-border bg-paper p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="type-eyebrow text-muted-foreground">Examination Result Summary</p>
            <h2 className="type-display-md mt-1 text-foreground">{assessment.title}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Attempt #{attempt.attemptNumber} ·{" "}
              {attempt.submittedAt
                ? `Submitted ${new Date(attempt.submittedAt).toLocaleString()}`
                : "Not submitted"}
              {attempt.gradedAt ? ` · Graded ${new Date(attempt.gradedAt).toLocaleString()}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">{statusBadge}</div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-4">
          <div className="rounded-[2px] border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Score</p>
            <p className="mt-1 font-mono text-xl font-semibold text-foreground">
              {attempt.scorePoints ?? 0} / {attempt.maxPoints ?? 0}
            </p>
          </div>
          <div className="rounded-[2px] border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Percentage</p>
            <p className="mt-1 font-mono text-xl font-semibold text-foreground">
              {attempt.scorePercent != null ? `${attempt.scorePercent}%` : "Pending"}
            </p>
          </div>
          <div className="rounded-[2px] border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Pass Threshold</p>
            <p className="mt-1 font-mono text-xl font-semibold text-foreground">
              {attempt.passScorePercentSnapshot ?? 70}%
            </p>
          </div>
          <div className="rounded-[2px] border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Marking State</p>
            <p className="mt-1 text-sm font-medium text-foreground">
              {attempt.manualReviewRequired ? "Awaiting Manual Review" : "Finalized"}
            </p>
          </div>
        </div>

        {attempt.regradedAt && (
          <div className="mt-4 flex items-start gap-2 rounded-[2px] border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
            <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span>
              Regraded {new Date(attempt.regradedAt).toLocaleString()}
              {attempt.regradeReason ? ` — Reason: ${attempt.regradeReason}` : ""}
            </span>
          </div>
        )}
      </div>

      {/* Controlled Explanation Release Notice */}
      <div
        role="status"
        className={`flex items-start gap-3 rounded-[2px] border px-4 py-3 text-sm ${
          explanationsReleased
            ? "border-emerald-600/40 bg-emerald-500/10 text-foreground"
            : "border-border bg-card text-muted-foreground"
        }`}
      >
        {explanationsReleased ? (
          <Unlock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
        ) : (
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        <div>
          {explanationsReleased ? (
            <p>Answer keys and worked explanations have been released for this attempt.</p>
          ) : (
            <p>
              Worked solutions and answer keys remain withheld until the examination closes (after
              its close date) and all permitted attempts are completed. Your item scores and
              educator feedback are shown below.
            </p>
          )}
        </div>
      </div>

      {/* Question-Level Breakdown */}
      <div className="space-y-4">
        {items.map((item, idx) => (
          <article
            key={item.assessmentQuestionId}
            className="space-y-3 rounded-[2px] border border-border bg-paper p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-primary">Q{idx + 1}</span>
                <Badge variant="outline">{getQuestionTypeLabel(item.questionType)}</Badge>
                <Badge variant="secondary">{item.topic}</Badge>
              </div>
              <div className="flex items-center gap-2">
                {item.manualStatus === "pending" || item.manualStatus === "draft" ? (
                  <Badge variant="secondary">Pending Manual Mark</Badge>
                ) : item.isCorrect ? (
                  <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">Correct</Badge>
                ) : (item.pointsAwarded ?? 0) > 0 ? (
                  <Badge variant="outline">Partial Credit</Badge>
                ) : (
                  <Badge variant="destructive">Incorrect</Badge>
                )}
                <span className="font-mono text-xs font-semibold text-foreground">
                  {item.pointsAwarded ?? "—"} / {item.points} marks
                </span>
              </div>
            </div>

            <p className="font-serif text-base font-medium text-foreground">{item.prompt}</p>

            <QuestionMediaDisplay
              notationData={item.notationData}
              audioData={item.audioData}
              compact
            />

            <div className="rounded-[2px] border border-border bg-card px-4 py-3 text-sm">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Your Response
              </p>
              <p className="mt-1 text-foreground">{formatSubmittedAnswer(item)}</p>
            </div>

            {item.graderFeedback && (
              <div className="rounded-[2px] border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
                <p className="text-xs font-medium tracking-wide text-primary uppercase">
                  Educator Feedback
                </p>
                <p className="mt-1 text-foreground">{item.graderFeedback}</p>
              </div>
            )}

            {explanationsReleased && (
              <div className="space-y-1 rounded-[2px] border border-emerald-600/30 bg-emerald-500/5 px-4 py-3 text-sm">
                <p className="text-xs font-medium tracking-wide text-emerald-800 uppercase">
                  Accepted Answer & Worked Explanation
                </p>
                <p className="font-medium text-foreground">{formatAcceptedKey(item)}</p>
                {item.explanation && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {item.explanation}
                  </p>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
