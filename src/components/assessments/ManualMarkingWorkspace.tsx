import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ClipboardCheck, History, RotateCcw, Save } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getQuestionTypeLabel } from "@/lib/music/assessment-grading";
import { assessmentService } from "@/services";
import type {
  AssessmentAttemptSummary,
  AttemptReviewBundle,
  AttemptReviewItem,
  GradingAuditEntry,
} from "@/services/contracts";

import { QuestionMediaDisplay } from "./QuestionMediaDisplay";

function renderLearnerResponseText(item: AttemptReviewItem): string {
  if (item.selectedOptionId) {
    return (
      item.options.find((o) => o.id === item.selectedOptionId)?.optionLabel ?? item.selectedOptionId
    );
  }
  const p = item.responsePayload;
  if (!p) return "";
  if (Array.isArray(p.selectedOptionIds) && p.selectedOptionIds.length > 0) {
    return p.selectedOptionIds
      .map((id) => item.options.find((o) => o.id === id)?.optionLabel ?? id)
      .join(", ");
  }
  if (p.number != null) return String(p.number);
  if (p.text != null) return p.text;
  if (p.answer != null) return p.answer;
  if (Array.isArray(p.notes)) return p.notes.join(" ");
  return "";
}

interface ManualMarkingWorkspaceProps {
  selectedAssessmentId: string | null;
  isAdmin: boolean;
}

export function ManualMarkingWorkspace({
  selectedAssessmentId,
  isAdmin,
}: ManualMarkingWorkspaceProps) {
  const [queueFilter, setQueueFilter] = useState<"pending" | "all">("pending");
  const [attempts, setAttempts] = useState<AssessmentAttemptSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [review, setReview] = useState<AttemptReviewBundle | null>(null);
  const [auditLog, setAuditLog] = useState<GradingAuditEntry[]>([]);
  const [draftMarks, setDraftMarks] = useState<Record<string, string>>({});
  const [draftFeedback, setDraftFeedback] = useState<Record<string, string>>({});
  const [regradeReason, setRegradeReason] = useState("");
  const [savingResponseId, setSavingResponseId] = useState<string | null>(null);
  const [regrading, setRegrading] = useState(false);

  const loadAttempts = useCallback(async () => {
    setLoadingList(true);
    setErrorMsg(null);
    const res =
      queueFilter === "pending" || !selectedAssessmentId
        ? await assessmentService.listPendingManualAttempts()
        : await assessmentService.listAttemptsForAssessment(selectedAssessmentId);

    if (res.status === "ok") {
      setAttempts(res.data);
    } else {
      setErrorMsg(res.message);
    }
    setLoadingList(false);
  }, [queueFilter, selectedAssessmentId]);

  useEffect(() => {
    void loadAttempts();
  }, [loadAttempts]);

  const openAttempt = useCallback(async (attemptId: string) => {
    setSelectedAttemptId(attemptId);
    setErrorMsg(null);
    const [revRes, auditRes] = await Promise.all([
      assessmentService.getAttemptReview(attemptId),
      assessmentService.listAttemptAuditLog(attemptId),
    ]);

    if (revRes.status === "ok") {
      setReview(revRes.data);
      const nextMarks: Record<string, string> = {};
      const nextFb: Record<string, string> = {};
      revRes.data.items.forEach((it) => {
        if (it.responseId) {
          nextMarks[it.responseId] = it.pointsAwarded != null ? String(it.pointsAwarded) : "0";
          nextFb[it.responseId] = it.graderFeedback ?? "";
        }
      });
      setDraftMarks(nextMarks);
      setDraftFeedback(nextFb);
    } else {
      setErrorMsg(revRes.message);
    }

    if (auditRes.status === "ok") {
      setAuditLog(auditRes.data);
    }
  }, []);

  const handleManualMark = async (item: AttemptReviewItem, finalize: boolean) => {
    if (!item.responseId || !selectedAttemptId) return;
    const rawPts = draftMarks[item.responseId] ?? "0";
    const parsedPts = Number.parseFloat(rawPts);
    if (!Number.isFinite(parsedPts) || parsedPts < 0 || parsedPts > item.points) {
      setErrorMsg(`Marks must be between 0 and ${item.points}.`);
      return;
    }

    setSavingResponseId(item.responseId);
    setErrorMsg(null);
    const res = await assessmentService.manualGradeResponse({
      responseId: item.responseId,
      pointsAwarded: parsedPts,
      isCorrect: parsedPts >= item.points,
      graderFeedback: draftFeedback[item.responseId]?.trim() || null,
      finalize,
    });
    setSavingResponseId(null);

    if (res.status === "ok") {
      await Promise.all([openAttempt(selectedAttemptId), loadAttempts()]);
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleRegrade = async () => {
    if (!selectedAttemptId) return;
    setRegrading(true);
    setErrorMsg(null);
    const res = await assessmentService.regradeAttempt(
      selectedAttemptId,
      regradeReason.trim() || undefined,
    );
    setRegrading(false);

    if (res.status === "ok") {
      setRegradeReason("");
      await Promise.all([openAttempt(selectedAttemptId), loadAttempts()]);
    } else {
      setErrorMsg(res.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={queueFilter === "pending" ? "default" : "outline"}
            size="sm"
            onClick={() => setQueueFilter("pending")}
          >
            Pending Manual Queue
          </Button>
          {selectedAssessmentId && (
            <Button
              type="button"
              variant={queueFilter === "all" ? "default" : "outline"}
              size="sm"
              onClick={() => setQueueFilter("all")}
            >
              All Attempts (Selected Exam)
            </Button>
          )}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void loadAttempts()}>
          Refresh Queue
        </Button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[2px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        {/* Left Attempt Queue */}
        <div className="h-fit divide-y divide-border rounded-[2px] border border-border bg-paper">
          {loadingList ? (
            <p className="p-4 text-xs text-muted-foreground">Loading queue...</p>
          ) : attempts.length === 0 ? (
            <div className="p-5 text-xs text-muted-foreground">
              No attempts currently match this marking filter.
            </div>
          ) : (
            attempts.map((att) => (
              <button
                key={att.id}
                type="button"
                onClick={() => void openAttempt(att.id)}
                className={`w-full space-y-1 p-3.5 text-left transition-colors hover:bg-muted/40 ${
                  selectedAttemptId === att.id ? "bg-primary/8" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium text-foreground">
                    {att.studentName ?? att.userId.slice(0, 8)}
                  </span>
                  <Badge variant={att.manualReviewRequired ? "secondary" : "outline"}>
                    {att.manualReviewRequired ? "Pending Review" : att.status}
                  </Badge>
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {att.assessmentTitle ?? "Examination"} · Attempt #{att.attemptNumber}
                </p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {att.scorePoints ?? 0}/{att.maxPoints ?? 0} marks
                  {att.scorePercent != null ? ` (${att.scorePercent}%)` : ""}
                </p>
              </button>
            ))
          )}
        </div>

        {/* Right Attempt Marking & Audit Inspector */}
        <div>
          {!review ? (
            <div className="rounded-[2px] border border-border bg-paper p-8 text-center text-sm text-muted-foreground">
              Select an attempt from the queue to inspect responses, apply fractional manual marks,
              and review audit history.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-border bg-paper p-4">
                <div>
                  <h3 className="font-serif text-lg font-medium text-foreground">
                    {review.assessment.title} — Attempt #{review.attempt.attemptNumber}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Current Score: {review.attempt.scorePoints ?? 0} /{" "}
                    {review.attempt.maxPoints ?? 0} ({review.attempt.scorePercent ?? 0}%) · Status:{" "}
                    {review.attempt.status}
                  </p>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-2">
                    <Input
                      value={regradeReason}
                      onChange={(e) => setRegradeReason(e.target.value)}
                      placeholder="Regrade audit reason"
                      className="h-8 w-44 text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={regrading}
                      onClick={() => void handleRegrade()}
                    >
                      <RotateCcw className="mr-1 h-3.5 w-3.5" />
                      {regrading ? "Regrading..." : "Regrade Attempt"}
                    </Button>
                  </div>
                )}
              </div>

              {review.items.map((item, idx) => {
                const responseText = renderLearnerResponseText(item);
                const needsManual =
                  item.markingMode === "manual" ||
                  item.markingMode === "hybrid" ||
                  item.manualStatus !== "not_applicable";
                return (
                  <div
                    key={item.assessmentQuestionId}
                    className="space-y-3 rounded-[2px] border border-border bg-paper p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">
                          Q{idx + 1}
                        </span>
                        <Badge variant="outline">{getQuestionTypeLabel(item.questionType)}</Badge>
                        {item.manualStatus !== "not_applicable" && (
                          <Badge
                            variant={
                              item.manualStatus === "finalized" ? "secondary" : "destructive"
                            }
                          >
                            {item.manualStatus === "pending" ? "Awaiting Mark" : item.manualStatus}
                          </Badge>
                        )}
                      </div>
                      <span className="font-mono text-xs text-muted-foreground">
                        {item.pointsAwarded ?? "Unmarked"} / {item.points} marks
                      </span>
                    </div>

                    <p className="font-serif text-base text-foreground">{item.prompt}</p>
                    <QuestionMediaDisplay
                      notationData={item.notationData}
                      audioData={item.audioData}
                      compact
                    />

                    {item.rubric && (
                      <div className="rounded-[2px] border border-border bg-card px-3 py-2 text-xs">
                        <span className="font-semibold text-foreground">Marking Rubric: </span>
                        <span className="text-muted-foreground">{item.rubric}</span>
                      </div>
                    )}

                    <div className="rounded-[2px] border border-border bg-card px-3.5 py-2.5 text-sm">
                      <p className="text-xs font-medium uppercase text-muted-foreground">
                        Learner Submission
                      </p>
                      {responseText ? (
                        <p className="mt-1 whitespace-pre-wrap text-foreground">{responseText}</p>
                      ) : (
                        <p className="mt-1 italic text-amber-800">
                          Unanswered — requires explicit educator marking decision (e.g. 0 marks).
                        </p>
                      )}
                    </div>

                    {needsManual && item.responseId && (
                      <div className="space-y-3 rounded-[2px] border border-primary/25 bg-primary/5 p-3.5">
                        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                          <div className="space-y-1">
                            <Label
                              htmlFor={`mark-${item.responseId}`}
                              className="text-xs font-medium"
                            >
                              Marks (0–{item.points})
                            </Label>
                            <Input
                              id={`mark-${item.responseId}`}
                              type="number"
                              step="0.25"
                              min={0}
                              max={item.points}
                              value={draftMarks[item.responseId] ?? "0"}
                              onChange={(e) =>
                                setDraftMarks((prev) => ({
                                  ...prev,
                                  [item.responseId!]: e.target.value,
                                }))
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <Label
                              htmlFor={`fb-${item.responseId}`}
                              className="text-xs font-medium"
                            >
                              Educator Feedback
                            </Label>
                            <Textarea
                              id={`fb-${item.responseId}`}
                              rows={2}
                              value={draftFeedback[item.responseId] ?? ""}
                              onChange={(e) =>
                                setDraftFeedback((prev) => ({
                                  ...prev,
                                  [item.responseId!]: e.target.value,
                                }))
                              }
                              placeholder="Provide formative guidance and justification of marks..."
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={savingResponseId === item.responseId}
                            onClick={() => void handleManualMark(item, false)}
                          >
                            <Save className="mr-1 h-3.5 w-3.5" />
                            Save Draft Mark
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={savingResponseId === item.responseId}
                            onClick={() => void handleManualMark(item, true)}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Finalize Mark
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Immutable Audit Trail */}
              <div className="rounded-[2px] border border-border bg-paper p-4">
                <div className="mb-3 flex items-center gap-2">
                  <History className="h-4 w-4 text-muted-foreground" />
                  <h4 className="text-sm font-medium text-foreground">
                    Grading & Regrading Audit Log
                  </h4>
                </div>
                {auditLog.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No audit events recorded yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {auditLog.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-border bg-card px-3 py-2"
                      >
                        <div>
                          <span className="font-mono font-medium text-foreground">
                            {entry.eventType}
                          </span>{" "}
                          <span className="text-muted-foreground">
                            by {entry.actorRole}
                            {entry.gradingRuleVersion ? ` · ${entry.gradingRuleVersion}` : ""}
                            {entry.reason ? ` · "${entry.reason}"` : ""}
                          </span>
                        </div>
                        <div className="font-mono text-muted-foreground">
                          {entry.newPoints != null ? `${entry.newPoints} pts` : ""} ·{" "}
                          {new Date(entry.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {!loadingList && attempts.length === 0 && !review && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <ClipboardCheck className="h-4 w-4" />
          <span>Queue clear — submitted manual items will appear here automatically.</span>
        </div>
      )}
    </div>
  );
}
