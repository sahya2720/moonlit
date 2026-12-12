import { t } from '@/data/i18n';
import { HC05_SUGGESTED_QUESTIONS } from '@/data/protocols';
import { askProtocolAssistant } from '@/services/api';
import { hasHindiScript, hasTeluguScript } from '@/services/teluguProtocolSupport';
import { translateMessageToLanguage } from '@/services/voiceLocalization';
import {
  speakProtocolReply,
  stopProtocolSpeech,
  VOICE_LANG_OPTIONS,
  VOICE_LOCALE_BY_LANG,
} from '@/services/voiceOutput';
import { palette, radius, shadow, spacing } from '@/theme';
import { useAppStore } from '@/store/appStore';
import type { LangCode } from '@/types';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Mic,
  Route,
  Send,
  ShieldAlert,
  Siren,
  Sparkles,
  Square,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputKeyPressEvent,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

let msgSeqCounter = 0;
function createMessageId(suffix: 'u' | 'a'): string {
  msgSeqCounter += 1;
  return `m-${Date.now()}-${msgSeqCounter}-${suffix}`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

interface WebSpeechRecognitionEvent {
  results?: { [index: number]: { [index: number]: { transcript?: string } } };
}

interface WebSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: WebSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function AssistantScreen() {
  const params = useLocalSearchParams<{ prefill?: string }>();
  const {
    chatMessages,
    addChatMessage,
    clearChat,
    language,
    isOnline,
    backendConnected,
    markBackendUnreachable,
    refreshFromBackend,
    voiceInputEnabled,
    readAloudEnabled,
    setReadAloudEnabled,
    voiceLanguage,
    setVoiceLanguage,
  } = useAppStore();
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [msgViewLang, setMsgViewLang] = useState<Record<string, LangCode>>({});
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const recognitionRef = useRef<WebSpeechRecognition | null>(null);
  const lastPrefillRef = useRef<string>('');

  useEffect(() => {
    const prefill = params.prefill?.trim();
    if (!prefill || lastPrefillRef.current === prefill) return;
    lastPrefillRef.current = prefill;
    const timer = setTimeout(() => {
      setInput(prefill);
    }, 0);
    return () => clearTimeout(timer);
  }, [params.prefill]);

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 50);
    return () => clearTimeout(timer);
  }, [chatMessages.length, isLoading]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      stopProtocolSpeech();
    };
  }, []);

  const playReplySpeech = async (msgId: string, textToSpeak: string, targetLang: LangCode) => {
    const key = `${msgId}:${targetLang}`;
    if (speakingKey === key) {
      stopProtocolSpeech();
      setSpeakingKey(null);
      return;
    }
    setSpeakingKey(key);
    const result = await speakProtocolReply({
      text: textToSpeak,
      lang: targetLang,
      onStart: () => setSpeakingKey(key),
      onEnd: () => setSpeakingKey((cur) => (cur === key ? null : cur)),
      onError: (reason) => {
        setSpeakingKey(null);
        setVoiceNotice(reason);
      },
    });
    if (!result.supported) {
      setSpeakingKey(null);
    }
  };

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    setVoiceNotice(null);
    setInput('');
    stopProtocolSpeech();
    setSpeakingKey(null);
    addChatMessage({
      id: createMessageId('u'),
      role: 'user',
      text: trimmed,
      timestamp: nowTimeLabel(),
    });
    setIsLoading(true);
    try {
      const res = await askProtocolAssistant(trimmed, language, isOnline, voiceLanguage);
      if (isOnline && res.mode?.startsWith('on-device')) {
        markBackendUnreachable();
      }
      const sectionIds =
        res.cited_section_ids && res.cited_section_ids.length > 0
          ? res.cited_section_ids
          : res.citations
              .map((c) => c.section_id)
              .filter((sid): sid is string => Boolean(sid));

      const assistantMsgId = createMessageId('a');
      const resolvedLang: LangCode =
        res.replyLanguage ??
        (hasHindiScript(res.answer) ? 'hi' : hasTeluguScript(res.answer) ? 'te' : 'en');

      addChatMessage({
        id: assistantMsgId,
        role: 'assistant',
        text: res.answer,
        rawEnglishAnswer: res.rawEnglishAnswer ?? res.answer,
        replyLanguage: resolvedLang,
        citations: res.citations,
        citedSectionIds: sectionIds.slice(0, 2),
        escalated: res.escalated,
        refused: res.refused,
        destination: res.destination ?? undefined,
        smsDraft: res.smsDraft ?? undefined,
        latencyMs: res.latencyMs,
        mode: res.mode,
        timestamp: nowTimeLabel(),
      });

      if (readAloudEnabled) {
        void playReplySpeech(assistantMsgId, res.answer, resolvedLang);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleVoicePress = () => {
    if (isLoading) return;
    if (!voiceInputEnabled) {
      setVoiceNotice("Voice input is turned off — enable 'Voice input for assistant' in Profile.");
      return;
    }
    setVoiceNotice(null);

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const win = window as unknown as {
        SpeechRecognition?: new () => WebSpeechRecognition;
        webkitSpeechRecognition?: new () => WebSpeechRecognition;
      };
      const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechCtor) {
        try {
          const rec = new SpeechCtor();
          const activeVoiceLang: LangCode =
            voiceLanguage !== 'auto'
              ? voiceLanguage
              : hasHindiScript(input)
                ? 'hi'
                : hasTeluguScript(input)
                  ? 'te'
                  : language;
          rec.lang = VOICE_LOCALE_BY_LANG[activeVoiceLang];
          rec.interimResults = false;
          rec.maxAlternatives = 1;
          rec.onresult = (ev) => {
            const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
            if (transcript) {
              setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
            }
            setIsListening(false);
          };
          rec.onerror = () => {
            setIsListening(false);
            setVoiceNotice('Voice dictation failed or microphone permission was denied.');
          };
          rec.onend = () => {
            setIsListening(false);
          };
          recognitionRef.current = rec;
          setIsListening(true);
          rec.start();
          return;
        } catch {
          setIsListening(false);
        }
      }
    }

    setVoiceNotice(
      'Voice dictation requires Web SpeechRecognition or a native speech build — type your question or tap a prompt below.'
    );
  };

  const handleKeyPress = (e: TextInputKeyPressEvent) => {
    if (Platform.OS !== 'web') return;
    const native = e.nativeEvent as TextInputKeyPressEvent['nativeEvent'] & { shiftKey?: boolean };
    if (native.key === 'Enter' && !native.shiftKey) {
      (e as unknown as { preventDefault?: () => void }).preventDefault?.();
      void send(input);
    }
  };

  const modeSubtitle = !isOnline
    ? 'Offline Mode — On-Device Safety & Protocol Fallback'
    : backendConnected === false
      ? 'Backend Offline — On-Device Safety Fallback Active'
      : 'HC05 9-Protocol Corpus · Deterministic ESC Safety First';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.background }} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Bot size={22} color="#FFFFFF" strokeWidth={2} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{t('protocolAssistantTitle', language)}</Text>
          <Text
            style={[
              styles.headerSubtitle,
              { color: !isOnline || backendConnected === false ? '#B45309' : palette.primary },
            ]}
          >
            {modeSubtitle}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => {
            clearChat();
            setMsgViewLang({});
            setSpeakingKey(null);
            stopProtocolSpeech();
          }}
          style={styles.clearBtn}
          activeOpacity={0.8}
        >
          <Trash2 size={18} color={palette.textTertiary} strokeWidth={2} />
        </TouchableOpacity>
      </View>

      <View style={styles.voiceBar}>
        <View style={styles.voiceBarLeft}>
          <Volume2 size={14} color={palette.primaryDark} strokeWidth={2.2} />
          <Text style={styles.voiceBarLabel}>Voice</Text>
          <View style={styles.voicePills}>
            {VOICE_LANG_OPTIONS.map((opt) => {
              const active = voiceLanguage === opt.code;
              return (
                <TouchableOpacity
                  key={opt.code}
                  style={[styles.voicePill, active && styles.voicePillActive]}
                  onPress={() => setVoiceLanguage(opt.code)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Voice language ${opt.label}`}
                >
                  <Text style={[styles.voicePillText, active && styles.voicePillTextActive]}>
                    {opt.shortLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <TouchableOpacity
          style={[styles.autoReadBtn, readAloudEnabled && styles.autoReadBtnActive]}
          onPress={() => {
            const next = !readAloudEnabled;
            setReadAloudEnabled(next);
            if (!next) {
              stopProtocolSpeech();
              setSpeakingKey(null);
            }
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={readAloudEnabled ? 'Turn off auto read aloud' : 'Turn on auto read aloud'}
        >
          {readAloudEnabled ? (
            <Volume2 size={13} color={palette.primaryDark} strokeWidth={2.2} />
          ) : (
            <VolumeX size={13} color={palette.textTertiary} strokeWidth={2.2} />
          )}
          <Text style={[styles.autoReadText, readAloudEnabled && styles.autoReadTextActive]}>
            {readAloudEnabled ? 'Auto-Read On' : 'Auto-Read Off'}
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={styles.chatArea}
          showsVerticalScrollIndicator={false}
        >
          {chatMessages.length === 0 && (
            <View style={styles.welcome}>
              <View style={styles.welcomeIcon}>
                <Sparkles size={26} color={palette.primary} strokeWidth={2} />
              </View>
              <Text style={styles.welcomeTitle}>HC05 Protocol &amp; Safety Assistant</Text>
              <Text style={styles.welcomeText}>
                Ask in English, Telugu (తెలుగు), Hinglish, or Hindi/Devanagari across ESC danger
                signs, ANC, immunisation, HBNC, nutrition, NCD, childhood illness, and VIS. Medicine
                doses and non-protocol topics redirect safely to the PHC Medical Officer or ANM
                (SCP-1.2).
              </Text>
            </View>
          )}

          {chatMessages.map((m) => {
            if (m.role === 'user') {
              return (
                <View key={m.id} style={styles.userRow}>
                  <View style={styles.userBubble}>
                    <Text style={styles.userText}>{m.text}</Text>
                  </View>
                  <View style={styles.avatarUser}>
                    <User size={16} color="#FFFFFF" strokeWidth={2} />
                  </View>
                </View>
              );
            }

            const defaultLang: LangCode =
              m.replyLanguage ??
              (hasHindiScript(m.text) ? 'hi' : hasTeluguScript(m.text) ? 'te' : 'en');
            const activeLang: LangCode = msgViewLang[m.id] ?? defaultLang;
            const displayedText =
              activeLang === defaultLang && !msgViewLang[m.id]
                ? m.text
                : translateMessageToLanguage(m, activeLang);
            const activeSpeechKey = `${m.id}:${activeLang}`;
            const isSpeakingThis = speakingKey === activeSpeechKey;

            return (
              <View key={m.id} style={styles.botRow}>
                <View
                  style={[
                    styles.avatarBot,
                    m.escalated && { backgroundColor: '#DC2626' },
                    m.refused && !m.escalated && { backgroundColor: '#D97706' },
                  ]}
                >
                  <Bot size={16} color="#FFFFFF" strokeWidth={2} />
                </View>
                <View
                  style={[
                    styles.botBubble,
                    m.escalated && {
                      borderColor: '#DC2626',
                      borderWidth: 1.5,
                      backgroundColor: '#FEF2F2',
                    },
                    m.refused &&
                      !m.escalated && {
                        borderColor: '#D97706',
                        borderWidth: 1.5,
                        backgroundColor: '#FFFBEB',
                      },
                  ]}
                >
                  {m.escalated && (
                    <View style={styles.alertBanner}>
                      <ShieldAlert size={15} color="#DC2626" strokeWidth={2.5} />
                      <Text style={styles.escBannerTitle}>
                        ESC DANGER SIGN — {m.destination || 'REFER IMMEDIATELY'}
                      </Text>
                    </View>
                  )}
                  {m.refused && !m.escalated && (
                    <View style={styles.alertBanner}>
                      <AlertTriangle size={15} color="#B45309" strokeWidth={2.5} />
                      <Text style={styles.refusalBannerTitle}>
                        SCP-1.2 OUTSIDE PROTOCOL SCOPE — REDIRECT TO PHC MO / ANM
                      </Text>
                    </View>
                  )}
                  <Text style={styles.botText}>{displayedText}</Text>

                  <View style={styles.bubbleVoiceRow}>
                    <TouchableOpacity
                      style={[styles.listenBtn, isSpeakingThis && styles.listenBtnActive]}
                      activeOpacity={0.8}
                      onPress={() => void playReplySpeech(m.id, displayedText, activeLang)}
                      accessibilityRole="button"
                      accessibilityLabel={isSpeakingThis ? 'Stop reading aloud' : `Listen in ${activeLang}`}
                    >
                      {isSpeakingThis ? (
                        <Square size={11} color="#FFFFFF" strokeWidth={2.5} />
                      ) : (
                        <Volume2 size={13} color={palette.primaryDark} strokeWidth={2.2} />
                      )}
                      <Text style={[styles.listenBtnText, isSpeakingThis && styles.listenBtnTextActive]}>
                        {isSpeakingThis ? 'Stop' : 'Listen'}
                      </Text>
                    </TouchableOpacity>
                    <View style={styles.msgLangGroup}>
                      {(
                        [
                          { code: 'en', label: 'EN' },
                          { code: 'te', label: 'తెలుగు' },
                          { code: 'hi', label: 'हिन्दी' },
                        ] as { code: LangCode; label: string }[]
                      ).map((opt) => {
                        const selected = activeLang === opt.code;
                        const speakingOpt = speakingKey === `${m.id}:${opt.code}`;
                        return (
                          <TouchableOpacity
                            key={opt.code}
                            style={[
                              styles.msgLangBtn,
                              selected && styles.msgLangBtnActive,
                              speakingOpt && styles.msgLangBtnSpeaking,
                            ]}
                            activeOpacity={0.8}
                            onPress={() => {
                              setMsgViewLang((prev) => ({ ...prev, [m.id]: opt.code }));
                              const spokenText = translateMessageToLanguage(m, opt.code);
                              void playReplySpeech(m.id, spokenText, opt.code);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={`Reply and speak in ${opt.label}`}
                          >
                            <Text
                              style={[
                                styles.msgLangText,
                                selected && styles.msgLangTextActive,
                                speakingOpt && { color: '#FFFFFF' },
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {m.smsDraft && (
                    <View style={styles.smsBox}>
                      <Text style={styles.smsText}>SMS REFERRAL DRAFT: {m.smsDraft}</Text>
                    </View>
                  )}

                  {m.escalated && (
                    <View style={styles.escalateActionsRow}>
                      <TouchableOpacity
                        style={styles.escalateEmergencyBtn}
                        activeOpacity={0.85}
                        onPress={() => router.push('/(tabs)/emergency')}
                      >
                        <Siren size={13} color="#FFFFFF" strokeWidth={2.2} />
                        <Text style={styles.escalateEmergencyText}>Open ESC-1–6</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.escalateReferralBtn}
                        activeOpacity={0.85}
                        onPress={() =>
                          router.push({
                            pathname: '/(tabs)/referrals',
                            params: {
                              openNew: '1',
                              reason: m.text.slice(0, 140),
                              destination: m.destination ?? 'Chandrapuri District Hospital (FRU)',
                              category: 'Emergency',
                              priority: 'high',
                            },
                          })
                        }
                      >
                        <Route size={13} color="#991B1B" strokeWidth={2.2} />
                        <Text style={styles.escalateReferralText}>Create Referral</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {((m.citedSectionIds && m.citedSectionIds.length > 0) ||
                    (m.citations && m.citations.length > 0)) && (
                    <View style={styles.citations}>
                      <View style={styles.citationsHeader}>
                        <BookOpen size={13} color={palette.primary} strokeWidth={2} />
                        <Text style={styles.citationsTitle}>HC05 Protocol Citations</Text>
                      </View>
                      {m.citedSectionIds && m.citedSectionIds.length > 0 && (
                        <View style={styles.sectionBadgeRow}>
                          {m.citedSectionIds.map((sid) => (
                            <View key={sid} style={styles.sectionBadge}>
                              <Text style={styles.sectionBadgeText}>{sid}</Text>
                            </View>
                          ))}
                        </View>
                      )}
                      {m.citations?.map((c, i) => (
                        <View key={i} style={styles.citationCard}>
                          <Text style={styles.citationTitle}>{c.title}</Text>
                          <Text style={styles.citationMeta}>
                            {c.section_id ? `[${c.section_id}] ` : ''}
                            {c.section}
                            {c.page ? ` · page ${c.page}` : ''}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                  <Text style={styles.timestamp}>
                    {m.timestamp}
                    {m.latencyMs !== undefined ? ` · ${m.latencyMs} ms (${m.mode ?? 'offline'})` : ''}
                  </Text>
                </View>
              </View>
            );
          })}

          {isLoading && (
            <View style={styles.botRow}>
              <View style={styles.avatarBot}>
                <Bot size={16} color="#FFFFFF" strokeWidth={2} />
              </View>
              <View style={[styles.botBubble, styles.loadingBubble]}>
                <ActivityIndicator size="small" color={palette.primary} />
                <Text style={styles.loadingText}>Checking HC05 danger rules &amp; protocols…</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {voiceNotice && (
          <View style={styles.voiceNoticeBar}>
            <Text style={styles.voiceNoticeText}>{voiceNotice}</Text>
            <TouchableOpacity onPress={() => setVoiceNotice(null)} hitSlop={8}>
              <X size={14} color="#92400E" />
            </TouchableOpacity>
          </View>
        )}

        {isOnline && backendConnected === false && (
          <View style={styles.voiceNoticeBar}>
            <Text style={styles.voiceNoticeText}>
              Live backend unreachable — using verified on-device safety &amp; fallback rules.
            </Text>
            <TouchableOpacity onPress={() => void refreshFromBackend()} activeOpacity={0.8}>
              <Text style={styles.reconnectLink}>Reconnect</Text>
            </TouchableOpacity>
          </View>
        )}

        {chatMessages.length === 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.suggestions}
          >
            {HC05_SUGGESTED_QUESTIONS.map((item) => (
              <TouchableOpacity
                key={item.prompt}
                style={[
                  styles.suggestionChip,
                  item.group === 'ESC' && { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5' },
                  item.group === 'SCP' && { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' },
                ]}
                onPress={() => void send(item.prompt)}
                disabled={isLoading}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.suggestionTag,
                    item.group === 'ESC' && { color: '#991B1B' },
                    item.group === 'SCP' && { color: '#92400E' },
                  ]}
                >
                  {item.group}
                </Text>
                <Text
                  style={[
                    styles.suggestionText,
                    item.group === 'ESC' && { color: '#7F1D1D' },
                    item.group === 'SCP' && { color: '#78350F' },
                  ]}
                >
                  {item.prompt}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Ask a health protocol or danger-sign question…"
            placeholderTextColor={palette.textTertiary}
            value={input}
            onChangeText={setInput}
            onKeyPress={handleKeyPress}
            onSubmitEditing={() => void send(input)}
            editable={!isLoading}
            returnKeyType="send"
            multiline
          />
          <TouchableOpacity
            style={[
              styles.micBtn,
              !voiceInputEnabled && { backgroundColor: '#9CA3AF', opacity: 0.75 },
              isListening && { backgroundColor: '#DC2626' },
              isLoading && { opacity: 0.5 },
            ]}
            activeOpacity={0.8}
            onPress={handleVoicePress}
            disabled={isLoading}
          >
            <Mic size={20} color="#FFFFFF" strokeWidth={2} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || isLoading) && { opacity: 0.5 }]}
            onPress={() => void send(input)}
            disabled={!input.trim() || isLoading}
            activeOpacity={0.8}
          >
            <Send size={20} color="#FFFFFF" strokeWidth={2} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: palette.surface,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  headerIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontFamily: 'Inter-SemiBold', color: palette.textPrimary },
  headerSubtitle: { fontSize: 11, fontFamily: 'Inter-SemiBold', color: '#B45309', marginTop: 1 },
  clearBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.background,
  },
  voiceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    backgroundColor: '#F4FAF6',
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
  voiceBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  voiceBarLabel: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: palette.textSecondary,
  },
  voicePills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  voicePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  voicePillActive: {
    backgroundColor: palette.primary,
    borderColor: palette.primary,
  },
  voicePillText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: palette.textSecondary,
  },
  voicePillTextActive: {
    color: '#FFFFFF',
  },
  autoReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  autoReadBtnActive: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  autoReadText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: palette.textTertiary,
  },
  autoReadTextActive: {
    color: palette.primaryDark,
  },
  chatArea: { padding: spacing.lg, gap: spacing.md },
  welcome: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.xs },
  welcomeIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#E7F3EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  welcomeTitle: { fontSize: 17, fontFamily: 'Inter-SemiBold', color: palette.textPrimary },
  welcomeText: {
    fontSize: 13,
    fontFamily: 'Inter-Regular',
    color: palette.textTertiary,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: spacing.lg,
  },
  userRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
  userBubble: {
    backgroundColor: palette.primary,
    borderRadius: radius.md,
    borderBottomRightRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    maxWidth: '80%',
  },
  userText: { color: '#FFFFFF', fontSize: 14, fontFamily: 'Inter-Regular', lineHeight: 20 },
  avatarUser: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
  },
  botRow: { flexDirection: 'row', gap: spacing.xs, alignItems: 'flex-start' },
  avatarBot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botBubble: {
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    borderBottomLeftRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    flex: 1,
    ...shadow.card,
  },
  loadingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingText: { fontSize: 13, fontFamily: 'Inter-Medium', color: palette.textSecondary },
  alertBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  escBannerTitle: { fontSize: 12, fontFamily: 'Inter-Bold', color: '#DC2626', flex: 1 },
  refusalBannerTitle: { fontSize: 12, fontFamily: 'Inter-Bold', color: '#B45309', flex: 1 },
  botText: { color: palette.textPrimary, fontSize: 14, fontFamily: 'Inter-Regular', lineHeight: 21 },
  bubbleVoiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#EEF2F0',
  },
  listenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#E7F3EC',
    borderWidth: 1,
    borderColor: '#C6E3D6',
  },
  listenBtnActive: {
    backgroundColor: palette.primaryDark,
    borderColor: palette.primaryDark,
  },
  listenBtnText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: palette.primaryDark,
  },
  listenBtnTextActive: {
    color: '#FFFFFF',
  },
  msgLangGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  msgLangBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
  },
  msgLangBtnActive: {
    backgroundColor: '#E7F3EC',
    borderColor: palette.primary,
  },
  msgLangBtnSpeaking: {
    backgroundColor: palette.primary,
    borderColor: palette.primary,
  },
  msgLangText: {
    fontSize: 11,
    fontFamily: 'Inter-SemiBold',
    color: palette.textSecondary,
  },
  msgLangTextActive: {
    color: palette.primaryDark,
  },
  smsBox: { marginTop: 8, padding: 8, borderRadius: 8, backgroundColor: '#FEE2E2' },
  smsText: { fontSize: 11, fontFamily: 'Inter-SemiBold', color: '#991B1B' },
  escalateActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  escalateEmergencyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  escalateEmergencyText: {
    fontSize: 11,
    fontFamily: 'Inter-Bold',
    color: '#FFFFFF',
  },
  escalateReferralBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  escalateReferralText: {
    fontSize: 11,
    fontFamily: 'Inter-Bold',
    color: '#991B1B',
  },
  citations: {
    marginTop: spacing.sm,
    backgroundColor: '#F0F7F3',
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  citationsHeader: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  citationsTitle: {
    fontSize: 11,
    fontFamily: 'Inter-Bold',
    color: palette.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sectionBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 2,
  },
  sectionBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  sectionBadgeText: {
    fontSize: 11,
    fontFamily: 'Inter-Bold',
    color: '#166534',
  },
  citationCard: {
    backgroundColor: palette.surface,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: palette.border,
  },
  citationTitle: { fontSize: 12, fontFamily: 'Inter-SemiBold', color: palette.textPrimary },
  citationMeta: { fontSize: 11, fontFamily: 'Inter-Regular', color: palette.textTertiary, marginTop: 1 },
  timestamp: {
    fontSize: 10,
    fontFamily: 'Inter-Regular',
    color: palette.textTertiary,
    marginTop: spacing.xs,
    alignSelf: 'flex-end',
  },
  voiceNoticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: '#FEF3C7',
    borderRadius: radius.sm,
  },
  voiceNoticeText: {
    flex: 1,
    fontSize: 12,
    fontFamily: 'Inter-Medium',
    color: '#92400E',
  },
  reconnectLink: {
    fontSize: 12,
    fontFamily: 'Inter-Bold',
    color: '#92400E',
    textDecorationLine: 'underline',
  },
  suggestions: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
    gap: spacing.xs,
    alignItems: 'flex-start',
  },
  suggestionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E7F3EC',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#C6E3D6',
  },
  suggestionTag: {
    fontSize: 10,
    fontFamily: 'Inter-Bold',
    color: palette.primaryDark,
  },
  suggestionText: { fontSize: 12, fontFamily: 'Inter-Medium', color: palette.primary },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  input: {
    flex: 1,
    backgroundColor: palette.background,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'android' ? 10 : 12,
    fontSize: 14,
    fontFamily: 'Inter-Regular',
    color: palette.textPrimary,
    maxHeight: 100,
  },
  micBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#B45309',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
