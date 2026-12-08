import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Clock, FileCheck2, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AttemptReviewView } from "@/components/assessments/AttemptReviewView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, PreviewNotice } from "@/components/workspace/WorkspacePrimitives";
import { useAuth } from "@/lib/auth-context";
import { assessmentService } from "@/services";
import type {
  AssessmentAttemptSummary,
  AssessmentSummaryRecord,
  AttemptReviewBundle,
} from "@/services/contracts";

export const Route = createFileRoute("/learn/assessments/")({
  head: () => ({
    meta: [{ title: "Assessments · Learner Workspace — ORGEKWO" }],
  }),
  component: AssessmentsHubPage,
});

function getWindowState(a: AssessmentSummaryRecord): {
  label: string;
  canStart: boolean;
} {
  const now = Date.now();
  if (a.availableFrom && now < new Date(a.availableFrom).getTime()) {
    return {
      label: `Opens ${new Date(a.availableFrom).toLocaleString()}`,
      canStart: false,
    };
  }
  if (a.dueAt && now > new Date(a.dueAt).getTime()) {
    return {
      label: `Closed ${new Date(a.dueAt).toLocaleString()}`,
      canStart: false,
    };
  }
  return {
    label: a.dueAt ? `Due ${new Date(a.dueAt).toLocaleString()}` : "Open",
    canStart: true,
  };
}

function AssessmentsHubPage() {
  const navigate = useNavigate();
  const { session } = useAuth();
  const [assessments, setAssessments] = useState<AssessmentSummaryRecord[]>([]);
  const [attempts, setAttempts] = useState<AssessmentAttemptSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailableMsg, setUnavailableMsg] = useState<string | null>(null);
  const [levelFilter, setLevelFilter] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [selectedReview, setSelectedReview] = useState<AttemptReviewBundle | null>(null);
  const [loadingReview, setLoadingReview] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setUnavailableMsg(null);
    const [assessRes, attemptRes] = await Promise.all([
      assessmentService.listAccessibleAssessments(),
      session ? assessmentService.listMyAttempts() : Promise.resolve(null),
    ]);

    if (assessRes.status === "ok") {
      setAssessments(assessRes.data);
    } else {
      setUnavailableMsg(assessRes.message);
    }

    if (attemptRes && attemptRes.status === "ok") {
      setAttempts(attemptRes.data);
    }
    setLoading(false);
  }, [session]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredAssessments = useMemo(() => {
    return assessments.filter((a) => {
      if (levelFilter !== "all" && a.level !== levelFilter) return false;
      if (searchText.trim()) {
        const needle = searchText.toLowerCase();
        if (
          !a.title.toLowerCase().includes(needle) &&
          !a.description.toLowerCase().includes(needle)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [assessments, levelFilter, searchText]);

  const handleOpenReview = async (attemptId: string) => {
    setLoadingReview(true);
    const res = await assessmentService.getAttemptReview(attemptId);
    setLoadingReview(false);
    if (res.status === "ok") {
      setSelectedReview(res.data);
    } else {
      setUnavailableMsg(res.message);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Music Quiz & Examination Studio"
        title="Assessments & Examinations"
        description="Complete timed theory examinations, sight-reading diagnostics, and listening tasks, and review detailed feedback once grading completes."
      />

      {unavailableMsg && <PreviewNotice message={unavailableMsg} />}

      {!session && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[2px] border border-border bg-paper p-5">
          <p className="text-sm text-muted-foreground">
            Sign in to start timed examinations, autosave responses across sessions, and view graded
            attempt history.
          </p>
          <Button asChild size="sm">
            <Link to="/sign-in">Sign in</Link>
          </Button>
        </div>
      )}

      {selectedReview ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedReview(null)}
            >
              Back to Attempt History
            </Button>
          </div>
          <AttemptReviewView review={selectedReview} />
        </div>
      ) : (
        <Tabs defaultValue="available" className="space-y-6">
          <TabsList>
            <TabsTrigger value="available">
              Available Examinations ({filteredAssessments.length})
            </TabsTrigger>
            <TabsTrigger value="history">My Attempt History ({attempts.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="available" className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Filter examinations..."
                className="w-64"
                aria-label="Search examinations"
              />
              <Select value={levelFilter} onValueChange={setLevelFilter}>
                <SelectTrigger className="w-44" aria-label="Filter by stage level">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All stages</SelectItem>
                  <SelectItem value="beginner">Beginner</SelectItem>
                  <SelectItem value="elementary">Elementary</SelectItem>
                  <SelectItem value="intermediate">Intermediate</SelectItem>
                  <SelectItem value="advanced">Advanced</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {loading ? (
              <p className="text-sm text-muted-foreground">Loading examinations...</p>
            ) : filteredAssessments.length === 0 ? (
              <div className="rounded-[2px] border border-border bg-paper p-6 text-sm text-muted-foreground">
                No published examinations are currently available for your account or filter.
              </div>
            ) : (
              <div className="divide-y divide-border rounded-[2px] border border-border bg-paper">
                {filteredAssessments.map((item) => {
                  const itemAttempts = attempts.filter((att) => att.assessmentId === item.id);
                  const activeAttempt = itemAttempts.find((att) => att.status === "in_progress");
                  const attemptsUsed = itemAttempts.length;
                  const attemptsExhausted =
                    !activeAttempt && item.maxAttempts !== null && attemptsUsed >= item.maxAttempts;
                  const win = getWindowState(item);

                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-4 p-6 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">{item.level}</Badge>
                          <Badge variant="secondary">
                            {item.classId ? (item.className ?? "Class Exam") : "Platform Exam"}
                          </Badge>
                          <span className="text-xs text-muted-foreground">{win.label}</span>
                        </div>
                        <h2 className="font-serif text-xl font-medium text-foreground">
                          {item.title}
                        </h2>
                        {item.description && (
                          <p className="text-sm leading-relaxed text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                          <span>{item.questionCount ?? 0} questions</span>
                          <span>{item.totalPoints ?? 0} marks</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {item.durationMinutes ? `${item.durationMinutes} min` : "Untimed"}
                          </span>
                          <span>Pass threshold: {item.passScorePercent}%</span>
                          <span>
                            Attempts: {attemptsUsed}
                            {item.maxAttempts ? ` / ${item.maxAttempts}` : " (unlimited)"}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {activeAttempt ? (
                          <Button
                            type="button"
                            onClick={() =>
                              void navigate({
                                to: "/learn/assessments/$assessmentId",
                                params: { assessmentId: item.id },
                              })
                            }
                          >
                            <RotateCcw className="mr-1.5 h-4 w-4" />
                            Resume Attempt #{activeAttempt.attemptNumber}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            disabled={!session || !win.canStart || attemptsExhausted}
                            onClick={() =>
                              void navigate({
                                to: "/learn/assessments/$assessmentId",
                                params: { assessmentId: item.id },
                              })
                            }
                          >
                            <Play className="mr-1.5 h-4 w-4" />
                            {attemptsExhausted
                              ? "Max Attempts Used"
                              : !win.canStart
                                ? "Unavailable"
                                : attemptsUsed > 0
                                  ? "Start New Attempt"
                                  : "Begin Examination"}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="history" className="space-y-4">
            {attempts.length === 0 ? (
              <div className="rounded-[2px] border border-border bg-paper p-6 text-sm text-muted-foreground">
                You have not started or submitted any examinations yet.
              </div>
            ) : (
              <div className="divide-y divide-border rounded-[2px] border border-border bg-paper">
                {attempts.map((att) => (
                  <div
                    key={att.id}
                    className="flex flex-wrap items-center justify-between gap-4 p-5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileCheck2 className="h-4 w-4 text-primary" />
                        <p className="font-serif text-base font-medium text-foreground">
                          {att.assessmentTitle ?? "Examination"} (Attempt #{att.attemptNumber})
                        </p>
                        <Badge variant={att.status === "graded" ? "secondary" : "outline"}>
                          {att.manualReviewRequired ? "Pending Manual Review" : att.status}
                        </Badge>
                        {att.passed === true && (
                          <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">
                            Passed
                          </Badge>
                        )}
                        {att.passed === false && <Badge variant="destructive">Did Not Pass</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {att.scorePoints ?? 0} / {att.maxPoints ?? 0} marks
                        {att.scorePercent != null ? ` (${att.scorePercent}%)` : ""} · Started{" "}
                        {new Date(att.startedAt).toLocaleString()}
                      </p>
                    </div>

                    {att.status === "in_progress" ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          void navigate({
                            to: "/learn/assessments/$assessmentId",
                            params: { assessmentId: att.assessmentId },
                          })
                        }
                      >
                        Resume Session
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={loadingReview}
                        onClick={() => void handleOpenReview(att.id)}
                      >
                        View Result &amp; Feedback
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
