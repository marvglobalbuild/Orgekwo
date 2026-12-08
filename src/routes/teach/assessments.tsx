import { createFileRoute } from "@tanstack/react-router";

import { StudioManagementView } from "@/components/assessments/StudioManagementView";
import { PageHeader } from "@/components/workspace/WorkspacePrimitives";

export const Route = createFileRoute("/teach/assessments")({
  head: () => ({
    meta: [{ title: "Assessments · Lecturer Workspace — ORGEKWO" }],
  }),
  component: LecturerAssessmentsPage,
});

function LecturerAssessmentsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Music Quiz & Examination Studio"
        title="Lecturer Assessment Studio"
        description="Author theory and listening questions, build timed class examinations, mark written responses against rubrics, and track class attainment."
      />
      <StudioManagementView isAdmin={false} />
    </div>
  );
}
