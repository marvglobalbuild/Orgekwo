import { describe, expect, it } from "vitest";

import {
  GRADING_RULE_VERSION,
  compareMusicAnswer,
  computeExplanationVisibility,
  gradeQuestionResponse,
  shuffleWithSeed,
} from "@/lib/music/assessment-grading";

describe("music assessment grading engine", () => {
  it("distinguishes exact pitch spelling from enharmonic equivalence based on config", () => {
    expect(
      compareMusicAnswer("F#4", "Gb4", {
        musicDomain: "pitch",
        allowEnharmonic: false,
        requireOctave: true,
      }),
    ).toBe(false);

    expect(
      compareMusicAnswer("F♯4", "Gb4", {
        musicDomain: "pitch",
        allowEnharmonic: true,
        requireOctave: true,
      }),
    ).toBe(true);

    expect(
      compareMusicAnswer("G♭4", "Gb4", {
        musicDomain: "pitch",
        allowEnharmonic: false,
        requireOctave: true,
      }),
    ).toBe(true);

    expect(
      compareMusicAnswer("F#3", "F#4", {
        musicDomain: "pitch",
        allowEnharmonic: true,
        requireOctave: true,
      }),
    ).toBe(false);
  });

  it("normalizes interval abbreviations, quality words, and optional directions", () => {
    expect(compareMusicAnswer("P5", "Perfect 5th", { musicDomain: "interval" })).toBe(true);
    expect(compareMusicAnswer("M3 asc", "major 3rd ascending", { musicDomain: "interval" })).toBe(
      true,
    );
    expect(compareMusicAnswer("M3 asc", "major 3rd descending", { musicDomain: "interval" })).toBe(
      false,
    );
    expect(compareMusicAnswer("m6", "M6", { musicDomain: "interval" })).toBe(false);
  });

  it("validates chord spellings and inversion constraints accurately", () => {
    expect(
      compareMusicAnswer("G B D F", "B D F G", {
        musicDomain: "chord",
        requireInversion: false,
      }),
    ).toBe(true);

    expect(
      compareMusicAnswer("B D F G", "G B D F", {
        musicDomain: "chord",
        requireInversion: true,
      }),
    ).toBe(false);

    expect(
      compareMusicAnswer("G B D F", "G B D F", {
        musicDomain: "chord",
        requireInversion: true,
      }),
    ).toBe(true);
  });

  it("normalizes rhythm patterns and key signatures", () => {
    expect(compareMusicAnswer("half quarter quarter", "h q q", { musicDomain: "rhythm" })).toBe(
      true,
    );
    expect(compareMusicAnswer("D major", "d maj", { musicDomain: "key_signature" })).toBe(true);
  });

  it("awards penalized partial credit cleanly for multiple_response when enabled", () => {
    const q = {
      id: "q-multi",
      questionType: "multiple_response" as const,
      points: 4,
      markingMode: "auto" as const,
      partialCreditEnabled: true,
      gradingConfig: {},
      acceptedAnswers: ["opt-a", "opt-c"],
    };

    // Selecting 1 of 2 correct without wrong -> 2/4
    expect(
      gradeQuestionResponse(q, { payload: { selectedOptionIds: ["opt-a"] } }).pointsAwarded,
    ).toBe(2);

    // Selecting both correct + 1 wrong distractor -> (2-1)/2 * 4 = 2
    expect(
      gradeQuestionResponse(q, { payload: { selectedOptionIds: ["opt-a", "opt-b", "opt-c"] } })
        .pointsAwarded,
    ).toBe(2);

    // Selecting only distractors clamps safely to 0
    expect(
      gradeQuestionResponse(q, { payload: { selectedOptionIds: ["opt-b", "opt-d"] } })
        .pointsAwarded,
    ).toBe(0);

    // Selecting exact set gives full marks and version tag
    const exact = gradeQuestionResponse(q, {
      payload: { selectedOptionIds: ["opt-a", "opt-c"] },
    });
    expect(exact.isCorrect).toBe(true);
    expect(exact.pointsAwarded).toBe(4);
    expect(exact.gradingRuleVersion).toBe(GRADING_RULE_VERSION);
  });

  it("never auto-scores unanswered manually marked questions as 0", () => {
    const manualQ = {
      id: "q-man",
      questionType: "written_explanation" as const,
      points: 5,
      markingMode: "manual" as const,
      partialCreditEnabled: false,
      gradingConfig: {},
      acceptedAnswers: [],
    };

    const blankOutcome = gradeQuestionResponse(manualQ, null);
    expect(blankOutcome.manualStatus).toBe("pending");
    expect(blankOutcome.pointsAwarded).toBeNull();
    expect(blankOutcome.isCorrect).toBeNull();
    expect(blankOutcome.requiresManualReview).toBe(true);
  });

  it("enforces closed close-date AND exhausted attempts before releasing explanations", () => {
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const futureIso = new Date(Date.now() + 60_000).toISOString();

    expect(
      computeExplanationVisibility({
        attemptStatus: "graded",
        dueAt: futureIso,
        maxAttempts: 2,
        completedAttemptsCount: 2,
      }),
    ).toEqual({ released: false, reason: "before_close_date" });

    expect(
      computeExplanationVisibility({
        attemptStatus: "graded",
        dueAt: pastIso,
        maxAttempts: 2,
        completedAttemptsCount: 1,
      }),
    ).toEqual({ released: false, reason: "attempts_remaining" });

    expect(
      computeExplanationVisibility({
        attemptStatus: "graded",
        dueAt: pastIso,
        maxAttempts: 2,
        completedAttemptsCount: 2,
      }),
    ).toEqual({ released: true, reason: "closed_and_attempts_completed" });

    expect(
      computeExplanationVisibility({
        attemptStatus: "graded",
        dueAt: null,
        maxAttempts: null,
        completedAttemptsCount: 1,
        adminExplanationsReleased: true,
      }),
    ).toEqual({ released: true, reason: "admin_override" });
  });

  it("produces deterministic shuffles for seeded attempt snapshots", () => {
    const items = ["Q1", "Q2", "Q3", "Q4", "Q5"];
    expect(shuffleWithSeed(items, "attempt-123")).toEqual(shuffleWithSeed(items, "attempt-123"));
  });
});
