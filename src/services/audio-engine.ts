import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/lib/supabase";

import type {
  ArtifactSignedUrlResponse,
  AudioEngineResult,
  AudioEngineService,
  AudioUploadOptions,
  AudioUploadResponse,
  CancelMusicJobResponse,
  CreateMusicJobRequest,
  InstrumentDiagnostics,
  MusicEngineCapabilities,
  MusicEngineHealth,
  MusicProcessingJob,
} from "./contracts";

export const DEFAULT_AUDIO_BUCKET = "sonora-audio";
export const DEFAULT_MAX_AUDIO_FILE_SIZE_BYTES = 100 * 1024 * 1024;
export const DEFAULT_MAX_VIDEO_FILE_SIZE_BYTES = 250 * 1024 * 1024;
export const DEFAULT_MAX_MIDI_FILE_SIZE_BYTES = 20 * 1024 * 1024;

export const SUPPORTED_AUDIO_EXTENSIONS = [
  ".wav",
  ".wave",
  ".mp3",
  ".flac",
  ".m4a",
  ".aac",
  ".ogg",
  ".oga",
  ".opus",
  ".webm",
] as const;

export const SUPPORTED_VIDEO_EXTENSIONS = [
  ".mp4",
  ".mov",
  ".webm",
  ".mkv",
  ".avi",
] as const;

export const SUPPORTED_MIDI_EXTENSIONS = [".mid", ".midi"] as const;

export const ALL_SUPPORTED_MEDIA_EXTENSIONS = [
  ...SUPPORTED_AUDIO_EXTENSIONS,
  ...SUPPORTED_VIDEO_EXTENSIONS,
  ...SUPPORTED_MIDI_EXTENSIONS,
] as const;

export const SUPPORTED_AUDIO_MIME_TYPES = [
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/vnd.wave",
  "audio/mpeg",
  "audio/mp3",
  "audio/flac",
  "audio/x-flac",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
  "audio/aacp",
  "audio/ogg",
  "application/ogg",
  "audio/opus",
  "audio/webm",
] as const;

export const SUPPORTED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "application/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "video/matroska",
  "video/x-msvideo",
  "video/avi",
  "video/msvideo",
] as const;

export const SUPPORTED_MIDI_MIME_TYPES = [
  "audio/midi",
  "audio/x-midi",
  "application/x-midi",
  "audio/mid",
] as const;

export interface MusicEngineEnvInput {
  VITE_MUSIC_ENGINE_URL?: string | undefined;
}

export type MusicEngineUrlValidationReason = "missing" | "invalid_url" | "supabase_url_rejected";

export interface MusicEngineUrlValidationResult {
  configured: boolean;
  url: string | null;
  reason: MusicEngineUrlValidationReason | null;
}

export interface AudioFilePrevalidationResult {
  valid: boolean;
  code?: string;
  message?: string;
  sanitizedFilename?: string;
}

function isSupabaseProjectHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, "");
  return normalized === "supabase.co" || normalized.endsWith(".supabase.co");
}

/**
 * Centralized validation for the ORGEKWO Audio & Music Processing Engine base URL.
 * Rejects missing, empty, malformed, or Supabase project (*.supabase.co) URLs cleanly.
 */
export function validateMusicEngineUrl(rawUrl: unknown): MusicEngineUrlValidationResult {
  if (typeof rawUrl !== "string") {
    return { configured: false, url: null, reason: "missing" };
  }

  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return { configured: false, url: null, reason: "missing" };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { configured: false, url: null, reason: "invalid_url" };
    }
    if (isSupabaseProjectHostname(parsed.hostname)) {
      return { configured: false, url: null, reason: "supabase_url_rejected" };
    }
    return { configured: true, url: trimmed, reason: null };
  } catch {
    return { configured: false, url: null, reason: "invalid_url" };
  }
}

export function getMusicEngineBaseUrl(env?: MusicEngineEnvInput): string | null {
  const metaEnv = import.meta.env as Record<string, string | undefined>;
  const raw =
    env !== undefined
      ? env.VITE_MUSIC_ENGINE_URL
      : (metaEnv["VITE_MUSIC_ENGINE_URL"] ??
         (typeof process !== "undefined" ? process.env?.["VITE_MUSIC_ENGINE_URL"] : undefined));
  return validateMusicEngineUrl(raw).url;
}

export function sanitizeAudioFilename(filename: string): string {
  const base = filename.trim().split(/[/\\]/).pop() ?? "recording.wav";
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  return cleaned || "recording.wav";
}

export function buildUserAudioObjectPath(
  userId: string,
  assetId: string,
  filename: string,
): string {
  const cleanUserId = userId.trim();
  const cleanAssetId = assetId.trim().replace(/[^A-Za-z0-9_-]/g, "");
  if (!cleanUserId || !cleanAssetId) {
    throw new Error("Both userId and assetId are required to build a private audio storage path.");
  }
  return `${cleanUserId}/uploads/${cleanAssetId}/${sanitizeAudioFilename(filename)}`;
}

export function validateAudioFileForUpload(
  file: Pick<File, "name" | "size" | "type">,
  maxSizeBytes: number = DEFAULT_MAX_AUDIO_FILE_SIZE_BYTES,
  allowedFormats?: readonly string[],
  mediaCategoryFilter?: "audio" | "video" | "midi" | "all",
): AudioFilePrevalidationResult {
  if (!file || file.size <= 0) {
    return {
      valid: false,
      code: "EMPTY_AUDIO_FILE",
      message: "Selected file is empty (0 bytes).",
    };
  }

  const sanitized = sanitizeAudioFilename(file.name);
  const dotIdx = sanitized.lastIndexOf(".");
  const ext = dotIdx >= 0 ? sanitized.slice(dotIdx).toLowerCase() : "";
  const normalizedMime = (file.type || "").split(";")[0]?.trim().toLowerCase() ?? "";

  const isMidi =
    ext === ".mid" ||
    ext === ".midi" ||
    normalizedMime === "audio/midi" ||
    normalizedMime === "audio/x-midi" ||
    normalizedMime === "application/x-midi";

  const isVideo =
    !isMidi &&
    (normalizedMime.startsWith("video/") ||
      ext === ".mp4" ||
      ext === ".mov" ||
      ext === ".mkv" ||
      ext === ".avi");

  if (isVideo) {
    const hasVideoSupport =
      mediaCategoryFilter === "video" ||
      mediaCategoryFilter === "all" ||
      (allowedFormats &&
        allowedFormats.some((f) => ["mp4", "mov", "mkv", "avi"].includes(f.toLowerCase())));

    if (!hasVideoSupport) {
      return {
        valid: false,
        code: "VIDEO_NOT_SUPPORTED",
        message:
          "Video uploads are not accepted in audio-only mode. Upload WAV, MP3, FLAC, M4A, AAC, OGG, or WebM audio.",
      };
    }
  }

  if (isMidi && mediaCategoryFilter === "audio") {
    return {
      valid: false,
      code: "MIDI_NOT_SUPPORTED_IN_AUDIO_MODE",
      message: "MIDI files must be uploaded in MIDI mode.",
    };
  }

  const effectiveMaxBytes = isVideo
    ? DEFAULT_MAX_VIDEO_FILE_SIZE_BYTES
    : isMidi
      ? DEFAULT_MAX_MIDI_FILE_SIZE_BYTES
      : maxSizeBytes;

  if (file.size > effectiveMaxBytes) {
    const categoryLabel = isVideo ? "Video" : isMidi ? "MIDI" : "Audio";
    const maxMb = Math.round(effectiveMaxBytes / (1024 * 1024));
    return {
      valid: false,
      code: isVideo
        ? "VIDEO_FILE_TOO_LARGE"
        : isMidi
          ? "MIDI_FILE_TOO_LARGE"
          : "AUDIO_FILE_TOO_LARGE",
      message: `${categoryLabel} file exceeds the maximum allowed size (${maxMb} MB).`,
    };
  }

  const allowedExtList: string[] = allowedFormats?.length
    ? allowedFormats.flatMap((fmt) => {
        const lower = fmt.toLowerCase();
        if (lower === "wav") return [".wav", ".wave"];
        if (lower === "ogg") return [".ogg", ".oga"];
        if (lower === "midi" || lower === "mid") return [".mid", ".midi"];
        return [`.${lower}`];
      })
    : [...ALL_SUPPORTED_MEDIA_EXTENSIONS];

  const allowedMimeList: readonly string[] = [
    ...SUPPORTED_AUDIO_MIME_TYPES,
    ...SUPPORTED_VIDEO_MIME_TYPES,
    ...SUPPORTED_MIDI_MIME_TYPES,
  ];

  const extAllowed = allowedExtList.includes(ext);
  const mimeAllowed = normalizedMime.length === 0 || allowedMimeList.includes(normalizedMime);

  const labelList = allowedFormats?.length
    ? allowedFormats.map((f) => f.toUpperCase()).join(", ")
    : "WAV, MP3, FLAC, M4A, AAC, OGG, OPUS, WebM, MP4, MOV, MKV, AVI, or MIDI";

  if (!extAllowed && !mimeAllowed) {
    return {
      valid: false,
      code: "UNSUPPORTED_AUDIO_FORMAT",
      message: `Unsupported audio file type. Please choose ${labelList}.`,
    };
  }
  if (ext && !extAllowed) {
    return {
      valid: false,
      code: "UNSUPPORTED_AUDIO_EXTENSION",
      message: `Unsupported file extension '${ext}'. Please choose ${labelList}.`,
    };
  }
  if (normalizedMime && !mimeAllowed) {
    return {
      valid: false,
      code: "UNSUPPORTED_AUDIO_MIME",
      message: `Unsupported audio MIME type '${normalizedMime}'.`,
    };
  }

  return {
    valid: true,
    sanitizedFilename: sanitized,
  };
}

interface BackendErrorEnvelope {
  error?: {
    code?: unknown;
    message?: unknown;
    retryable?: unknown;
    details?: unknown;
  };
  detail?: unknown;
  message?: unknown;
}

function extractStructuredErrorInfo(
  body: unknown,
  status: number,
  fallbackContext: "upload" | "request",
): {
  code: string;
  message: string;
  retryable: boolean;
  details?: Record<string, unknown>;
} {
  let code = `HTTP_${status}`;
  let message =
    fallbackContext === "upload"
      ? `Audio upload failed with HTTP ${status}.`
      : `Audio Processing Engine request failed with HTTP ${status}.`;
  let retryable = status >= 500 || status === 429;
  let details: Record<string, unknown> | undefined;

  if (body && typeof body === "object") {
    const record = body as BackendErrorEnvelope;
    if (record.error && typeof record.error === "object") {
      if (typeof record.error.code === "string" && record.error.code.trim()) {
        code = record.error.code;
      }
      if (typeof record.error.message === "string" && record.error.message.trim()) {
        message = record.error.message;
      }
      if (typeof record.error.retryable === "boolean") {
        retryable = record.error.retryable;
      }
      if (record.error.details && typeof record.error.details === "object") {
        details = record.error.details as Record<string, unknown>;
      }
    } else if (record.detail !== undefined) {
      if (typeof record.detail === "string" && record.detail.trim()) {
        message = record.detail.trim();
        if (message.toLowerCase().includes("boundary")) {
          code = "MALFORMED_MULTIPART_UPLOAD";
          message =
            "The upload request was rejected because the multipart boundary was missing or malformed. Please re-select the file and try again.";
        }
      } else if (Array.isArray(record.detail)) {
        code = "REQUEST_VALIDATION_ERROR";
        const msgs = record.detail
          .map((item) =>
            typeof item === "object" && item && "msg" in item ? String(item.msg) : "",
          )
          .filter(Boolean);
        if (msgs.length > 0) {
          message = `Validation error: ${msgs.join("; ")}`;
        }
      }
    } else if (typeof record.message === "string" && record.message.trim()) {
      message = record.message.trim();
    }
  }

  if (status === 400 && code === "HTTP_400") {
    message =
      "The upload request was rejected by the server (HTTP 400 Bad Request). Please verify that the file is not corrupted and try re-uploading.";
  }

  return { code, message, retryable, ...(details ? { details } : {}) };
}

async function parseErrorResponse(
  response: Response,
): Promise<Extract<AudioEngineResult<never>, { status: "error" }>> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // Non-JSON error response; keep fallback message
  }

  const extracted = extractStructuredErrorInfo(body, response.status, "request");
  return {
    status: "error",
    code: extracted.code,
    message: extracted.message,
    httpStatus: response.status,
    retryable: extracted.retryable,
    ...(extracted.details ? { details: extracted.details } : {}),
  };
}

function extractFilenameFromHeader(disposition: string | null, fallbackPath: string): string {
  if (disposition) {
    const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
    if (match?.[1]) {
      try {
        return decodeURIComponent(match[1].replace(/"/g, "").trim());
      } catch {
        return match[1].replace(/"/g, "").trim();
      }
    }
  }
  const parts = fallbackPath.split("/");
  return parts[parts.length - 1] || "artifact.bin";
}

export interface AudioEngineClientOptions {
  baseUrl?: string | null;
  getClient?: () => SupabaseClient | null;
  fetchImpl?: typeof fetch;
}

export function createAudioEngineService(
  options: AudioEngineClientOptions = {},
): AudioEngineService {
  const resolveBaseUrl = () =>
    options.baseUrl !== undefined
      ? validateMusicEngineUrl(options.baseUrl).url
      : getMusicEngineBaseUrl();
  const getClient = options.getClient ?? (() => supabase);
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  async function resolveAccessToken(
    forceRefresh = false,
  ): Promise<{ ok: true; token: string } | AudioEngineResult<never>> {
    const client = getClient();
    if (!client) {
      return {
        status: "unavailable",
        message: "Supabase authentication is not configured for ORGEKWO Audio Engine requests.",
      };
    }

    if (forceRefresh) {
      try {
        const { data: refreshData, error: refreshErr } = await client.auth.refreshSession();
        if (!refreshErr && refreshData.session?.access_token) {
          return { ok: true, token: refreshData.session.access_token };
        }
      } catch {
        // Fall back to getSession
      }
    }

    const { data, error } = await client.auth.getSession();
    if (error || !data.session?.access_token) {
      try {
        const { data: refreshData, error: refreshErr } = await client.auth.refreshSession();
        if (!refreshErr && refreshData.session?.access_token) {
          return { ok: true, token: refreshData.session.access_token };
        }
      } catch {
        // Fall through to error
      }
      return {
        status: "error",
        code: "SESSION_MISSING",
        message: "Sign in to submit or inspect private audio processing jobs.",
        httpStatus: 401,
        retryable: false,
      };
    }

    const expiresAt = data.session.expires_at;
    if (typeof expiresAt === "number") {
      const nowSec = Math.floor(Date.now() / 1000);
      if (expiresAt - nowSec < 60) {
        try {
          const { data: refreshData, error: refreshErr } = await client.auth.refreshSession();
          if (!refreshErr && refreshData.session?.access_token) {
            return { ok: true, token: refreshData.session.access_token };
          }
        } catch {
          // Keep current token if refresh fails
        }
      }
    }

    return { ok: true, token: data.session.access_token };
  }

  async function requestJson<T>(
    path: string,
    init: RequestInit & { requireAuth: boolean },
    isRetry = false,
  ): Promise<AudioEngineResult<T>> {
    const baseUrl = resolveBaseUrl();
    if (!baseUrl) {
      return {
        status: "unavailable",
        message: "ORGEKWO Audio Engine endpoint (VITE_MUSIC_ENGINE_URL) is not configured yet.",
      };
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (init.body !== undefined && !isFormData) {
      headers["Content-Type"] = "application/json";
    }

    if (init.requireAuth) {
      const auth = await resolveAccessToken();
      if (!("ok" in auth)) {
        return auth;
      }
      headers["Authorization"] = `Bearer ${auth.token}`;
    }

    const mergedHeaders: Record<string, string> = {
      ...headers,
      ...(init.headers as Record<string, string> | undefined),
    };
    if (isFormData) {
      for (const key of Object.keys(mergedHeaders)) {
        if (key.toLowerCase() === "content-type") {
          delete mergedHeaders[key];
        }
      }
    }

    try {
      const response = await fetchFn(`${baseUrl}${path}`, {
        ...init,
        headers: mergedHeaders,
      });

      if (!response.ok) {
        if (response.status === 401 && init.requireAuth && !isRetry) {
          const refreshed = await resolveAccessToken(true);
          if ("ok" in refreshed) {
            const retryHeaders = {
              ...mergedHeaders,
              Authorization: `Bearer ${refreshed.token}`,
            };
            const retryRes = await fetchFn(`${baseUrl}${path}`, {
              ...init,
              headers: retryHeaders,
            });
            if (retryRes.ok) {
              const data = (await retryRes.json()) as T;
              return { status: "ok", data };
            }
            return await parseErrorResponse(retryRes);
          }
        }
        return await parseErrorResponse(response);
      }

      const data = (await response.json()) as T;
      return { status: "ok", data };
    } catch (err) {
      return {
        status: "error",
        code: "NETWORK_ERROR",
        message:
          err instanceof Error
            ? `Unable to reach ORGEKWO Audio Engine: ${err.message}`
            : "Unable to reach ORGEKWO Audio Engine.",
        retryable: true,
      };
    }
  }

  return {
    isConfigured() {
      return Boolean(resolveBaseUrl());
    },

    getHealth() {
      return requestJson<MusicEngineHealth>("/health", {
        method: "GET",
        requireAuth: false,
      });
    },

    getCapabilities() {
      return requestJson<MusicEngineCapabilities>("/api/v1/capabilities", {
        method: "GET",
        requireAuth: false,
      });
    },

    getInstruments() {
      return requestJson<InstrumentDiagnostics>("/api/v1/instruments", {
        method: "GET",
        requireAuth: false,
      });
    },

    async uploadAudio(file: File, uploadOpts?: AudioUploadOptions) {
      const baseUrl = resolveBaseUrl();
      if (!baseUrl) {
        return {
          status: "unavailable",
          message: "ORGEKWO Audio Engine endpoint (VITE_MUSIC_ENGINE_URL) is not configured yet.",
        };
      }

      const auth = await resolveAccessToken();
      if (!("ok" in auth)) {
        return auth;
      }

      const formData = new FormData();
      formData.append("file", file, sanitizeAudioFilename(file.name));

      if (uploadOpts?.onProgress && !options.fetchImpl && typeof XMLHttpRequest !== "undefined") {
        return new Promise<AudioEngineResult<AudioUploadResponse>>((resolve) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", `${baseUrl}/api/v1/audio/upload`);
          xhr.setRequestHeader("Authorization", `Bearer ${auth.token}`);
          xhr.setRequestHeader("Accept", "application/json");

          xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable && evt.total > 0) {
              uploadOpts.onProgress?.(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
            }
          };

          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              try {
                uploadOpts.onProgress?.(100);
                const parsed = JSON.parse(xhr.responseText) as AudioUploadResponse;
                resolve({ status: "ok", data: parsed });
              } catch {
                resolve({
                  status: "error",
                  code: "INVALID_RESPONSE",
                  message: "Received an unreadable upload response from the ORGEKWO Audio Engine.",
                  httpStatus: xhr.status,
                  retryable: true,
                });
              }
              return;
            }

            let body: unknown;
            try {
              body = JSON.parse(xhr.responseText);
            } catch {
              // Ignore non-JSON response
            }
            const extracted = extractStructuredErrorInfo(body, xhr.status, "upload");
            resolve({
              status: "error",
              code: extracted.code,
              message: extracted.message,
              httpStatus: xhr.status,
              retryable: extracted.retryable,
              ...(extracted.details ? { details: extracted.details } : {}),
            });
          };

          xhr.onerror = () => {
            resolve({
              status: "error",
              code: "NETWORK_ERROR",
              message: "Network interruption while uploading audio to ORGEKWO Audio Engine.",
              retryable: true,
            });
          };

          xhr.send(formData);
        });
      }

      uploadOpts?.onProgress?.(20);
      const res = await requestJson<AudioUploadResponse>("/api/v1/audio/upload", {
        method: "POST",
        body: formData,
        requireAuth: true,
      });
      if (res.status === "ok") {
        uploadOpts?.onProgress?.(100);
      }
      return res;
    },

    createJob(request: CreateMusicJobRequest) {
      return requestJson<MusicProcessingJob>("/api/v1/jobs", {
        method: "POST",
        body: JSON.stringify(request),
        requireAuth: true,
      });
    },

    listJobs(limit: number = 25) {
      const clamped = Math.max(1, Math.min(100, Math.round(limit)));
      return requestJson<MusicProcessingJob[]>(`/api/v1/jobs?limit=${clamped}`, {
        method: "GET",
        requireAuth: true,
      });
    },

    getJob(jobId: string) {
      const trimmedId = jobId.trim();
      if (!trimmedId) {
        return Promise.resolve({
          status: "error",
          code: "VALIDATION_ERROR",
          message: "A valid job_id is required.",
          retryable: false,
        });
      }
      return requestJson<MusicProcessingJob>(`/api/v1/jobs/${encodeURIComponent(trimmedId)}`, {
        method: "GET",
        requireAuth: true,
      });
    },

    cancelJob(jobId: string, reason?: string) {
      const trimmedId = jobId.trim();
      if (!trimmedId) {
        return Promise.resolve({
          status: "error",
          code: "VALIDATION_ERROR",
          message: "A valid job_id is required.",
          retryable: false,
        });
      }
      return requestJson<CancelMusicJobResponse>(
        `/api/v1/jobs/${encodeURIComponent(trimmedId)}/cancel`,
        {
          method: "POST",
          body: JSON.stringify(reason ? { reason } : {}),
          requireAuth: true,
        },
      );
    },

    getArtifactSignedUrl(jobId: string, objectPath: string, expiresInSeconds: number = 300) {
      const trimmedId = jobId.trim();
      const trimmedPath = objectPath.trim();
      if (!trimmedId || !trimmedPath) {
        return Promise.resolve({
          status: "error",
          code: "VALIDATION_ERROR",
          message: "Both job_id and object_path are required.",
          retryable: false,
        });
      }
      return requestJson<ArtifactSignedUrlResponse>(
        `/api/v1/jobs/${encodeURIComponent(trimmedId)}/artifacts/signed-url`,
        {
          method: "POST",
          body: JSON.stringify({
            object_path: trimmedPath,
            expires_in_seconds: Math.max(60, Math.min(900, Math.round(expiresInSeconds))),
          }),
          requireAuth: true,
        },
      );
    },

    async downloadArtifactBlob(jobId: string, objectPath: string) {
      const baseUrl = resolveBaseUrl();
      if (!baseUrl) {
        return {
          status: "unavailable",
          message: "ORGEKWO Audio Engine endpoint (VITE_MUSIC_ENGINE_URL) is not configured yet.",
        };
      }
      const trimmedId = jobId.trim();
      const trimmedPath = objectPath.trim();
      if (!trimmedId || !trimmedPath) {
        return {
          status: "error",
          code: "VALIDATION_ERROR",
          message: "Both job_id and object_path are required.",
          retryable: false,
        };
      }

      const auth = await resolveAccessToken();
      if (!("ok" in auth)) {
        return auth;
      }

      const url = `${baseUrl}/api/v1/jobs/${encodeURIComponent(trimmedId)}/artifacts/download?object_path=${encodeURIComponent(trimmedPath)}`;
      try {
        let response = await fetchFn(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${auth.token}`,
          },
        });

        if (response.status === 401) {
          const refreshed = await resolveAccessToken(true);
          if ("ok" in refreshed) {
            response = await fetchFn(url, {
              method: "GET",
              headers: {
                Authorization: `Bearer ${refreshed.token}`,
              },
            });
          }
        }

        if (!response.ok) {
          return await parseErrorResponse(response);
        }

        const blob = await response.blob();
        const mimeType =
          response.headers.get("Content-Type") || blob.type || "application/octet-stream";
        const filename = extractFilenameFromHeader(
          response.headers.get("Content-Disposition"),
          trimmedPath,
        );
        return {
          status: "ok",
          data: {
            blob,
            filename,
            mimeType,
            objectPath: trimmedPath,
          },
        };
      } catch (err) {
        return {
          status: "error",
          code: "NETWORK_ERROR",
          message:
            err instanceof Error
              ? `Unable to download private artifact: ${err.message}`
              : "Unable to download private artifact.",
          retryable: true,
        };
      }
    },
  };
}

export const audioEngineService = createAudioEngineService();
