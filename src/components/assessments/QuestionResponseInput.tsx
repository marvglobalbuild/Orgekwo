import { Piano } from "@/components/music/Piano";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import type {
  AssessmentResponsePayload,
  QuestionGradingConfig,
  StudioQuestionType,
} from "@/lib/music/assessment-grading";
import type { QuestionOptionRecord } from "@/services/contracts";

interface QuestionResponseInputProps {
  questionId: string;
  questionType: StudioQuestionType;
  gradingConfig: QuestionGradingConfig;
  options: QuestionOptionRecord[];
  selectedOptionId: string | null;
  responsePayload: AssessmentResponsePayload | null;
  disabled?: boolean;
  onChange: (next: {
    selectedOptionId: string | null;
    responsePayload: AssessmentResponsePayload | null;
  }) => void;
}

export function QuestionResponseInput({
  questionId,
  questionType,
  gradingConfig,
  options,
  selectedOptionId,
  responsePayload,
  disabled = false,
  onChange,
}: QuestionResponseInputProps) {
  const payload = responsePayload ?? {};
  const isChoice =
    questionType === "single_choice" ||
    questionType === "multiple_choice" ||
    questionType === "true_false" ||
    ((questionType === "listening_aural" || questionType === "notation_interpretation") &&
      options.length > 0);

  if (isChoice && options.length > 0) {
    return (
      <fieldset disabled={disabled} className="space-y-2.5">
        <legend className="sr-only">Choose one answer option</legend>
        <RadioGroup
          value={selectedOptionId ?? ""}
          onValueChange={(val) => {
            const matched = options.find((o) => o.id === val);
            onChange({
              selectedOptionId: val,
              responsePayload: matched ? { selectedOptionValue: matched.optionValue } : null,
            });
          }}
          className="space-y-2"
        >
          {options.map((opt, idx) => {
            const inputId = `q-${questionId}-opt-${opt.id}`;
            const active = selectedOptionId === opt.id;
            return (
              <Label
                key={opt.id}
                htmlFor={inputId}
                className={`flex cursor-pointer items-center gap-3 rounded-[2px] border px-4 py-3 text-sm transition-colors ${
                  active
                    ? "border-primary bg-primary/8 text-foreground"
                    : "border-border bg-card text-foreground hover:border-foreground/40"
                }`}
              >
                <RadioGroupItem id={inputId} value={opt.id} />
                <span className="font-mono text-xs text-muted-foreground">
                  {String.fromCharCode(65 + idx)}.
                </span>
                <span className="flex-1 leading-relaxed">{opt.optionLabel}</span>
              </Label>
            );
          })}
        </RadioGroup>
      </fieldset>
    );
  }

  if (questionType === "multiple_response") {
    const selectedSet = new Set(payload.selectedOptionIds ?? []);
    const toggleId = (optId: string) => {
      const next = new Set(selectedSet);
      if (next.has(optId)) next.delete(optId);
      else next.add(optId);
      onChange({
        selectedOptionId: null,
        responsePayload: { selectedOptionIds: [...next] },
      });
    };

    return (
      <fieldset disabled={disabled} className="space-y-2.5">
        <legend className="text-xs font-medium text-muted-foreground">
          Select all matching answers
        </legend>
        {options.map((opt, idx) => {
          const checked = selectedSet.has(opt.id);
          const inputId = `q-${questionId}-chk-${opt.id}`;
          return (
            <Label
              key={opt.id}
              htmlFor={inputId}
              className={`flex cursor-pointer items-center gap-3 rounded-[2px] border px-4 py-3 text-sm transition-colors ${
                checked
                  ? "border-primary bg-primary/8 text-foreground"
                  : "border-border bg-card text-foreground hover:border-foreground/40"
              }`}
            >
              <Checkbox id={inputId} checked={checked} onCheckedChange={() => toggleId(opt.id)} />
              <span className="font-mono text-xs text-muted-foreground">
                {String.fromCharCode(65 + idx)}.
              </span>
              <span className="flex-1 leading-relaxed">{opt.optionLabel}</span>
            </Label>
          );
        })}
      </fieldset>
    );
  }

  if (questionType === "numeric_structured") {
    const numVal = payload.number != null ? String(payload.number) : "";
    return (
      <div className="space-y-2">
        <Label htmlFor={`q-${questionId}-num`} className="text-sm font-medium">
          Numeric Answer
          {gradingConfig.unit ? ` (${gradingConfig.unit})` : ""}
        </Label>
        <Input
          id={`q-${questionId}-num`}
          type="number"
          step="any"
          disabled={disabled}
          value={numVal}
          onChange={(e) => {
            const raw = e.target.value;
            onChange({
              selectedOptionId: null,
              responsePayload: raw === "" ? null : { number: raw, text: raw },
            });
          }}
          placeholder="Enter numeric value"
          className="max-w-xs font-mono"
        />
        {gradingConfig.tolerance != null && gradingConfig.tolerance > 0 && (
          <p className="text-xs text-muted-foreground">
            Accepted numeric tolerance: +/- {gradingConfig.tolerance}
          </p>
        )}
      </div>
    );
  }

  if (
    questionType === "written_explanation" ||
    questionType === "manual_response" ||
    questionType === "free_response"
  ) {
    const textVal = payload.text ?? "";
    return (
      <div className="space-y-2">
        <Label htmlFor={`q-${questionId}-essay`} className="text-sm font-medium">
          Written Response (Educator Marked)
        </Label>
        <Textarea
          id={`q-${questionId}-essay`}
          disabled={disabled}
          rows={5}
          value={textVal}
          onChange={(e) => {
            const val = e.target.value;
            onChange({
              selectedOptionId: null,
              responsePayload: val.trim().length === 0 && val.length === 0 ? null : { text: val },
            });
          }}
          placeholder="Write your full theoretical analysis or musical explanation..."
        />
      </div>
    );
  }

  const textVal = payload.text ?? payload.answer ?? "";
  const showInteractivePiano =
    gradingConfig.musicDomain === "pitch" ||
    gradingConfig.musicDomain === "note" ||
    gradingConfig.musicDomain === "chord" ||
    questionType === "note_entry" ||
    questionType === "chord_entry";

  const activeNotes = textVal
    .split(/[\s,;]+/)
    .map((tok) => tok.trim())
    .filter((tok) => /^[A-Ga-g][#b]{0,2}\d$/.test(tok));

  const appendPianoNote = (note: string) => {
    if (disabled) return;
    if (gradingConfig.musicDomain === "chord" || questionType === "chord_entry") {
      const tokens = textVal.trim().split(/\s+/).filter(Boolean);
      const next = tokens.includes(note)
        ? tokens.filter((t) => t !== note).join(" ")
        : [...tokens, note].join(" ");
      onChange({
        selectedOptionId: null,
        responsePayload: next ? { text: next } : null,
      });
    } else {
      onChange({
        selectedOptionId: null,
        responsePayload: { text: note },
      });
    }
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor={`q-${questionId}-short`} className="text-sm font-medium">
          Your Answer
        </Label>
        <Input
          id={`q-${questionId}-short`}
          type="text"
          disabled={disabled}
          value={textVal}
          onChange={(e) => {
            const val = e.target.value;
            onChange({
              selectedOptionId: null,
              responsePayload: val.length === 0 ? null : { text: val },
            });
          }}
          placeholder={
            gradingConfig.musicDomain === "pitch"
              ? "e.g., F#4 or Gb4"
              : gradingConfig.musicDomain === "interval"
                ? "e.g., P5 or Major 3rd ascending"
                : gradingConfig.musicDomain === "rhythm"
                  ? "e.g., h q q"
                  : gradingConfig.musicDomain === "chord"
                    ? "e.g., G B D F"
                    : "Enter answer"
          }
        />
      </div>

      {showInteractivePiano && !disabled && (
        <div className="space-y-1.5 rounded-[2px] border border-border bg-paper p-3">
          <p className="text-xs text-muted-foreground">
            Optional keyboard helper — click keys to populate notation input (accidentals can be
            edited directly above).
          </p>
          <Piano
            activeNotes={new Set(activeNotes)}
            showLabels
            onNoteStart={appendPianoNote}
            onNoteEnd={() => undefined}
            className="max-w-xl"
          />
        </div>
      )}
    </div>
  );
}
