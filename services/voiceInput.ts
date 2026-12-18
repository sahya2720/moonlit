import { Platform } from 'react-native';

export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

export interface WebSpeechRecognitionAlternativeLike {
  transcript?: string;
}

export interface WebSpeechRecognitionResultLike {
  isFinal?: boolean;
  length?: number;
  [index: number]: WebSpeechRecognitionAlternativeLike | undefined;
}

export interface WebSpeechRecognitionEventLike {
  resultIndex?: number;
  results?: {
    length?: number;
    [index: number]: WebSpeechRecognitionResultLike | undefined;
  };
}

export interface SpeechRecognitionDelta {
  finalChunks: string[];
  newCommittedIdx: number;
  interimText: string;
}

/**
 * Extracts newly finalized speech chunks (respecting `resultIndex` so continuous
 * mode never repeats earlier phrases) alongside current unfinalized interim text.
 */
export function extractSpeechRecognitionDelta(
  ev: WebSpeechRecognitionEventLike | undefined,
  committedIdx: number
): SpeechRecognitionDelta {
  const results = ev?.results;
  const len = typeof results?.length === 'number' ? results.length : results ? Object.keys(results).length : 0;
  const start = Math.max(0, typeof ev?.resultIndex === 'number' ? ev.resultIndex : 0);
  const finalChunks: string[] = [];
  const interims: string[] = [];
  let nextCommitted = committedIdx;

  for (let i = start; i < len; i++) {
    const item = results?.[i];
    const txt = item?.[0]?.transcript?.trim();
    if (!txt) continue;
    if (item?.isFinal === true) {
      if (i > nextCommitted) {
        finalChunks.push(txt);
        nextCommitted = i;
      }
    } else if (item?.isFinal === false) {
      interims.push(txt);
    } else if (i > nextCommitted) {
      // Some older/non-standard SpeechRecognition mocks omit `isFinal`.
      if (len === 1) {
        finalChunks.push(txt);
        nextCommitted = i;
      } else {
        interims.push(txt);
      }
    }
  }

  return {
    finalChunks,
    newCommittedIdx: nextCommitted,
    interimText: interims.join(' ').trim(),
  };
}

/**
 * Computes audio duration in seconds from a base64-encoded PCM16 mono WAV payload.
 */
export function computeWavDurationSec(wavBase64: string): number {
  const cleaned = (wavBase64 || '').trim();
  if (!cleaned) return 0;
  try {
    const bin = atob(cleaned);
    if (bin.length <= 44) return 0;
    const byteRate =
      bin.charCodeAt(28) |
      (bin.charCodeAt(29) << 8) |
      (bin.charCodeAt(30) << 16) |
      (bin.charCodeAt(31) << 24);
    const payloadBytes = bin.length - 44;
    if (byteRate <= 0) return 0;
    return Math.round((payloadBytes / byteRate) * 100) / 100;
  } catch {
    return 0;
  }
}

export interface WebSpeechRecognitionErrorLike {
  error?: string;
  message?: string;
}

export interface WebSpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous?: boolean;
  maxAlternatives: number;
  onresult: ((e: WebSpeechRecognitionEventLike) => void) | null;
  onerror: ((e?: WebSpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export type SpeechRecognitionCtor = new () => WebSpeechRecognitionLike;

export interface WebVoicePrepResult {
  ready: boolean;
  SpeechCtor?: SpeechRecognitionCtor;
  permissionState: MicPermissionState;
  requestedPermission: boolean;
  notice?: string;
}

export function getWebSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export async function queryWebMicrophonePermission(): Promise<MicPermissionState> {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return 'unknown';
  try {
    const perms = (
      navigator as unknown as {
        permissions?: { query?: (desc: { name: string }) => Promise<{ state?: string }> };
      }
    ).permissions;
    if (!perms?.query) return 'unknown';
    const res = await perms.query({ name: 'microphone' });
    if (res?.state === 'granted' || res?.state === 'denied' || res?.state === 'prompt') {
      return res.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function describeSpeechRecognitionError(code?: string): string | null {
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission is blocked in your browser — click the site icon in the address bar, allow Microphone, and try again.';
    case 'network':
      return 'Browser voice dictation (Web SpeechRecognition) requires internet access in Chrome/Edge — offline typed queries still work with zero network.';
    case 'audio-capture':
      return 'No working microphone was detected on this device.';
    case 'no-speech':
      return 'No speech detected — tap the mic and speak clearly, or type your question.';
    default:
      return 'Voice dictation failed or microphone permission was unavailable.';
  }
}

/**
 * Inspects secure context, SpeechRecognition support, and browser microphone permission
 * without breaking mobile browsers or re-prompting when permission is already granted.
 */
export async function prepareWebSpeechRecognition(): Promise<WebVoicePrepResult> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return {
      ready: false,
      permissionState: 'unknown',
      requestedPermission: false,
      notice:
        'Voice dictation requires Web SpeechRecognition or a native speech build — type your question or tap a prompt below.',
    };
  }

  const win = window as unknown as {
    isSecureContext?: boolean;
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };

  if (win.isSecureContext === false) {
    return {
      ready: false,
      permissionState: 'denied',
      requestedPermission: false,
      notice:
        'Microphone access requires HTTPS or http://localhost in this browser. Open via localhost/HTTPS or type your question below.',
    };
  }

  const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!SpeechCtor) {
    return {
      ready: false,
      permissionState: 'unknown',
      requestedPermission: false,
      notice:
        'This browser does not support Web SpeechRecognition — use Chrome/Edge/mobile or type your question below.',
    };
  }

  const permState = await queryWebMicrophonePermission();
  if (permState === 'denied') {
    return {
      ready: false,
      permissionState: 'denied',
      requestedPermission: false,
      notice:
        'Microphone permission is currently blocked in browser Site Settings. Allow Microphone in the address bar and tap the mic again.',
    };
  }

  let requestedPermission = false;
  const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;

  // Only call getUserMedia to trigger the native browser prompt when state is 'prompt'.
  // If already 'granted' or unsupported ('unknown', e.g., Safari/mobile WebViews), go straight to SpeechRecognition.
  if (permState === 'prompt' && mediaDevices?.getUserMedia) {
    requestedPermission = true;
    try {
      const stream = await mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return {
        ready: true,
        SpeechCtor,
        permissionState: 'granted',
        requestedPermission,
      };
    } catch (err) {
      const errName = (err as { name?: string } | undefined)?.name ?? '';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        return {
          ready: false,
          permissionState: permState,
          requestedPermission,
          notice: 'No microphone hardware was found on this device. Connect a mic or type your question.',
        };
      }
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        return {
          ready: false,
          permissionState: 'denied',
          requestedPermission,
          notice:
            'Microphone permission was denied. Allow Microphone in your browser site settings or type your question below.',
        };
      }
      // On desktop setups without an exposed audio device or strict driver error, still let SpeechRecognition attempt or report cleanly
      return {
        ready: false,
        permissionState: permState,
        requestedPermission,
        notice: 'Unable to access microphone device on this browser. Check system mic settings or type your question.',
      };
    }
  }

  return {
    ready: true,
    SpeechCtor,
    permissionState: permState,
    requestedPermission,
  };
}

export interface OfflineVoiceStatus {
  offlineSttReady: boolean;
  offlineTtsReady: boolean;
  sttLanguages: string[];
  ttsLanguages: string[];
}

export interface OfflineMicStreamResult {
  ready: boolean;
  stream?: MediaStream;
  permissionState: MicPermissionState;
  requestedPermission: boolean;
  notice?: string;
}

export interface OfflineTranscribeResult {
  text: string;
  language: string;
  latencyMs: number;
  durationSec: number;
  engine: string;
  emptyAudio: boolean;
}

export function isOfflineAudioRecorderSupported(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const hasRecorder = typeof (window as unknown as { MediaRecorder?: unknown }).MediaRecorder !== 'undefined';
  const hasAudioCtx =
    typeof (window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown }).AudioContext !==
      'undefined' ||
    typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== 'undefined';
  const mediaDevs = navigator.mediaDevices as unknown as { getUserMedia?: unknown } | undefined;
  return Boolean(mediaDevs && typeof mediaDevs.getUserMedia === 'function' && hasRecorder && hasAudioCtx);
}

export function encodePcm16MonoWavBase64(
  samples: Float32Array,
  sourceSampleRate: number,
  targetSampleRate = 16000
): string {
  const safeRate = sourceSampleRate > 0 ? sourceSampleRate : targetSampleRate;
  let mono = samples;
  if (safeRate !== targetSampleRate && samples.length > 0) {
    const outLen = Math.max(1, Math.round((samples.length * targetSampleRate) / safeRate));
    const resampled = new Float32Array(outLen);
    const ratio = (samples.length - 1) / Math.max(1, outLen - 1);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = samples[idx] ?? 0;
      const s1 = samples[Math.min(samples.length - 1, idx + 1)] ?? s0;
      resampled[i] = s0 + (s1 - s0) * frac;
    }
    mono = resampled;
  }

  const dataLen = mono.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buf);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);

  let offset = 44;
  for (let i = 0; i < mono.length; i++) {
    const v = Math.max(-1, Math.min(1, mono[i] ?? 0));
    view.setInt16(offset, v < 0 ? v * 0x8000 : v * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function trimLeadingTrailingSilence(
  mono: Float32Array,
  sampleRate: number,
  threshold = 0.008,
  marginMs = 180
): Float32Array {
  if (mono.length === 0 || sampleRate <= 0) return mono;
  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < mono.length; i++) {
    if (Math.abs(mono[i] ?? 0) >= threshold) {
      firstIdx = i;
      break;
    }
  }
  if (firstIdx < 0) return mono;
  for (let i = mono.length - 1; i >= firstIdx; i--) {
    if (Math.abs(mono[i] ?? 0) >= threshold) {
      lastIdx = i;
      break;
    }
  }
  const margin = Math.round((sampleRate * marginMs) / 1000);
  const start = Math.max(0, firstIdx - margin);
  const end = Math.min(mono.length, lastIdx + margin + 1);
  return mono.subarray(start, end);
}

export async function decodeAudioBlobToWavBase64(blob: Blob): Promise<string> {
  const Ctor =
    (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
      .AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) {
    throw new Error('AudioContext is unavailable in this browser.');
  }
  const ctx = new Ctor();
  try {
    const arr = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    const chCount = decoded.numberOfChannels;
    const len = decoded.length;
    const mono = new Float32Array(len);
    for (let c = 0; c < chCount; c++) {
      const ch = decoded.getChannelData(c);
      for (let i = 0; i < len; i++) {
        mono[i] += ch[i] / chCount;
      }
    }
    const trimmed = trimLeadingTrailingSilence(mono, decoded.sampleRate);
    return encodePcm16MonoWavBase64(trimmed, decoded.sampleRate, 16000);
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Calibrates ambient noise for 300ms and stops recording only after a real
 * continuous post-speech pause (`silenceMs`, default 3.5s) so normal mid-sentence
 * breathing/thinking pauses do not cut off long clinical questions.
 */
export function attachSilenceAutoStop(
  stream: MediaStream,
  onPauseDetected: () => void,
  opts?: { silenceMs?: number; initialNoSpeechMs?: number; threshold?: number }
): () => void {
  const Ctor =
    typeof window !== 'undefined'
      ? (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
          .AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!Ctor) return () => {};

  const silenceMs = opts?.silenceMs ?? 3500;
  const initialNoSpeechMs = opts?.initialNoSpeechMs ?? 9000;
  const explicitThreshold = opts?.threshold;
  let cleaned = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let ctx: AudioContext | null = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (ctx) {
      const closing = ctx;
      ctx = null;
      void closing.close().catch(() => {});
    }
  };

  try {
    ctx = new Ctor();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const baselineSamples: number[] = [];
    let speechFrames = 0;
    let quietTicks = 0;
    let totalTicks = 0;

    timer = setInterval(() => {
      if (cleaned) return;
      totalTicks += 1;
      analyser.getByteTimeDomainData(samples);
      let sumSq = 0;
      for (let i = 0; i < samples.length; i++) {
        const centered = ((samples[i] ?? 128) - 128) / 128;
        sumSq += centered * centered;
      }
      const rms = Math.sqrt(sumSq / samples.length);

      // Measure first 300ms for ambient floor unless caller supplied fixed threshold
      if (explicitThreshold === undefined && totalTicks <= 3) {
        baselineSamples.push(rms);
        return;
      }

      const ambientMean =
        baselineSamples.length > 0
          ? baselineSamples.reduce((a, b) => a + b, 0) / baselineSamples.length
          : 0.004;
      const activeThreshold =
        explicitThreshold ?? Math.max(0.008, Math.min(0.035, ambientMean * 2.2));

      if (rms >= activeThreshold) {
        speechFrames += 1;
        quietTicks = 0;
      } else if (speechFrames >= 4) {
        quietTicks += 1;
        if (quietTicks * 100 >= silenceMs) {
          cleanup();
          onPauseDetected();
        }
      } else if (totalTicks * 100 >= initialNoSpeechMs) {
        cleanup();
        onPauseDetected();
      }
    }, 100);
  } catch {
    cleanup();
  }

  return cleanup;
}

export async function checkOfflineVoiceStatus(
  apiBaseUrl: string,
  timeoutMs = 1200
): Promise<OfflineVoiceStatus | null> {
  if (!apiBaseUrl || typeof fetch !== 'function') return null;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${apiBaseUrl}/api/voice/status`, {
      method: 'GET',
      signal: ctrl?.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as OfflineVoiceStatus;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function prepareWebMicrophoneCapture(): Promise<OfflineMicStreamResult> {
  if (!isOfflineAudioRecorderSupported()) {
    return {
      ready: false,
      permissionState: 'unknown',
      requestedPermission: false,
      notice: 'Offline browser audio recording requires HTTPS or http://localhost with microphone support.',
    };
  }
  const win = window as unknown as { isSecureContext?: boolean };
  if (win.isSecureContext === false) {
    return {
      ready: false,
      permissionState: 'denied',
      requestedPermission: false,
      notice:
        'Microphone access requires HTTPS or http://localhost in this browser. Open via localhost/HTTPS or type your question below.',
    };
  }
  const permState = await queryWebMicrophonePermission();
  if (permState === 'denied') {
    return {
      ready: false,
      permissionState: 'denied',
      requestedPermission: false,
      notice:
        'Microphone permission is currently blocked in browser Site Settings. Allow Microphone in the address bar and tap the mic again.',
    };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return {
      ready: true,
      stream,
      permissionState: 'granted',
      requestedPermission: permState === 'prompt',
    };
  } catch (err) {
    const errName = (err as { name?: string } | undefined)?.name ?? '';
    if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      return {
        ready: false,
        permissionState: permState,
        requestedPermission: true,
        notice: 'No microphone hardware was found on this device. Connect a mic or type your question.',
      };
    }
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
      return {
        ready: false,
        permissionState: 'denied',
        requestedPermission: true,
        notice:
          'Microphone permission was denied. Allow Microphone in your browser site settings or type your question below.',
      };
    }
    return {
      ready: false,
      permissionState: permState,
      requestedPermission: true,
      notice: 'Unable to access microphone device on this browser. Check system mic settings or type your question.',
    };
  }
}

export async function transcribeAudioViaBackend(
  apiBaseUrl: string,
  audioBase64: string,
  language: string,
  uiLanguage: string,
  timeoutMs = 25000
): Promise<OfflineTranscribeResult> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${apiBaseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, language, uiLanguage }),
      signal: ctrl?.signal,
    });
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(msg || `HTTP ${res.status}`);
    }
    return (await res.json()) as OfflineTranscribeResult;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
