/**
 * Pure audio formatting, decibel conversion, and waveform peak extraction helpers.
 * Extracted as shared audio infrastructure for Practice Companion and Composition Studio.
 */

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "0:00";
  const totalSeconds = Math.floor(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatSecondsClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const MIDI_NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;

export function midiToNoteName(midi: number | null | undefined): string {
  if (midi == null || !Number.isFinite(midi)) return "—";
  const rounded = Math.round(midi);
  const name = MIDI_NOTE_NAMES[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return `${name}${octave}`;
}

export function formatDb(value: number | null | undefined, unit: string = "dB"): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)} ${unit}`;
}

export function formatPanLabel(pan: number): string {
  if (Math.abs(pan) < 0.04) return "Center";
  const pct = Math.round(Math.abs(pan) * 100);
  return pan < 0 ? `${pct}% L` : `${pct}% R`;
}

export function generateIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`.slice(0, 120);
}

/**
 * Downsamples a decoded AudioBuffer into normalized peak bars from actual PCM amplitudes.
 */
export function computeRealWaveformPeaks(buffer: AudioBuffer, barCount: number = 128): number[] {
  const channels = buffer.numberOfChannels;
  const totalSamples = buffer.length;
  if (channels === 0 || totalSamples === 0 || barCount <= 0) return [];

  const blockSize = Math.max(1, Math.floor(totalSamples / barCount));
  const peaks = new Array<number>(barCount).fill(0);

  for (let ch = 0; ch < channels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < barCount; i += 1) {
      const start = i * blockSize;
      const end = Math.min(totalSamples, start + blockSize);
      let maxVal = 0;
      const step = Math.max(1, Math.floor((end - start) / 64));
      for (let idx = start; idx < end; idx += step) {
        const abs = Math.abs(data[idx] ?? 0);
        if (abs > maxVal) maxVal = abs;
      }
      if (maxVal > peaks[i]!) {
        peaks[i] = maxVal;
      }
    }
  }

  const globalMax = Math.max(...peaks, 0.001);
  return peaks.map((p) => Math.max(0.03, Math.min(1, p / globalMax)));
}

export function dbToGainRatio(db: number): number {
  if (!Number.isFinite(db)) return 1.0;
  const ratio = Math.pow(10, db / 20);
  return Math.max(0, Math.min(1.5, Number(ratio.toFixed(2))));
}
