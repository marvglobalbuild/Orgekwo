import { useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth-context";

import { ExamAnalyticsPanel } from "./ExamAnalyticsPanel";
import { ExamBuilderPanel } from "./ExamBuilderPanel";
import { ManualMarkingWorkspace } from "./ManualMarkingWorkspace";
import { QuestionBankManager } from "./QuestionBankManager";

interface StudioManagementViewProps {
  isAdmin: boolean;
}

export function StudioManagementView({ isAdmin }: StudioManagementViewProps) {
  const { session } = useAuth();
  const [activeTab, setActiveTab] = useState("exams");
  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string | null>(null);
  const [questionRefreshToken, setQuestionRefreshToken] = useState(0);

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
      <TabsList className="flex flex-wrap justify-start">
        <TabsTrigger value="exams">Examinations</TabsTrigger>
        <TabsTrigger value="questions">Question Bank</TabsTrigger>
        <TabsTrigger value="marking">Manual Marking &amp; Audit</TabsTrigger>
        <TabsTrigger value="analytics">Analytics &amp; Reporting</TabsTrigger>
      </TabsList>

      <TabsContent value="exams" className="space-y-4">
        <ExamBuilderPanel
          isAdmin={isAdmin}
          refreshToken={questionRefreshToken}
          onSelectAssessment={(id) => {
            setSelectedAssessmentId(id);
            setActiveTab("analytics");
          }}
        />
      </TabsContent>

      <TabsContent value="questions" className="space-y-4">
        <QuestionBankManager
          currentUserId={session?.userId ?? null}
          isAdmin={isAdmin}
          onQuestionsChanged={() => setQuestionRefreshToken((n) => n + 1)}
        />
      </TabsContent>

      <TabsContent value="marking" className="space-y-4">
        <ManualMarkingWorkspace selectedAssessmentId={selectedAssessmentId} isAdmin={isAdmin} />
      </TabsContent>

      <TabsContent value="analytics" className="space-y-4">
        <ExamAnalyticsPanel assessmentId={selectedAssessmentId} />
      </TabsContent>
    </Tabs>
  );
}
