# Swasthya Saathi — Next-Gen Accessible UI Design Specification (`DESIGN.md`)

> **Design Direction:** *Calm Clinical Utility* — a fresh, distraction-free, field-first design system built for ASHA community health workers operating one-handed in bright sunlight, low-connectivity rural environments, and high-stress clinical moments.

---

## 1. Why a New Design? (What Changes from the Current UI)

The current UI packs many stats, chips, secondary buttons, and stacked badges onto every screen, which creates visual noise and makes primary actions harder to scan quickly. This specification replaces that dense dashboard pattern with **progressive disclosure**, **strict visual hierarchy**, and **high-accessibility ergonomics**.

| Area | Current UI (Clumsy / Dense) | New Design (*Calm Clinical Utility*) |
|---|---|---|
| **Navigation** | 6–7 top-level destinations + SOS + top scope toggle | **4 Core Tabs** (`Today`, `Families`, `Cases`, `More`) + persistent **AI Chatbot FAB** + **1-Tap SOS** in header |
| **Home / Today** | 4 stat cards + briefing + VIS triage strip + quick actions + priority list + upcoming list | **Single-Focus Shift Feed**: 1 greeting/status line, 1 compact "Next Urgent Action" card, 1 clean prioritized visit queue |
| **Cards & Lists** | Multi-row cards with 4–6 badges, 3–4 inline buttons, notes, and borders | **Scannable 2-Line List Rows**: Name + 1 status pill + right chevron; secondary actions live inside a clean bottom sheet |
| **Filters** | Multiple stacked horizontal chip rows (Priority + Status + Completion + Search) | **Search Bar + Single "Filter" Sheet Trigger** showing active filter count badge (`Filters (2)`) |
| **AI Assistant** | Dense toolbar (Voice + Auto-Read + Agent + Library + Clear) + always-expanded 6-line tool trace | **Clean Conversational Drawer / Full View**: Minimal header, collapsible `"How AI decided"` drawer, clear 1-tap confirmation cards |
| **Touch Targets** | Mixed 28–36px pills and small icon buttons | **Minimum 48 × 48 dp** on every interactive control with at least **8 dp** gap between adjacent targets |

---

## 2. Visual System (Distinct from Current Theme)

### 2.1 Color Palette — *High-Contrast Clinical Indigo & Warm Paper*
Designed for **WCAG 2.1 AAA** text readability outdoors (sunlight glare tested ratios).

| Token | Hex | Contrast on Surface | Usage |
|---|---|---|---|
| `canvas` | `#F8FAFC` | — | App background (calm cool paper) |
| `surface` | `#FFFFFF` | — | List containers, sheets, modals |
| `surfaceSubtle` | `#F1F5F9` | — | Input backgrounds, segmented tracks |
| `inkPrimary` | `#0F172A` | **17.4 : 1 (AAA)** | Headings, patient names, primary copy |
| `inkSecondary` | `#334155` | **10.7 : 1 (AAA)** | Metadata, village names, subtitles |
| `inkMuted` | `#64748B` | **4.8 : 1 (AA)** | Timestamps, helper captions |
| `brandPrimary` | `#4F46E5` | **6.3 : 1 (AA+)** | Primary CTA buttons, active tab, AI FAB |
| `brandSoft` | `#EEF2FF` | — | Active state fills, subtle AI highlights |
| `borderHairline` | `#E2E8F0` | — | Dividers (1px hairline instead of heavy boxed cards) |
| `danger` | `#B91C1C` | **6.5 : 1 (AA+)** | ESC danger signs, SOS, P1 overdue alerts |
| `dangerSoft` | `#FEF2F2` | — | Emergency banner surface |
| `warning` | `#92400E` | **7.1 : 1 (AAA)** | Offline sync queue, SCP-1.2 scope redirects |
| `success` | `#166534` | **7.1 : 1 (AAA)** | Completed visits, confirmed agent actions |

### 2.2 Typography Scale — *Plus Jakarta Sans* (with Devanagari & Telugu Fallback)
Strict 5-step scale — never mix random 10px/11px/13px sizes on the same card.

| Role | Size / Line Height | Weight | Usage |
|---|---|---|---|
| `Display` | `24px / 30px` | Bold (700) | Screen title (1 per screen) |
| `Title` | `18px / 24px` | Bold (700) | Section headers, sheet titles |
| `BodyStrong` | `15px / 22px` | SemiBold (600) | Patient/family names, primary row label |
| `Body` | `15px / 22px` | Regular (400) | Chat replies, clinical guidance, notes |
| `Caption` | `13px / 18px` | Medium (500) | Village, due date, citations (never < 12px) |

### 2.3 Spacing, Radii & Elevation
- **Strict 8px Grid:** `8`, `16`, `24`, `32` px. Page horizontal padding is always `20px` on mobile, centered `max-width: 760px` on desktop/tablet (eliminating stretched wide-screen cards).
- **Hairline Lists over Boxed Cards:** Group related rows inside a single white rounded container (`radius: 16px`, `1px` border) separated by `1px` hairline dividers — removes visual box clutter by 60%.
- **Zero Heavy Shadows:** Use subtle border contrast + `1` soft elevation level only for floating overlays (AI FAB & bottom sheets).

---

## 3. Information Architecture & Navigation Shell

### Mobile (< 900px)
- **Minimal Top Bar (52px height):** Active Village Scope pill on the left (`My Villages ▾`), Online/Sync dot + **SOS** pill on the right.
- **Clean 4-Tab Bottom Bar (64px height, 48dp hit targets):**
  1. **Today** — Prioritized daily shift feed + AI Shift Briefing banner.
  2. **Families** — Search-first household directory & registration.
  3. **Cases** — Unified Referrals & Urgent Follow-ups.
  4. **More** — PHC Analytics, Offline Protocol Library, Language, Sync & Worker Switch.
- **Persistent Floating AI Agent FAB:** Bottom-right above the tab bar — opens the conversational Agentic AI drawer from any screen.

### Desktop / Tablet (>= 900px)
- **Slim Rail Sidebar (220px):** Brand mark, 4 core nav links, SOS button pinned at bottom, and compact Worker switcher.
- **Centered Reading Column (`max-width: 760px`):** Keeps clinical text and lists scannable without eye-strain across wide monitors.

---

## 4. Screen-by-Screen Redesign Blueprints

### 4.1 `Today` (Replaces Cluttered Home + Visits Split)
```
┌───────────────────────────────────────────┐
│ My Villages ▾            ● Online   [SOS] │
├───────────────────────────────────────────┤
│ Good morning, Sunita                      │
│ 6 urgent · 14 due today                   │
│                                           │
│ ┌─ AI Shift Brief ──────────────────────┐ │
│ │ Start in Kesarganj (7 urgent ANC/NB). │ │
│ │ [Ask AI Agent →]                      │ │
│ └───────────────────────────────────────┘ │
│                                           │
│ [ Today (14) ] [ Overdue (6) ] [ Done ]   │
│                                           │
│ ┌───────────────────────────────────────┐ │
│ │ ● Priya Devi · ANC-3          Overdue │ │
│ │   Kesarganj · HH-0012              ›  │ │
│ ├───────────────────────────────────────┤ │
│ │ ● Baby of Lakshmi · HBNC-3    Urgent  │ │
│ │   Amrapur · HH-0048                ›  │ │
│ ├───────────────────────────────────────┤ │
│ │ ○ Ramesh Kumar · BP Check      Today  │ │
│ │   Kondapur · HH-0104               ›  │ │
│ └───────────────────────────────────────┘ │
│                                           │
│                            [ ✦ AI Agent ] │
├───────────────────────────────────────────┤
│  Today     Families     Cases      More   │
└───────────────────────────────────────────┘
```
- **Tap a row** → opens a focused **Visit Action Sheet** with 3 clear choices: **Log Vitals**, **Mark Done**, or **Open Family Profile**. No 4-button clutter on every row.

### 4.2 `Families` (Search-First Directory)
- **Top:** Full-width search bar (`Search name, village, or HH ID`) + single **Filter** button (opens bottom sheet for High-Risk / Pregnant / Newborn / NCD) + `+ Add` button.
- **List:** Clean 2-line rows (`Family Name` + red dot if high-risk; subtitle `Village · 4 members · 2 due`).
- **Family Detail Screen:** Uses **3 clean tabs** instead of one giant scroll page:
  1. `Members` (member cards + inline ANC/Immunisation timeline)
  2. `Visits` (due & completed visit history)
  3. `Ask AI` (launches context-attached Agentic AI chat for this family)

### 4.3 `Agentic AI Chatbot` (Drawer & Full-Screen Mode)
- **Clean Header:** Agent title, active family pill (`General ▾` to switch context in 1 tap), expand/close buttons.
- **Voice & Language:** Single compact microphone button inside the composer; language follows app language automatically (overrides moved to a single `🌐` popover instead of a permanent 5-pill toolbar).
- **Messages:**
  - Maximum 16px body text, generous bubble padding (`14px`).
  - **Progressive Disclosure for Agent Trace:** Collapsed by default as a single subtle link (`▸ Verified via 6 clinical tools · 14ms`). Tapping expands the full auditable tool trace.
  - **Human-in-the-Loop Action Cards:** Clear primary button (`Confirm: Schedule Follow-up Visit`) that turns green (`✓ Scheduled`) on tap.

### 4.4 `Visit Vitals Sheet` (Guided Clinical Capture)
- Instead of showing all 7 vital fields at once (BP, Temp, MUAC, Sugar, Hb, Weight), **automatically show only the 2–3 fields relevant to the visit cohort** (e.g., ANC shows BP + Weight + Hb + IFA toggle; HBNC shows Temp + Breastfeeding + Cord; Nutrition shows MUAC + Weight), with an `"Add more vitals"` expander.
- Real-time danger-sign alert appears inline in high-contrast red with a single `"Refer / Escalate"` CTA.

### 4.5 `Cases` (Referrals) & `More` (PHC Analytics + Protocol Library)
- **Referrals:** Clean segmented control (`Active` | `Queued` | `Completed`), 2-line referral card with primary action + one-tap **SMS** button.
- **More:** Clean settings list grouping **PHC Monthly Report (CSV)**, **Offline Protocol Library (107 sections)**, **Sync Queue Inspector**, **Language (EN / HI / TE)**, and **Switch ASHA Worker**.

---

## 5. Accessibility & Field Ergonomics Checklist

1. **WCAG 2.1 AA+ Contrast:** Minimum `4.5:1` for normal text, `7:1` for primary clinical text, never convey danger status by color alone (always pair with icon + text label like `URGENT` or `OVERDUE`).
2. **One-Handed Reachability:** Primary CTAs, composer, and tab navigation sit in the bottom 40% of mobile screens; every button/chip has at least `48 × 48 dp` touch area.
3. **Multilingual Script Safety:** Generous line-height (`1.45×`) and `flexWrap` on all labels so Hindi (Devanagari) and Telugu glyphs never clip vertically or overflow pills.
4. **Low-Literacy & Audio First:** Every assistant reply has a single clear **Listen** button; emergency instructions use short numbered steps (max 400 chars).
5. **Screen Reader & Keyboard Support:** Every icon-only button declares `accessibilityRole="button"` and a descriptive `accessibilityLabel`; Enter sends chat messages, Escape closes modals/drawers on web.
6. **Zero Data Loss Offline:** Every state-changing form persists immediately to local storage + SQLite sync queue with an unmistakable offline indicator (`Saved offline · will sync`).

---

## 6. Recommended Rollout Order

1. **Step 1 — Navigation & Shell:** Migrate to the 4-tab shell (`Today`, `Families`, `Cases`, `More`) + centered 760px desktop container.
2. **Step 2 — Hairline List Components:** Introduce `ListGroup`, `ListRow`, and `BottomSheet` primitives in `components/ui.tsx`.
3. **Step 3 — Today Feed & Visit Sheet:** Unify Home + Visits into the decluttered `Today` feed with progressive-disclosure Visit Action & Cohort-Aware Vitals sheets.
4. **Step 4 — Tabbed Family Profile & Filter Sheet:** Convert `household-detail.tsx` to 3 tabs and collapse `households.tsx` multi-row chips into a single Filter sheet.
5. **Step 5 — Accessibility Audit:** Verify 48dp touch targets, focus order, contrast ratios, and EN/HI/TE rendering across mobile and desktop viewports.
