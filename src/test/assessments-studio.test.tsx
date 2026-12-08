import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AttemptReviewView } from "@/components/assessments/AttemptReviewView";
import { AttemptRunnerView } from "@/components/assessments/AttemptRunnerView";
import { ExamBuilderPanel } from "@/components/assessments/ExamBuilderPanel";
import { ManualMarkingWorkspace } from "@/components/assessments/ManualMarkingWorkspace";
import { assessmentService } from "@/services";
import type { ActiveAttemptBundle, AttemptReviewBundle } from "@/services/contracts";
import {
  createSupabaseAssessmentService,
  normalizeListeningFilename,
} from "@/services/supabase-assessments";

vi.mock("@/components/music/Staff", () => ({
  Staff: ({ label }: { label?: string }) => (
    <div data-testid="mock-staff" aria-label={label ?? "Mock Staff"} />
  ),
}));

const sampleBundle: ActiveAttemptBundle = {
  attempt: {
    id: "att-1",
    assessmentId: "assess-1",
    userId: "student-1",
    attemptNumber: 1,
    status: "in_progress",
    startedAt: "2026-12-08T01:00:00Z",
    submittedAt: null,
    gradedAt: null,
    expiresAt: "2026-12-08T01:20:00Z",
    lastSavedAt: null,
    remainingSeconds: 1200,
    manualReviewRequired: false,
    scorePoints: null,
    maxPoints: 6,
    scorePercent: null,
    passScorePercentSnapshot: 70,
    passed: null,
    regradedAt: null,
    regradeReason: null,
  },
  assessment: {
    id: "assess-1",
    title: "Beginner Stage Examination",
    description: "Notation and harmony stage check.",
    instructions: "Complete every question before time expires.",
    learningObjectives: ["Read treble clef"],
    level: "beginner",
    durationMinutes: 20,
    maxAttempts: 2,
    passScorePercent: 70,
    dueAt: null,
  },
  questions: [
    {
      assessmentQuestionId: "aq-1",
      questionId: "q-1",
      sortOrder: 0,
      points: 2,
      prompt: "Identify the treble clef second line pitch.",
      questionType: "single_choice",
      topic: "Pitch & Staff Notation",
      notationData: { clef: "treble", chords: [["G4"]], label: "Treble clef" },
      audioData: null,
      markingMode: "auto",
      partialCreditEnabled: false,
      gradingConfig: {},
      options: [
        {
          id: "opt-1",
          questionId: "q-1",
          optionLabel: "G4",
          optionValue: "G4",
          notationData: null,
          sortOrder: 0,
        },
        {
          id: "opt-2",
          questionId: "q-1",
          optionLabel: "E4",
          optionValue: "E4",
          notationData: null,
          sortOrder: 1,
        },
      ],
      selectedOptionId: null,
      responsePayload: null,
      isFlagged: false,
      answeredAt: null,
    },
    {
      assessmentQuestionId: "aq-2",
      questionId: "q-2",
      sortOrder: 1,
      points: 4,
      prompt: "Explain why an authentic cadence resolves tension.",
      questionType: "written_explanation",
      topic: "Cadences",
      notationData: null,
      audioData: null,
      markingMode: "manual",
      partialCreditEnabled: false,
      gradingConfig: {},
      options: [],
      selectedOptionId: null,
      responsePayload: null,
      isFlagged: false,
      answeredAt: null,
    },
  ],
};

function makeReviewBundle(released: boolean): AttemptReviewBundle {
  return {
    attempt: {
      ...sampleBundle.attempt,
      status: "graded",
      submittedAt: "2026-12-08T01:10:00Z",
      gradedAt: "2026-12-08T01:12:00Z",
      scorePoints: 5,
      maxPoints: 6,
      scorePercent: 83.33,
      passed: true,
    },
    assessment: {
      id: "assess-1",
      title: "Beginner Stage Examination",
      classId: null,
      dueAt: "2026-12-10T00:00:00Z",
      maxAttempts: 2,
      adminExplanationsReleased: false,
    },
    explanationsReleased: released,
    items: [
      {
        ...sampleBundle.questions[0]!,
        responseId: "resp-1",
        selectedOptionId: "opt-1",
        isCorrect: true,
        pointsAwarded: 2,
        manualStatus: "not_applicable",
        graderFeedback: null,
        gradingRuleVersion: "orgekwo-v1",
        rubric: null,
        explanation: released ? "Treble G clef curls around G4." : null,
        correctOptionId: released ? "opt-1" : null,
        acceptedAnswers: released ? ["G4"] : [],
      },
      {
        ...sampleBundle.questions[1]!,
        responseId: "resp-2",
        isCorrect: true,
        pointsAwarded: 3,
        manualStatus: "finalized",
        graderFeedback: "Strong analysis of leading-tone motion.",
        gradingRuleVersion: "orgekwo-manual-v1",
        rubric: null,
        explanation: released ? "Authentic cadences resolve V to I cleanly." : null,
        correctOptionId: null,
        acceptedAnswers: [],
      },
    ],
  };
}

describe("Assessment Studio Components & Service Boundaries", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns unavailable cleanly when Supabase client is null", async () => {
    const svc = createSupabaseAssessmentService(null);
    const res = await svc.listAccessibleAssessments();
    expect(res.status).toBe("unavailable");
  });

  it("renders AttemptRunnerView timer, autosave status, flagging, and confirmation modal", async () => {
    const saveSpy = vi
      .spyOn(assessmentService, "saveResponse")
      .mockResolvedValue({ status: "ok", data: { answeredAt: "2026-12-08T01:05:00Z" } });
    const submitSpy = vi.spyOn(assessmentService, "submitAttempt").mockResolvedValue({
      status: "ok",
      data: { ...sampleBundle.attempt, status: "submitted" },
    });
    const onSubmitted = vi.fn();

    render(<AttemptRunnerView bundle={sampleBundle} onSubmitted={onSubmitted} />);

    expect(screen.getByText("Beginner Stage Examination")).toBeInTheDocument();
    expect(screen.getByText(/Attempt #1/i)).toBeInTheDocument();
    expect(screen.getByText("20:00")).toBeInTheDocument();

    // Select an answer and verify immediate save call + Saved status
    fireEvent.click(screen.getByLabelText(/G4/i));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/Saved/i)).toBeInTheDocument());

    // Flag question
    fireEvent.click(screen.getByRole("button", { name: /^Flag$/i }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(2));

    // Open pre-submission confirmation dialog and confirm submit
    fireEvent.click(screen.getByRole("button", { name: /Submit Exam/i }));
    expect(screen.getByText(/Submit examination attempt\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Confirm Submission/i }));
    await waitFor(() => expect(submitSpy).toHaveBeenCalledWith("att-1"));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith("att-1"));
  });

  it("strictly hides worked explanations when not released and reveals when released", () => {
    const { rerender } = render(<AttemptReviewView review={makeReviewBundle(false)} />);

    expect(
      screen.getByText(
        /Worked solutions and answer keys remain withheld until the examination closes/i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Treble G clef curls around G4\./i)).not.toBeInTheDocument();
    expect(screen.getByText(/Strong analysis of leading-tone motion\./i)).toBeInTheDocument();

    rerender(<AttemptReviewView review={makeReviewBundle(true)} />);
    expect(screen.getByText(/Treble G clef curls around G4\./i)).toBeInTheDocument();
  });

  it("flags unanswered manually marked questions explicitly in ManualMarkingWorkspace", async () => {
    const pendingAttempt = {
      ...sampleBundle.attempt,
      status: "submitted" as const,
      manualReviewRequired: true,
      studentName: "Alex Rivera",
      assessmentTitle: "Beginner Stage Examination",
    };

    vi.spyOn(assessmentService, "listPendingManualAttempts").mockResolvedValue({
      status: "ok",
      data: [pendingAttempt],
    });
    vi.spyOn(assessmentService, "getAttemptReview").mockResolvedValue({
      status: "ok",
      data: {
        ...makeReviewBundle(true),
        attempt: pendingAttempt,
        items: [
          {
            ...sampleBundle.questions[1]!,
            responseId: "resp-unanswered",
            responsePayload: null,
            isCorrect: null,
            pointsAwarded: null,
            manualStatus: "pending",
            graderFeedback: null,
            gradingRuleVersion: "orgekwo-v1",
            rubric: "Explain V->I resolution",
            explanation: null,
            correctOptionId: null,
            acceptedAnswers: [],
          },
        ],
      },
    });
    vi.spyOn(assessmentService, "listAttemptAuditLog").mockResolvedValue({
      status: "ok",
      data: [],
    });
    const manualSpy = vi.spyOn(assessmentService, "manualGradeResponse").mockResolvedValue({
      status: "ok",
      data: { manualStatus: "finalized", pointsAwarded: 0 },
    });

    render(<ManualMarkingWorkspace selectedAssessmentId={null} isAdmin={false} />);

    await waitFor(() => expect(screen.getByText("Alex Rivera")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Alex Rivera"));

    await waitFor(() =>
      expect(
        screen.getByText(/Unanswered — requires explicit educator marking decision/i),
      ).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /Finalize Mark/i }));
    await waitFor(() =>
      expect(manualSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          responseId: "resp-unanswered",
          pointsAwarded: 0,
          finalize: true,
        }),
      ),
    );
  });

  it("scopes ExamBuilderPanel strictly to owned classes for lecturers", async () => {
    const listAssessSpy = vi.spyOn(assessmentService, "listManagedAssessments").mockResolvedValue({
      status: "ok",
      data: [],
    });
    vi.spyOn(assessmentService, "listEducatorClasses").mockResolvedValue({
      status: "ok",
      data: [],
    });
    vi.spyOn(assessmentService, "listQuestions").mockResolvedValue({
      status: "ok",
      data: [],
    });

    render(<ExamBuilderPanel isAdmin={false} />);

    await waitFor(() => expect(listAssessSpy).toHaveBeenCalledWith(false));
    const newExamBtn = screen.getByRole("button", { name: /New Examination/i });
    expect(newExamBtn).toBeDisabled();
    expect(
      screen.getByText(/Build and schedule examinations strictly for the classes you teach/i),
    ).toBeInTheDocument();
  });

  it("normalizes listening audio filenames safely for Storage path RLS validation", () => {
    expect(normalizeListeningFilename("..\\..\\Übung №1..preview.mp3", "audio/mpeg")).toBe(
      "Ubung-No1-preview.mp3",
    );
    expect(normalizeListeningFilename("...", "audio/wav")).toBe("audio-prompt.wav");
    expect(normalizeListeningFilename("Etude in C#.flac", "audio/flac")).toBe("Etude-in-C.flac");
  });

  it("disambiguates student profile FK and excludes nonexistent full_name on attempt queues", async () => {
    const orderSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: "att-9",
          assessment_id: "assess-1",
          user_id: "user-9",
          attempt_number: 1,
          status: "submitted",
          started_at: "2026-12-08T01:00:00Z",
          manual_review_required: true,
          assessments: { title: "Stage I Exam", level: "beginner" },
          profiles: { display_name: "Ada Lovelace" },
        },
      ],
      error: null,
    });
    const inSpy = vi.fn().mockReturnValue({ order: orderSpy });
    const eqSpy = vi.fn().mockReturnValue({ in: inSpy });
    const selectSpy = vi.fn().mockReturnValue({ eq: eqSpy });
    const fromSpy = vi.fn().mockReturnValue({ select: selectSpy });

    const mockClient = { from: fromSpy } as unknown as Parameters<
      typeof createSupabaseAssessmentService
    >[0];
    const svc = createSupabaseAssessmentService(mockClient);

    const res = await svc.listPendingManualAttempts();
    expect(fromSpy).toHaveBeenCalledWith("assessment_attempts");
    expect(selectSpy).toHaveBeenCalledWith(
      "*, assessments(title, level), profiles!assessment_attempts_user_id_fkey(display_name)",
    );
    expect(res.status).toBe("ok");
    if (res.status === "ok") {
      expect(res.data[0]?.studentName).toBe("Ada Lovelace");
    }
  });

  it("calls admin_update_assessment_deadline RPC when updateAssessmentDeadline is invoked", async () => {
    const rpcSpy = vi.fn().mockResolvedValue({
      data: {
        id: "assess-1",
        title: "Stage I Exam",
        description: "",
        level: "beginner",
        status: "published",
        due_at: null,
        pass_score_percent: 70,
        created_at: "2026-12-08T00:00:00Z",
        updated_at: "2026-12-08T01:00:00Z",
      },
      error: null,
    });
    const mockClient = { rpc: rpcSpy } as unknown as Parameters<
      typeof createSupabaseAssessmentService
    >[0];
    const svc = createSupabaseAssessmentService(mockClient);

    const res = await svc.updateAssessmentDeadline(
      "assess-1",
      null,
      "Clear deadline after board review",
    );
    expect(rpcSpy).toHaveBeenCalledWith("admin_update_assessment_deadline", {
      p_assessment_id: "assess-1",
      p_new_due_at: null,
      p_reason: "Clear deadline after board review",
    });
    expect(res.status).toBe("ok");
  });

  it("routes shortened or cleared exam deadlines in ExamBuilderPanel through updateAssessmentDeadline", async () => {
    vi.spyOn(assessmentService, "listManagedAssessments").mockResolvedValue({
      status: "ok",
      data: [
        {
          id: "assess-1",
          courseId: null,
          classId: null,
          className: null,
          createdBy: "admin-1",
          title: "Stage I Exam",
          description: "Desc",
          instructions: "Instr",
          learningObjectives: [],
          level: "beginner",
          durationMinutes: 20,
          maxAttempts: 2,
          passScorePercent: 70,
          availableFrom: null,
          dueAt: "2026-12-20T12:00:00.000Z",
          randomizeQuestions: false,
          shuffleOptions: true,
          feedbackReleasePolicy: "strict_after_close_and_attempts",
          adminExplanationsReleased: false,
          status: "published",
          questionCount: 1,
          totalPoints: 2,
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T00:00:00Z",
        },
      ],
    });
    vi.spyOn(assessmentService, "listEducatorClasses").mockResolvedValue({
      status: "ok",
      data: [],
    });
    vi.spyOn(assessmentService, "listQuestions").mockResolvedValue({
      status: "ok",
      data: [],
    });
    vi.spyOn(assessmentService, "getAssessmentDetail").mockResolvedValue({
      status: "ok",
      data: {
        id: "assess-1",
        courseId: null,
        classId: null,
        className: null,
        createdBy: "admin-1",
        title: "Stage I Exam",
        description: "Desc",
        instructions: "Instr",
        learningObjectives: [],
        level: "beginner",
        durationMinutes: 20,
        maxAttempts: 2,
        passScorePercent: 70,
        availableFrom: null,
        dueAt: "2026-12-20T12:00:00.000Z",
        randomizeQuestions: false,
        shuffleOptions: true,
        feedbackReleasePolicy: "strict_after_close_and_attempts",
        adminExplanationsReleased: false,
        status: "published",
        questionCount: 0,
        totalPoints: 0,
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
        questions: [],
      },
    });
    const deadlineSpy = vi.spyOn(assessmentService, "updateAssessmentDeadline").mockResolvedValue({
      status: "ok",
      data: {
        id: "assess-1",
        courseId: null,
        classId: null,
        className: null,
        createdBy: "admin-1",
        title: "Stage I Exam",
        description: "Desc",
        instructions: "Instr",
        learningObjectives: [],
        level: "beginner",
        durationMinutes: 20,
        maxAttempts: 2,
        passScorePercent: 70,
        availableFrom: null,
        dueAt: null,
        randomizeQuestions: false,
        shuffleOptions: true,
        feedbackReleasePolicy: "strict_after_close_and_attempts",
        adminExplanationsReleased: false,
        status: "published",
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
      },
    });
    const saveSpy = vi.spyOn(assessmentService, "saveAssessment").mockResolvedValue({
      status: "ok",
      data: {
        id: "assess-1",
        courseId: null,
        classId: null,
        className: null,
        createdBy: "admin-1",
        title: "Stage I Exam",
        description: "Desc",
        instructions: "Instr",
        learningObjectives: [],
        level: "beginner",
        durationMinutes: 20,
        maxAttempts: 2,
        passScorePercent: 70,
        availableFrom: null,
        dueAt: null,
        randomizeQuestions: false,
        shuffleOptions: true,
        feedbackReleasePolicy: "strict_after_close_and_attempts",
        adminExplanationsReleased: false,
        status: "published",
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-01T00:00:00Z",
        questions: [],
      },
    });

    render(<ExamBuilderPanel isAdmin={true} />);

    await waitFor(() => expect(screen.getByText("Stage I Exam")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Configure$/i }));

    const dueInput = await screen.findByLabelText(/Closes At \(Due\)/i);
    fireEvent.change(dueInput, { target: { value: "" } });

    const reasonInput = await screen.findByLabelText(/Deadline Override Audit Reason/i);
    fireEvent.change(reasonInput, { target: { value: "Board approved removal" } });

    fireEvent.click(screen.getByRole("button", { name: /Save Draft/i }));

    await waitFor(() =>
      expect(deadlineSpy).toHaveBeenCalledWith("assess-1", null, "Board approved removal"),
    );
    await waitFor(() => expect(saveSpy).toHaveBeenCalled());
  });
});
