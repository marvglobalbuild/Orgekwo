import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { AttemptReviewView } from "@/components/assessments/AttemptReviewView";
import { AttemptRunnerView } from "@/components/assessments/AttemptRunnerView";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/workspace/WorkspacePrimitives";
import { useAuth } from "@/lib/auth-context";
import { assessmentService } from "@/services";
import type { ActiveAttemptBundle, AttemptReviewBundle } from "@/services/contracts";

export const Route = createFileRoute("/learn/assessments/$assessmentId")({
  head: () => ({
    meta: [{ title: "Examination Session — ORGEKWO" }],
  }),
  component: AssessmentSessionPage,
});

function AssessmentSessionPage() {
  const { assessmentId } = Route.useParams();
  const { session } = useAuth();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bundle, setBundle] = useState<ActiveAttemptBundle | null>(null);
  const [review, setReview] = useState<AttemptReviewBundle | null>(null);

  const loadSession = useCallback(async () => {
    if (!session) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setReview(null);

    const startRes = await assessmentService.startAttempt(assessmentId);
    if (startRes.status !== "ok") {
      setErrorMsg(startRes.message);
      setLoading(false);
      return;
    }

    const bundleRes = await assessmentService.getActiveAttemptBundle(startRes.data.id);
    if (bundleRes.status !== "ok") {
      setErrorMsg(bundleRes.message);
      setLoading(false);
      return;
    }

    if (bundleRes.data.attempt.status !== "in_progress") {
      const revRes = await assessmentService.getAttemptReview(bundleRes.data.attempt.id);
      if (revRes.status === "ok") {
        setReview(revRes.data);
      } else {
        setErrorMsg(revRes.message);
      }
      setLoading(false);
      return;
    }

    setBundle(bundleRes.data);
    setLoading(false);
  }, [assessmentId, session]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const handleSubmitted = useCallback(async (attemptId: string) => {
    setBundle(null);
    setLoading(true);
    const revRes = await assessmentService.getAttemptReview(attemptId);
    if (revRes.status === "ok") {
      setReview(revRes.data);
    } else {
      setErrorMsg(revRes.message);
    }
    setLoading(false);
  }, []);

  if (!session) {
    return (
      <div className="space-y-4 rounded-[2px] border border-border bg-paper p-6">
        <PageHeader
          eyebrow="Authentication Required"
          title="Sign in to take examination"
          description="Examination attempts, timers, and saved responses are authenticated per learner account."
        />
        <Button asChild>
          <Link to="/sign-in">Sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost" size="sm">
          <Link to="/learn/assessments">
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Back to Assessments
          </Link>
        </Button>
      </div>

      {loading ? (
        <div
          role="status"
          className="flex items-center gap-3 rounded-[2px] border border-border bg-paper p-8 text-sm text-muted-foreground"
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Preparing server-verified examination session...</span>
        </div>
      ) : errorMsg ? (
        <div className="space-y-4 rounded-[2px] border border-destructive/40 bg-destructive/10 p-6">
          <p className="text-sm text-destructive">{errorMsg}</p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void loadSession()}>
              Retry
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link to="/learn/assessments">Return to Examinations</Link>
            </Button>
          </div>
        </div>
      ) : review ? (
        <AttemptReviewView review={review} />
      ) : bundle ? (
        <AttemptRunnerView bundle={bundle} onSubmitted={(id) => void handleSubmitted(id)} />
      ) : null}
    </div>
  );
}
