import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Globe, Lock, Plus, Trash2, Unlock } from "lucide-react";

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
import { assessmentService } from "@/services";
import type {
  AssessmentSummaryRecord,
  EducatorClassOption,
  FeedbackReleasePolicy,
  QuestionRecord,
} from "@/services/contracts";

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface ExamBuilderPanelProps {
  isAdmin: boolean;
  refreshToken?: number;
  onSelectAssessment?: (assessmentId: string) => void;
}

export function ExamBuilderPanel({
  isAdmin,
  refreshToken = 0,
  onSelectAssessment,
}: ExamBuilderPanelProps) {
  const [assessments, setAssessments] = useState<AssessmentSummaryRecord[]>([]);
  const [classes, setClasses] = useState<EducatorClassOption[]>([]);
  const [availableQuestions, setAvailableQuestions] = useState<QuestionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [classId, setClassId] = useState<string>("platform");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [objectivesRaw, setObjectivesRaw] = useState("");
  const [level, setLevel] = useState<LevelId>("beginner");
  const [durationMinutes, setDurationMinutes] = useState("20");
  const [maxAttempts, setMaxAttempts] = useState("2");
  const [passScorePercent, setPassScorePercent] = useState("70");
  const [availableFrom, setAvailableFrom] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [originalDueAt, setOriginalDueAt] = useState<string | null>(null);
  const [deadlineOverrideReason, setDeadlineOverrideReason] = useState("");
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [feedbackPolicy, setFeedbackPolicy] = useState<FeedbackReleasePolicy>(
    "strict_after_close_and_attempts",
  );
  const [selectedItems, setSelectedItems] = useState<
    Array<{ questionId: string; prompt: string; points: number }>
  >([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    const [assessRes, classRes, qRes] = await Promise.all([
      assessmentService.listManagedAssessments(isAdmin),
      assessmentService.listEducatorClasses(),
      assessmentService.listQuestions({ status: "published" }),
    ]);

    if (assessRes.status === "ok") setAssessments(assessRes.data);
    else setErrorMsg(assessRes.message);

    if (classRes.status === "ok") {
      setClasses(classRes.data);
      if (!isAdmin && classRes.data[0]) {
        setClassId(classRes.data[0].id);
      }
    }

    if (qRes.status === "ok") setAvailableQuestions(qRes.data);
    setLoading(false);
  }, [isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshToken]);

  const openCreateDialog = () => {
    setEditingId(null);
    setClassId(isAdmin ? "platform" : (classes[0]?.id ?? ""));
    setTitle("");
    setDescription("");
    setInstructions("");
    setObjectivesRaw("");
    setLevel("beginner");
    setDurationMinutes("20");
    setMaxAttempts("2");
    setPassScorePercent("70");
    setAvailableFrom("");
    setDueAt("");
    setOriginalDueAt(null);
    setDeadlineOverrideReason("");
    setRandomizeQuestions(false);
    setShuffleOptions(true);
    setFeedbackPolicy("strict_after_close_and_attempts");
    setSelectedItems([]);
    setDialogOpen(true);
  };

  const openEditDialog = async (assessmentId: string) => {
    setErrorMsg(null);
    const res = await assessmentService.getAssessmentDetail(assessmentId);
    if (res.status !== "ok") {
      setErrorMsg(res.message);
      return;
    }
    const d = res.data;
    setEditingId(d.id);
    setClassId(d.classId ?? "platform");
    setTitle(d.title);
    setDescription(d.description);
    setInstructions(d.instructions);
    setObjectivesRaw(d.learningObjectives.join("\n"));
    setLevel(d.level);
    setDurationMinutes(d.durationMinutes != null ? String(d.durationMinutes) : "");
    setMaxAttempts(d.maxAttempts != null ? String(d.maxAttempts) : "");
    setPassScorePercent(String(d.passScorePercent));
    setAvailableFrom(toDatetimeLocalValue(d.availableFrom));
    setDueAt(toDatetimeLocalValue(d.dueAt));
    setOriginalDueAt(d.dueAt);
    setDeadlineOverrideReason("");
    setRandomizeQuestions(d.randomizeQuestions);
    setShuffleOptions(d.shuffleOptions);
    setFeedbackPolicy(d.feedbackReleasePolicy);
    setSelectedItems(
      d.questions.map((item) => ({
        questionId: item.questionId,
        prompt: item.question.prompt,
        points: item.points,
      })),
    );
    setDialogOpen(true);
  };

  const addQuestionToExam = (q: QuestionRecord) => {
    if (selectedItems.some((item) => item.questionId === q.id)) return;
    setSelectedItems((prev) => [...prev, { questionId: q.id, prompt: q.prompt, points: q.points }]);
  };

  const moveItem = (idx: number, delta: -1 | 1) => {
    setSelectedItems((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const a = copy[idx];
      const b = copy[target];
      if (!a || !b) return prev;
      copy[idx] = b;
      copy[target] = a;
      return copy;
    });
  };

  const nextDueAtIso = dueAt ? new Date(dueAt).toISOString() : null;
  const isDeadlineShortenedAddedOrCleared = Boolean(
    editingId &&
    ((originalDueAt && !nextDueAtIso) ||
      (!originalDueAt && nextDueAtIso) ||
      (originalDueAt && nextDueAtIso && Date.parse(nextDueAtIso) < Date.parse(originalDueAt))),
  );

  const handleSave = async (publishNow: boolean) => {
    if (!title.trim()) {
      setErrorMsg("Examination title is required.");
      return;
    }
    if (!isAdmin && (!classId || classId === "platform")) {
      setErrorMsg("Lecturers must select an active class they own before saving an exam.");
      return;
    }
    if (isDeadlineShortenedAddedOrCleared && isAdmin && !deadlineOverrideReason.trim()) {
      setErrorMsg(
        "Provide an administrative audit reason before adding, shortening, or clearing a deadline.",
      );
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    if (editingId && isAdmin && isDeadlineShortenedAddedOrCleared) {
      const deadlineRes = await assessmentService.updateAssessmentDeadline(
        editingId,
        nextDueAtIso,
        deadlineOverrideReason.trim(),
      );
      if (deadlineRes.status !== "ok") {
        setSaving(false);
        setErrorMsg(deadlineRes.message);
        return;
      }
      setOriginalDueAt(nextDueAtIso);
    }

    const res = await assessmentService.saveAssessment({
      ...(editingId ? { id: editingId } : {}),
      classId: classId === "platform" ? null : classId,
      title: title.trim(),
      description: description.trim(),
      instructions: instructions.trim(),
      learningObjectives: objectivesRaw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
      level,
      durationMinutes: durationMinutes ? Number.parseInt(durationMinutes, 10) : null,
      maxAttempts: maxAttempts ? Number.parseInt(maxAttempts, 10) : null,
      passScorePercent: Number.parseFloat(passScorePercent) || 70,
      availableFrom: availableFrom ? new Date(availableFrom).toISOString() : null,
      dueAt: nextDueAtIso,
      randomizeQuestions,
      shuffleOptions,
      feedbackReleasePolicy: feedbackPolicy,
      items: selectedItems.map((it, idx) => ({
        questionId: it.questionId,
        points: it.points,
        sortOrder: idx,
      })),
    });

    if (res.status !== "ok") {
      setSaving(false);
      setErrorMsg(res.message);
      return;
    }

    if (publishNow) {
      const pubRes = await assessmentService.setAssessmentStatus(res.data.id, "published");
      if (pubRes.status !== "ok") {
        setSaving(false);
        setErrorMsg(pubRes.message);
        return;
      }
    }

    setSaving(false);
    setDialogOpen(false);
    await loadAll();
  };

  const handleStatusChange = async (id: string, status: "draft" | "published" | "archived") => {
    const res = await assessmentService.setAssessmentStatus(id, status);
    if (res.status === "ok") {
      await loadAll();
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleExplanationOverride = async (a: AssessmentSummaryRecord) => {
    const res = await assessmentService.toggleAssessmentExplanationRelease(
      a.id,
      !a.adminExplanationsReleased,
    );
    if (res.status === "ok") {
      await loadAll();
    } else {
      setErrorMsg(res.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? "Manage platform-wide examinations and inspect class assessments."
              : "Build and schedule examinations strictly for the classes you teach."}
          </p>
        </div>
        <Button
          type="button"
          onClick={openCreateDialog}
          disabled={!isAdmin && classes.length === 0}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          New Examination
        </Button>
      </div>

      {!isAdmin && classes.length === 0 && !loading && (
        <div className="rounded-[2px] border border-border bg-paper p-4 text-xs text-muted-foreground">
          Create or own an active class in Classes before authoring class examinations.
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-[2px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading examinations...</p>
      ) : (
        <div className="divide-y divide-border rounded-[2px] border border-border bg-paper">
          {assessments.map((a) => (
            <div key={a.id} className="flex flex-wrap items-start justify-between gap-4 p-4">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={a.status === "published" ? "secondary" : "outline"}>
                    {a.status}
                  </Badge>
                  <Badge variant="outline">{a.level}</Badge>
                  {a.classId === null ? (
                    <Badge className="bg-primary text-primary-foreground">
                      <Globe className="mr-1 h-3 w-3" />
                      Platform Examination
                    </Badge>
                  ) : (
                    <Badge variant="outline">{a.className ?? "Class Examination"}</Badge>
                  )}
                </div>
                <h3 className="font-serif text-lg font-medium text-foreground">{a.title}</h3>
                <p className="text-xs text-muted-foreground">
                  {a.questionCount ?? 0} questions · {a.totalPoints ?? 0} total marks ·{" "}
                  {a.durationMinutes ? `${a.durationMinutes} min` : "Untimed"} ·{" "}
                  {a.maxAttempts ? `${a.maxAttempts} attempts max` : "Unlimited attempts"}
                  {a.dueAt ? ` · Closes ${new Date(a.dueAt).toLocaleString()}` : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onSelectAssessment && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onSelectAssessment(a.id)}
                  >
                    Analytics & Attempts
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleExplanationOverride(a)}
                  title="Override explanation release for exams lacking a close date or after manual review"
                >
                  {a.adminExplanationsReleased ? (
                    <>
                      <Unlock className="mr-1 h-3.5 w-3.5 text-emerald-700" />
                      Explanations Open
                    </>
                  ) : (
                    <>
                      <Lock className="mr-1 h-3.5 w-3.5" />
                      Solutions Gated
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void openEditDialog(a.id)}
                >
                  Configure
                </Button>
                {a.status !== "published" ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleStatusChange(a.id, "published")}
                  >
                    Publish
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleStatusChange(a.id, "archived")}
                  >
                    Archive
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Examination Builder Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Configure Examination" : "Create Examination"}</DialogTitle>
            <DialogDescription>
              Assign timing, availability window, randomization, attempt limits, and question mark
              allocations.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ex-scope">Scope / Cohort</Label>
                <Select value={classId} onValueChange={setClassId}>
                  <SelectTrigger id="ex-scope">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {isAdmin && (
                      <SelectItem value="platform">
                        Platform-wide (Independent Learners & All Students)
                      </SelectItem>
                    )}
                    {classes.map((cls) => (
                      <SelectItem key={cls.id} value={cls.id}>
                        {cls.name} ({cls.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ex-level">Stage Level</Label>
                <Select value={level} onValueChange={(v) => setLevel(v as LevelId)}>
                  <SelectTrigger id="ex-level">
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
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ex-title">Examination Title</Label>
              <Input
                id="ex-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Midterm Harmony & Voice-Leading Examination"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ex-desc">Description</Label>
                <Textarea
                  id="ex-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ex-instr">Candidate Instructions</Label>
                <Textarea
                  id="ex-instr"
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ex-obj">Learning Objectives (one per line)</Label>
              <Textarea
                id="ex-obj"
                rows={2}
                value={objectivesRaw}
                onChange={(e) => setObjectivesRaw(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-5">
              <div className="space-y-1">
                <Label htmlFor="ex-dur">Duration (min)</Label>
                <Input
                  id="ex-dur"
                  type="number"
                  min={1}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ex-att">Max Attempts</Label>
                <Input
                  id="ex-att"
                  type="number"
                  min={1}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ex-pass">Pass %</Label>
                <Input
                  id="ex-pass"
                  type="number"
                  min={0}
                  max={100}
                  value={passScorePercent}
                  onChange={(e) => setPassScorePercent(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ex-from">Opens At</Label>
                <Input
                  id="ex-from"
                  type="datetime-local"
                  value={availableFrom}
                  onChange={(e) => setAvailableFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ex-due">Closes At (Due)</Label>
                <Input
                  id="ex-due"
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                />
              </div>
            </div>

            {isAdmin && isDeadlineShortenedAddedOrCleared && (
              <div className="space-y-1.5 rounded-[2px] border border-amber-500/40 bg-amber-500/5 p-3">
                <Label htmlFor="ex-deadline-reason">
                  Deadline Override Audit Reason (Required)
                </Label>
                <Input
                  id="ex-deadline-reason"
                  value={deadlineOverrideReason}
                  onChange={(e) => setDeadlineOverrideReason(e.target.value)}
                  placeholder="e.g., Cohort extension adjustment approved by Academic Board"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-6 rounded-[2px] border border-border bg-card px-4 py-3 text-xs">
              <Label className="flex items-center gap-2">
                <Checkbox
                  checked={randomizeQuestions}
                  onCheckedChange={(c) => setRandomizeQuestions(Boolean(c))}
                />
                Randomize question order per attempt
              </Label>
              <Label className="flex items-center gap-2">
                <Checkbox
                  checked={shuffleOptions}
                  onCheckedChange={(c) => setShuffleOptions(Boolean(c))}
                />
                Shuffle choice options per attempt
              </Label>
            </div>

            {/* Selected Questions & Marks */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2 rounded-[2px] border border-border bg-card p-3">
                <p className="text-xs font-medium uppercase text-muted-foreground">
                  Selected Exam Questions ({selectedItems.length})
                </p>
                {selectedItems.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Add published questions from the bank on the right.
                  </p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto">
                    {selectedItems.map((it, idx) => (
                      <div
                        key={it.questionId}
                        className="flex items-center gap-2 rounded-[2px] border border-border bg-paper p-2 text-xs"
                      >
                        <span className="font-mono text-muted-foreground">{idx + 1}.</span>
                        <span className="min-w-0 flex-1 truncate">{it.prompt}</span>
                        <Input
                          type="number"
                          min={1}
                          className="h-7 w-16 font-mono text-xs"
                          aria-label={`Marks for question ${idx + 1}`}
                          value={it.points}
                          onChange={(e) => {
                            const val = Math.max(1, Number.parseInt(e.target.value, 10) || 1);
                            setSelectedItems((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, points: val } : row)),
                            );
                          }}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => moveItem(idx, -1)}
                          aria-label="Move up"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => moveItem(idx, 1)}
                          aria-label="Move down"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setSelectedItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove question"
                        >
                          <Trash2 className="h-3 w-3 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-[2px] border border-border bg-card p-3">
                <p className="text-xs font-medium uppercase text-muted-foreground">
                  Published Bank ({availableQuestions.length})
                </p>
                <div className="max-h-56 space-y-1.5 overflow-y-auto">
                  {availableQuestions.map((q) => {
                    const alreadyAdded = selectedItems.some((s) => s.questionId === q.id);
                    return (
                      <div
                        key={q.id}
                        className="flex items-center justify-between gap-2 rounded-[2px] border border-border bg-paper px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-foreground">{q.prompt}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {q.level} · {q.topic} · {q.points}m
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={alreadyAdded}
                          onClick={() => addQuestionToExam(q)}
                        >
                          {alreadyAdded ? "Added" : "Add"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => void handleSave(false)}
            >
              Save Draft
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave(true)}>
              {saving ? "Saving..." : "Save & Publish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
