import { useEffect, useState } from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MetricStrip } from "@/components/workspace/WorkspacePrimitives";
import { getQuestionTypeLabel } from "@/lib/music/assessment-grading";
import { assessmentService } from "@/services";
import type { AssessmentAnalyticsBundle } from "@/services/contracts";

interface ExamAnalyticsPanelProps {
  assessmentId: string | null;
}

export function ExamAnalyticsPanel({ assessmentId }: ExamAnalyticsPanelProps) {
  const [analytics, setAnalytics] = useState<AssessmentAnalyticsBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!assessmentId) {
      setAnalytics(null);
      return;
    }
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    assessmentService.getAssessmentAnalytics(assessmentId).then((res) => {
      if (!active) return;
      if (res.status === "ok") {
        setAnalytics(res.data);
      } else {
        setErrorMsg(res.message);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [assessmentId]);

  if (!assessmentId) {
    return (
      <div className="rounded-[2px] border border-border bg-paper p-6 text-sm text-muted-foreground">
        Select "Analytics & Attempts" on any examination to inspect participation, average score,
        pass rate, topic performance, and question difficulty metrics.
      </div>
    );
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">Computing examination analytics...</p>;
  }

  if (errorMsg) {
    return (
      <div
        role="alert"
        className="rounded-[2px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {errorMsg}
      </div>
    );
  }

  if (!analytics) return null;

  const { summary, questionBreakdown, topicBreakdown } = analytics;

  return (
    <div className="space-y-6">
      <MetricStrip
        items={[
          {
            label: "Participants / Attempts",
            value: `${summary.uniqueParticipants} / ${summary.totalAttempts}`,
            detail: `${summary.completedAttempts} completed`,
          },
          {
            label: "Average Score",
            value: summary.averageScorePercent != null ? `${summary.averageScorePercent}%` : "—",
            detail:
              summary.minScorePercent != null && summary.maxScorePercent != null
                ? `Range ${summary.minScorePercent}%–${summary.maxScorePercent}%`
                : "Awaiting graded attempts",
          },
          {
            label: "Pass Rate",
            value: summary.passRatePercent != null ? `${summary.passRatePercent}%` : "—",
            detail: `${summary.gradedAttempts} finalized attempts`,
          },
          {
            label: "Pending Manual Review",
            value: String(summary.pendingManualAttempts),
            detail: "Attempts awaiting human grading",
          },
        ]}
      />

      {topicBreakdown.length > 0 && (
        <div className="space-y-2 rounded-[2px] border border-border bg-paper p-4">
          <h3 className="text-sm font-medium text-foreground">Performance by Theory Topic</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {topicBreakdown.map((t) => (
              <div
                key={t.topic}
                className="flex items-center justify-between rounded-[2px] border border-border bg-card px-3 py-2 text-xs"
              >
                <span className="font-medium text-foreground">{t.topic}</span>
                <span className="font-mono text-muted-foreground">
                  {t.averageAwardedPercent != null ? `${t.averageAwardedPercent}%` : "—"} (
                  {t.responses})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-[2px] border border-border bg-paper">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Question</TableHead>
              <TableHead>Format</TableHead>
              <TableHead>Topic</TableHead>
              <TableHead className="text-right">Seen</TableHead>
              <TableHead className="text-right">Unanswered</TableHead>
              <TableHead className="text-right">Correct</TableHead>
              <TableHead className="text-right">Avg %</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {questionBreakdown.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-sm text-muted-foreground">
                  No submitted attempts recorded for this examination yet.
                </TableCell>
              </TableRow>
            ) : (
              questionBreakdown.map((q) => (
                <TableRow key={q.questionId}>
                  <TableCell className="max-w-xs truncate font-medium">{q.prompt}</TableCell>
                  <TableCell>{getQuestionTypeLabel(q.questionType)}</TableCell>
                  <TableCell>{q.topic}</TableCell>
                  <TableCell className="text-right font-mono">{q.totalSeen}</TableCell>
                  <TableCell className="text-right font-mono">{q.unansweredCount}</TableCell>
                  <TableCell className="text-right font-mono">{q.correctCount}</TableCell>
                  <TableCell className="text-right font-mono">
                    {q.averageAwardedPercent != null ? `${q.averageAwardedPercent}%` : "—"}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
