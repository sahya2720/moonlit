import { Platform } from 'react-native';
import type { LangCode, VoiceLangCode } from '@/types';

export const VOICE_LOCALE_BY_LANG: Record<LangCode, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

const LOCALE_PRIORITY: Record<LangCode, string[]> = {
  en: ['en-in', 'en-gb', 'en-us', 'en'],
  te: ['te-in', 'te'],
  hi: ['hi-in', 'hi'],
};

const VOICE_NAME_HINTS: Record<LangCode, string[]> = {
  en: ['english', 'india', 'heera', 'ravi', 'neerja', 'prabhat'],
  te: ['telugu', 'తెలుగు', 'shruti', 'mohan'],
  hi: ['hindi', 'हिन्दी', 'kalpana', 'hemant', 'swara', 'madhur', 'lekha'],
};

export const VOICE_LANG_OPTIONS: {
  code: VoiceLangCode;
  label: string;
  shortLabel: string;
}[] = [
  { code: 'auto', label: 'Auto', shortLabel: 'Auto' },
  { code: 'en', label: 'English', shortLabel: 'EN' },
  { code: 'te', label: 'తెలుగు', shortLabel: 'తెలుగు' },
  { code: 'hi', label: 'हिन्दी', shortLabel: 'हिन्दी' },
];

export interface SpeakProtocolOptions {
  text: string;
  lang: LangCode;
  rate?: number;
  apiBaseUrl?: string;
  allowBackendVoice?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}

export interface SpeakProtocolResult {
  supported: boolean;
  locale: string;
  matchedVoiceName?: string;
}

export function isWebSpeechSynthesisSupported(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

/**
 * Selects the closest browser SpeechSynthesisVoice for English (en-IN), Telugu (te-IN), or Hindi (hi-IN).
 */
export function resolveSpeechVoice(
  lang: LangCode,
  voices: SpeechSynthesisVoice[],
  preferLocal = false
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const normalized = voices.map((v) => ({
    voice: v,
    langTag: (v.lang || '').toLowerCase().replace('_', '-'),
    nameLow: (v.name || '').toLowerCase(),
    isLocal: Boolean(v.localService),
  }));

  const pickFromPool = (pool: typeof normalized): SpeechSynthesisVoice | null => {
    for (const target of LOCALE_PRIORITY[lang]) {
      const exact = pool.find((item) => item.langTag === target);
      if (exact) return exact.voice;

      const prefix = pool.find((item) => item.langTag.startsWith(`${target}-`) || item.langTag === target);
      if (prefix) return prefix.voice;
    }

    const byPrefix = pool.find((item) => item.langTag.startsWith(lang));
    if (byPrefix) return byPrefix.voice;

    const hints = VOICE_NAME_HINTS[lang];
    const byName = pool.find((item) => hints.some((h) => item.nameLow.includes(h)));
    return byName ? byName.voice : null;
  };

  if (preferLocal) {
    const localPool = normalized.filter((item) => item.isLocal);
    const localMatch = pickFromPool(localPool);
    if (localMatch) return localMatch;
  }

  return pickFromPool(normalized);
}

/**
 * Formats markdown tables, arrows, comparisons, and clinical unit abbreviations for clearer TTS reading.
 */
export function prepareTextForSpeech(text: string, lang: LangCode): string {
  const unitC =
    lang === 'te' ? ' డిగ్రీల సెల్సియస్ ' : lang === 'hi' ? ' डिग्री सेल्सियस ' : ' degrees Celsius ';
  const unitF =
    lang === 'te' ? ' డిగ్రీల ఫారెన్‌హీట్ ' : lang === 'hi' ? ' डिग्री फ़ारेनहाइट ' : ' degrees Fahrenheit ';
  const orWord = lang === 'te' ? ' లేదా ' : lang === 'hi' ? ' या ' : ' or ';

  return text
    .replace(/\((?:ESC|ANC|IMM|HBNC|NUT|NCD|CHD|SCP|VIS)-\d+(?:\.\d+)?(?:\s*(?:,|to)\s*(?:ESC|ANC|IMM|HBNC|NUT|NCD|CHD|SCP|VIS)-\d+(?:\.\d+)?)*\)/gi, '')
    .replace(/108\s*\/\s*102/g, `108${orWord}102`)
    .replace(/102\s*\/\s*108/g, `102${orWord}108`)
    .replace(/°\s*C\b/gi, unitC)
    .replace(/°\s*F\b/gi, unitF)
    .replace(/>=/g, lang === 'en' ? ' greater than or equal to ' : ' ')
    .replace(/<=/g, lang === 'en' ? ' less than or equal to ' : ' ')
    .replace(/→|->/g, ', ')
    .replace(/\|/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function loadBrowserVoices(timeoutMs = 250): Promise<SpeechSynthesisVoice[]> {
  if (!isWebSpeechSynthesisSupported()) return [];
  const synth = window.speechSynthesis;
  const current = synth.getVoices();
  if (current.length > 0) return current;

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener?.('voiceschanged', onVoices);
      resolve(synth.getVoices());
    };
    const onVoices = () => finish();
    synth.addEventListener?.('voiceschanged', onVoices);
    setTimeout(finish, timeoutMs);
  });
}

export async function inspectSpeechVoices(): Promise<{
  supported: boolean;
  voiceNames: Partial<Record<LangCode, string>>;
}> {
  if (!isWebSpeechSynthesisSupported()) {
    return { supported: false, voiceNames: {} };
  }
  const voices = await loadBrowserVoices();
  const voiceNames: Partial<Record<LangCode, string>> = {};
  for (const lang of ['en', 'te', 'hi'] as LangCode[]) {
    const v = resolveSpeechVoice(lang, voices);
    if (v) voiceNames[lang] = v.name;
  }
  return { supported: true, voiceNames };
}

let activeBackendPlayback: { audio: HTMLAudioElement; objectUrl: string; cancelled: boolean } | null = null;

export function stopProtocolSpeech(): void {
  if (activeBackendPlayback) {
    activeBackendPlayback.cancelled = true;
    try {
      activeBackendPlayback.audio.onplay = null;
      activeBackendPlayback.audio.onended = null;
      activeBackendPlayback.audio.onerror = null;
      activeBackendPlayback.audio.pause();
    } catch {
      // ignore audio pause errors
    }
    try {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(activeBackendPlayback.objectUrl);
      }
    } catch {
      // ignore URL cleanup errors
    }
    activeBackendPlayback = null;
  }
  if (!isWebSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speech cancel errors
  }
}

export function describeSpeechPlaybackError(lang: LangCode, errorCode?: string): string | null {
  if (errorCode === 'canceled' || errorCode === 'interrupted') return null;
  if (errorCode === 'not-allowed') {
    return 'Browser blocked automatic speech playback — tap Listen on the reply to play aloud.';
  }
  const locale = VOICE_LOCALE_BY_LANG[lang];
  if (lang === 'te' || lang === 'hi') {
    return `${locale} speech synthesis is unavailable in this browser/offline voice pack (Edge Online or mobile Google TTS provides ${locale}).`;
  }
  return `Unable to play ${locale} speech synthesis in this browser.`;
}

function findEnglishFallbackVoice(
  voices: SpeechSynthesisVoice[],
  failedVoiceName?: string
): SpeechSynthesisVoice | null {
  const candidates = voices.filter((v) => {
    if (failedVoiceName && v.name === failedVoiceName) return false;
    const tag = (v.lang || '').toLowerCase();
    return tag.startsWith('en');
  });
  const localFirst = candidates.find((v) => v.localService);
  return localFirst ?? candidates[0] ?? null;
}

export async function speakProtocolReply(opts: SpeakProtocolOptions): Promise<SpeakProtocolResult> {
  const locale = VOICE_LOCALE_BY_LANG[opts.lang];
  const spoken = prepareTextForSpeech(opts.text, opts.lang);
  if (!spoken) {
    return { supported: true, locale };
  }

  // Prefer offline backend Piper VITS ONNX audio for Telugu/Hindi when local server is available.
  const canTryBackendAudio =
    Platform.OS === 'web' &&
    (opts.lang === 'te' || opts.lang === 'hi') &&
    opts.allowBackendVoice !== false &&
    Boolean(opts.apiBaseUrl) &&
    typeof fetch === 'function' &&
    typeof Audio !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function';

  if (canTryBackendAudio && opts.apiBaseUrl) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
    try {
      const resp = await fetch(`${opts.apiBaseUrl}/api/voice/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: spoken,
          language: opts.lang,
          rate: opts.rate ?? 0.96,
        }),
        signal: ctrl?.signal,
      });
      if (resp.ok) {
        const blob = await resp.blob();
        if (blob && blob.size > 44) {
          stopProtocolSpeech();
          const objectUrl = URL.createObjectURL(blob);
          const audio = new Audio(objectUrl);
          const playbackState = { audio, objectUrl, cancelled: false };
          activeBackendPlayback = playbackState;

          const cleanup = () => {
            if (activeBackendPlayback === playbackState) {
              activeBackendPlayback = null;
            }
            try {
              URL.revokeObjectURL(objectUrl);
            } catch {
              // ignore revoke failures
            }
          };

          audio.onplay = () => {
            if (!playbackState.cancelled) opts.onStart?.();
          };
          audio.onended = () => {
            cleanup();
            if (!playbackState.cancelled) opts.onEnd?.();
          };
          audio.onerror = () => {
            cleanup();
            if (!playbackState.cancelled) {
              opts.onError?.(`Unable to play offline ${locale} audio.`);
            }
          };

          await audio.play();
          return {
            supported: true,
            locale,
            matchedVoiceName: `Piper Offline ONNX (${locale})`,
          };
        }
      }
    } catch (err) {
      const name = (err as { name?: string } | undefined)?.name ?? '';
      if (name === 'NotAllowedError') {
        opts.onError?.(`Browser blocked automatic ${locale} audio — tap Listen on the reply to play aloud.`);
        return { supported: true, locale };
      }
      // Fall through cleanly to browser SpeechSynthesis (e.g., mobile/Edge online or Android TTS).
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (!isWebSpeechSynthesisSupported()) {
    opts.onError?.('Text-to-speech requires the local offline backend or a browser with SpeechSynthesis.');
    return { supported: false, locale };
  }

  try {
    stopProtocolSpeech();
    const synth = window.speechSynthesis;

    // Keep synchronous fast-path when voices are already loaded so click gesture activation is preserved.
    const syncVoices = synth.getVoices();
    const voices = syncVoices.length > 0 ? syncVoices : await loadBrowserVoices();
    const preferLocal = typeof navigator !== 'undefined' && navigator.onLine === false;
    const matchedVoice = resolveSpeechVoice(opts.lang, voices, preferLocal);
    const rate = opts.rate ?? (opts.lang === 'en' ? 1.0 : 0.95);

    const dispatchUtterance = (
      voice: SpeechSynthesisVoice | null,
      fallbackLang: string,
      allowFallback: boolean
    ) => {
      const utter = new SpeechSynthesisUtterance(spoken);
      utter.lang = voice?.lang || fallbackLang;
      if (voice) {
        utter.voice = voice;
      }
      utter.rate = rate;
      utter.pitch = 1.0;

      utter.onstart = () => {
        opts.onStart?.();
      };
      utter.onend = () => {
        opts.onEnd?.();
      };
      utter.onerror = (ev) => {
        const errCode = (ev as { error?: string } | undefined)?.error;
        if (errCode === 'canceled' || errCode === 'interrupted') {
          opts.onEnd?.();
          return;
        }
        if (allowFallback && opts.lang === 'en' && errCode !== 'not-allowed') {
          const alt = findEnglishFallbackVoice(voices, voice?.name);
          if (alt || utter.lang.toLowerCase() === 'en-in') {
            dispatchUtterance(alt, alt?.lang || 'en-US', false);
            return;
          }
        }
        const msg = describeSpeechPlaybackError(opts.lang, errCode);
        if (msg) {
          opts.onError?.(msg);
        } else {
          opts.onEnd?.();
        }
      };

      synth.speak(utter);
      return utter.lang;
    };

    const usedLocale = dispatchUtterance(
      matchedVoice,
      matchedVoice ? matchedVoice.lang : preferLocal && opts.lang === 'en' ? 'en-US' : locale,
      true
    );

    return {
      supported: true,
      locale: usedLocale,
      matchedVoiceName: matchedVoice?.name,
    };
  } catch {
    opts.onError?.(`Unable to start ${locale} voice playback.`);
    return { supported: false, locale };
  }
}
