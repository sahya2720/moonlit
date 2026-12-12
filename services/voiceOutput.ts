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
  voices: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;

  const normalized = voices.map((v) => ({
    voice: v,
    langTag: (v.lang || '').toLowerCase().replace('_', '-'),
    nameLow: (v.name || '').toLowerCase(),
  }));

  for (const target of LOCALE_PRIORITY[lang]) {
    const exact = normalized.find((item) => item.langTag === target);
    if (exact) return exact.voice;

    const prefix = normalized.find((item) => item.langTag.startsWith(`${target}-`) || item.langTag === target);
    if (prefix) return prefix.voice;
  }

  const primaryPrefix = lang;
  const byPrefix = normalized.find((item) => item.langTag.startsWith(primaryPrefix));
  if (byPrefix) return byPrefix.voice;

  const hints = VOICE_NAME_HINTS[lang];
  const byName = normalized.find((item) => hints.some((h) => item.nameLow.includes(h)));
  return byName ? byName.voice : null;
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

export function stopProtocolSpeech(): void {
  if (!isWebSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speech cancel errors
  }
}

export async function speakProtocolReply(opts: SpeakProtocolOptions): Promise<SpeakProtocolResult> {
  const locale = VOICE_LOCALE_BY_LANG[opts.lang];
  if (!isWebSpeechSynthesisSupported()) {
    opts.onError?.('Text-to-speech requires a Web browser with SpeechSynthesis support.');
    return { supported: false, locale };
  }

  const spoken = prepareTextForSpeech(opts.text, opts.lang);
  if (!spoken) {
    return { supported: true, locale };
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const voices = await loadBrowserVoices();
    const matchedVoice = resolveSpeechVoice(opts.lang, voices);
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.lang = matchedVoice?.lang || locale;
    if (matchedVoice) {
      utter.voice = matchedVoice;
    }
    utter.rate = opts.rate ?? (opts.lang === 'en' ? 1.0 : 0.95);
    utter.pitch = 1.0;

    utter.onstart = () => {
      opts.onStart?.();
    };
    utter.onend = () => {
      opts.onEnd?.();
    };
    utter.onerror = () => {
      opts.onError?.(`Unable to play ${VOICE_LOCALE_BY_LANG[opts.lang]} voice in this browser.`);
    };

    synth.speak(utter);
    return {
      supported: true,
      locale: utter.lang,
      matchedVoiceName: matchedVoice?.name,
    };
  } catch {
    opts.onError?.(`Unable to start ${locale} voice playback.`);
    return { supported: false, locale };
  }
}
