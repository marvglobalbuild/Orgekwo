import { createFileRoute } from "@tanstack/react-router";

import { StudioManagementView } from "@/components/assessments/StudioManagementView";
import { PageHeader } from "@/components/workspace/WorkspacePrimitives";

export const Route = createFileRoute("/admin/assessments")({
  head: () => ({
    meta: [{ title: "Assessments · Administration — ORGEKWO" }],
  }),
  component: AdminAssessmentsPage,
});

function AdminAssessmentsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Platform Standards & Evaluation"
        title="Platform Examination Studio"
        description="Approve platform question banks, manage platform-wide stage examinations, finalize platform manual marking, audit regrades, and inspect cohort analytics."
      />
      <StudioManagementView isAdmin />
    </div>
  );
}
