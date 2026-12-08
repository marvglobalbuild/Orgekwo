import { useEffect, useState } from "react";
import { Loader2, Play, Volume2 } from "lucide-react";

import {
  Staff,
  type StaffChord,
  type StaffClef,
  type StaffDuration,
} from "@/components/music/Staff";
import { Button } from "@/components/ui/button";
import { usePiano, type PhraseStep } from "@/lib/music/usePiano";
import { assessmentService } from "@/services";
import type { QuestionAudioSpec, QuestionNotationSpec } from "@/services/contracts";

function toScientificPitch(token: string): string {
  const trimmed = token.trim();
  const vex = /^([a-gA-G])([#b]{0,2})\/(\d)$/.exec(trimmed);
  if (vex) {
    return `${vex[1]!.toUpperCase()}${vex[2] ?? ""}${vex[3]}`;
  }
  return trimmed;
}

function toStaffChords(notation: QuestionNotationSpec): StaffChord[] {
  const raw = notation.chords ?? [];
  if (raw.length === 0) return [];
  const defaultDuration: StaffDuration = raw.length === 1 ? "w" : raw.length <= 2 ? "h" : "q";
  return raw.map((group) => ({
    keys: group.map(toScientificPitch),
    duration: defaultDuration,
  }));
}

interface QuestionMediaDisplayProps {
  notationData: QuestionNotationSpec | null;
  audioData: QuestionAudioSpec | null;
  compact?: boolean;
}

export function QuestionMediaDisplay({
  notationData,
  audioData,
  compact = false,
}: QuestionMediaDisplayProps) {
  const { playPhrase, status: audioStatus } = usePiano();
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isPlayingSynth, setIsPlayingSynth] = useState(false);

  const storagePath = audioData?.storageObjectPath ?? null;
  const storageBucket = audioData?.storageBucket ?? undefined;

  useEffect(() => {
    let active = true;
    setSignedUrl(null);
    setUrlError(null);
    if (!storagePath) return undefined;

    assessmentService
      .resolveListeningAudioUrl({
        storageObjectPath: storagePath,
        ...(storageBucket ? { storageBucket } : {}),
      })
      .then((res) => {
        if (!active) return;
        if (res.status === "ok") {
          setSignedUrl(res.data);
        } else {
          setUrlError(res.message);
        }
      });

    return () => {
      active = false;
    };
  }, [storagePath, storageBucket]);

  if (!notationData && !audioData) return null;

  const handlePlaySynthesizedPrompt = () => {
    const rawSteps = audioData?.steps ?? [];
    if (rawSteps.length === 0) return;

    let cursor = 0;
    const phrase: PhraseStep[] = rawSteps.map((s) => {
      const dur = s.durationSeconds && s.durationSeconds > 0 ? s.durationSeconds : 0.75;
      const step: PhraseStep = {
        notes: s.notes.map(toScientificPitch),
        at: cursor,
        duration: dur,
      };
      cursor += dur + 0.08;
      return step;
    });

    setIsPlayingSynth(true);
    playPhrase(phrase, (activeStep) => {
      if (activeStep === null) {
        setIsPlayingSynth(false);
      }
    });
  };

  return (
    <div className="space-y-3">
      {notationData && (
        <div className="rounded-[2px] border border-border bg-paper p-3">
          {notationData.label && (
            <p className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {notationData.label}
            </p>
          )}
          <Staff
            clef={(notationData.clef ?? "treble") as StaffClef}
            keySignature={notationData.keySignature}
            timeSignature={notationData.timeSignature}
            chords={toStaffChords(notationData)}
            height={compact ? 110 : 136}
            label={notationData.label ?? "Musical notation example"}
          />
        </div>
      )}

      {audioData && (
        <div className="flex flex-wrap items-center gap-3 rounded-[2px] border border-border bg-card px-4 py-3">
          <Volume2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">Listening Example</p>
            <p className="text-xs text-muted-foreground">
              {storagePath
                ? "Uploaded audio recording"
                : `${audioData.steps?.length ?? 0} phrase step${(audioData.steps?.length ?? 0) === 1 ? "" : "s"}${audioData.tempoBpm ? ` at ${audioData.tempoBpm} BPM` : ""}`}
            </p>
          </div>

          {signedUrl ? (
            <audio
              controls
              src={signedUrl}
              preload="none"
              className="h-9 max-w-full"
              aria-label="Examination listening prompt audio"
            />
          ) : audioData.steps && audioData.steps.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePlaySynthesizedPrompt}
              disabled={audioStatus === "loading"}
            >
              {audioStatus === "loading" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="mr-1.5 h-3.5 w-3.5" />
              )}
              {isPlayingSynth ? "Replay Audio Prompt" : "Play Audio Prompt"}
            </Button>
          ) : urlError ? (
            <span className="text-xs text-destructive">{urlError}</span>
          ) : null}
        </div>
      )}
    </div>
  );
}
