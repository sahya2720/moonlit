import { fetchDailyBriefing, runClinicalAgentApi } from '@/services/api';
import { useAppStore } from '@/store/appStore';
import { palette, radius, shadow, spacing } from '@/theme';
import type { AgentProposedAction } from '@/types';
import { router, usePathname } from 'expo-router';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Maximize2,
  Send,
  ShieldAlert,
  Sparkles,
  User,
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
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';

const QUICK_PROMPTS = [
  { label: 'Today Briefing', query: '__BRIEFING__' },
  { label: 'ANC Schedule', query: 'What is the ANC checkup schedule?' },
  { label: 'MUAC Rules', query: 'What are the MUAC thresholds for SAM and MAM?' },
  { label: 'Newborn Danger', query: 'Newborn not feeding and chest indrawing' },
  { label: 'Child Fever', query: 'When to refer a child with fever?' },
];

function timeNow(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function FloatingAgentChatbot() {
  const pathname = usePathname();
  const { width, height } = useWindowDimensions();
  const isWide = width >= 900;

  const {
    language,
    voiceLanguage,
    isOnline,
    activeAsha,
    areaScope,
    scopedHouseholds,
    chatMessages,
    addChatMessage,
    addVisit,
    addReferral,
  } = useAppStore();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedHouseholdId, setSelectedHouseholdId] = useState<string | undefined>(undefined);
  const [expandedTrace, setExpandedTrace] = useState<Record<string, boolean>>({});
  const [confirmedActions, setConfirmedActions] = useState<Record<string, boolean>>({});

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [chatMessages.length, loading, open]);

  // Hide floating widget on the dedicated full-screen assistant tab
  if (pathname.includes('/assistant')) {
    return null;
  }

  const activeHousehold = selectedHouseholdId
    ? scopedHouseholds.find((h) => h.id === selectedHouseholdId)
    : undefined;

  const confirmAction = (action: AgentProposedAction) => {
    if (confirmedActions[action.id]) return;
    const p = action.payload || {};
    if (action.type === 'schedule_visit') {
      addVisit({
        id: `VIS-CHAT-${Date.now()}`,
        householdId: p.householdId || activeHousehold?.id || 'HH-0001',
        householdName: activeHousehold?.familyName || p.memberName || 'Household',
        village: p.village || activeHousehold?.village || activeAsha.villages[0] || 'Kondapur',
        patientName: p.memberName || activeHousehold?.members[0]?.name || 'Household Member',
        type: 'General Follow-up',
        priority: p.priority === 'high' ? 'high' : 'medium',
        time: 'Today',
        completed: false,
        notes: p.reason || action.description,
      });
    } else if (action.type === 'create_referral') {
      addReferral({
        id: `REF-CHAT-${Date.now()}`,
        patientName: p.patientName || activeHousehold?.members[0]?.name || 'Patient',
        age: Number(p.age) || 0,
        householdId: p.householdId || activeHousehold?.id,
        village: p.village || activeHousehold?.village || activeAsha.villages[0] || 'Kondapur',
        reason: p.reason || action.title,
        category: p.category || 'Emergency',
        priority: 'high',
        status: isOnline ? 'pending' : 'queued',
        destination: p.destination || 'District Hospital (108 Ambulance)',
        createdAt: new Date().toISOString().slice(0, 10),
        summary: p.smsDraft,
      });
    }
    setConfirmedActions((prev) => ({ ...prev, [action.id]: true }));
  };

  const sendMessage = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || loading) return;

    const isBriefing = trimmed === '__BRIEFING__';
    const userDisplay = isBriefing ? 'Give me today’s shift briefing' : trimmed;
    setInput('');
    addChatMessage({
      id: `u-${Date.now()}`,
      role: 'user',
      text: userDisplay,
      timestamp: timeNow(),
    });
    setLoading(true);

    try {
      if (isBriefing) {
        const village = areaScope === 'my_villages' ? activeAsha.villages[0] : undefined;
        const b = await fetchDailyBriefing(village, language);
        addChatMessage({
          id: `a-${Date.now()}`,
          role: 'assistant',
          text:
            b?.narrative ||
            'Unable to reach backend for live shift briefing. Check Visits tab for your offline daily schedule.',
          agentSteps: b
            ? [
                {
                  tool: 'analyze_daily_cohort',
                  status: 'done',
                  summary: `Scanned ${b.counts.totalDue} due visits (${b.counts.highPriority} urgent) across ${b.scopeVillage}.`,
                  latencyMs: b.latencyMs,
                },
              ]
            : undefined,
          mode: b?.mode || 'offline',
          latencyMs: b?.latencyMs,
          timestamp: timeNow(),
        });
        return;
      }

      const res = await runClinicalAgentApi({
        question: trimmed,
        language,
        voiceLanguage,
        householdId: activeHousehold?.id,
        memberName: activeHousehold?.members[0]?.name,
      });

      addChatMessage({
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.answer,
        escalated: res.escalated,
        refused: res.refused,
        destination: res.destination ?? undefined,
        citations: res.citations,
        agentSteps: res.steps,
        proposedActions: res.proposedActions,
        vitalFlags: res.vitalFlags,
        householdContextSummary: res.householdContext?.summary,
        mode: res.mode,
        latencyMs: res.latencyMs,
        timestamp: timeNow(),
      });
    } finally {
      setLoading(false);
    }
  };

  if (!open) {
    return (
      <TouchableOpacity
        style={[styles.fab, !isWide && styles.fabMobile]}
        onPress={() => setOpen(true)}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel="Open Agentic AI Chatbot"
      >
        <Sparkles size={18} color="#FFFFFF" strokeWidth={2.2} />
        <Text style={styles.fabText}>AI Agent</Text>
      </TouchableOpacity>
    );
  }

  const panelHeight = Math.min(height * 0.72, 580);
  const panelWidth = isWide ? 400 : Math.min(width - 24, 400);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[
        styles.panelWrap,
        !isWide && styles.panelWrapMobile,
        { width: panelWidth, height: panelHeight },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerIcon}>
            <Bot size={16} color="#FFFFFF" strokeWidth={2.2} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Swasthya Agentic AI
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              Safety-Gated Clinical Triage · {isOnline ? 'Hybrid' : 'Offline'}
            </Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.openTabBtn}
            onPress={() => {
              const draft = input.trim();
              setOpen(false);
              router.push({
                pathname: '/(tabs)/assistant',
                params: {
                  ...(activeHousehold ? { householdId: activeHousehold.id } : {}),
                  ...(activeHousehold?.members[0]?.name
                    ? { memberName: activeHousehold.members[0].name }
                    : {}),
                  ...(draft ? { prefill: draft } : {}),
                },
              });
            }}
            accessibilityRole="button"
            accessibilityLabel="Open full Assistant tab"
          >
            <Maximize2 size={13} color="#FFFFFF" />
            <Text style={styles.openTabBtnText}>Assistant</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setOpen(false)}
            accessibilityLabel="Close chatbot"
          >
            <X size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Optional 1-tap household context selector */}
      {scopedHouseholds.length > 0 && (
        <View style={styles.contextStrip}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <TouchableOpacity
              style={[styles.ctxChip, !selectedHouseholdId && styles.ctxChipActive]}
              onPress={() => setSelectedHouseholdId(undefined)}
            >
              <Text style={[styles.ctxText, !selectedHouseholdId && styles.ctxTextActive]}>
                General
              </Text>
            </TouchableOpacity>
            {scopedHouseholds.slice(0, 6).map((hh) => {
              const active = selectedHouseholdId === hh.id;
              return (
                <TouchableOpacity
                  key={hh.id}
                  style={[styles.ctxChip, active && styles.ctxChipActive]}
                  onPress={() => setSelectedHouseholdId(active ? undefined : hh.id)}
                >
                  <Text style={[styles.ctxText, active && styles.ctxTextActive]} numberOfLines={1}>
                    {hh.familyName.split(' ')[0]} ({hh.village})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Messages */}
      <ScrollView
        ref={scrollRef}
        style={styles.messages}
        contentContainerStyle={styles.messagesContent}
        showsVerticalScrollIndicator={false}
      >
        {chatMessages.map((m) => {
          if (m.role === 'user') {
            return (
              <View key={m.id} style={styles.userRow}>
                <View style={styles.userBubble}>
                  <Text style={styles.userText}>{m.text}</Text>
                </View>
                <View style={styles.userAvatar}>
                  <User size={12} color="#FFFFFF" />
                </View>
              </View>
            );
          }

          const showTrace = Boolean(expandedTrace[m.id]);

          return (
            <View key={m.id} style={styles.botRow}>
              <View
                style={[
                  styles.botAvatar,
                  m.escalated && { backgroundColor: '#DC2626' },
                  m.refused && !m.escalated && { backgroundColor: '#D97706' },
                ]}
              >
                <Bot size={12} color="#FFFFFF" />
              </View>
              <View
                style={[
                  styles.botBubble,
                  m.escalated && styles.botBubbleDanger,
                  m.refused && !m.escalated && styles.botBubbleWarn,
                ]}
              >
                {m.escalated && (
                  <View style={styles.flagBanner}>
                    <ShieldAlert size={13} color="#DC2626" />
                    <Text style={styles.flagDangerText}>
                      EMERGENCY — {m.destination || 'REFER IMMEDIATELY'}
                    </Text>
                  </View>
                )}
                {m.refused && !m.escalated && (
                  <View style={styles.flagBanner}>
                    <AlertTriangle size={13} color="#B45309" />
                    <Text style={styles.flagWarnText}>SCP-1.2 REDIRECT TO MO / ANM</Text>
                  </View>
                )}
                <Text style={styles.botText}>{m.text}</Text>

                {m.citations && m.citations.length > 0 && (
                  <View style={styles.citeRow}>
                    {m.citations.slice(0, 2).map((c, i) => (
                      <View key={i} style={styles.citePill}>
                        <Text style={styles.citeText}>{c.section_id || c.section}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {m.agentSteps && m.agentSteps.length > 0 && (
                  <View style={{ marginTop: 6 }}>
                    <TouchableOpacity
                      style={styles.traceToggle}
                      onPress={() =>
                        setExpandedTrace((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                      }
                    >
                      <Cpu size={11} color={palette.primary} />
                      <Text style={styles.traceToggleText}>
                        Agent Trace ({m.agentSteps.length} tools{m.latencyMs ? ` · ${m.latencyMs}ms` : ''})
                      </Text>
                      {showTrace ? (
                        <ChevronUp size={12} color={palette.primary} />
                      ) : (
                        <ChevronDown size={12} color={palette.primary} />
                      )}
                    </TouchableOpacity>
                    {showTrace && (
                      <View style={styles.traceList}>
                        {m.agentSteps.map((s, idx) => (
                          <Text key={idx} style={styles.traceItem}>
                            <Text style={{ fontFamily: 'PlusJakartaSans-Bold', color: palette.primaryDark }}>
                              {s.tool}:{' '}
                            </Text>
                            {s.summary}
                          </Text>
                        ))}
                      </View>
                    )}
                  </View>
                )}

                {m.proposedActions && m.proposedActions.length > 0 && (
                  <View style={styles.actionList}>
                    {m.proposedActions.map((act) => {
                      const done = Boolean(confirmedActions[act.id]);
                      return (
                        <TouchableOpacity
                          key={act.id}
                          style={[styles.actionBtn, done && styles.actionBtnDone]}
                          disabled={done}
                          onPress={() => confirmAction(act)}
                        >
                          {done ? <CheckCircle2 size={13} color="#15803D" /> : null}
                          <Text style={[styles.actionBtnText, done && { color: '#15803D' }]}>
                            {done ? `Done: ${act.title}` : `Confirm: ${act.title}`}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            </View>
          );
        })}

        {loading && (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={palette.primary} />
            <Text style={styles.loadingText}>Agent checking safety &amp; protocols…</Text>
          </View>
        )}
      </ScrollView>

      {/* Quick prompts */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.quickStrip}
        contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}
      >
        {QUICK_PROMPTS.map((q) => (
          <TouchableOpacity
            key={q.label}
            style={styles.quickChip}
            disabled={loading}
            onPress={() => void sendMessage(q.query)}
          >
            <Text style={styles.quickChipText}>{q.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Composer */}
      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          placeholder="Ask AI Agent anything..."
          placeholderTextColor={palette.textTertiary}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => void sendMessage(input)}
          returnKeyType="send"
          editable={!loading}
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!input.trim() || loading) && { opacity: 0.45 }]}
          disabled={!input.trim() || loading}
          onPress={() => void sendMessage(input)}
          accessibilityLabel="Send message"
        >
          <Send size={16} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
    zIndex: 50,
    ...shadow.card,
  },
  fabMobile: {
    bottom: 84,
    right: 16,
  },
  fabText: {
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Bold',
    color: '#FFFFFF',
  },
  panelWrap: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    backgroundColor: palette.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: palette.borderStrong,
    overflow: 'hidden',
    zIndex: 60,
    ...shadow.card,
  },
  panelWrapMobile: {
    right: 12,
    bottom: 80,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.primary,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 14, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF' },
  headerSub: { fontSize: 11, fontFamily: 'PlusJakartaSans-Medium', color: 'rgba(255,255,255,0.85)' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  openTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  openTabBtnText: {
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-Bold',
    color: '#FFFFFF',
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextStrip: {
    backgroundColor: palette.background,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  ctxChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  ctxChipActive: {
    backgroundColor: palette.primarySoft,
    borderColor: palette.primary,
  },
  ctxText: { fontSize: 11, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.textSecondary },
  ctxTextActive: { color: palette.primaryDark },
  messages: { flex: 1, backgroundColor: palette.background },
  messagesContent: { padding: 12, gap: 10 },
  userRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'flex-end', gap: 6 },
  userBubble: {
    maxWidth: '80%',
    backgroundColor: palette.primary,
    borderRadius: 14,
    borderBottomRightRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  userText: { fontSize: 13, fontFamily: 'PlusJakartaSans-Medium', color: '#FFFFFF', lineHeight: 18 },
  userAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: palette.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  botAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  botBubble: {
    flex: 1,
    backgroundColor: palette.surface,
    borderRadius: 14,
    borderTopLeftRadius: 4,
    borderWidth: 1,
    borderColor: palette.border,
    padding: 10,
  },
  botBubbleDanger: {
    backgroundColor: '#FEF2F2',
    borderColor: '#DC2626',
  },
  botBubbleWarn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#D97706',
  },
  flagBanner: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  flagDangerText: { fontSize: 10, fontFamily: 'PlusJakartaSans-Bold', color: '#991B1B' },
  flagWarnText: { fontSize: 10, fontFamily: 'PlusJakartaSans-Bold', color: '#92400E' },
  botText: { fontSize: 13, fontFamily: 'PlusJakartaSans-Regular', color: palette.textPrimary, lineHeight: 19 },
  citeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  citePill: {
    backgroundColor: palette.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  citeText: { fontSize: 10, fontFamily: 'PlusJakartaSans-Bold', color: palette.primaryDark },
  traceToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  traceToggleText: { fontSize: 11, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.primary },
  traceList: {
    marginTop: 5,
    padding: 7,
    borderRadius: radius.sm,
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
    gap: 3,
  },
  traceItem: { fontSize: 11, fontFamily: 'PlusJakartaSans-Regular', color: palette.textSecondary, lineHeight: 15 },
  actionList: { marginTop: 8, gap: 6 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: palette.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  actionBtnDone: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  actionBtnText: { fontSize: 11, fontFamily: 'PlusJakartaSans-Bold', color: '#FFFFFF' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  loadingText: { fontSize: 12, fontFamily: 'PlusJakartaSans-Medium', color: palette.textTertiary },
  quickStrip: {
    flexGrow: 0,
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    paddingVertical: 7,
  },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: palette.primarySoft,
  },
  quickChipText: { fontSize: 11, fontFamily: 'PlusJakartaSans-SemiBold', color: palette.primaryDark },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    backgroundColor: palette.surface,
    borderTopWidth: 1,
    borderTopColor: palette.border,
  },
  input: {
    flex: 1,
    backgroundColor: palette.background,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Regular',
    color: palette.textPrimary,
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
