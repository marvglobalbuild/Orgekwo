import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, Plus, ShieldCheck, Trash2, Upload } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { LevelId } from "@/content/learning-paths";
import {
  getQuestionTypeLabel,
  type MarkingMode,
  type MusicGradingDomain,
  type StudioQuestionType,
} from "@/lib/music/assessment-grading";
import { assessmentService } from "@/services";
import type {
  QuestionAudioSpec,
  QuestionNotationSpec,
  QuestionRecord,
  SaveQuestionInput,
  SaveQuestionOptionInput,
  StudioContentStatus,
} from "@/services/contracts";

import { QuestionMediaDisplay } from "./QuestionMediaDisplay";
import { QuestionResponseInput } from "./QuestionResponseInput";

const QUESTION_TYPE_CHOICES: StudioQuestionType[] = [
  "single_choice",
  "multiple_response",
  "true_false",
  "short_answer",
  "written_theory",
  "numeric_structured",
  "notation_interpretation",
  "listening_aural",
  "written_explanation",
  "manual_response",
];

function serializeChords(chords?: string[][] | undefined): string {
  if (!chords || chords.length === 0) return "";
  return chords.map((g) => g.join(" ")).join(" | ");
}

function parseChordsInput(raw: string): string[][] {
  return raw
    .split("|")
    .map((group) => group.trim().split(/\s+/).filter(Boolean))
    .filter((group) => group.length > 0);
}

function serializeAudioSteps(audio: QuestionAudioSpec | null): string {
  if (!audio?.steps || audio.steps.length === 0) return "";
  return audio.steps.map((s) => s.notes.join(" ")).join(" | ");
}

function parseAudioSteps(raw: string): { notes: string[]; durationSeconds: number }[] {
  return raw
    .split("|")
    .map((step) => step.trim().split(/\s+/).filter(Boolean))
    .filter((notes) => notes.length > 0)
    .map((notes) => ({ notes, durationSeconds: 0.8 }));
}

interface QuestionBankManagerProps {
  currentUserId: string | null;
  isAdmin: boolean;
  onQuestionsChanged?: () => void;
}

export function QuestionBankManager({
  currentUserId,
  isAdmin,
  onQuestionsChanged,
}: QuestionBankManagerProps) {
  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [searchText, setSearchText] = useState("");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  // Form State
  const [prompt, setPrompt] = useState("");
  const [questionType, setQuestionType] = useState<StudioQuestionType>("single_choice");
  const [level, setLevel] = useState<LevelId>("beginner");
  const [topic, setTopic] = useState("Pitch & Staff Notation");
  const [points, setPoints] = useState(2);
  const [markingMode, setMarkingMode] = useState<MarkingMode>("auto");
  const [partialCredit, setPartialCredit] = useState(false);
  const [musicDomain, setMusicDomain] = useState<MusicGradingDomain>("text");
  const [allowEnharmonic, setAllowEnharmonic] = useState(false);
  const [requireOctave, setRequireOctave] = useState(true);
  const [requireInversion, setRequireInversion] = useState(false);
  const [tolerance, setTolerance] = useState("0");

  const [options, setOptions] = useState<SaveQuestionOptionInput[]>([
    { optionLabel: "Option A", optionValue: "A", sortOrder: 0 },
    { optionLabel: "Option B", optionValue: "B", sortOrder: 1 },
  ]);
  const [correctIndex, setCorrectIndex] = useState<number>(0);
  const [correctIndexes, setCorrectIndexes] = useState<number[]>([0]);
  const [acceptedAnswersRaw, setAcceptedAnswersRaw] = useState("");
  const [rubric, setRubric] = useState("");
  const [explanation, setExplanation] = useState("");

  // Optional notation & audio specs
  const [notationClef, setNotationClef] = useState<"none" | "treble" | "bass" | "alto" | "tenor">(
    "none",
  );
  const [notationKeySig, setNotationKeySig] = useState("");
  const [notationTimeSig, setNotationTimeSig] = useState("");
  const [notationChordsRaw, setNotationChordsRaw] = useState("");
  const [notationLabel, setNotationLabel] = useState("");

  const [audioStepsRaw, setAudioStepsRaw] = useState("");
  const [audioBpm, setAudioBpm] = useState("80");
  const [uploadedAudioRef, setUploadedAudioRef] = useState<{
    storageBucket: string;
    storageObjectPath: string;
    mimeType: string;
  } | null>(null);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await assessmentService.listQuestions();
    if (res.status === "ok") {
      setQuestions(res.data);
    } else {
      setErrorMsg(res.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (levelFilter !== "all" && q.level !== levelFilter) return false;
      if (typeFilter !== "all" && q.questionType !== typeFilter) return false;
      if (searchText.trim()) {
        const needle = searchText.toLowerCase();
        if (!q.prompt.toLowerCase().includes(needle) && !q.topic.toLowerCase().includes(needle)) {
          return false;
        }
      }
      return true;
    });
  }, [levelFilter, questions, searchText, typeFilter]);

  const openNewQuestion = () => {
    setEditingId(null);
    setPrompt("");
    setQuestionType("single_choice");
    setLevel("beginner");
    setTopic("Pitch & Staff Notation");
    setPoints(2);
    setMarkingMode("auto");
    setPartialCredit(false);
    setMusicDomain("text");
    setAllowEnharmonic(false);
    setRequireOctave(true);
    setRequireInversion(false);
    setTolerance("0");
    setOptions([
      { optionLabel: "Choice 1", optionValue: "choice_1", sortOrder: 0 },
      { optionLabel: "Choice 2", optionValue: "choice_2", sortOrder: 1 },
    ]);
    setCorrectIndex(0);
    setCorrectIndexes([0]);
    setAcceptedAnswersRaw("");
    setRubric("");
    setExplanation("");
    setNotationClef("none");
    setNotationKeySig("");
    setNotationTimeSig("");
    setNotationChordsRaw("");
    setNotationLabel("");
    setAudioStepsRaw("");
    setAudioBpm("80");
    setUploadedAudioRef(null);
    setShowLivePreview(false);
    setEditorOpen(true);
  };

  const openEditQuestion = (q: QuestionRecord) => {
    setEditingId(q.id);
    setPrompt(q.prompt);
    setQuestionType(q.questionType);
    setLevel(q.level);
    setTopic(q.topic);
    setPoints(q.points);
    setMarkingMode(q.markingMode);
    setPartialCredit(q.partialCreditEnabled);
    setMusicDomain(q.gradingConfig.musicDomain ?? "text");
    setAllowEnharmonic(Boolean(q.gradingConfig.allowEnharmonic));
    setRequireOctave(q.gradingConfig.requireOctave ?? true);
    setRequireInversion(Boolean(q.gradingConfig.requireInversion));
    setTolerance(String(q.gradingConfig.tolerance ?? 0));

    if (q.options.length > 0) {
      setOptions(
        q.options.map((opt, idx) => ({
          id: opt.id,
          optionLabel: opt.optionLabel,
          optionValue: opt.optionValue,
          sortOrder: idx,
        })),
      );
      const cIdx = q.options.findIndex((o) => o.id === q.answerKey?.correctOptionId);
      setCorrectIndex(cIdx >= 0 ? cIdx : 0);
      const multi = q.options
        .map((o, idx) => (q.answerKey?.acceptedAnswers.includes(o.id) ? idx : -1))
        .filter((idx) => idx >= 0);
      setCorrectIndexes(multi);
    } else {
      setOptions([]);
      setCorrectIndex(0);
      setCorrectIndexes([]);
    }

    setAcceptedAnswersRaw(
      (q.answerKey?.acceptedAnswers ?? []).map((item) => String(item)).join("\n"),
    );
    setRubric(q.answerKey?.rubric ?? q.gradingInstructions ?? "");
    setExplanation(q.answerKey?.explanation ?? "");

    setNotationClef(q.notationData?.clef ?? "none");
    setNotationKeySig(q.notationData?.keySignature ?? "");
    setNotationTimeSig(q.notationData?.timeSignature ?? "");
    setNotationChordsRaw(serializeChords(q.notationData?.chords));
    setNotationLabel(q.notationData?.label ?? "");

    setAudioStepsRaw(serializeAudioSteps(q.audioData));
    setAudioBpm(String(q.audioData?.tempoBpm ?? 80));
    setUploadedAudioRef(
      q.audioData?.storageObjectPath
        ? {
            storageBucket: q.audioData.storageBucket ?? "orgekwo-audio",
            storageObjectPath: q.audioData.storageObjectPath,
            mimeType: q.audioData.mimeType ?? "audio/mpeg",
          }
        : null,
    );

    setShowLivePreview(false);
    setEditorOpen(true);
  };

  const buildNotationSpec = (): QuestionNotationSpec | null => {
    if (notationClef === "none" && !notationChordsRaw.trim()) return null;
    const chords = parseChordsInput(notationChordsRaw);
    return {
      clef: notationClef === "none" ? "treble" : notationClef,
      ...(notationKeySig.trim() ? { keySignature: notationKeySig.trim() } : {}),
      ...(notationTimeSig.trim() ? { timeSignature: notationTimeSig.trim() } : {}),
      ...(chords.length > 0 ? { chords } : {}),
      ...(notationLabel.trim() ? { label: notationLabel.trim() } : {}),
    };
  };

  const buildAudioSpec = (): QuestionAudioSpec | null => {
    const steps = parseAudioSteps(audioStepsRaw);
    if (steps.length === 0 && !uploadedAudioRef) return null;
    const bpm = Number.parseInt(audioBpm, 10);
    return {
      ...(steps.length > 0 ? { steps } : {}),
      ...(Number.isFinite(bpm) ? { tempoBpm: bpm } : {}),
      ...(uploadedAudioRef ?? {}),
    };
  };

  const handleSave = async (targetStatus: StudioContentStatus) => {
    if (!prompt.trim()) {
      setErrorMsg("Question prompt is required.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    const needsOptions =
      questionType === "single_choice" ||
      questionType === "multiple_choice" ||
      questionType === "multiple_response" ||
      questionType === "true_false";

    const finalOptions =
      questionType === "true_false" && options.length === 0
        ? [
            { optionLabel: "True", optionValue: "true", sortOrder: 0 },
            { optionLabel: "False", optionValue: "false", sortOrder: 1 },
          ]
        : needsOptions || options.length > 0
          ? options
          : [];

    const parsedAccepted = acceptedAnswersRaw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: SaveQuestionInput = {
      ...(editingId ? { id: editingId } : {}),
      prompt: prompt.trim(),
      questionType,
      level,
      topic: topic.trim() || "general",
      notationData: buildNotationSpec(),
      audioData: buildAudioSpec(),
      points: Math.max(1, Number(points) || 1),
      status: targetStatus,
      markingMode:
        questionType === "written_explanation" || questionType === "manual_response"
          ? "manual"
          : markingMode,
      partialCreditEnabled: partialCredit,
      gradingConfig: {
        musicDomain,
        allowEnharmonic,
        requireOctave,
        requireInversion,
        tolerance: Number.parseFloat(tolerance) || 0,
      },
      gradingInstructions: rubric.trim() || null,
      options: finalOptions,
      correctOptionIndex:
        questionType === "single_choice" ||
        questionType === "multiple_choice" ||
        questionType === "true_false" ||
        (finalOptions.length > 0 && questionType !== "multiple_response")
          ? correctIndex
          : null,
      correctOptionIndexes: questionType === "multiple_response" ? correctIndexes : undefined,
      acceptedAnswers: parsedAccepted,
      rubric: rubric.trim() || null,
      explanation: explanation.trim() || null,
    };

    const res = await assessmentService.saveQuestion(payload);
    setSaving(false);

    if (res.status === "ok") {
      setEditorOpen(false);
      await loadQuestions();
      onQuestionsChanged?.();
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleUploadAudio = async (file: File | undefined) => {
    if (!file || !currentUserId) return;
    setUploadingAudio(true);
    const res = await assessmentService.uploadListeningAudio(currentUserId, file);
    setUploadingAudio(false);
    if (res.status === "ok") {
      setUploadedAudioRef(res.data);
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleDelete = async (questionId: string) => {
    const res = await assessmentService.deleteQuestion(questionId);
    if (res.status === "ok") {
      await loadQuestions();
      onQuestionsChanged?.();
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleToggleApproval = async (q: QuestionRecord) => {
    const res = await assessmentService.setQuestionPlatformApproval(q.id, !q.isPlatformApproved);
    if (res.status === "ok") {
      await loadQuestions();
      onQuestionsChanged?.();
    } else {
      setErrorMsg(res.message);
    }
  };

  const previewNotation = buildNotationSpec();
  const previewAudio = buildAudioSpec();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search prompts or topics..."
            className="w-56"
            aria-label="Search question bank"
          />
          <Select value={levelFilter} onValueChange={setLevelFilter}>
            <SelectTrigger className="w-36" aria-label="Filter by level">
              <SelectValue placeholder="All levels" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stages</SelectItem>
              <SelectItem value="beginner">Beginner</SelectItem>
              <SelectItem value="elementary">Elementary</SelectItem>
              <SelectItem value="intermediate">Intermediate</SelectItem>
              <SelectItem value="advanced">Advanced</SelectItem>
            </SelectContent>
          </Select>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-48" aria-label="Filter by question format">
              <SelectValue placeholder="All formats" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All formats</SelectItem>
              {QUESTION_TYPE_CHOICES.map((qt) => (
                <SelectItem key={qt} value={qt}>
                  {getQuestionTypeLabel(qt)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button type="button" onClick={openNewQuestion}>
          <Plus className="mr-1.5 h-4 w-4" />
          New Question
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

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading question bank...</p>
      ) : filteredQuestions.length === 0 ? (
        <div className="rounded-[2px] border border-border bg-paper p-6 text-sm text-muted-foreground">
          No questions match the current filters yet. Create a question or reuse approved platform
          items once seeded.
        </div>
      ) : (
        <div className="divide-y divide-border rounded-[2px] border border-border bg-paper">
          {filteredQuestions.map((q) => {
            const canEdit = isAdmin || (q.createdBy === currentUserId && !q.isPlatformApproved);
            return (
              <div key={q.id} className="flex flex-wrap items-start justify-between gap-4 p-4">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={q.status === "published" ? "secondary" : "outline"}>
                      {q.status}
                    </Badge>
                    <Badge variant="outline">{getQuestionTypeLabel(q.questionType)}</Badge>
                    <Badge variant="outline">{q.level}</Badge>
                    <span className="text-xs text-muted-foreground">{q.topic}</span>
                    {q.isPlatformApproved && (
                      <Badge className="bg-primary text-primary-foreground">
                        <ShieldCheck className="mr-1 h-3 w-3" />
                        Platform Bank
                      </Badge>
                    )}
                  </div>
                  <p className="font-serif text-base text-foreground">{q.prompt}</p>
                  <p className="text-xs text-muted-foreground">
                    {q.points} {q.points === 1 ? "mark" : "marks"} · Marking: {q.markingMode}
                    {q.partialCreditEnabled ? " · Partial credit enabled" : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isAdmin && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleToggleApproval(q)}
                    >
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                      {q.isPlatformApproved ? "Unapprove" : "Approve Platform"}
                    </Button>
                  )}
                  {canEdit && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditQuestion(q)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete question ${q.prompt}`}
                        onClick={() => void handleDelete(q.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Question Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Question" : "Author New Question"}</DialogTitle>
            <DialogDescription>
              Configure question wording, musical notation or listening audio, deterministic music
              grading tolerances, and marking rubrics.
            </DialogDescription>
          </DialogHeader>

          <div className="mb-2 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowLivePreview((p) => !p)}
            >
              <Eye className="mr-1.5 h-3.5 w-3.5" />
              {showLivePreview ? "Back to Editor" : "Preview as Student"}
            </Button>
          </div>

          {showLivePreview ? (
            <div className="space-y-4 rounded-[2px] border border-border bg-card p-5">
              <div className="flex items-center justify-between">
                <Badge variant="outline">{getQuestionTypeLabel(questionType)}</Badge>
                <span className="text-xs text-muted-foreground">{points} marks</span>
              </div>
              <p className="font-serif text-lg text-foreground">
                {prompt || "Enter a question prompt to preview."}
              </p>
              <QuestionMediaDisplay notationData={previewNotation} audioData={previewAudio} />
              <QuestionResponseInput
                questionId="preview"
                questionType={questionType}
                gradingConfig={{
                  musicDomain,
                  allowEnharmonic,
                  requireOctave,
                  requireInversion,
                  tolerance: Number.parseFloat(tolerance) || 0,
                }}
                options={options.map((o, i) => ({
                  id: `preview-${i}`,
                  questionId: "preview",
                  optionLabel: o.optionLabel,
                  optionValue: o.optionValue,
                  notationData: null,
                  sortOrder: i,
                }))}
                selectedOptionId={null}
                responsePayload={null}
                onChange={() => undefined}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="q-type">Category</Label>
                  <Select
                    value={questionType}
                    onValueChange={(v) => {
                      const next = v as StudioQuestionType;
                      setQuestionType(next);
                      if (next === "written_explanation" || next === "manual_response") {
                        setMarkingMode("manual");
                      } else if (next === "true_false") {
                        setOptions([
                          { optionLabel: "True", optionValue: "true", sortOrder: 0 },
                          { optionLabel: "False", optionValue: "false", sortOrder: 1 },
                        ]);
                        setCorrectIndex(0);
                      }
                    }}
                  >
                    <SelectTrigger id="q-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {QUESTION_TYPE_CHOICES.map((qt) => (
                        <SelectItem key={qt} value={qt}>
                          {getQuestionTypeLabel(qt)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="q-level">Stage Level</Label>
                  <Select value={level} onValueChange={(v) => setLevel(v as LevelId)}>
                    <SelectTrigger id="q-level">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="beginner">Beginner</SelectItem>
                      <SelectItem value="elementary">Elementary</SelectItem>
                      <SelectItem value="intermediate">Intermediate</SelectItem>
                      <SelectItem value="advanced">Advanced</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="q-points">Marks</Label>
                  <Input
                    id="q-points"
                    type="number"
                    min={1}
                    value={points}
                    onChange={(e) => setPoints(Number.parseInt(e.target.value, 10) || 1)}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="q-topic">Topic</Label>
                  <Input
                    id="q-topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g., Intervals & Ear Training"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="q-marking-mode">Marking Mode</Label>
                  <Select
                    value={markingMode}
                    onValueChange={(v) => setMarkingMode(v as MarkingMode)}
                  >
                    <SelectTrigger id="q-marking-mode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Automatic</SelectItem>
                      <SelectItem value="manual">Manual Educator Marking</SelectItem>
                      <SelectItem value="hybrid">Hybrid (Auto + Review Fallback)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="q-prompt">Question Prompt</Label>
                <Textarea
                  id="q-prompt"
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Enter clear assessment question wording..."
                />
              </div>

              {/* Options Section */}
              {(questionType === "single_choice" ||
                questionType === "multiple_choice" ||
                questionType === "multiple_response" ||
                questionType === "true_false" ||
                questionType === "listening_aural" ||
                questionType === "notation_interpretation") && (
                <div className="space-y-2 rounded-[2px] border border-border bg-card p-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium uppercase">
                      Answer Choices{" "}
                      {questionType === "multiple_response"
                        ? "(Select Correct Set)"
                        : "(Select Correct Answer)"}
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setOptions((prev) => [
                          ...prev,
                          {
                            optionLabel: `Choice ${prev.length + 1}`,
                            optionValue: `choice_${prev.length + 1}`,
                            sortOrder: prev.length,
                          },
                        ])
                      }
                    >
                      Add Option
                    </Button>
                  </div>

                  {options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      {questionType === "multiple_response" ? (
                        <Checkbox
                          checked={correctIndexes.includes(idx)}
                          onCheckedChange={(checked) => {
                            setCorrectIndexes((prev) =>
                              checked
                                ? [...new Set([...prev, idx])]
                                : prev.filter((i) => i !== idx),
                            );
                          }}
                          aria-label={`Mark option ${idx + 1} as correct`}
                        />
                      ) : (
                        <input
                          type="radio"
                          name="correct-option-idx"
                          checked={correctIndex === idx}
                          onChange={() => setCorrectIndex(idx)}
                          aria-label={`Mark option ${idx + 1} as correct`}
                        />
                      )}
                      <Input
                        value={opt.optionLabel}
                        onChange={(e) =>
                          setOptions((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    optionLabel: e.target.value,
                                    optionValue: e.target.value,
                                  }
                                : item,
                            ),
                          )
                        }
                        placeholder={`Option ${idx + 1} label`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {/* Music Grading Config & Accepted Text/Numeric Answers */}
              {markingMode !== "manual" && (
                <div className="space-y-3 rounded-[2px] border border-border bg-card p-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="q-music-domain">Music Grading Domain</Label>
                      <Select
                        value={musicDomain}
                        onValueChange={(v) => setMusicDomain(v as MusicGradingDomain)}
                      >
                        <SelectTrigger id="q-music-domain">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="text">Exact / Normalized Text</SelectItem>
                          <SelectItem value="pitch">Pitch & Spelling</SelectItem>
                          <SelectItem value="interval">Interval Quality & Size</SelectItem>
                          <SelectItem value="chord">Chord Pitch Set / Inversion</SelectItem>
                          <SelectItem value="rhythm">Rhythm Pattern</SelectItem>
                          <SelectItem value="key_signature">Key Signature</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="q-tolerance">Numeric Tolerance</Label>
                      <Input
                        id="q-tolerance"
                        type="number"
                        step="any"
                        value={tolerance}
                        onChange={(e) => setTolerance(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs">
                    <Label className="flex items-center gap-2">
                      <Checkbox
                        checked={partialCredit}
                        onCheckedChange={(c) => setPartialCredit(Boolean(c))}
                      />
                      Partial credit enabled
                    </Label>
                    <Label className="flex items-center gap-2">
                      <Checkbox
                        checked={allowEnharmonic}
                        onCheckedChange={(c) => setAllowEnharmonic(Boolean(c))}
                      />
                      Accept enharmonic equivalents
                    </Label>
                    <Label className="flex items-center gap-2">
                      <Checkbox
                        checked={requireOctave}
                        onCheckedChange={(c) => setRequireOctave(Boolean(c))}
                      />
                      Require octave number
                    </Label>
                    <Label className="flex items-center gap-2">
                      <Checkbox
                        checked={requireInversion}
                        onCheckedChange={(c) => setRequireInversion(Boolean(c))}
                      />
                      Enforce chord bass inversion
                    </Label>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="q-accepted">
                      Accepted Answers (one per line for text, pitch, numeric, or theory inputs)
                    </Label>
                    <Textarea
                      id="q-accepted"
                      rows={2}
                      value={acceptedAnswersRaw}
                      onChange={(e) => setAcceptedAnswersRaw(e.target.value)}
                      placeholder="e.g., G#4&#10;Perfect 5th"
                    />
                  </div>
                </div>
              )}

              {/* Notation & Listening Media */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2 rounded-[2px] border border-border bg-card p-3">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Staff Notation Example (Optional)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <Select
                      value={notationClef}
                      onValueChange={(v) =>
                        setNotationClef(v as "none" | "treble" | "bass" | "alto" | "tenor")
                      }
                    >
                      <SelectTrigger aria-label="Clef">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No staff</SelectItem>
                        <SelectItem value="treble">Treble</SelectItem>
                        <SelectItem value="bass">Bass</SelectItem>
                        <SelectItem value="alto">Alto</SelectItem>
                        <SelectItem value="tenor">Tenor</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      value={notationKeySig}
                      onChange={(e) => setNotationKeySig(e.target.value)}
                      placeholder="Key (e.g. D)"
                    />
                    <Input
                      value={notationTimeSig}
                      onChange={(e) => setNotationTimeSig(e.target.value)}
                      placeholder="Time (e.g. 4/4)"
                    />
                  </div>
                  <Input
                    value={notationChordsRaw}
                    onChange={(e) => setNotationChordsRaw(e.target.value)}
                    placeholder="Notes separated by | e.g. G4 B4 D5 | C4 E4 G4"
                  />
                  <Input
                    value={notationLabel}
                    onChange={(e) => setNotationLabel(e.target.value)}
                    placeholder="Caption / accessibility label"
                  />
                </div>

                <div className="space-y-2 rounded-[2px] border border-border bg-card p-3">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Listening Audio Example (Optional)
                  </p>
                  <Input
                    value={audioStepsRaw}
                    onChange={(e) => setAudioStepsRaw(e.target.value)}
                    placeholder="Synth steps separated by | e.g. C4 | G4"
                  />
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      value={audioBpm}
                      onChange={(e) => setAudioBpm(e.target.value)}
                      placeholder="BPM"
                      className="w-24"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-border px-3 py-1.5 text-xs hover:bg-muted">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAudio ? "Uploading..." : "Upload Audio"}
                      <input
                        type="file"
                        accept="audio/*"
                        className="sr-only"
                        onChange={(e) => void handleUploadAudio(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                  {uploadedAudioRef && (
                    <p className="truncate text-xs text-emerald-700">
                      Attached: {uploadedAudioRef.storageObjectPath}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="q-rubric">Educator Marking Rubric / Instructions</Label>
                  <Textarea
                    id="q-rubric"
                    rows={2}
                    value={rubric}
                    onChange={(e) => setRubric(e.target.value)}
                    placeholder="Breakdown of marks awarded for manual review..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="q-explanation">
                    Worked Explanation (Released Strictly After Close + Attempts)
                  </Label>
                  <Textarea
                    id="q-explanation"
                    rows={2}
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Step-by-step theoretical explanation..."
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => void handleSave("draft")}
            >
              Save Draft
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave("published")}>
              {saving ? "Saving..." : "Save & Publish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
