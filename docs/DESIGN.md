# Support Copilot: design system and screen spec

**Status:** v2 ("modern theme"), 2026-12-12, branch `feat/modern-theme`. v1 was written for milestone 8 (`feat/dashboard`) before any screen existed. v2 adds light, dark and system themes, a muted sage-slate secondary colour, a new UI typeface and a softer, layered surface model (decisions D-53 to D-65). Superseded v1 text is marked in place, never silently deleted.
**Owner:** `ui-ux-architect` (skill: UI/UX Pro Max). Changes go through the owner; conflicts are recorded in section 27 and every change in section 28.

**What v2 keeps unchanged** (the things earlier decisions protect): WCAG 2.2 AA everywhere; the approval and money semantics (sections 14.6, 14.7, 15.6, 16); the meaning of every status tone (success, attention, money, danger, info, neutral); the density of an operator tool (section 8 sizes, 14 px UI text, 32 px controls); keyboard shortcuts (22.4); the demo banner's copy and rules (12.1, D-49, D-51); all copy in sections 20 and 24. Token **names** are kept wherever the role is unchanged, so components keep compiling; their **values** now depend on the theme.

This file is the single source of truth for the dashboard in `web/`. Read it before building or changing any UI. If code and this file disagree, this file wins until it is changed here first. If this file is silent, ask the owner instead of inventing a one-off; the answer gets added here.

How to read it: sections 1 to 4 explain who the product is for and why it looks the way it does. Sections 5 to 11 are the route map, tokens and foundations. Sections 12 to 20 are layout, component and pattern rules. Section 21 specifies every screen with its states. Sections 22 to 25 are accessibility, motion, copy and anti-patterns. Section 26 lists what the screens need from the API that it does not provide yet. Section 27 records decisions and conflicts.

---

## Contents

1. Skill provenance (what UI/UX Pro Max returned and what was used)
2. Identity
3. Users and workflows
4. References
5. Information architecture and route map
6. Color
7. Typography
8. Spacing and density
9. Borders, radius, elevation, z-index
10. Icons
11. Tailwind 4 token block (reference)
12. Navigation and layout
13. Breakpoints and responsive behaviour
14. Shared components
15. Tables, filters, forms, buttons, dialogs
16. Ticket, approval and reply states
17. Confidence indicators
18. Policy citations
19. Charts
20. Loading, empty, error and success states
21. Screens (route by route)
22. Accessibility and keyboard
23. Motion and reduced motion
24. Copy and voice
25. Anti-patterns
26. Data the screens need (API gaps)
27. Decisions and conflicts
28. Change log

---

## 1. Skill provenance

UI/UX Pro Max was run from `~/.claude/skills/ui-ux-pro-max/scripts/search.py` on 2026-12-12 (Windows, `python`). Every search below was actually run; results that were used or rejected are named. Nothing was persisted with `--persist` (see decision D-14).

### 1.1 Design-system searches

| Command | Top results | Used | Not used, and why |
|---|---|---|---|
| `"B2B SaaS support operations dashboard inbox approval" --design-system -p "Support Copilot" --density 8 --variance 3 --motion 2 -f markdown` | Style **Minimalism & Swiss Style** (best for enterprise apps, dashboards; a11y requires contrast 4.5, keyboard, visible focus, reduced motion). Palette "trust blue + orange CTA" (#2563EB, #EA580C). Type Calistoga + Inter. Pattern "Hero + Features + CTA". Motion: GSAP scroll reveal. Anti-patterns: excessive animation, dark mode by default. | Swiss minimalism as the base style; the anti-patterns; the checklist (no emoji icons, pointer cursor, 150 to 300 ms hover transitions, focus states, reduced motion, 375/768/1024/1440 checks). Dials: variance 3 (minimal), motion 2 (subtle), density 8 (dense). | Landing-page pattern (this is an app, not a marketing page). Blue + orange: orange is reserved here for money risk, so it cannot also be the call to action. Calistoga is a display serif for marketing; Inter alone reads as the generic AI dashboard. GSAP scroll reveal: a new dependency and marketing-page motion. |
| `"customer support helpdesk ticketing tool" --design-system -p "Support Copilot" --density 8 --variance 3 --motion 2` | Same style. Palette "navy professional + paid green" (#1E3A5F, #2563EB, #059669). Type Outfit + Work Sans. | Confirms Swiss minimalism; navy/ink as a text and structure color. | Outfit + Work Sans: geometric display feel, weaker tabular figures than the chosen family. Green as accent would collide with the success state. |
| Density dial source (`scripts/design_system.py`, `DIAL_TIERS`) | Dense tier spacing: 2, 4, 8, 12, 16, 24, 32 px. | The dense tier for component spacing (section 8). | Reading areas (customer email, draft, policy text) use standard spacing, not the dense tier: they are read closely, not scanned. |

### 1.2 Domain searches

| Domain and query | What came back | What was taken |
|---|---|---|
| `product` "customer support helpdesk SaaS" | SaaS (General): primary style "Glassmorphism + Flat", secondary "Minimalism & Swiss Style"; dashboard style "Data-Dense + Real-Time Monitoring"; palette focus "trust blue + accent contrast". | Data-dense dashboard and Swiss minimalism. Glassmorphism rejected (banned by the brief: no glass, no glow). |
| `style` "minimal data-dense dashboard professional" | **Data-Dense Dashboard**: 8 to 12 px padding, 12 to 14 px type, 36 px table rows, 240 px sidebar, 56 px header, sticky headers, sortable tables, loading states. | Table row 36 px, header 56 px, sidebar close to 240 (224 here), 12 to 14 px dense type, sticky table headers. "KPI cards" became a single KPI strip (section 14.9), not a card grid. |
| `color` "B2B SaaS productivity tool" | Productivity Tool: teal #0D9488 + orange; B2B Service: navy #0F172A + blue #0369A1; Micro SaaS: indigo; SaaS: blue + orange. All with #DC2626 destructive and #475569 muted text. | The direction of Productivity Tool (a blue-green accent) and B2B Service (near-black ink text, neutral surfaces). The accent was darkened to petrol #136B78 so white text on it passes AA (the dataset's #0D9488 needs black text). Indigo rejected (Linear/Stripe territory). |
| `color` "customer support service" | B2B Service and Government/Public Service: high-contrast navy + blue. | High-contrast ink on light neutral surfaces. |
| `typography` "professional dashboard readable data" | Dashboard Data (Fira Code + Fira Sans), Corporate Trust (Lexend + Source Sans 3), Science/Tech (Exo + Roboto Mono). | The "Dashboard Data" principle: one family, mono for data and ids, sans for labels. |
| `typography` "neutral modern sans technical" | Inter-only systems (Minimal Swiss, Modern Dark Cinema). | Single-family weight hierarchy (400/500/600), no 700. Inter itself rejected (see D-3). |
| `typography` "IBM Plex" | **Financial Trust** (IBM Plex Sans, "trust and professionalism, excellent for data"); **Developer Mono** (JetBrains Mono + IBM Plex Sans). | IBM Plex Sans from Financial Trust (the money-approval moment is the core of this product). IBM Plex Mono instead of JetBrains Mono, for family cohesion as in "Dashboard Data". |
| `google-fonts` "variable sans serif tabular figures", "monospace code", "IBM Plex Sans" | Monospace families (Sono, Spline Sans Mono, Red Hat Mono, ...); Plex variants. | Nothing directly; confirmed Plex is a free Google family (self-hostable through `next/font/google`). |
| `ux` (one query per outcome): "confirmation destructive action", "keyboard shortcuts", "focus visible ring", "live status region screen reader", "loading skeleton states", "empty state", "error summary validation", "toast notification", "table sorting data", "z-index layers", "reduced motion", "accessible authentication password", "focus not obscured sticky", "badge chip label wraps", "web target size 24", "long token wrapping ids", "focus on route change", "timeout retry feedback", "preserve system accessibility shortcuts", "AI generated content disclaimer", "AI confidence uncertainty", "AI streaming response loading" | Confirmation dialogs; success confirmation; keyboard navigation and skip links; focus states; contextual live badge updates (one atomic status region); skeletons and wait-appropriate loading; empty states with an action; focusable error summary plus inline errors; toast auto-dismiss 3 to 5 s; table overflow and bulk actions; z-index scale; reduced motion and excessive motion; accessible authentication (paste and password managers allowed) and password visibility toggle; focus not obscured by sticky UI (AA); compact label overflow; 24 px web target size; long token wrapping; AI disclaimer (label AI content); AI streaming; AI feedback loop. | All of them shape sections 14 to 23. Not used: "bulk actions" (bulk approval is unsafe for money tickets, see section 25); "AI streaming" (the agent runs in the background; there is no token stream to show); "AI feedback loop: thumbs up/down" (approve, edit and reject are the feedback). **No verified match** for app-level keyboard shortcuts (the "keyboard shortcuts" query returned keyboard navigation and skip links; the retry "preserve system accessibility shortcuts" returned gesture conflicts). Section 22.4 therefore uses the skill's Quick Reference rule `keyboard-shortcuts` plus WCAG 2.1.4, labelled as general guidance. "Timeout retry feedback" also returned nothing relevant; section 20 uses the Quick Reference rules `timeout-feedback` and `error-recovery`. |
| `chart` "trend over time daily volume" | Line chart; not for fewer than 4 points; a11y fallback: visible data table plus a trend summary; distinct line styles, never hue alone. | Line for approval rate per day; table alternative and text summary on every chart. |
| `chart` "comparison categories ranking" | Bar chart, sorted descending, direct labels, sortable table fallback. | Horizontal bars for categories and approval reasons, sorted, directly labelled. |
| `chart` "part of whole proportion rate" | Pie/donut (risk: high), waffle, stacked bar. | Rejected pie/donut; rates are shown as numbers in the KPI strip and as horizontal bars. |
| `chart` "KPI single metric" | Gauge or bullet chart against a target. | Not used: the API exposes no targets. KPIs are plain numbers with context text. |
| `icons` "decorative icon aria hidden", "inbox mail", "warning alert" | Library guideline: **Phosphor (`@phosphor-icons/react`) primary**, Heroicons fallback; context rules for decorative, meaningful and interactive icons. Icons: `Envelope`, `Warning`, `WarningCircle`. | Phosphor as the only icon library (section 10); the context rules verbatim in spirit. |
| `--stack nextjs` "next/font self-host fonts", "loading.tsx suspense streaming", "server components data fetching", "error boundary error.tsx", "server actions forms", "middleware auth redirect" | Use `next/font`; prefer variable fonts; `loading.tsx` and Suspense streaming; fetch in Server Components, keep components server by default; `error.tsx` with reset; Server Actions for mutations and `updateTag` for read-your-own-writes; Next 16 `proxy.ts` (not `middleware.ts`) for auth redirects. | All of it, in sections 7, 20 and 21. |
| `--stack html-tailwind` "theme css variables @theme"; `--stack shadcn` "color tokens dark mode" | Declare semantic color namespaces in `@theme`, use generated utilities (`bg-primary`), never `bg-[var(--x)]`; define complete light and dark semantic schemes when dark mode exists; `@theme inline` for variables that point at other variables. | Section 11. Dark mode is deferred (D-6), but the token structure is ready for it. (v2: dark mode now exists, see 1.3.) |

### 1.3 v2 searches ("modern theme", 2026-12-12)

Run from the same script on Windows with `python`. Everything below was actually run; results are named whether used or not.

| Command | What came back | Used | Not used, and why |
|---|---|---|---|
| `"B2B SaaS support operations dashboard modern muted dark mode" --design-system -p "Support Copilot" --density 7 --variance 4 --motion 3 -f markdown` | Style **Glassmorphism** (light and dark supported, a11y "conditional"); palette trust blue `#2563EB` + orange CTA on a dark slate background; type Plus Jakarta Sans; GSAP scroll reveal; anti-pattern "excessive animation". | Dial settings (variance 4 "balanced / modern", motion 3 "subtle"), the checklist (150 to 300 ms hover transitions, visible focus, reduced motion, 375/768/1024/1440). | Glassmorphism (D-1 still stands: blur hurts contrast and is banned by the brief). Blue + orange (orange is money, D-2). Plus Jakarta Sans (see D-55). GSAP (D-4). |
| `"internal operations console data-dense productivity tool" --design-system -p "Support Copilot" --density 8 --variance 4 --motion 3 -f markdown` | Style **Flat Design** ("no gradients/shadows, simple hover, 150 to 200 ms"); palette Productivity Tool teal `#0D9488` + orange, muted `#E8F1F4`. | Teal/blue-green accent family again confirms petrol; the muted tinted neutral idea (`#E8F1F4` is a blue-green tint, the same family as the chosen sage-slate). | Pure flat (no depth at all) does not read "modern" to the owner; the depth model comes from Soft UI Evolution below. |
| `"dark mode" --domain style` | **Dark Mode (OLED)**: deep black `#000000`/`#121212`, neon accents, "minimal glow", text 7:1+. | `color-scheme: dark`; high text contrast (our dark body text is 14.6:1). | Pure black and neon/glow (anti-pattern 1). Dark surfaces here are tinted charcoal (OKLCH L 0.21 to 0.25), not black, so elevation can be shown by lightness. |
| `"soft modern minimal saas" --domain style` | **Minimalism & Swiss Style** (light and dark supported, a11y risk low). | Still the base style (D-1). | — |
| `"soft ui evolution" --domain style` | **Soft UI Evolution**: "subtle depth, softer multi-layer shadows (0 2px 4px), border-radius 8 to 12 px, focus outline 2 to 3 px, 200 to 300 ms, contrast 4.5:1+", light and dark supported, a11y risk low. | The depth model of v2: radius 8/12 (D-57), soft two-layer shadows in light mode, resting `shadow-xs` on panels. | Pastel backgrounds ("improved contrast pastels"): surfaces stay neutral; colour is for signals. |
| `"muted sage neutral calm" --domain color` | Row "**Sage neutral + calm teal**": background `#F5F5F0`, secondary stone `#78716C`, accent teal `#0891B2`, muted foreground `#475569`. | The direction of the secondary: a desaturated sage neutral with a calm blue-green accent (our petrol). | Its exact values: `#0891B2` needs black text; `#F5F5F0` is the warm paper of v1. Values were rebuilt in OKLCH (section 6.1). |
| `"slate dusty blue professional" --domain color` | Inventory (industrial slate `#334155` + green), **B2B Service** (navy `#0F172A`, accent `#0369A1`, muted `#E8ECF1`), Real Estate (teal `#0F766E` + blue). | Confirms a tinted-slate muted surface for B2B tools. | Dusty blue as the secondary: it sits next to the info tone (blue, hue 257) and makes "In progress" badges blend into the chrome; sage-slate does not (D-54). |
| `"productivity tool teal" --domain color` | Productivity Tool: teal `#0D9488` (black text), muted `#E8F1F4`. | Same as v1 (D-2). | — |
| `"modern saas dashboard geometric" --domain typography`; `"technical precise modern" --domain typography` | Enterprise SaaS (Plus Jakarta Sans), Dashboard Data (Fira Code + Fira Sans), Geometric Modern (Outfit + Work Sans), Developer Mono (JetBrains Mono + IBM Plex Sans), Modern Dark Cinema (Inter). | The "Dashboard Data" principle stays: one sans for UI, one mono for evidence. | The named faces, for the reasons in D-55. |
| `--domain google-fonts` for "Geist", "Inter Tight", "IBM Plex Sans", "Hanken Grotesk", and the dataset rows for Instrument Sans, Onest, Figtree, Schibsted Grotesk, Manrope, Albert Sans, Public Sans | Families, styles, variable axes (Instrument Sans: `wdth 75..100`, `wght 400..700`, latin + latin-ext). | Instrument Sans (D-55). | The dataset has no OpenType feature data, so tabular figures and widths were **measured** from the Google Fonts source files (D-55), not taken from the search. |
| `"dark mode contrast" --domain ux` | Contrast readability; color contrast 4.5:1; focus appearance (AAA, 2 px perimeter, 3:1 state contrast). | Every pair in 6.3 is checked in both themes; focus ring stays 2 px. | — |
| `"theme toggle system preference" --domain ux`; retry `"color scheme flash" --domain ux` | Gesture conflicts; color-only; color contrast. **No verified match** for a theme switch. | — | The theme switch (12.5) uses the Quick Reference rules `dark-mode-pairing`, `color-dark-mode`, `state-clarity`, `form-labels`, `keyboard-nav` and WCAG, labelled as general guidance. |
| `"dark mode theme flash cookie" --stack nextjs`; retry `"next-themes color scheme" --stack nextjs` | **No matches** (the script says so). | — | Cookie + server-rendered attribute (12.5) is general Next.js guidance, labelled as such. |
| `"cookies server component" --stack nextjs` | Push client components down; `'use client'` only when needed; validate Server Action input. | The theme switch is the only client part; the root layout reads the cookie on the server (12.5). | — |
| `"dark mode variant" --stack html-tailwind` | "Support dark mode with `dark:` prefix (`dark:bg-gray-900`)". | — | Rejected for components: per-component `dark:` colours are one-off values. Tokens switch instead (D-61). |
| `"dark mode theme" --stack shadcn` | "Override semantic OKLCH variables under `.dark` for every custom theme token; define complete `:root` and `.dark` semantic schemes; `@theme inline` mappings." | Complete semantic schemes for both themes; semantic tokens mapped in Tailwind; primitives designed in OKLCH. | The `.dark` class block: v2 uses `light-dark()` with `color-scheme` instead, so System follows the OS live with no script and no duplicated media-query block (D-61). |
| `"segmented control radio group" --domain ux` | Auto-rotating content; cancellable state transitions. Off-topic. | — | No verified match; the theme switch uses native radios (12.5). |
| `"dark theme chart colors" --domain chart`; retry `"accessible series colors" --domain chart` | First: gauge and candlestick (off-topic). Retry: line chart "distinct colors + distinct line styles", "never distinguish series by hue alone". | Dark viz colours keep the v1 rule: single-series by default, direct labels, table view (19). | — |
| `"sun moon theme monitor" --domain icons` | `monitor` (Device), `pulse`. | — | The theme switch is text-only (labels "Light", "System", "Dark"); icons would be decoration (section 10). |

### 1.4 Review follow-up searches (D-78, 2026-12-13)

Same script, `python`, run for the remaining design-review follow-ups (Y-1, T-6, X-2 and the never-emailed edit labels).

| Command | What came back | Used | Not used, and why |
|---|---|---|---|
| `"inline alert banner border" --domain ux` | Inline validation, error placement, focusable error summary. Off-topic for a notice's shape. | — | No verified match for notice styling; the T-6 change is general guidance plus WCAG 1.4.1 and 1.4.11 (D-78). |
| `"non-text contrast icon boundary" --domain ux`; retry `"color not only icon status" --domain ux` | First: contrast readability, color contrast, disabled states, toasts (generic). Retry: **Color Only** ("Use icons/text in addition to color"; bad example "Red border only for error"). | The retry: a notice's tone is carried by its icon and its title, never by the border or tint alone (14.14). | The first query's generic contrast rows. |
| `"forced colors high contrast mode" --domain ux` | Contrast readability, color contrast, focus appearance (AAA). **No verified match** for forced colours. | — | Forced-colours behaviour of notices (14.14) is general guidance (system colours replace authored ones; borders survive, fills do not). |
| `"useLayoutEffect flicker before paint" --domain react` | **Hydration No Flicker**: "Don't use useEffect causing flash"; good example is an inline pre-hydration script. | The principle: a correction that must not be seen runs before paint (12.5, `reassert` in `useLayoutEffect`). | The inline script: 12.5 renders the theme on the server and has no inline script (D-61); the in-component equivalent is a layout effect. |
| `"theme flash hydration" --stack nextjs` | **No matches** (the script says so). | — | Layout-effect timing is general React guidance, labelled as such. |
| `"button label matches action" --domain ux` | Back button, compact label overflow, input labels, compact label semantics. Off-topic. | — | No verified match for button-label truthfulness; the edit-label change follows WCAG 3.2.4 (the same function gets the same label) and the existing demo labels (D-50), labelled as general guidance. |

### 1.5 Agent trace searches (D-79, 2026-12-13)

Same script, `python`, run for the per-ticket trace (14.17). No design-system run: the trace reuses the existing tokens and adds aliases only.

| Command | What came back | Used | Not used, and why |
|---|---|---|---|
| `"waterfall timeline duration" --domain chart` | **Waterfall Chart** (cumulative changes, P&L bridge; colours `#4CAF50` / `#F44336`; a11y fallback "running-total table plus variance summary"); Line Chart | The a11y principle: a text equivalent plus a one-line summary (the run summary and text in every row) | The chart itself: a financial waterfall adds signed deltas to a total, while a trace waterfall places spans on a time axis; a different chart with the same name. Its red/green colours are rejected (color-only pairs; tokens instead) |
| `"gantt timeline phases" --domain chart` (retry) | Line Chart only. **No verified match** for a Gantt or span timeline | — | The span bars are general guidance built on 19's horizontal bar rules (tokens, direct labels, no animation) |
| `"horizontal bar comparison ranking" --domain chart` | **Bar Chart**: "direct category/value labels", "never encode category solely by bar color", "visible data table plus concise comparison summary" | Direct text values beside every bar; status in words; the run summary names the slowest and costliest step | "Each bar: distinct color" and "sort descending": steps keep run order (time), one colour per status |
| `"progressive disclosure nested details" --domain ux`; retries `"progressive disclosure" --domain ux`, `"expandable row disclosure" --domain ux`, `"disclose details collapsed" --domain ux` | Heading line balance (off-topic); **no matches**; Compact Label Overflow (off-topic) | — | **No verified match.** Disclosure levels (section → run → step → call) follow the Quick Reference rule `progressive-disclosure` and the existing 14.10 disclosure |
| `"chart table alternative screen reader" --domain ux` | **Screen Reader** ("semantic HTML and ARIA, not div soup"); error summary; **Table Handling** ("horizontal scroll or card layout" on mobile) | Semantic `ol` / `section` / headings; at < 480 px the row stacks instead of scrolling | Horizontal scroll: a trace is read top to bottom, so rows reflow (13) |
| `"streaming suspense boundary" --stack nextjs` | **Use streaming for better UX**: "Suspense for slow data fetches; don't wait for all data before render" (Next.js 16.2) | The trace is a Suspense slot; the ticket renders without waiting for it | Partial Prerendering and `proxy.ts` results: not related |
| `"router refresh polling" --stack nextjs` | "Use updateTag after mutations; don't rely on `router.refresh()` as the default mutation strategy" | — | Applies to mutations. The trace rides the existing processing poll (20.1), which is a read refresh, not a mutation strategy; no change |
| `"duration latency formatting" --domain chart` | **No matches** | — | Duration, token and cost formats extend the existing `format.ts` rules (24, 19.2), labelled as general guidance |
| `"in progress indicator reduced motion" --domain ux` (D-80) | **Reduced Motion** ("check prefers-reduced-motion"); **Progress Indicators** ("step indicators or progress bar; don't give no indication of progress"); **Excessive Motion** ("animate 1-2 key elements per view") | The running step shows progress as a static hollow bar plus the word "Running", updated by the page's poll; no animation at all, so nothing depends on the motion setting | A spinning or growing indicator: the header already holds the one spinner (23), and a second moving element in a diagnostic section would exceed "1-2 key elements" |
| `"focus after content replaced" --domain ux` (D-80) | Focus Appearance (AAA), Focus States, Focus Not Obscured (Enhanced). **No verified match** for focus after content is replaced | — | TR-7's rule (focus the new "Agent trace" toggle after a successful "Try again") is general guidance, consistent with 22.2 (focus is never lost to `body`) |
| `"long token wrapping overflow" --domain ux` (D-81) | **Long Token Wrapping** (High: "use overflow-wrap anywhere and let flex or grid text children shrink"; bad example `white-space: nowrap`); Overflow Hidden ("hidden overflow can clip important content"); Truncation | TR-12: meta items lose `whitespace-nowrap`; the meta line gets `wrap-anywhere` and `min-w-0`, so model ids and other long tokens break instead of widening the page; nothing is clipped by the ticket column's `overflow-clip` | Truncation with an expand: the meta is already inside a disclosure, and a second disclosure for one line would hide the model id |
| `"horizontal scroll reflow" --domain ux` (D-81) | **Horizontal Scroll** (High: "ensure content fits viewport width") | The 320 px requirement and its Playwright check (WCAG 1.4.10) | Its good example `overflow-x-hidden`: hiding the overflow clips text, which is what TR-12 found |
| `"nowrap overflow-wrap break" --stack html-tailwind` (D-81) | **Long token resilience** (Tailwind 4.3: "`wrap-anywhere` on unpredictable text and `min-w-0` on its flexible parent"; bad: "flex with `whitespace-nowrap`"); Compact label layout | The exact utilities above | Compact label layout's "nowrap + truncate" is for badges and chips, not for a sentence-like meta line |
| `"long wait timeout feedback" --domain ux` (D-81) | **Loading Indicators** (High: "don't apply one timing threshold to every operation or leave long waits unexplained") | TR-13: the "taking longer" clock starts when the current processing was asked for (`reprocessed_at`), not when the email arrived | — |
| `"stale status label" --domain ux` (D-81) | Submit Feedback, **Compact Label Overflow** ("keep a compact label whole on one line when practical") | TR-15: the duration cell shows "No end" on one line, with " recorded" visually hidden | No verified match for TR-14 (a label naming the wrong run); "earlier run" is general guidance: say only what is true while a run is live |

### 1.6 Document extraction searches (D-83, 2026-12-13)

Same script, `python`, run for the Documents section (14.18), the blocked decision bar (14.7) and the test form's attachments (21.7). Recorded as 1.6 because 1.5 already holds the trace searches. No design-system run: the feature reuses the existing tokens and components and adds one container, one size and two grid utilities (section 8).

| Command | What came back | Used | Not used, and why |
|---|---|---|---|
| `"inline edit confirm value" --domain ux` | **Confirmation Messages** ("brief success message, not silent success"), **Success Feedback**, **Inline Validation** ("validate on blur") | Every confirm and correction gets a visible change in the row (badge "Confirmed" / "Corrected" plus a by-line) and a status-region sentence; never silent | "Validate on blur" before the first submit: D-37 (15.3) stands, so no error appears while the person is still deciding; after the first submit the field re-validates on blur |
| `"human review AI extracted data" --domain ux` | **Disclaimer** ("clearly label AI generated content", High), **Feedback Loop** (thumbs up/down), **Bulk Actions** ("multi-select and bulk edit") | The Disclaimer: the Documents heading carries a "Read by AI" tag, like "AI-generated" on the analysis | Thumbs up/down: confirm and correct are the feedback. **Bulk Actions rejected:** no "Confirm all fields"; each value is confirmed on its own, for the same reason there is no bulk approve (25, items 9 and 27). Revision 2: Total and Currency of one document are confirmed together as one money value, not as a bulk action |
| `"AI confidence uncertainty" --domain ux` | Disclaimer, Feedback Loop, Streaming (same rows as 1.2) | — | No row on showing model uncertainty; the contract decides "sure" in code, so the UI shows the result of checks, never a model confidence or a percentage per field (17 is about the category only) |
| `"file upload limits" --domain ux`; retry `"drag drop file upload" --domain ux` | **No matches**; retry: **Dragging Movements** (WCAG 2.2 AA: "a single-pointer alternative for drag operations") | The native file input is the only upload path, so no drag-only interaction exists | A drop zone: a second pattern to build, test and keep accessible for a developer-only control. Showing limits up front is general guidance (Quick Reference `input-helper-text`, `error-clarity`), labelled as such |
| `"inline validation blur" --domain ux` | Inline Validation, **Focusable Error Summary** (High), **Error Placement** (High: "specific error below the input, `aria-describedby`") | Correction errors sit under the input with `aria-describedby`; the test form's attachment errors join its existing error summary (15.3) | — |
| `"disabled button explain reason" --domain ux` | Back Button (off-topic), **Disabled States** ("reduce opacity and change cursor; don't confuse disabled with normal") | The blocked primary button uses the disabled look of 14.4 | Native `disabled` on the blocked approve button: it would leave the tab order and hide its reason, so it is `aria-disabled` with `aria-describedby` pointing at the visible reason (14.7, D-83) |
| `"file input attachment" --domain ux` | Input Types, **Input Labels** ("always show label"), Input Affordance | Visible labels on the sample checkboxes and the file input; the fieldset legend states "(optional)" (15.3, D-12) | — |
| `"contextual live badge updates" --domain ux` | **Contextual Live Badge Updates** ("one atomic status message, not a bare number"), Compact Label Overflow | Announcements are whole sentences through the one status region: "Order number confirmed. 1 document field still needs checking." | Per-badge live regions |
| `"table mobile responsive" --domain ux` | **Table Handling** ("horizontal scroll or card layout"), Mobile First, Viewport Meta | Mobile first: the field rows stack below `@fields` | Horizontal scroll (an inline correction input inside a sideways-scrolling table is hard to use) and cards (card-in-card, 25 item 4): the rows reflow instead, like the trace (14.17) |
| `"color not only icon status" --domain ux` | **Color Only** ("use icons/text in addition to color") | Every verdict and document status is icon plus words; "Not checked" is a labelled group, not a grey value | — |
| `"focus management after submit" --domain ux`; `"focus not obscured sticky" --domain ux` | Submit Feedback, Z-Index, Focus Appearance; **Focus Not Obscured (Minimum)** ("offset sticky UI with scroll-padding") | "Check the first field" scrolls the field into view with the decision bar's `scroll-padding-bottom` (22.2) | **No verified match** for where focus goes after an inline control is replaced; 14.18's rule (focus stays in the same row: "Change", or the field label after a reprocess) is general guidance consistent with 22.2 (never `body`) |
| `"read only distinction" --domain ux` | Color Only, Line Length, Container Width (off-topic) | — | No verified match; decided tickets show the same rows without controls plus the words "Not checked by a person" (general guidance) |
| `"radio group selection" --domain ux`; retry `"checkbox choice list" --domain ux` | **No matches** both times | — | The sample picker uses native checkboxes in a fieldset, general guidance consistent with the theme switch's native radios (12.5) |
| `"privacy sensitive data" --domain ux` | Bulk Actions, Auto-Play Video (off-topic) | — | No verified match; the privacy rule (fields only, never document text, previews or downloads) comes from the contract |
| `"loading states wait" --domain ux`; `"confirmation destructive action" --domain ux` | **Loading Indicators** ("don't leave long waits unexplained"), Loading States; **Confirmation Dialogs** ("confirm before irreversible actions") | The reprocess after a correction reuses the processing notice and its "taking longer" rule (20.1); a correction in edit mode asks before discarding the edits (dialog, 14.18) | — |
| `--domain icons`: `"document file pdf"`, `"image photo"`, `"check verified"`, `"attachment paperclip"`, `"question warning"`; `"receipt invoice"` | `file`, `file-text`, `upload-simple`; `image`, `camera`; `check-circle`, `check`; **`paperclip`**; `warning`, `warning-circle`; receipt: **no match** | `Paperclip` for the Documents reason group and the attachments legend context; `Warning`, `CheckCircle` as already mapped (10) | File-type icons per document (`file`, `image`): decoration beside a meta line that already says "PDF" or "PNG image" (10: no icons in every row). `upload-simple`: the native file button has a text label |
| `"file upload form action" --stack nextjs`; `"server actions forms" --stack nextjs` | **Use Server Actions for mutations**, **Validate Server Action input** ("Server Actions are public endpoints"), `updateTag` after mutations | Confirm and correct are Server Actions that validate the value and the actor; the test form's action refuses files in demo mode before calling the API | — |
| `"server action body size limit" --stack nextjs`; retry `"body size upload" --stack nextjs` | Validate Server Action input; Validate request body (Zod). **No row on body size** | — | The Server Action body limit (1 MB by default in Next.js) must be raised for uploads: general Next.js guidance, labelled as such in 21.7 |
| `"file input upload" --stack html-tailwind` | Input sizing ("consistent input dimensions") | The file input's button follows the secondary button sizes (14.4) | `h-10 px-3`: our inputs are 32 px (15.3) |

**Revision 2 searches (2026-12-13, aligning 14.18 and 21.7 with the API as built).** Same script, `python`, `--domain ux`:

| Command | What came back | Used | Not used, and why |
|---|---|---|---|
| `"field grouping related inputs"` | **Error Placement** (High: "specific error below the input, `aria-describedby`"), Input Affordance, **Form Labels** | The pair's correction form: one `<fieldset>` with a legend and two labelled inputs; a 422 `invalid_value` goes under the input named by `detail.field` | — |
| `"fieldset legend group"` | **No matches** | — | Fieldset and legend for the money pair are general guidance (Quick Reference `field-grouping`), labelled as such |
| `"error message recovery clarity"` | **Error Recovery** ("provide clear next steps"), **Error Messages** ("`aria-live` or `role=alert`"), Heading Clarity (off-topic) | Every confirm error names its cause and a way on ("Reload", "Try again", "Back to inbox", a time for the budget); row errors use `role="alert"`; the API's `message` is never shown | — |
| `"confirmation destructive reprocess"` | **Confirmation Dialogs** ("confirm before irreversible actions"), **Confirmation Messages** ("brief success message") | The edit-mode dialog now covers every save that reprocesses, confirmations included; status sentences name exactly what was saved ("Total corrected and currency confirmed.") | A dialog for saves that do not reprocess: nothing is lost, so it would only slow the check down |
| `"undo audit history log"`; retry `"activity history timeline"` | **No matches** both times | — | The collapsed "Check history" list in words, without a timeline rail or icons, is general guidance (Quick Reference `progressive-disclosure`, 10: no icons in every row) |
| `"progressive disclosure collapsed details"` | Heading Line Balance (off-topic) | — | No verified match; collapsed by default because the by-lines already answer who checked each value |
| `"number formatting currency"` | **Number Formatting** ("thousand separators"), **Date Formatting** ("locale-aware dates") | Expected totals as money with `Intl.NumberFormat` and the order's currency; the date window as "2 Nov 2026" in `<time>` | Abbreviations (not for money); relative dates (a window needs exact dates) |
| `"rate limit retry later"` (revision 3) | **No matches** | — | The 429 and turned-off copy follow the existing test-form 429 wording (20.3) and Quick Reference `error-recovery` / `error-clarity` (cause plus when to try again), labelled as general guidance |

---

## 2. Identity

**One line:** a calm reviewer's desk where the AI does the legwork and a person signs off.

**Personality:** precise, calm, accountable. It should feel like a well-kept ledger rather than a chat app: every AI claim points to evidence (an order, a policy chunk id, a reason code), and money never moves without a named person.

**Visual idea, in five rules** (v2; rule 1 of v1, "Paper and ink: warm yellow-grey neutrals, structure from lines not shadows", is superseded by D-54 and D-57)

1. **A sage-slate frame, white work surfaces.** The app background and the sidebar are a muted, desaturated sage-slate (`#E9F1EE` light, `#131917` dark). The things you work on (the queue, the ticket, panels, dialogs) are clean surfaces placed on that frame, with a hairline border and, in light mode, a soft shadow. The interface is never "only white", and never a wash of tinted cards either: the tint is the room, not the furniture.
2. **One accent, used for action, selection and focus only.** Petrol (`#136B78` light; `#147684` fill and `#78CDDC` text/focus in dark): primary buttons, links, focus rings, the selection indicator. It never decorates.
3. **Warm colors are signals.** Amber means "a person is needed", orange means "money", red means "security risk or failure". The frame is cool and almost grey and the accent is cool, so these signals are never confused with branding, in either theme.
4. **Evidence is set in mono.** Chunk ids, order numbers, tracking numbers, model names and message ids use IBM Plex Mono. Numbers everywhere use tabular figures.
5. **Two themes designed together.** Light and dark are one design with two value sets (D-53), checked pair by pair (6.3). Dark is a tinted charcoal, not black, and not an inversion.

**Where the boldness goes:** the approval slip (section 14.6), the one place with a heavy colored rule and a tone-tinted header band, a plain-language list of why a person is needed, and the decision. Everything else is quiet so that this moment stands out.

**Wordmark:** the text "Support Copilot" in the UI face (Instrument Sans, D-55) 600 at 16 px, letter-spacing -0.01em, color `fg`. No logo symbol, no sparkles, no robot. Favicon: a 32 px petrol square (radius 8) with "SC" in white Plex Mono 500; it reads on light and dark browser chrome alike.

**Not this:** gradients, glows, glass, neon, purple-to-blue AI branding, sparkle icons for AI, pill-shaped everything, avatars of a "bot persona", hero illustrations, KPI card mosaics, pure-black OLED dark mode, inverted-colour dark mode.

**"Modern" in this product means** (D-53 to D-65): a tinted frame with floating work surfaces; soft two-layer shadows instead of heavy borders; 8 px controls and 12 px panels (never pills); a contemporary grotesk with tight display tracking; larger, calmer page titles and KPI numbers; segmented controls with a raised "thumb"; three themes that follow the operating system live; and motion that is short and purposeful. It does not mean more colour, more animation or more decoration.

---

## 3. Users and workflows

### 3.1 Users

- **Support agents (1 to 5 people)** at a small online homeware store. They work the queue for hours a day, mostly on a laptop (1280 to 1440 px), sometimes on a phone to clear an urgent approval. They know the store's policies better than the AI does and are accountable for what is sent.
- **The store owner or lead**, weekly: reads stats and the weekly report (volume, approval rates, cost).
- **Public demo visitors** (later): recruiters and engineers who have never seen the product. Seeded data, reset daily by the API; replies are never emailed (ADR 0009). They must understand in under a minute what the AI does, what the human does and why money needs a person.

### 3.2 Jobs, in order of frequency

1. **Triage the queue.** See what needs a decision, oldest waiting first, with money and security risk visible in the list.
2. **Decide on a ticket.** Read the customer email, see what the AI understood (category, confidence, intent), the order facts it looked up, the policy chunks it cited, its short decision summary and the draft. Then approve, edit or reject. Money-related tickets always need this explicit decision, and the reasons are spelled out.
3. **Handle delivery problems.** See whether an approved reply was sent; retry a failed one, knowing a retry of a stuck reply can send it twice.
4. **Check the numbers.** Volume, approval and edit rates, decision time, LLM latency and cost, for a window of days.
5. **Read the weekly report.**
6. **Try it** (mostly demo visitors and developers): send a test email through a form; it becomes a ticket and never sends real email.

### 3.3 Core flow (the one the design is optimised for)

Open inbox (default view "Needs approval") → the oldest ticket is at the top → `j`/`k` or click to open it in the detail pane → read the approval slip (why a person is needed) → read the email and draft, check the order facts and cited policies beside it → `a` approve (money tickets: confirm dialog), `e` edit, or `r` reject → the ticket status updates in place and a "Next ticket" control takes focus → continue.

---

## 4. References

Used for craft level, not copied. Nothing here reproduces another product's colors, type, layout signature or iconography.

| Reference | What we take | What we do not take |
|---|---|---|
| Linear | Keyboard-first queue work (`j`/`k`, `?` for shortcuts), dense but calm lists, instant state feedback. | Its purple/indigo, its command-palette-first navigation, its dark default. |
| Stripe Dashboard | How money is presented: tabular figures, currency always shown, exact amounts, quiet tables, careful empty and error states. | The blurple accent, gradient marketing surfaces. |
| Help Scout / Front / Intercom inbox | Split pane (queue left, conversation right); the customer's email as the anchor of the detail view. | Chat bubbles, bot avatars, bright blue. |
| Attio | Table craft: hairline borders, aligned columns, restrained header styling. | Its record-centric CRM structure. |
| Vercel dashboard | Restraint: monochrome plus one accent, typography-led hierarchy. | Black-and-white identity, Geist font. |
| GOV.UK Design System | Error summary pattern, plain language, "(optional)" labelling, confirmation pages that say what happens next. | Its visual style. |

---

## 5. Information architecture and route map

```
/sign-in                    public
/                           redirects to /inbox
/inbox                      queue (default view: Needs approval)
/tickets/[id]               ticket detail (with the queue beside it at >= 1280 px)
/stats                      operational stats, ?days=7|14|30|90
/reports                    list of weekly reports
/reports/[week]             one week, [week] = Monday as YYYY-MM-DD (UTC)
/test-email                 "Send a test email" form
not-found, error            global and per-route
```

**Primary navigation (sidebar or drawer), in this order:** Inbox, Stats, Reports, Test email. Then, separated at the bottom: the signed-in display name and Sign out.

**URL state.** Everything a person might want to share or come back to lives in the URL:

- Inbox and the queue beside a ticket: `?view=needs-approval|all|processing|auto-approved|approved|rejected|failed`, `&category=<Category>`, `&q=<text>`. `view` defaults to `needs-approval`. Links from the queue to a ticket carry the same query string, so `/tickets/[id]?view=all&q=mug` shows the same queue beside the ticket and "Back to inbox" restores it.
- Stats: `?days=`.
- Reports: the week is in the path.

**Route groups (for the engineer).** `/inbox` and `/tickets/[id]` share one layout segment (for example `app/(app)/(queue)/layout.tsx`) that renders the queue list. At >= 1280 px the list is visible on both routes; below 1280 px it is visible only on `/inbox`. The list is a client component that reads the search params; the ticket detail is a Server Component. All signed-in routes sit under an `(app)` group with the shell; `/sign-in` sits outside it. Auth redirects belong in `proxy.ts` (Next 16), per the stack search.

**Mapping views to the API (`GET /tickets`).**

| View | Label | API filter |
|---|---|---|
| `needs-approval` | Needs approval | `status=awaiting_approval` |
| `all` | All | none |
| `processing` | Processing | `status=received&status=processing` (G-5 resolved) |
| `auto-approved` | Auto-approved | `status=auto_approved` |
| `approved` | Approved | `status=approved` |
| `rejected` | Rejected | `status=rejected` |
| `failed` | Failed | `status=failed` |

---

## 6. Color

Two themes, light and dark, plus "System", which follows the operating system live (D-53). v1's "light mode only" (D-6) is superseded. Every semantic token below has a light and a dark value and is written once, as `light-dark(<light>, <dark>)` (section 11, D-61), so components never branch on the theme.

**v1 values.** v1's warm "paper" neutrals (`--p-neutral-*`, `#F6F6F3` canvas and so on) are retired by D-54. Their old values are listed next to their replacements in the migration table in 11.2, and the full v1 table is in git history (`docs/DESIGN.md` at c4b526b). The petrol accent, the five tone hues (green, amber, orange, red, blue) and the six data-visualisation hues are unchanged in light mode.

### 6.1 Primitives

Primitives are plain CSS variables named `--p-*`. **Components never use primitives directly**; they use the semantic tokens in 6.2. Primitives are not registered in `@theme`, so Tailwind generates no utilities for them. The new neutral scales were built in OKLCH (hue 172, chroma 0.005 to 0.013) and converted to sRGB hex; the hex is normative.

**Sage-slate (light-theme neutrals), `--p-sage-*`.** The muted secondary colour (D-54): a desaturated grey-green that sits between sage and slate.

| Variable | Hex | OKLCH (L C h) | Role in light theme |
|---|---|---|---|
| `--p-sage-0` | `#FFFFFF` | 1.000 0 – | surfaces, fields, raised |
| `--p-sage-50` | `#F1F6F5` | 0.969 0.005 183 | sunken, hover on surface |
| `--p-sage-100` | `#E9F1EE` | 0.951 0.009 172 | canvas (frame), sidebar |
| `--p-sage-150` | `#E1EAE7` | 0.929 0.010 174 | muted fill, frame hover, skeleton, neutral tone bg |
| `--p-sage-200` | `#D7E1DD` | 0.901 0.012 170 | lines, muted hover, chart grid, confidence track |
| `--p-sage-300` | `#C7D2CE` | 0.854 0.013 172 | strong lines, muted pressed |
| `--p-sage-400` | `#9BA6A2` | 0.715 0.014 172 | disabled text only |
| `--p-sage-450` | `#79837F` | 0.600 0.013 172 | control borders (3:1) |
| `--p-sage-500` | `#6C7672` | 0.556 0.013 170 | icons, chart axis |
| `--p-sage-600` | `#57605D` | 0.480 0.012 174 | tertiary text |
| `--p-sage-700` | `#414A47` | 0.400 0.013 174 | secondary text |
| `--p-sage-800` | `#2A3230` | 0.309 0.012 179 | demo banner |
| `--p-sage-900` | `#171D1B` | 0.224 0.010 173 | primary text, tooltip fill |

**Ink (dark-theme neutrals), `--p-ink-*`.** The same hue as sage, at low lightness: a tinted charcoal, never black.

| Variable | Hex | OKLCH (L C h) | Role in dark theme |
|---|---|---|---|
| `--p-ink-900` | `#131917` | 0.206 0.010 173 | canvas (frame), sidebar, sunken, fields |
| `--p-ink-850` | `#181E1C` | 0.228 0.010 173 | surfaces, frame hover |
| `--p-ink-800` | `#1D2421` | 0.252 0.012 168 | raised (dialogs, popovers, toasts), hover on surface |
| `--p-ink-750` | `#242A28` | 0.278 0.009 174 | muted fill, skeleton, neutral tone bg |
| `--p-ink-700` | `#2A312E` | 0.305 0.011 168 | lines, muted hover, chart grid, demo banner |
| `--p-ink-650` | `#333A37` | 0.341 0.011 168 | muted pressed, confidence track, neutral tone line |
| `--p-ink-600` | `#404744` | 0.390 0.010 168 | strong lines |
| `--p-ink-500` | `#6F7572` | 0.556 0.009 165 | control borders (3:1), disabled text |
| `--p-ink-400` | `#8E9491` | 0.661 0.008 165 | icons, chart axis, confidence medium |
| `--p-ink-300` | `#A6ACAA` | 0.739 0.007 174 | tertiary text |
| `--p-ink-200` | `#C2C9C7` | 0.830 0.008 177 | secondary text |
| `--p-ink-100` | `#E9F0EE` | 0.949 0.008 177 | primary text, tooltip fill |

**Petrol (accent).** Unchanged v1 steps plus four steps for dark mode.

| Variable | Hex | Use |
|---|---|---|
| `--p-petrol-50` | `#EEF6F7` | light: selected row, accent-subtle |
| `--p-petrol-100` | `#D5EAEC` | light: accent-muted (text selection) |
| `--p-petrol-150` | `#B2E1EA` | **new**, dark: text on accent-subtle/-muted |
| `--p-petrol-200` | `#A9D3D8` | (reserve) |
| `--p-petrol-300` | `#78CDDC` | **new**, dark: links, focus ring, selection indicator |
| `--p-petrol-550` | `#147684` | **new**, dark: primary button fill |
| `--p-petrol-600` | `#136B78` | light: accent, focus, indicator; dark: accent hover |
| `--p-petrol-700` | `#0E5762` | light: links, accent hover; dark: accent pressed |
| `--p-petrol-800` | `#0B4650` | light: text on accent-subtle; dark: accent-muted |
| `--p-petrol-950` | `#113339` | **new**, dark: selected row, accent-subtle |

**Tones, light** (unchanged from v1): green `50 #EDF7EF`, `200 #B7DFC0`, `600 #23813F`, `700 #1D6B34`; amber `50 #FDF5E3`, `200 #F0D592`, `700 #9A6407`, `800 #7A4E05`; orange `50 #FDF0E8`, `200 #F3C4A6`, `600 #C2521A`, `800 #8A3510`; red `50 #FCEDEC`, `200 #F1BDB8`, `600 #C0362C`, `700 #A3231B`, `800 #86190F`; blue `50 #EDF3FB`, `200 #BCD3F0`, `600 #2F62A8`, `700 #1F4F8F`.

**Tones, dark** (new). Each hue keeps its v1 OKLCH hue (green 149, amber 72, orange 45, red 27, blue 257); the four roles are fixed lightness steps: `bg` L 0.285, `line` L 0.42, `icon` L 0.76, `fg` L 0.86. Named by role because they are tuned per role, not as a general scale.

| Variable | green | amber | orange | red | blue |
|---|---|---|---|---|---|
| `--p-{hue}-dk-bg` | `#19301E` | `#38260F` | `#3D2317` | `#3E211E` | `#1B2B40` |
| `--p-{hue}-dk-line` | `#305838` | `#65461D` | `#6D402C` | `#6E3D38` | `#344E73` |
| `--p-{hue}-dk-icon` | `#78C687` | `#E0A454` | `#F0986F` | `#F49287` | `#7FB3FD` |
| `--p-{hue}-dk-fg` | `#ADE0B5` | `#F2C997` | `#FEC1A6` | `#FEBFB7` | `#B5D3FE` |

Plus `--p-red-dk-solid` `#B6322D` and `--p-red-dk-solid-hover` `#A12623` (danger button fill in dark; white text).

**Data visualisation.** Light (unchanged): ochre `#A86A12`, plum `#7B4B94`, steel `#3F6BA6`, olive `#5F7425`, terracotta `#B04A35` (`--p-{name}-600`), series 1 is petrol-600. Dark (new, OKLCH L 0.72 at each hue): `--p-viz-dk-1` `#58B4C4` (petrol), `--p-viz-dk-2` `#D39747` (ochre), `--p-viz-dk-3` `#BC91D0` (plum), `--p-viz-dk-4` `#79A7E2` (steel), `--p-viz-dk-5` `#95B162` (olive), `--p-viz-dk-6` `#E58870` (terracotta).

### 6.2 Semantic tokens

Registered in `@theme` as `--color-*` (so `bg-surface`, `text-fg-secondary`, `border-line` and so on exist), each defined as `light-dark(<light>, <dark>)`. Default Tailwind colors stay removed (`--color-*: initial`), so `bg-blue-500` compiles into nothing; this is still how "no one-off colors" is enforced. **New** marks a token added in v2; **changed** marks a token whose role changed.

**Surfaces.** The frame-and-surface model (D-58): `canvas` and `sidebar` are the tinted frame; `surface` is where work happens; `surface-raised` floats above it.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-canvas` | sage-100 `#E9F1EE` | ink-900 `#131917` | App frame: page background, gutter around the inset panel, stats/reports/test-email/sign-in pages |
| `--color-sidebar` **new** | sage-100 `#E9F1EE` | ink-900 `#131917` | Sidebar, mobile drawer, top bar below 1024 px. Equal to canvas today; a separate token so the two can be tuned apart without touching components |
| `--color-surface` | `#FFFFFF` | ink-850 `#181E1C` | Inset work panel (queue and ticket), panels, cards, KPI strip, tables, decision bar, sign-in panel |
| `--color-surface-raised` **new** | `#FFFFFF` | ink-800 `#1D2421` | Things above a surface: dialogs, drawer content, popovers, menus, toasts, the current nav item, the selected segment ("thumb") |
| `--color-surface-sunken` | sage-50 `#F1F6F5` | ink-900 `#131917` | Inside a surface: customer email body, policy text, raw markdown and other code-like blocks, table header row |
| `--color-field` **new** | `#FFFFFF` | ink-900 `#131917` | Input, select and textarea backgrounds (dark fields sit lower than their panel) |
| `--color-muted` **new** | sage-150 `#E1EAE7` | ink-750 `#242A28` | The secondary colour as a fill: secondary buttons, segmented-control track, `Kbd`, neutral tags that need a fill |
| `--color-muted-hover` **new** | sage-200 `#D7E1DD` | ink-700 `#2A312E` | Hover on `muted` fills |
| `--color-muted-pressed` **new** | sage-300 `#C7D2CE` | ink-650 `#333A37` | Pressed `muted` fills |
| `--color-surface-hover` | sage-50 `#F1F6F5` | ink-800 `#1D2421` | Row and ghost-button hover on a surface |
| `--color-surface-hover-canvas` | sage-150 `#E1EAE7` | ink-850 `#181E1C` | Hover on the frame (sidebar and drawer items) |
| `--color-surface-selected` | petrol-50 `#EEF6F7` | petrol-950 `#113339` | Selected queue row (always with the `indicator` bar) |
| `--color-surface-inverse` | sage-900 `#171D1B` | ink-100 `#E9F0EE` | Tooltips (dark chip in light mode, light chip in dark mode) |
| `--color-skeleton` | sage-150 `#E1EAE7` | ink-750 `#242A28` | Skeleton blocks |
| `--color-scrim` | `rgb(23 29 27 / 0.40)` | `rgb(0 0 0 / 0.60)` | Behind dialogs and the drawer |

**Text and icons**

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-fg` | sage-900 `#171D1B` | ink-100 `#E9F0EE` | Primary text, headings, values |
| `--color-fg-secondary` | sage-700 `#414A47` | ink-200 `#C2C9C7` | Labels, secondary text, table headers |
| `--color-fg-tertiary` | sage-600 `#57605D` | ink-300 `#A6ACAA` | Metadata, timestamps, helper text, placeholders. The lightest colour allowed for text |
| `--color-fg-disabled` | sage-400 `#9BA6A2` | ink-500 `#6F7572` | Disabled control text only (exempt; always with the disabled attribute) |
| `--color-fg-inverse` **changed** | `#FFFFFF` | sage-900 `#171D1B` | Text on `surface-inverse` (tooltips) **only**. No longer used on accent or danger fills |
| `--color-fg-on-accent` **new** | `#FFFFFF` | `#FFFFFF` | Text and icons on `accent` fills (primary button, favicon) |
| `--color-fg-on-danger` **new** | `#FFFFFF` | `#FFFFFF` | Text and icons on `danger-solid` |
| `--color-fg-accent` | petrol-700 `#0E5762` | petrol-300 `#78CDDC` | Links, text buttons |
| `--color-fg-on-accent-subtle` | petrol-800 `#0B4650` | petrol-150 `#B2E1EA` | Text on `accent-subtle` and `accent-muted` |
| `--color-icon` | sage-500 `#6C7672` | ink-400 `#8E9491` | Default icon colour (non-text, 3:1 minimum) |

**Lines and focus**

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-line` | sage-200 `#D7E1DD` | ink-700 `#2A312E` | Dividers, panel, card and table borders (decorative structure) |
| `--color-line-strong` | sage-300 `#C7D2CE` | ink-600 `#404744` | Customer-email quote rule, hovered panel border, secondary-button border, `Kbd` border |
| `--color-line-control` | sage-450 `#79837F` | ink-500 `#6F7572` | Borders of inputs, selects, checkboxes, radios and the selected segment (3:1 non-text contrast) |
| `--color-focus` | petrol-600 `#136B78` | petrol-300 `#78CDDC` | Focus outline |

**Accent**

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-accent` | petrol-600 `#136B78` | petrol-550 `#147684` | Primary button fill (charts use `viz-*`, not this token) |
| `--color-accent-hover` | petrol-700 `#0E5762` | petrol-600 `#136B78` | Primary hover |
| `--color-accent-pressed` | petrol-800 `#0B4650` | petrol-700 `#0E5762` | Primary pressed |
| `--color-accent-subtle` | petrol-50 `#EEF6F7` | petrol-950 `#113339` | Same as `surface-selected` |
| `--color-accent-muted` **changed** | petrol-100 `#D5EAEC` | petrol-800 `#0B4650` | Text selection highlight (`::selection`). No longer the selected segment (D-60) |
| `--color-indicator` **new** | petrol-600 `#136B78` | petrol-300 `#78CDDC` | The 2 px selection bar: selected queue row, current nav item. A separate token because the dark accent fill (`#147684`) is only 2.54:1 on the dark selected row; the indicator must be 3:1 against it (6.3) |

**Tones.** Every tone has four roles: `-fg` (text), `-icon`, `-bg` (tint), `-line` (border of a tinted element). Meanings are unchanged from v1.

| Tone | `-fg` light / dark | `-icon` light / dark | `-bg` light / dark | `-line` light / dark | Meaning |
|---|---|---|---|---|---|
| `success` | `#1D6B34` / `#ADE0B5` | `#23813F` / `#78C687` | `#EDF7EF` / `#19301E` | `#B7DFC0` / `#305838` | Reply approved or sent |
| `attention` | `#7A4E05` / `#F2C997` | `#9A6407` / `#E0A454` | `#FDF5E3` / `#38260F` | `#F0D592` / `#65461D` | A person is needed; stale or changed data |
| `money` | `#8A3510` / `#FEC1A6` | `#C2521A` / `#F0986F` | `#FDF0E8` / `#3D2317` | `#F3C4A6` / `#6D402C` | Money is involved |
| `danger` | `#A3231B` / `#FEBFB7` | `#C0362C` / `#F49287` | `#FCEDEC` / `#3E211E` | `#F1BDB8` / `#6E3D38` | Security risk, failure, destructive action |
| `info` | `#1F4F8F` / `#B5D3FE` | `#2F62A8` / `#7FB3FD` | `#EDF3FB` / `#1B2B40` | `#BCD3F0` / `#344E73` | In progress, neutral information |
| `neutral` **changed** | sage-700 `#414A47` / ink-200 `#C2C9C7` | sage-500 `#6C7672` / ink-400 `#8E9491` | sage-150 `#E1EAE7` / ink-750 `#242A28` | sage-200 `#D7E1DD` / ink-650 `#333A37` | Closed, inactive, labels |

Token names: `--color-success-fg`, `--color-success-icon`, `--color-success-bg`, `--color-success-line`, and the same for `attention`, `money`, `danger`, `info`, `neutral`. Solids and rules:

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-danger-solid` | red-700 `#A3231B` | `#B6322D` | Danger button fill (`fg-on-danger` text) |
| `--color-danger-solid-hover` | red-800 `#86190F` | `#A12623` | Danger button hover |
| `--color-money-rule` | orange-600 `#C2521A` | orange-dk-icon `#F0986F` | 4 px left rule of the approval slip for money |
| `--color-danger-rule` | red-600 `#C0362C` | red-dk-icon `#F49287` | 4 px left rule of the approval slip for security |
| `--color-attention-rule` | amber-700 `#9A6407` | amber-dk-icon `#E0A454` | 4 px left rule of the approval slip otherwise (slip only, D-78) |

**Demo banner** (new tokens, D-63; the attention variant of 12.1 keeps using the attention tone)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-banner-bg` | sage-800 `#2A3230` | ink-700 `#2A312E` | Demo banner strip |
| `--color-banner-fg` | sage-50 `#F1F6F5` | ink-100 `#E9F0EE` | Demo banner text |

**Confidence** (section 17)

| Token | Light | Dark |
|---|---|---|
| `--color-confidence-high` | petrol-600 `#136B78` | viz-dk-1 `#58B4C4` |
| `--color-confidence-medium` | sage-600 `#57605D` | ink-400 `#8E9491` |
| `--color-confidence-low` | amber-700 `#9A6407` | amber-dk-icon `#E0A454` |
| `--color-confidence-track` | sage-200 `#D7E1DD` | ink-650 `#333A37` |
| `--color-confidence-threshold` | sage-900 `#171D1B` | ink-100 `#E9F0EE` |

**Agent trace** (14.17, D-79; aliases, so the trace follows the confidence and viz values)

| Token | Light | Dark | Meaning |
|---|---|---|---|
| `--color-trace-track` | = `confidence-track` (sage-200 `#D7E1DD`) | = `confidence-track` (ink-650 `#333A37`) | Track behind every step bar |
| `--color-trace-bar` | = `viz-1` (petrol-600 `#136B78`) | = `viz-1` (viz-dk-1 `#58B4C4`) | Step finished ok |
| `--color-trace-bar-error` | = `danger-icon` (red-600 `#C0362C`) | = `danger-icon` (red-dk-icon `#F49287`) | Step failed (the row also says "Failed: …") |
| `--color-trace-bar-paused` | = `viz-axis` (sage-500 `#6C7672`) | = `viz-axis` (ink-400 `#8E9491`) | Step interrupted for human approval (the row also says "Waiting for a person") |

**Data visualisation** (section 19)

| Token | Light | Dark | Default meaning |
|---|---|---|---|
| `--color-viz-1` | petrol-600 `#136B78` | `#58B4C4` | single-series default |
| `--color-viz-2` | ochre-600 `#A86A12` | `#D39747` | |
| `--color-viz-3` | plum-600 `#7B4B94` | `#BC91D0` | |
| `--color-viz-4` | steel-600 `#3F6BA6` | `#79A7E2` | |
| `--color-viz-5` | olive-600 `#5F7425` | `#95B162` | |
| `--color-viz-6` | terracotta-600 `#B04A35` | `#E58870` | |
| `--color-viz-grid` | sage-200 `#D7E1DD` | ink-700 `#2A312E` | gridlines |
| `--color-viz-axis` | sage-500 `#6C7672` | ink-400 `#8E9491` | baseline (zero line) |

**Categories.** Categories are **text only** in lists and detail (D-20, unchanged). Colours exist only for charts that must tell categories apart; each `--color-cat-*` points at a viz token, so it switches with the theme:

| Token | Maps to | Category |
|---|---|---|
| `--color-cat-order-status` | viz-4 steel | `order_status` |
| `--color-cat-refund` | viz-6 terracotta | `refund` |
| `--color-cat-return` | viz-2 ochre | `return` |
| `--color-cat-product-question` | viz-1 petrol | `product_question` |
| `--color-cat-complaint` | viz-3 plum | `complaint` |
| `--color-cat-other` | `icon` | `other` |
| `--color-cat-unclassified` | `icon`, hatched | `unclassified` |

Ticket statuses, reply statuses and approval reasons map to tones; the mappings are in section 16 (one source of truth, no separate status variables).

**Where the muted secondary appears** (so it is used deliberately, not everywhere): the frame (`canvas`, `sidebar`), `muted` fills (secondary buttons, segmented tracks, `Kbd`, neutral badges), `surface-sunken` blocks inside panels (customer email, policy text, table header row) and hover states. It is never used for text, for status or for the primary action.

### 6.3 Contrast (checked in both themes)

Ratios computed on 2026-12-12 with the WCAG 2.x relative-luminance formula from the hex values above (a script in the architect's scratchpad, not committed; any reviewer can recompute with any WCAG checker). AA needs 4.5:1 for normal text, 3:1 for large text, icons, focus indicators, control boundaries and state indicators. Every pair passes in both themes; the lowest values are called out.

**Text**

| Pair | Light | Dark | Need |
|---|---|---|---|
| fg on surface / canvas / raised / muted / field | 17.10 / 14.89 / 17.10 / 13.95 / 17.10 | 14.63 / 15.40 / 13.69 / 12.64 / 15.40 | 4.5 ✔ |
| fg on surface-selected | 15.60 | 11.67 | 4.5 ✔ |
| fg-secondary on surface / canvas / sunken / muted / frame hover | 9.15 / 7.96 / 8.38 / 7.46 / 7.46 | 10.05 / 10.58 / 10.58 / 8.68 / 10.05 | 4.5 ✔ |
| fg-tertiary on surface / canvas / raised / sunken | 6.49 / 5.65 / 6.49 / 5.95 | 7.33 / 7.72 / 6.86 / 7.72 | 4.5 ✔ |
| fg-tertiary on muted / frame hover / surface-selected (lowest text pairs) | 5.29 / 5.29 / 5.92 | 6.34 / 7.33 / 5.85 | 4.5 ✔ |
| fg-accent (links) on surface / canvas / raised / sunken / selected / muted | 8.21 / 7.15 / 8.21 / 7.52 / 7.49 / 6.69 | 9.32 / 9.81 / 8.72 / 9.81 / 7.43 / 8.05 | 4.5 ✔ |
| fg-on-accent on accent / accent-hover / accent-pressed | 6.17 / 8.21 / 10.47 | 5.31 / 6.17 / 8.21 | 4.5 ✔ |
| fg-on-danger on danger-solid / hover | 7.46 / 9.72 | 6.03 / 7.45 | 4.5 ✔ |
| fg-on-accent-subtle on accent-subtle / accent-muted | 9.55 / 8.38 | 9.54 / 7.40 | 4.5 ✔ |
| fg on accent-muted (`::selection`) | 13.69 | 9.05 | 4.5 ✔ |
| fg-inverse on surface-inverse (tooltip) | 17.10 | 14.79 | 4.5 ✔ |
| banner-fg on banner-bg | 12.05 | 11.52 | 4.5 ✔ |
| success fg on bg / on surface | 5.98 / 6.55 | 9.51 / 11.36 | 4.5 ✔ |
| attention fg on bg / on surface / on canvas | 6.63 / 7.19 / 6.26 | 9.35 / 10.94 / 11.51 | 4.5 ✔ |
| money fg on bg (slip band) / on surface | 7.24 / 8.09 | 9.23 / 10.79 | 4.5 ✔ |
| danger fg on bg / on surface / on canvas | 6.56 / 7.46 / 6.50 | 9.26 / 10.75 / 11.32 | 4.5 ✔ |
| info fg on bg | 7.31 | 9.35 | 4.5 ✔ |
| neutral fg on bg | 7.46 | 8.68 | 4.5 ✔ |
| fg on tone bg (slip header band: danger / money / attention) | 15.04 / 15.31 / 15.75 | 12.60 / 12.52 / 12.51 | 4.5 ✔ |
| fg-secondary on tone bg (danger / money / attention) | 8.04 / 8.19 / 8.43 | 8.66 / 8.60 / 8.59 | 4.5 ✔ |

**Non-text (icons, control boundaries, focus, indicators, data)**

| Pair | Light | Dark | Need |
|---|---|---|---|
| icon on surface / canvas / raised | 4.70 / 4.09 / 4.70 | 5.47 / 5.76 / 5.12 | 3 ✔ |
| icon on muted / frame hover (lowest) | 3.83 / 3.83 | 4.73 / 5.47 | 3 ✔ |
| line-control on surface / field / raised | 3.91 / 3.91 / 3.91 | 3.60 / 3.79 / 3.36 | 3 ✔ |
| line-control on canvas / muted (lowest: selected segment on its track) | 3.41 / 3.19 | 3.79 / 3.11 | 3 ✔ |
| focus on surface / canvas / raised / muted / selected | 6.17 / 5.37 / 6.17 / 5.03 / 5.63 | 9.32 / 9.81 / 8.72 / 8.05 / 7.43 | 3 ✔ |
| indicator on surface-selected / on raised (nav item) | 5.63 / 6.17 | 7.43 / 8.72 | 3 ✔ |
| tone icon on tone bg (success / attention / money / danger / info / neutral) | 4.47 / 4.61 / 4.16 / 4.85 / 5.48 / 3.83 | 6.90 / 6.62 / 6.50 / 6.46 / 6.66 / 4.73 | 3 ✔ |
| slip rules on surface (money / danger / attention) | 4.65 / 5.52 / 5.00 | 7.59 / 7.50 / 7.74 | 3 ✔ |
| error border (danger-icon) on field | 5.52 | 7.89 | 3 ✔ |
| confidence high / medium / low fill on track | 4.62 / 4.85 / 3.74 | 4.85 / 3.77 / 5.33 | 3 ✔ |
| threshold tick on track | 12.79 | 10.08 | 3 ✔ |
| viz-1 to viz-6 on surface | 6.17, 4.43, 6.41, 5.43, 5.24, 5.42 | 7.04, 6.68, 6.52, 6.80, 7.04, 6.52 | 3 ✔ |
| viz-axis on surface | 4.70 | 5.47 | 3 ✔ |
| trace-bar / trace-bar-error / trace-bar-paused on trace-track (D-79) | 4.62 / 4.13 / 3.51 | 4.85 / 5.17 / 3.77 | 3 ✔ |

**Decorative or exempt (never the only signal)**

| Pair | Light | Dark | Note |
|---|---|---|---|
| line on surface | 1.34 | 1.27 | structure only; never the only boundary of a control |
| line-strong on surface | 1.55 | 1.77 | structure only |
| muted fill vs surface | 1.23 | 1.16 | secondary buttons are identified by their text label (D-59); not a state indicator |
| surface-selected vs surface | 1.10 | 1.25 | selection is carried by the `indicator` bar and `aria-current`, not the tint |
| accent fill vs surface | 6.17 | 3.19 | primary buttons are identified by their label; reported for information |
| viz-grid on surface | 1.34 | 1.27 | gridlines are deliberately faint (skill `gridline-subtle`) |
| fg-disabled on surface | 2.51 | 3.60 | exempt (disabled); never used for meaningful text |
| tone line (notice border, D-78) on surface / canvas / its own tone bg, all six tones | 1.34 to 1.65 / 1.16 to 1.44 / 1.09 to 1.45 | 1.45 to 2.08 / 1.53 to 2.19 / 1.25 to 1.74 | a notice is not a control, so 1.4.11 asks for no boundary; its tone is carried by the icon (3:1+, "tone icon on tone bg" above) and the title (14.14) |

Any new pair must be checked in **both** themes and added here before it ships.

**D-83 (Documents, 14.18) adds no colour token and no new pair.** Its badges use the tone pairs above (success, attention, danger, neutral: fg on bg, icon on bg), its reasons and meta use `fg-secondary` / `fg-tertiary` on `surface`, its summary line and the decision bar's blocked line use `attention-fg` on `surface` (7.19 / 10.94, above) and `attention-icon` on `surface` (5.00 light / 7.74 dark, recomputed 2026-12-13 with the same formula; the same pair the trace's failed-attempt items already use, and equal to the `attention-rule` row), the inputs and buttons are the existing components.

---

## 7. Typography

### 7.1 Families

v2 (D-55): the UI face changes from IBM Plex Sans to **Instrument Sans**; the evidence face stays IBM Plex Mono. v1's "IBM Plex Sans (UI and reading text)" is superseded.

- **Instrument Sans** (UI and reading text). Variable font, axes `wght` 400 to 700 and `wdth` 75 to 100; we use `wdth` 100 only and weights 400, 500, 600. No 700, no italic (emphasis is weight 500 or 600). A contemporary grotesk (2023) with crisp, slightly condensed forms: modern without being the default face of every AI dashboard (Inter, Plus Jakarta Sans) or another product's signature (Geist, Söhne).
- **IBM Plex Mono** (evidence: chunk ids, order numbers, tracking numbers, message ids, model names, keyboard keys, raw markdown). Weights 400, 500. Unchanged.

Both are free (SIL Open Font License) and self-hosted through `next/font/google` (`Instrument_Sans`, `IBM_Plex_Mono`) with `subsets: ['latin', 'latin-ext']`, `display: 'swap'`, exposed as CSS variables `--font-instrument` and `--font-plex-mono`. No `<link>` to Google Fonts and no CDN. Load Instrument Sans as the single variable file (no `weight` list) and preload it; Plex Mono is not preloaded (not above the fold on most screens).

**Measured, not assumed** (from the Google Fonts source files, 2026-12-12): Instrument Sans has a `tnum` (tabular figures) feature, but its **default figures are proportional** (Plex's default figures were tabular). Hence the global rule in 7.3. Set at 14 px, the sample string "Daily AI budget used up until 00:00 UTC. Needs approval Refund policy" is 456 px in Instrument Sans and 446 px in Plex Sans (+2.3%); x-height 0.51 em (Plex 0.52 em), so 14 px UI text reads the same size.

**Scripts.** Instrument Sans covers Latin and Latin Extended only. Cyrillic or Greek in a customer email falls back to the system UI face through the fallback stack (Plex Sans covered both). Homoglyph text ("Mixed alphabets", 16.3) is still flagged by the API reason, which the slip names; the fallback does not hide it.

Fallback stacks: `ui-sans-serif, system-ui, sans-serif` and `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`.

### 7.2 Type scale

Role-based names. Tailwind defaults are removed (`--text-*: initial`), so only these exist. v2 (D-56) enlarges the three display roles and tightens their tracking; body sizes, and so the density of the tool, are unchanged.

| Token | Size / line height | Weight | Tracking | Use | v1 |
|---|---|---|---|---|---|
| `--text-caption` | 12 / 16 px | 400 or 500 | 0 | Table headers, badges, chart ticks, timestamps in dense rows. Never for sentences. | same |
| `--text-small` | 13 / 18 px | 400 | 0 | Secondary row text, helper text, citation meta | same |
| `--text-body` | 14 / 20 px | 400 | 0 | Default UI text, buttons, inputs (pointer: fine), table cells | same |
| `--text-prose` | 16 / 26 px | 400 | 0 | Customer email, draft and final reply, policy text, report prose; all inputs below 768 px (prevents iOS zoom) | same |
| `--text-heading` | 16 / 24 px | 600 | -0.005em | Section headings (h2), panel titles, h3 outside panels | tracking was 0 |
| `--text-title` | 20 / 28 px | 600 | -0.01em | Ticket subject (h1 on the ticket), dialog titles | 18 / 26, -0.005em |
| `--text-page` | 24 / 32 px | 600 | -0.015em | Page titles (h1) | 20 / 28, -0.01em |
| `--text-metric` | 28 / 36 px | 600 | -0.02em | KPI values | 24 / 32, weight 500 |

Below 768 px `--text-page` stays 24 px; the ticket subject (`text-title`) stays 20 px and wraps (never truncates).

### 7.3 Rules

- **Sub-headings (h3) inside a section or panel** (for example "Line items", "Shipments", "Refunds" in the Order section) use `text-body` at weight 600 (14 / 20 px), never anything smaller than body text (D-36). No new size is added. This applies to sub-headings within a panel's content only; a panel's own title (for example a chart panel's title, even when it is an h3 under a page h2) stays `text-heading` (D-42).
- **Tabular figures** (`font-variant-numeric: tabular-nums`) on every number in tables, KPIs, money, confidence, times and counts. v2 (D-55): because Instrument Sans defaults to proportional figures, `body` sets `tabular-nums` globally, and only running prose switches back to `proportional-nums` (the `.plain-text` blocks: customer email, draft, final reply, policy text, report prose). The `.tabular` utility stays for clarity but is no longer the only safeguard.
- Numbers in tables are right-aligned; text is left-aligned.
- Line length: reading blocks (email, draft, policy text) max `--container-reading` (42rem, about 70 to 75 characters at 16 px).
- Headings use `text-wrap: balance`; prose uses `text-wrap: pretty` where supported.
- Sentence case everywhere, including buttons, table headers and navigation. No all-caps labels.
- Long tokens (emails, ids, URLs) use `overflow-wrap: anywhere` inside a shrinkable flex/grid child (`min-width: 0`). Never `word-break: break-all` on prose.
- Truncation: only for single-line row fields (subject, customer). The full text must be reachable: the row opens the ticket, and the truncated element has the full value in its accessible name.
- Customer and AI text are rendered with `white-space: pre-wrap`, never as HTML.

---

## 8. Spacing and density

Base unit 4 px (`--spacing: 0.25rem`, Tailwind's default multiplier). The dense tier from the skill's density dial (2, 4, 8, 12, 16, 24, 32) is the core; a few larger steps exist for page layout.

**Allowed steps** (Tailwind multipliers → px): `0.5` 2, `1` 4, `1.5` 6, `2` 8, `3` 12, `4` 16, `5` 20, `6` 24, `8` 32, `10` 40, `12` 48, `16` 64. Anything else (for example `p-7`, `gap-9`, arbitrary `[13px]`) is not allowed. The design reviewer checks this.

**Rhythm**

| Context | Value |
|---|---|
| Inside badges and tags | 2 px vertical, 6 px horizontal |
| Inside controls (button, input) | 8 to 12 px horizontal |
| Between related controls | 8 px |
| Queue row padding | 12 px vertical, 16 px horizontal |
| Table cell padding | 8 px vertical, 12 px horizontal |
| Panel padding | 16 px (24 px at >= 1280 for reading panels) |
| Between sections in a pane | 24 px; 32 px between major page sections |
| Page gutter | 16 px (< 768), 24 px (768 to 1279), 32 px (>= 1280) |
| Frame gap around the inset work panel (v2, D-58) | 8 px on the top, right and bottom at >= 1024 px (the sidebar is the left side of the frame); 0 below 1024 px |
| Card and KPI cell padding (v2) | 16 px; 20 px for KPI cells at >= 1280 px |

**Named layout sizes** (registered in `@theme` so they become `w-sidebar`, `h-topbar` and so on):

| Token | Value |
|---|---|
| `--spacing-sidebar` | 14rem (224 px) |
| `--spacing-queue` | 24rem (384 px) |
| `--spacing-queue-wide` | 26.25rem (420 px) |
| `--spacing-rail` | 20rem (320 px) |
| `--spacing-topbar` | 3.5rem (56 px) |
| `--spacing-row` | 2.25rem (36 px, table row) |
| `--spacing-control-sm` | 1.75rem (28 px) |
| `--spacing-control` | 2rem (32 px) |
| `--spacing-control-lg` | 2.5rem (40 px) |
| `--spacing-touch` | 2.75rem (44 px) |

**Component sizes** (`:root` variables, used as `w-(--size-dialog-sm)` and the like; accepted from the frontend build, D-24). Values that sections 12 to 21 name in prose live here, so no component hard-codes them:

| Variable | Value | Use |
|---|---|---|
| `--size-dialog-sm` | 27.5rem (440 px) | Small dialog (15.5) |
| `--size-dialog-md` | 35rem (560 px) | Medium dialog (15.5) |
| `--size-drawer` | 17.5rem (280 px) | Mobile nav drawer (12.1), capped at 85 vw |
| `--size-toast` | 25rem (400 px) | Toast max width (14.11) |
| `--size-aside` | 17.5rem (280 px) | Test email "What happens next" aside (13, 21.7) |
| `--size-tooltip` | 16rem (256 px) | Tooltip max width (14.13) |
| `--size-chart` | 12.5rem (200 px) | Plot height of vertical bar and line charts (19.2) |
| `--size-trace-label` | 11rem (176 px) | Step label column of the agent trace (14.17, D-79) |
| `--size-trace-value` | 4.5rem (72 px) | Duration column of the agent trace (14.17, D-79) |
| `--size-field-label` | 9rem (144 px) | Field label column of the Documents field rows at and above `@fields` (14.18, D-83); fits "Document date" and "Order number" at `text-small` with room for 200% text spacing |

**Layout utilities and variants** (defined with `@utility` / `@custom-variant` in `globals.css`; D-24):

| Name | Definition | Use |
|---|---|---|
| `h-app` | `calc(100dvh - var(--banner-height, 0px))` | Height of the app below the demo banner (split pane at >= 1280 px) |
| `top-app` | `top: var(--banner-height, 0px)` | Sticky elements that sit below the demo banner |
| `min-h-app` | `min-height: calc(100dvh - var(--banner-height, 0px))` | Frame of the inset work panel at 1024 to 1279 px: the frame is at least the app height and the panel grows with its content (12.1, 12.2). Accepted in D-66 (proposed by the frontend engineer on `feat/modern-theme`) |
| `grid-cols-hbar` | `minmax(0, 2fr) minmax(0, 3fr) auto` | Horizontal bar rows: label, bar, value (19) |
| `grid-cols-aside` | `minmax(0, 1fr) var(--size-aside)` | Main column + aside (test email at >= 1280 px) |
| `grid-cols-trace` | `var(--size-trace-label) minmax(0, 1fr) var(--size-trace-value)` | Agent trace step row at and above `@trace`: label, track, duration (14.17, D-79) |
| `grid-cols-trace-narrow` | `minmax(0, 1fr) auto` | Agent trace step row below `@trace`: label and duration, track on its own line (14.17) |
| `grid-cols-fields` | `var(--size-field-label) minmax(0, 1fr) max-content` | Documents field rows at and above `@fields`: label, value, verdict badge. One grid per field list; each field's group uses `grid-cols-subgrid col-span-3`, so every verdict badge starts at the same x (`justify-self: start`; confirmed by D-83 revision 5, DOC-8) (14.18, D-83) |
| `grid-cols-fields-narrow` | `minmax(0, 1fr) auto` | Documents field rows below `@fields`: label and verdict on line 1, value and everything else spanning both columns below (14.18, D-83). Same value as `grid-cols-trace-narrow`, a separate name so the two can change apart |
| `short:` | `@media (max-height: 30rem)` (480 px) | Decision bar stops being sticky (13) |
| `tall:` | `@media (min-height: 37.5rem)` (600 px) | Sign-in panel is vertically centered (21.1) |
| `keys:` | `@media (min-width: 80rem) and (pointer: fine)` | `Kbd` hints and key mentions in tooltips (22.4, D-35, D-41) |

New sizes, utilities or variants follow the same path: add them here first, then in `globals.css`.

**Containers** (`--container-*`, giving `max-w-*` and `@*` container variants):

| Token | Value | Use |
|---|---|---|
| `--container-auth` | 22.5rem (360 px) | Sign-in panel |
| `--container-form` | 36rem (576 px) | Test email form |
| `--container-reading` | 42rem (672 px) | Email, draft, policy text, report prose |
| `--container-split` | 60rem (960 px) | Container width at which the ticket detail gets its evidence rail |
| `--container-trace` | 30rem (480 px) | Agent trace section width at which step rows become one grid line (`@trace:`; 14.17, D-79) |
| `--container-fields` | 32rem (512 px) | Documents section width at which field rows become one grid line (`@fields:`; 14.18, D-83). Below it at 320 and 375 px; above it at 768 px and in the 672 / 796 px ticket containers |
| `--container-page` | 80rem (1280 px) | Max width of stats and reports content |

**Density.** Desktop (pointer: fine) is dense: 32 px controls, 36 px table rows, 14 px UI text. On coarse pointers (`@media (pointer: coarse)`) every interactive control grows to at least 44 px high (`--spacing-touch`) and rows to 44 px, without changing font sizes. The WCAG 2.2 AA minimum of 24 x 24 px applies everywhere; nothing interactive is smaller than 24 px in either dimension.

---

## 9. Borders, radius, elevation, z-index

### 9.1 Borders

- 1 px `line` for panels, cards, tables and dividers. v2 (D-58): the sidebar has **no** right border; it is part of the frame, and the inset work panel's own border and shadow separate it.
- 1 px `line-control` for inputs, selects, checkboxes, radios and the selected segment of a segmented control (3:1). v2 (D-59): secondary buttons use 1 px `line-strong` on a `muted` fill instead (v1's `line-control` on secondary buttons is superseded).
- 4 px left rule (risk tone) only on the approval slip, its signature (D-78; v2 also put it on notices, superseded: notices have a full 1 px `{tone}-line` border, 14.14).
- 2 px left bar in `indicator` (v1 said "accent"; D-62) on the selected queue row and the current nav item, in addition to the selected background, so selection is not color-only. Implement it as a real `border-left` (unselected items carry a 2 px transparent left border so nothing shifts), not a box-shadow or pseudo-element background: borders survive Windows forced-colors mode, shadows and backgrounds do not.
- Dark theme: every floating element (dialog, drawer, popover, menu, toast, tooltip excepted) has a 1 px `line` border, because shadows are weak on dark backgrounds; light theme keeps the same border (one rule for both).

### 9.2 Radius

Tailwind defaults removed (`--radius-*: initial`). v2 (D-57) raises `md` and `lg` and adds `xl`; names are unchanged, so existing `rounded-md` / `rounded-lg` classes pick up the new values.

| Token | Value | Use | v1 |
|---|---|---|---|
| `--radius-xs` | 2px | Chart bars (top corners) | same (v1 also used it for keys) |
| `--radius-sm` | 4px | Badges, tags, checkboxes, tooltips, `Kbd`, the selected segment inside a track | same |
| `--radius-md` | 8px | Buttons, inputs, selects, segmented-control tracks, nav items, queue-row focus ring, the money facts band | 6px |
| `--radius-lg` | 12px | Panels, cards, KPI strip, the inset work panel, popovers, toasts, the approval slip, tables in a bordered container | 8px |
| `--radius-xl` **new** | 16px | Dialogs, the sign-in panel | — |
| `--radius-full` | 9999px | Status dots and the confidence meter ends only | same |

No pills: badges, buttons, inputs and segmented controls are never fully rounded. Nested corners stay concentric where it is cheap (a 4 px segment inside an 8 px track with 2 px padding is the accepted approximation).

### 9.3 Elevation

v2 (D-57) supersedes v1's "the interface is flat; shadows only for floating things". Structure still comes first from borders and the frame; light mode adds a soft resting shadow to work surfaces so they read as objects on the frame ("Soft UI Evolution" depth, section 1.3). Dark mode shows elevation mainly by **lightness** (`canvas` < `surface` < `surface-raised`) plus the 1 px border; its shadows are darker and serve only to separate floating layers. Tailwind default shadows removed (`--shadow-*: initial`).

Shadow geometry is the same in both themes; only the colours are theme variables (section 11), so one token works in both:

| Level | Token | Light value | Dark value | Use |
|---|---|---|---|---|
| 0 | none | border only | border only | Everything inside a surface: sections, rows, table cells, the evidence rail |
| 1 | `--shadow-xs` **new** | `0 1px 2px rgb(23 29 27 / 0.06)` | `0 1px 2px rgb(0 0 0 / 0.40)` | Resting work surfaces on the frame: the inset panel, cards, KPI strip, chart panels, the approval slip, the sign-in panel; the current nav item; the selected segment |
| 1b | none | 1 px border on the edge that touches scrolling content | same | Sticky table headers, sticky decision bar, sticky top bar |
| 2 | `--shadow-popover` | `0 1px 2px rgb(23 29 27 / 0.06), 0 6px 16px rgb(23 29 27 / 0.10)` | `0 1px 2px rgb(0 0 0 / 0.40), 0 6px 16px rgb(0 0 0 / 0.45)` | Menus, popovers, tooltips, toasts |
| 3 | `--shadow-dialog` | `0 2px 4px rgb(23 29 27 / 0.06), 0 20px 48px rgb(23 29 27 / 0.18)` | `0 2px 4px rgb(0 0 0 / 0.45), 0 20px 48px rgb(0 0 0 / 0.60)` | Dialogs, the mobile nav drawer |

Rules: no coloured or glowing shadows; no inner shadows; hover never adds elevation to rows or cards (rows change background only); shadows never carry meaning on their own (forced-colors mode drops them). Scrim behind dialogs and the drawer: `--color-scrim` (6.2). No backdrop blur in either theme.

### 9.4 Z-index

Tailwind 4 has no theme namespace for z-index, so these are `:root` variables used as `z-(--z-dialog)`. No other z-index values are allowed.

| Variable | Value | Layer |
|---|---|---|
| `--z-base` | 0 | Page content |
| `--z-sticky` | 10 | Sticky headers, sticky decision bar |
| `--z-topbar` | 20 | Top bar (< 1024 px), sidebar |
| `--z-popover` | 30 | Menus, popovers, select listboxes |
| `--z-scrim` | 40 | Scrim |
| `--z-dialog` | 50 | Dialogs, drawer |
| `--z-toast` | 60 | Toasts |
| `--z-tooltip` | 70 | Tooltips |
| `--z-skiplink` | 80 | Skip link when focused |

---

## 10. Icons

**One library: Phosphor** (`@phosphor-icons/react`), weight `regular` everywhere; no `fill`, `bold` or `duotone` weights. In Server Components import from the package's SSR entry, `@phosphor-icons/react/ssr` (the export path of the installed version; D-25). Adding the package needs an ADR (CLAUDE.md dependency rule; see D-9).

**Sizes** (as `size` prop, in px): 14 inside badges and tags, 16 default (buttons, rows, inline), 20 navigation and empty states. Nothing else.

**Rules**

- Icons support text; they never replace it, except icon-only buttons in tight places (copy, close, collapse), which need an `aria-label` and a tooltip with the same text.
- An icon next to visible text is decorative: `aria-hidden="true"`.
- A meaningful icon without visible text gets a text alternative.
- Default color `icon`; inside a tone, use the tone's `-icon` color. Icons inherit `currentColor` otherwise.
- No decorative icons in headings, no icons in every table cell, no sparkles or robots for AI, no emoji anywhere.

**Icon map** (use these, not synonyms)

| Meaning | Phosphor icon |
|---|---|
| Inbox | `Tray` |
| Stats | `ChartBar` |
| Reports | `FileText` |
| Test email | `PaperPlaneTilt` |
| Sign out | `SignOut` |
| Open menu / close | `List` / `X` |
| Search / filter | `MagnifyingGlass` / `Funnel` |
| Back | `ArrowLeft` |
| Next / previous ticket | `CaretDown` / `CaretUp` |
| Table sort direction (ascending / descending) | `ArrowUp` / `ArrowDown` |
| Previous / next week (report) | none: text links "Previous week" / "Next week" |
| Collapse queue | `SidebarSimple` |
| Expand / collapse section | `CaretRight` (rotates 90° when open) |
| Received | `CircleDashed` |
| Processing | `CircleNotch` |
| Needs approval | `HandPalm` |
| Auto-approved | `SealCheck` |
| Approved / sent | `CheckCircle` |
| Rejected | `XCircle` |
| Failed | `WarningOctagon` |
| Money | `CurrencyCircleDollar` |
| Security | `ShieldWarning` |
| Draft checks | `ListChecks` |
| Context / info | `Info` |
| Warning (notice) | `Warning` |
| Field error | `WarningCircle` |
| Order | `Package` |
| Policy citation | `BookOpenText` |
| Queued / time | `Clock` |
| Retry | `ArrowClockwise` |
| Edit | `PencilSimple` |
| Copy | `Copy` |
| Keyboard shortcuts | `Keyboard` |
| Show / hide password | `Eye` / `EyeSlash` |
| Download | `DownloadSimple` |
| External link | `ArrowSquareOut` |
| Documents reason group (16.3) | `Paperclip` (D-83) |
| Document field: checks passed | `SealCheck` (same glyph as Auto-approved: "every check passed", D-83) |
| Document field: needs checking | `Warning` (D-83) |
| Document field: confirmed by a person | `UserCheck` (D-83) |
| Document field: corrected by a person | `PencilSimple` (D-83) |
| Document fields not checked (group label) | `MinusCircle` (D-83) |
| Document read / not read yet | `CheckCircle` / `Clock` (D-83) |
| Document reading failed / not supported or too large | `WarningOctagon` / `Warning` (D-83) |

No file-type icons (PDF, image) on documents: the meta line says the type in words (D-83).

If an icon name above does not exist in the installed Phosphor version, pick the closest Phosphor icon and record it here.

---

## 11. Tailwind 4 token block (reference)

This is the specification of `web/app/globals.css` tokens, written as CSS for exactness. The frontend engineer transcribes it; values must match this file. v2 (D-61) replaces v1's block: semantic colours are now `light-dark()` pairs, the theme is chosen by `color-scheme` on `<html>`, and primitives are the sage, ink and extended petrol scales of 6.1. Non-colour tokens that v2 does not mention (layers, sizes, spacing, containers, breakpoints, easing, durations, custom variants and utilities of section 8) are unchanged and stay exactly as in the current `globals.css`.

### 11.1 How theming works

1. The server renders `<html data-theme="light|dark|system">` from the `sc-theme` cookie (12.5). Missing or invalid cookie: `system`.
2. CSS maps the attribute to `color-scheme`: `light`, `dark`, or `light dark` for system. With `light dark` the browser follows `prefers-color-scheme`, live, with no script.
3. Every semantic colour is `light-dark(<light>, <dark>)`. The browser resolves it against the element's used colour scheme, so the right value is there on the first paint (no flash) and native controls (scrollbars, select popups, date pickers, autofill) follow too.
4. Components use only the semantic utilities (`bg-surface`, `text-fg`, `border-line-control` …). They never use `dark:` for colours and never read the theme in JavaScript. The `dark:` variant below exists only for the rare non-colour exception (for example swapping a raster image), and each use needs a line in this file first.

`light-dark()` is Baseline since May 2024 (Chrome 123, Safari 17.5, Firefox 120). Older browsers are not supported by this dashboard (an internal operator tool); this is recorded in D-61.

```css
@import "tailwindcss";

/* ---- theme selection (12.5) ------------------------------------------------------- */
:root { color-scheme: light dark; }                  /* "system", and the default */
:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"]  { color-scheme: dark; }
@media print { :root, :root[data-theme] { color-scheme: light; } }

/* The rare non-colour exception only (11.1 rule 4); never for colours. */
@custom-variant dark {
  &:where([data-theme="dark"], [data-theme="dark"] *) { @slot; }
  @media (prefers-color-scheme: dark) {
    &:where([data-theme="system"], [data-theme="system"] *) { @slot; }
  }
}

/* No colour transitions while the user switches theme (12.5, D-61). */
:root[data-theme-switching] *,
:root[data-theme-switching] *::before,
:root[data-theme-switching] *::after { transition: none !important; }

:root {
  /* primitives: never referenced from components */
  /* sage-slate, light neutrals */
  --p-sage-0: #FFFFFF;   --p-sage-50: #F1F6F5;  --p-sage-100: #E9F1EE; --p-sage-150: #E1EAE7;
  --p-sage-200: #D7E1DD; --p-sage-300: #C7D2CE; --p-sage-400: #9BA6A2; --p-sage-450: #79837F;
  --p-sage-500: #6C7672; --p-sage-600: #57605D; --p-sage-700: #414A47; --p-sage-800: #2A3230;
  --p-sage-900: #171D1B;
  /* ink, dark neutrals */
  --p-ink-900: #131917; --p-ink-850: #181E1C; --p-ink-800: #1D2421; --p-ink-750: #242A28;
  --p-ink-700: #2A312E; --p-ink-650: #333A37; --p-ink-600: #404744; --p-ink-500: #6F7572;
  --p-ink-400: #8E9491; --p-ink-300: #A6ACAA; --p-ink-200: #C2C9C7; --p-ink-100: #E9F0EE;
  /* petrol */
  --p-petrol-50: #EEF6F7;  --p-petrol-100: #D5EAEC; --p-petrol-150: #B2E1EA; --p-petrol-200: #A9D3D8;
  --p-petrol-300: #78CDDC; --p-petrol-550: #147684; --p-petrol-600: #136B78; --p-petrol-700: #0E5762;
  --p-petrol-800: #0B4650; --p-petrol-950: #113339;
  /* tones, light (unchanged from v1) */
  --p-green-50: #EDF7EF;  --p-green-200: #B7DFC0;  --p-green-600: #23813F;  --p-green-700: #1D6B34;
  --p-amber-50: #FDF5E3;  --p-amber-200: #F0D592;  --p-amber-700: #9A6407;  --p-amber-800: #7A4E05;
  --p-orange-50: #FDF0E8; --p-orange-200: #F3C4A6; --p-orange-600: #C2521A; --p-orange-800: #8A3510;
  --p-red-50: #FCEDEC;    --p-red-200: #F1BDB8;    --p-red-600: #C0362C;    --p-red-700: #A3231B; --p-red-800: #86190F;
  --p-blue-50: #EDF3FB;   --p-blue-200: #BCD3F0;   --p-blue-600: #2F62A8;   --p-blue-700: #1F4F8F;
  /* tones, dark */
  --p-green-dk-bg: #19301E;  --p-green-dk-line: #305838;  --p-green-dk-icon: #78C687;  --p-green-dk-fg: #ADE0B5;
  --p-amber-dk-bg: #38260F;  --p-amber-dk-line: #65461D;  --p-amber-dk-icon: #E0A454;  --p-amber-dk-fg: #F2C997;
  --p-orange-dk-bg: #3D2317; --p-orange-dk-line: #6D402C; --p-orange-dk-icon: #F0986F; --p-orange-dk-fg: #FEC1A6;
  --p-red-dk-bg: #3E211E;    --p-red-dk-line: #6E3D38;    --p-red-dk-icon: #F49287;    --p-red-dk-fg: #FEBFB7;
  --p-blue-dk-bg: #1B2B40;   --p-blue-dk-line: #344E73;   --p-blue-dk-icon: #7FB3FD;   --p-blue-dk-fg: #B5D3FE;
  --p-red-dk-solid: #B6322D; --p-red-dk-solid-hover: #A12623;
  /* data viz */
  --p-ochre-600: #A86A12; --p-plum-600: #7B4B94; --p-steel-600: #3F6BA6;
  --p-olive-600: #5F7425; --p-terracotta-600: #B04A35;
  --p-viz-dk-1: #58B4C4; --p-viz-dk-2: #D39747; --p-viz-dk-3: #BC91D0;
  --p-viz-dk-4: #79A7E2; --p-viz-dk-5: #95B162; --p-viz-dk-6: #E58870;

  /* shadow colours (9.3) */
  --elev-key: light-dark(rgb(23 29 27 / 0.06), rgb(0 0 0 / 0.40));
  --elev-ambient: light-dark(rgb(23 29 27 / 0.10), rgb(0 0 0 / 0.45));
  --elev-dialog-key: light-dark(rgb(23 29 27 / 0.06), rgb(0 0 0 / 0.45));
  --elev-dialog-ambient: light-dark(rgb(23 29 27 / 0.18), rgb(0 0 0 / 0.60));

  /* layers, component sizes and motion durations: unchanged (sections 8, 9.4, 23) */
}

@theme {
  --color-*: initial;
  --text-*: initial;
  --radius-*: initial;
  --shadow-*: initial;

  /* surfaces */
  --color-canvas:               light-dark(var(--p-sage-100), var(--p-ink-900));
  --color-sidebar:              light-dark(var(--p-sage-100), var(--p-ink-900));
  --color-surface:              light-dark(var(--p-sage-0),   var(--p-ink-850));
  --color-surface-raised:       light-dark(var(--p-sage-0),   var(--p-ink-800));
  --color-surface-sunken:       light-dark(var(--p-sage-50),  var(--p-ink-900));
  --color-field:                light-dark(var(--p-sage-0),   var(--p-ink-900));
  --color-muted:                light-dark(var(--p-sage-150), var(--p-ink-750));
  --color-muted-hover:          light-dark(var(--p-sage-200), var(--p-ink-700));
  --color-muted-pressed:        light-dark(var(--p-sage-300), var(--p-ink-650));
  --color-surface-hover:        light-dark(var(--p-sage-50),  var(--p-ink-800));
  --color-surface-hover-canvas: light-dark(var(--p-sage-150), var(--p-ink-850));
  --color-surface-selected:     light-dark(var(--p-petrol-50), var(--p-petrol-950));
  --color-surface-inverse:      light-dark(var(--p-sage-900), var(--p-ink-100));
  --color-skeleton:             light-dark(var(--p-sage-150), var(--p-ink-750));
  --color-scrim:                light-dark(rgb(23 29 27 / 0.40), rgb(0 0 0 / 0.60));

  /* text and icons */
  --color-fg:                   light-dark(var(--p-sage-900), var(--p-ink-100));
  --color-fg-secondary:         light-dark(var(--p-sage-700), var(--p-ink-200));
  --color-fg-tertiary:          light-dark(var(--p-sage-600), var(--p-ink-300));
  --color-fg-disabled:          light-dark(var(--p-sage-400), var(--p-ink-500));
  --color-fg-inverse:           light-dark(var(--p-sage-0),   var(--p-sage-900));
  --color-fg-on-accent:         var(--p-sage-0);
  --color-fg-on-danger:         var(--p-sage-0);
  --color-fg-accent:            light-dark(var(--p-petrol-700), var(--p-petrol-300));
  --color-fg-on-accent-subtle:  light-dark(var(--p-petrol-800), var(--p-petrol-150));
  --color-icon:                 light-dark(var(--p-sage-500), var(--p-ink-400));

  /* lines and focus */
  --color-line:                 light-dark(var(--p-sage-200), var(--p-ink-700));
  --color-line-strong:          light-dark(var(--p-sage-300), var(--p-ink-600));
  --color-line-control:         light-dark(var(--p-sage-450), var(--p-ink-500));
  --color-focus:                light-dark(var(--p-petrol-600), var(--p-petrol-300));

  /* accent */
  --color-accent:               light-dark(var(--p-petrol-600), var(--p-petrol-550));
  --color-accent-hover:         light-dark(var(--p-petrol-700), var(--p-petrol-600));
  --color-accent-pressed:       light-dark(var(--p-petrol-800), var(--p-petrol-700));
  --color-accent-subtle:        light-dark(var(--p-petrol-50),  var(--p-petrol-950));
  --color-accent-muted:         light-dark(var(--p-petrol-100), var(--p-petrol-800));
  --color-indicator:            light-dark(var(--p-petrol-600), var(--p-petrol-300));

  /* tones */
  --color-success-fg:   light-dark(var(--p-green-700), var(--p-green-dk-fg));
  --color-success-icon: light-dark(var(--p-green-600), var(--p-green-dk-icon));
  --color-success-bg:   light-dark(var(--p-green-50),  var(--p-green-dk-bg));
  --color-success-line: light-dark(var(--p-green-200), var(--p-green-dk-line));
  --color-attention-fg:   light-dark(var(--p-amber-800), var(--p-amber-dk-fg));
  --color-attention-icon: light-dark(var(--p-amber-700), var(--p-amber-dk-icon));
  --color-attention-bg:   light-dark(var(--p-amber-50),  var(--p-amber-dk-bg));
  --color-attention-line: light-dark(var(--p-amber-200), var(--p-amber-dk-line));
  --color-money-fg:   light-dark(var(--p-orange-800), var(--p-orange-dk-fg));
  --color-money-icon: light-dark(var(--p-orange-600), var(--p-orange-dk-icon));
  --color-money-bg:   light-dark(var(--p-orange-50),  var(--p-orange-dk-bg));
  --color-money-line: light-dark(var(--p-orange-200), var(--p-orange-dk-line));
  --color-danger-fg:   light-dark(var(--p-red-700), var(--p-red-dk-fg));
  --color-danger-icon: light-dark(var(--p-red-600), var(--p-red-dk-icon));
  --color-danger-bg:   light-dark(var(--p-red-50),  var(--p-red-dk-bg));
  --color-danger-line: light-dark(var(--p-red-200), var(--p-red-dk-line));
  --color-info-fg:   light-dark(var(--p-blue-700), var(--p-blue-dk-fg));
  --color-info-icon: light-dark(var(--p-blue-600), var(--p-blue-dk-icon));
  --color-info-bg:   light-dark(var(--p-blue-50),  var(--p-blue-dk-bg));
  --color-info-line: light-dark(var(--p-blue-200), var(--p-blue-dk-line));
  --color-neutral-fg:   light-dark(var(--p-sage-700), var(--p-ink-200));
  --color-neutral-icon: light-dark(var(--p-sage-500), var(--p-ink-400));
  --color-neutral-bg:   light-dark(var(--p-sage-150), var(--p-ink-750));
  --color-neutral-line: light-dark(var(--p-sage-200), var(--p-ink-650));
  --color-danger-solid:       light-dark(var(--p-red-700), var(--p-red-dk-solid));
  --color-danger-solid-hover: light-dark(var(--p-red-800), var(--p-red-dk-solid-hover));
  --color-money-rule:     light-dark(var(--p-orange-600), var(--p-orange-dk-icon));
  --color-danger-rule:    light-dark(var(--p-red-600),    var(--p-red-dk-icon));
  --color-attention-rule: light-dark(var(--p-amber-700),  var(--p-amber-dk-icon));

  /* demo banner */
  --color-banner-bg: light-dark(var(--p-sage-800), var(--p-ink-700));
  --color-banner-fg: light-dark(var(--p-sage-50),  var(--p-ink-100));

  /* confidence */
  --color-confidence-high:      light-dark(var(--p-petrol-600), var(--p-viz-dk-1));
  --color-confidence-medium:    light-dark(var(--p-sage-600),   var(--p-ink-400));
  --color-confidence-low:       light-dark(var(--p-amber-700),  var(--p-amber-dk-icon));
  --color-confidence-track:     light-dark(var(--p-sage-200),   var(--p-ink-650));
  --color-confidence-threshold: light-dark(var(--p-sage-900),   var(--p-ink-100));

  /* agent trace (14.17, D-79) */
  --color-trace-track:     var(--color-confidence-track);
  --color-trace-bar:       var(--color-viz-1);
  --color-trace-bar-error: var(--color-danger-icon);
  --color-trace-bar-paused: var(--color-viz-axis);

  /* data viz and categories */
  --color-viz-1: light-dark(var(--p-petrol-600),     var(--p-viz-dk-1));
  --color-viz-2: light-dark(var(--p-ochre-600),      var(--p-viz-dk-2));
  --color-viz-3: light-dark(var(--p-plum-600),       var(--p-viz-dk-3));
  --color-viz-4: light-dark(var(--p-steel-600),      var(--p-viz-dk-4));
  --color-viz-5: light-dark(var(--p-olive-600),      var(--p-viz-dk-5));
  --color-viz-6: light-dark(var(--p-terracotta-600), var(--p-viz-dk-6));
  --color-viz-grid: light-dark(var(--p-sage-200), var(--p-ink-700));
  --color-viz-axis: light-dark(var(--p-sage-500), var(--p-ink-400));
  --color-cat-order-status:     var(--color-viz-4);
  --color-cat-refund:           var(--color-viz-6);
  --color-cat-return:           var(--color-viz-2);
  --color-cat-product-question: var(--color-viz-1);
  --color-cat-complaint:        var(--color-viz-3);
  --color-cat-other:            var(--color-icon);
  --color-cat-unclassified:     var(--color-icon);

  /* type (7.2) */
  --text-caption: 0.75rem;   --text-caption--line-height: 1rem;
  --text-small: 0.8125rem;   --text-small--line-height: 1.125rem;
  --text-body: 0.875rem;     --text-body--line-height: 1.25rem;
  --text-prose: 1rem;        --text-prose--line-height: 1.625rem;
  --text-heading: 1rem;      --text-heading--line-height: 1.5rem;  --text-heading--font-weight: 600; --text-heading--letter-spacing: -0.005em;
  --text-title: 1.25rem;     --text-title--line-height: 1.75rem;   --text-title--font-weight: 600;   --text-title--letter-spacing: -0.01em;
  --text-page: 1.5rem;       --text-page--line-height: 2rem;       --text-page--font-weight: 600;    --text-page--letter-spacing: -0.015em;
  --text-metric: 1.75rem;    --text-metric--line-height: 2.25rem;  --text-metric--font-weight: 600;  --text-metric--letter-spacing: -0.02em;

  /* radius (9.2) */
  --radius-xs: 2px; --radius-sm: 4px; --radius-md: 8px; --radius-lg: 12px; --radius-xl: 16px; --radius-full: 9999px;

  /* shadows (9.3): geometry here, colours from the --elev-* theme variables */
  --shadow-xs: 0 1px 2px var(--elev-key);
  --shadow-popover: 0 1px 2px var(--elev-key), 0 6px 16px var(--elev-ambient);
  --shadow-dialog: 0 2px 4px var(--elev-dialog-key), 0 20px 48px var(--elev-dialog-ambient);

  /* spacing, containers, breakpoints, easing: unchanged from v1 (section 8, 13, 23) */
}

@theme inline {
  --font-sans: var(--font-instrument), ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-plex-mono), ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
```

**Base layer changes** (in addition to v1's: `cursor: pointer` on interactive elements, `cursor: not-allowed` when disabled, the focus outline of 22.2, scroll padding):

- `body`: `bg-canvas text-fg font-sans text-body antialiased` plus `font-variant-numeric: tabular-nums` (7.3, D-55).
- `.plain-text`: adds `font-variant-numeric: proportional-nums`.
- `::selection`: `background-color: var(--color-accent-muted); color: var(--color-fg)` (unchanged rule; the token now has a dark value).
- `.skeleton-block` keeps `var(--color-skeleton)`; `.dialog-motion::backdrop` and `.drawer-motion::backdrop` keep `var(--color-scrim)`.

**Verification the engineer must do after transcription** (things this file cannot prove from here; D-61):

1. `transparent`, `current` and `inherit` still work after `--color-*: initial`.
2. The compiled `shadow-xs`, `shadow-popover` and `shadow-dialog` utilities keep the `var(--elev-*)` colours. Tailwind 4 rewrites shadow colours into `var(--tw-shadow-color, …)`; a `var()` colour is expected to survive that. If it does not, define the three as `@utility` rules with the same values and record it here.
3. Opacity modifiers on a `light-dark()` token (for example `bg-surface/80`) compile to `color-mix()`, which accepts `light-dark()`; none are used today, and none should be added without a reason.
4. With the OS in dark mode and no cookie, the first paint of `/sign-in` and `/inbox` is dark (no white flash), and native `<select>` popups and scrollbars are dark.

**Verification results** (frontend engineer, `feat/modern-theme`, Tailwind 4.3.5, Next 16.5.0): (1) `border-transparent` and `border-l-transparent` compile to `#0000`; no `current` or `inherit` colour utility is used. (2) Passes, no fallback needed: `shadow-xs` compiles to `--tw-shadow: 0 1px 2px var(--tw-shadow-color, var(--elev-key))`, so the theme colour survives. (3) No opacity modifier is used. (4) Proven by Playwright with script disabled (`tests/e2e/theme.spec.ts`). Note on `light-dark()` inside `@theme` (open question 2): it works, but not natively. The build's Lightning CSS step polyfills it: every `light-dark(a, b)` becomes `var(--lightningcss-light, a) var(--lightningcss-dark, b)`, and each `color-scheme` declaration above (including the `@media (prefers-color-scheme: dark)` and `@media print` cases) also sets those two switch variables. Behaviour is identical for this design, because the theme is only ever set on `<html>`; a subtree with its own `color-scheme` would not switch its tokens. No change to the token block was needed.

### 11.2 Migration from the current `globals.css` (v1 → v2)

**Primitives.** `--p-neutral-0 … --p-neutral-900` are removed. Every use was through a semantic token, so nothing else references them. `--p-petrol-*`, the light tone primitives and the light viz primitives keep their names and values. New: `--p-sage-*`, `--p-ink-*`, `--p-petrol-150/-300/-550/-950`, `--p-{green,amber,orange,red,blue}-dk-*`, `--p-red-dk-solid(-hover)`, `--p-viz-dk-1…6`, `--elev-*`.

**Semantic tokens whose name stays and value changes** (light value: old → new; dark is new everywhere):

| Token | v1 (light) | v2 light | v2 dark |
|---|---|---|---|
| `canvas` | `#F6F6F3` | `#E9F1EE` | `#131917` |
| `surface` | `#FFFFFF` | `#FFFFFF` | `#181E1C` |
| `surface-sunken` | `#F6F6F3` | `#F1F6F5` | `#131917` |
| `surface-hover` | `#F6F6F3` | `#F1F6F5` | `#1D2421` |
| `surface-hover-canvas` | `#EEEEEA` | `#E1EAE7` | `#181E1C` |
| `surface-selected` | `#EEF6F7` | `#EEF6F7` | `#113339` |
| `surface-inverse` | `#1C1B19` | `#171D1B` | `#E9F0EE` |
| `skeleton` | `#EEEEEA` | `#E1EAE7` | `#242A28` |
| `scrim` | `rgb(28 27 25 / 0.40)` | `rgb(23 29 27 / 0.40)` | `rgb(0 0 0 / 0.60)` |
| `fg` | `#1C1B19` | `#171D1B` | `#E9F0EE` |
| `fg-secondary` | `#4A4843` | `#414A47` | `#C2C9C7` |
| `fg-tertiary` | `#605D56` | `#57605D` | `#A6ACAA` |
| `fg-disabled` | `#A3A098` | `#9BA6A2` | `#6F7572` |
| `fg-inverse` | `#FFFFFF` | `#FFFFFF` | `#171D1B` (role narrowed to tooltips) |
| `fg-accent` | `#0E5762` | `#0E5762` | `#78CDDC` |
| `fg-on-accent-subtle` | `#0B4650` | `#0B4650` | `#B2E1EA` |
| `icon` | `#7A776F` | `#6C7672` | `#8E9491` |
| `line` | `#DEDDD7` | `#D7E1DD` | `#2A312E` |
| `line-strong` | `#C9C7C0` | `#C7D2CE` | `#404744` |
| `line-control` | `#8C8981` | `#79837F` | `#6F7572` |
| `focus`, `accent` | `#136B78` | `#136B78` | focus `#78CDDC`, accent `#147684` |
| `accent-hover` / `-pressed` | `#0E5762` / `#0B4650` | same | `#136B78` / `#0E5762` |
| `accent-subtle` / `-muted` | `#EEF6F7` / `#D5EAEC` | same | `#113339` / `#0B4650` |
| `neutral-fg/-icon/-bg/-line` | `#4A4843` / `#7A776F` / `#EEEEEA` / `#DEDDD7` | `#414A47` / `#6C7672` / `#E1EAE7` / `#D7E1DD` | `#C2C9C7` / `#8E9491` / `#242A28` / `#333A37` |
| `confidence-medium` / `-track` / `-threshold` | `#605D56` / `#DEDDD7` / `#1C1B19` | `#57605D` / `#D7E1DD` / `#171D1B` | `#8E9491` / `#333A37` / `#E9F0EE` |
| `viz-grid` / `viz-axis` | `#DEDDD7` / `#7A776F` | `#D7E1DD` / `#6C7672` | `#2A312E` / `#8E9491` |
| tones (success, attention, money, danger, info), solids, rules, `viz-1…6`, `confidence-high/-low` | v1 values | unchanged | 6.2 |
| `cat-other`, `cat-unclassified` | `#7A776F` | → `var(--color-icon)` | → `var(--color-icon)` |

**New tokens:** `sidebar`, `surface-raised`, `field`, `muted`, `muted-hover`, `muted-pressed`, `fg-on-accent`, `fg-on-danger`, `indicator`, `banner-bg`, `banner-fg`, `--radius-xl`, `--shadow-xs`.

**Component class changes the frontend engineer makes** (search for the old class; the reviewer checks none is left):

| Where | Old | New |
|---|---|---|
| Primary button, favicon text | `text-fg-inverse` on `bg-accent` | `text-fg-on-accent` |
| Danger button | `text-fg-inverse` on `bg-danger-solid` | `text-fg-on-danger` |
| Tooltip | `text-fg-inverse` on `bg-surface-inverse` | unchanged |
| Secondary button | `bg-surface border-line-control hover:bg-surface-hover` | `bg-muted border-line-strong hover:bg-muted-hover active:bg-muted-pressed` (14.4) |
| Danger secondary ("Reject…") | `bg-surface text-danger-fg border-line-control` | `bg-muted text-danger-fg border-line-strong hover:bg-muted-hover` |
| Segmented control | track `border-line-control`; selected `bg-accent-muted text-fg-on-accent-subtle` | track `bg-muted border-line p-0.5`; selected `bg-surface-raised text-fg border-line-control shadow-xs font-medium` (14.15) |
| Selection bar (queue row, nav item) | `border-accent` (or `border-l-accent`) | `border-indicator` |
| Inputs, selects, textareas | `bg-surface` | `bg-field` |
| Dialogs, drawer panel, popovers, menus, toasts | `bg-surface` / `bg-canvas` (drawer) | `bg-surface-raised border border-line` (drawer: `bg-sidebar`, see 12.1) |
| Sidebar, top bar (< 1024) | `bg-canvas`, sidebar `border-r border-line` | `bg-sidebar`, **no** right border (12.1) |
| Current nav item | `bg-surface-selected text-fg-on-accent-subtle font-medium` | `bg-surface-raised text-fg font-medium shadow-xs border-indicator` (12.1) |
| Queue + ticket area (>= 1024 px) | full-bleed `bg-surface` | inset panel: `bg-surface border border-line rounded-lg shadow-xs` inside an 8 px frame (12.1, 12.2) |
| Cards: KPI strip, chart panels, decision record, reply block, approval slip, sign-in panel | `bg-surface border border-line rounded-lg` | add `shadow-xs` (sign-in panel: `rounded-xl`) |
| `Kbd` | `bg-neutral-bg` | `bg-muted` |
| `Kbd` inside the primary button (decision bar) | `bg-accent-hover border-accent-hover text-fg-inverse` | fill and border unchanged; `text-fg-on-accent` |
| Icon of the current nav item | `text-accent` | `text-indicator` (the dark accent fill is too dark for an icon on `surface-raised`) |
| Native checkbox and radio tint | `accent-accent` (CSS `accent-color`) | unchanged; `color-scheme` makes the native control render for dark |
| Demo banner (normal state) | `bg-neutral-bg text-fg-secondary` | `bg-banner-bg text-banner-fg` (12.1) |
| Table header row | `bg-surface` | `bg-surface-sunken` (15.1) |
| Approval slip header | heading and lead on `bg-surface` | header band on the risk tone's `-bg` (14.6) |
| `web/app/fonts.ts` | `IBM_Plex_Sans` → `--font-plex-sans` | `Instrument_Sans` → `--font-instrument` (7.1) |
| `web/app/layout.tsx` | `viewport.colorScheme: "light"`, `themeColor: "#f6f6f3"`, no `data-theme` | `generateViewport` and `data-theme` from the cookie (12.5) |

### 11.3 Token vocabulary (the names the engineer and the reviewer use)

Colours (utilities `bg-*`, `text-*`, `border-*`, `fill-*`, `stroke-*`, `outline-*`):

- Surfaces: `canvas`, `sidebar`, `surface`, `surface-raised`, `surface-sunken`, `field`, `muted`, `muted-hover`, `muted-pressed`, `surface-hover`, `surface-hover-canvas`, `surface-selected`, `surface-inverse`, `skeleton`, `scrim`.
- Text and icons: `fg`, `fg-secondary`, `fg-tertiary`, `fg-disabled`, `fg-inverse`, `fg-on-accent`, `fg-on-danger`, `fg-accent`, `fg-on-accent-subtle`, `icon`.
- Lines and focus: `line`, `line-strong`, `line-control`, `focus`.
- Accent: `accent`, `accent-hover`, `accent-pressed`, `accent-subtle`, `accent-muted`, `indicator`.
- Tones: `{success|attention|money|danger|info|neutral}-{fg|icon|bg|line}`; `danger-solid`, `danger-solid-hover`; `money-rule`, `danger-rule`, `attention-rule`.
- Banner: `banner-bg`, `banner-fg`.
- Confidence: `confidence-high`, `confidence-medium`, `confidence-low`, `confidence-track`, `confidence-threshold`.
- Agent trace (D-79): `trace-track`, `trace-bar`, `trace-bar-error`, `trace-bar-paused`.
- Data: `viz-1` … `viz-6`, `viz-grid`, `viz-axis`; `cat-order-status`, `cat-refund`, `cat-return`, `cat-product-question`, `cat-complaint`, `cat-other`, `cat-unclassified`.

Other theme tokens: `--text-{caption,small,body,prose,heading,title,page,metric}`; `--radius-{xs,sm,md,lg,xl,full}`; `--shadow-{xs,popover,dialog}`; `--font-{sans,mono}`; spacing, container, breakpoint and easing tokens of section 8 and 23 (unchanged). `:root` variables: `--z-*`, `--size-*`, `--duration-*` (unchanged), `--elev-*` (new, used only by the shadow tokens).

---

## 12. Navigation and layout

### 12.1 App shell

- **>= 1024 px:** fixed left sidebar (`w-sidebar`, 224 px) on `sidebar`, with **no** right border (v2, D-58: the sidebar is part of the frame; v1's 1 px `line` edge is superseded). Top: wordmark (links to /inbox). Then nav items (icon 20 + label, 36 px high, `radius-md`, hover on `surface-hover-canvas`). Current item (v2, D-58): `surface-raised` background with `shadow-xs`, `fg` text at weight 500, icon in `indicator`, 2 px `indicator` bar on the left, `aria-current="page"` (v1's `surface-selected` + `fg-on-accent-subtle` is superseded: on the sage frame the petrol-50 tint was almost invisible, 1.05:1 against the canvas). The Inbox item shows the count of tickets needing approval as plain tabular text on the right ("4"), with an accessible name like "Inbox, 4 need approval" (from `GET /tickets/summary`, `by_status.awaiting_approval`; see G-1). When `replies_failed + replies_stuck > 0`, a one-line compact danger notice (14.14) sits at the top of the queue (D-38, D-45). Visible text: "{n} replies not sent." followed by the underlined link "Show all tickets" (`view=all`); singular "1 reply not sent." The rest of the sentence is visually hidden but read by screen readers: " Their tickets are marked “Send failed” in the queue." In the All view the link is omitted and the visible text is "{n} replies not sent. Look for “Send failed”." It must fit one line in the 384 px queue; if it ever does not, the text wraps (never truncates). Rows show the "Send failed" badge from `reply_status` (now on list rows). When a reply-status filter exists (G-4), the link goes to that filter instead. Bottom (v2): the **theme switch** (12.5), then a divider, the display name (small, `fg-secondary`) and a "Sign out" ghost button with `SignOut` icon, spatially separated from the nav items.
- **Work area at >= 1024 px (v2, D-58):** `main` sits on `canvas`. On queue routes (`/inbox`, `/tickets/[id]`) the queue and the ticket live in one **inset work panel**: `surface`, 1 px `line` border, `radius-lg`, `shadow-xs`, with an 8 px frame gap on its top, right and bottom (the sidebar forms the left side of the frame). The panel's height is `h-app` minus the 16 px of frame; the queue and the detail scroll inside it (12.2). On stats, reports and test-email pages there is no inset panel: the page scrolls on `canvas`, and its panels, cards and tables are `surface` objects with `shadow-xs`. Rule of thumb: the frame is tinted; anything you read or act on is a surface on it.
- **< 1024 px:** sticky top bar (`h-topbar`, 56 px, `sidebar` background (v2; v1 said `surface`), 1 px `line` bottom border) with a menu button (`List`, label "Menu"), the wordmark, and on ticket pages a back link. The menu opens a left drawer (280 px, max 85 vw, `sidebar` background, 1 px `line` right border, `shadow-dialog`) containing the same nav, the theme switch and sign-out; it is a modal dialog (focus trapped, Esc closes, focus returns to the menu button). v2's "below 1024 px there is no inset panel: the queue and the ticket are full-bleed `surface`" is superseded by D-69 (next bullet).
- **Work area below 1024 px (D-69).** The frame shows at every width. Each page has a **header block on `canvas`** (no panel behind it) and its working content in an **inset `surface` panel** with an 8 px frame gap on the left, right and bottom (the same gap as at >= 1024 px), 1 px `line`, `radius-lg`, `shadow-xs`:
  - `/inbox`: the header block holds the h1, the View select (or tabs at >= 768 px), search, filters, the active-filter summary and the queue notices (budget, failed replies, orientation). The panel holds the ticket list, "Load more" and the end-of-list line. Rows inside are unchanged (12/16 padding, dividers inset 16 px).
  - `/tickets/[id]`: the header block holds the ticket header (subject, meta line, badges and risk tags, previous/next at >= 768 px) and the test/demo ticket notice. The panel holds every section from the approval slip or decision record to agent steps, with 16 px padding below 768 px and 24 px from 768 px. The sticky decision bar is unchanged: full width at the bottom of the viewport, `surface` with a 1 px `line` top border, safe-area padding. The panel's bottom padding and `scroll-padding-bottom` still reserve its height (14.7).
  - Loading, empty, error and not-found states keep the same split: the header part on `canvas`, the content skeleton or message in the panel.
  - Alignment (D-75): the header block's text lines up with the text inside the panel below it. Its horizontal padding is the 8 px frame gap plus the panel's inner padding (the 1 px panel border is ignored): inbox header block and its notices 24 px (`px-6`, rows inside the panel are 16 px); ticket header 24 px below 768 px and 32 px from 768 px (`px-6 md:px-8`, panel padding 16 / 24 px). This replaces the page gutter (16 / 24 px) for these header blocks below 1024 px.
  - Width cost: 16 px (4% at 375 px, 5% at 320 px). Queue row line 3 already truncates the category first (D-46); prose in the ticket panel keeps about 43 characters per line at 375 px and about 36 at 320 px (16 px text, 16 px panel padding).
- **Demo banner** (only when the web server runs with `DEMO_MODE=true`, D-28): a 32 px strip above everything, `banner-bg` background, `banner-fg` small text at weight 500 (v2, D-63; v1's `neutral-bg` + `fg-secondary` is superseded: on the sage frame it no longer stood apart). Copy and rules are unchanged. Exact copy (D-49, replacing D-48's), chosen by what the **API** reports in `GET /dashboard/config`, because the API is what enforces it:
  - API `demo_mode = true` and `demo_reset_at` set: at >= 768 px "Public demo with sample data. Replies are never emailed, and all tickets reset every day at {HH:MM} UTC. Anyone with the password shown on the sign-in page can make changes."; below 768 px "Public demo: no emails, resets daily at {HH:MM} UTC." `{HH:MM}` is the UTC time of day of `demo_reset_at` (24-hour, e.g. "03:00"), never a hard-coded hour.
  - API `demo_mode = true` but `demo_reset_at` null: same copy without the reset clause: at >= 768 px "Public demo with sample data. Replies are never emailed. Anyone with the password shown on the sign-in page can make changes."; below 768 px "Public demo: replies are never emailed."
  - Web `DEMO_MODE` on but API `demo_mode` false or the config unreadable (a misconfigured deployment; D-51 replaces D-48's copy here, because the sign-in page withholds the password in exactly this state, D-50): the strip switches to the **attention** tone (`attention-bg`, `attention-fg` text, 16 px `Warning` icon in `attention-icon`, `aria-hidden`; same height, grow and no-dismiss rules). At >= 768 px "Demo mode is not confirmed by the API, so approved replies to email tickets may be sent to customers."; below 768 px "Demo not confirmed: replies may be emailed." It claims no sample data, reset or password: none of them is known in this state. Only signed-in operators see it; they are the people who can fix the deployment.
  
  The strip is at least 32 px high and grows if the text wraps (`--banner-height` must follow the real height). It is not dismissible and it is a plain region, not a live region.
- **Main** is `<main id="main">`; a "Skip to main content" link is the first focusable element. On queue routes a second skip link, "Skip to ticket", targets the detail pane.

### 12.2 Queue + detail (split pane)

| Width | `/inbox` | `/tickets/[id]` |
|---|---|---|
| < 1280 px | Queue list fills main | Detail fills main; "Inbox" back link restores the queue with its filters |
| 1280 to 1439 px | Queue (`w-queue`, 384 px) + empty detail placeholder | Queue (384 px) + detail |
| >= 1440 px | Queue (`w-queue-wide`, 420 px) + placeholder | Queue (420 px) + detail |

- v2 (D-58): at >= 1024 px both columns sit inside the inset work panel (12.1), divided by a 1 px `line`; the panel's border and `shadow-xs` separate it from the sage frame. Below 1024 px the queue and the ticket each get their own panel under a header block on `canvas` (12.1, D-69).
- The queue and the detail scroll independently (each is its own scroll container; the panel fills an `h-app` frame that has 8 px padding on its top, right and bottom, so it is `h-full` inside it: no new utility and no arbitrary `calc`). The page itself does not scroll at >= 1280 px. Below 1280 px only the page scrolls (no nested scroll regions): at 1024 to 1279 px the frame is `min-h-app` with the same 8 px padding, the panel fills it and grows with its content, and the frame scrolls with it (D-66).
- At >= 1280 px the queue can be collapsed with a `SidebarSimple` icon button in the queue header ("Hide queue" / "Show queue", `aria-expanded`, shortcut `[`). The choice persists in `localStorage`.
- The empty placeholder (inbox at >= 1280 with nothing selected): centered `fg-tertiary` text "Select a ticket to see the email, the AI draft and its evidence." plus the shortcut hint "`j` / `k` to move through the queue".

### 12.3 Ticket detail internal layout

The detail is a container (`@container`). Content order is fixed; only placement changes.

- **Below `--container-split` (960 px container width): one column**, max width `--container-reading` for reading blocks, 24 px between sections:
  1. Header
  2. Approval slip (awaiting approval) or decision record (decided)
  3. Customer email
     - **3a. Documents** (only when the email had attachments; 14.18, D-83)
  4. AI analysis (category, confidence, intent, decision summary)
  5. Order
  6. Draft or final reply, with policies cited directly below it
  7. Reply delivery
  8. Agent trace (collapsed; 14.17). **D-79:** replaces v1's "Cost and usage" and "Agent steps"
  9. *(removed by D-79; merged into 8)*
  10. Sticky decision bar (awaiting approval only)
- **At or above 960 px container width: two columns.** Main column (flexible, max `--container-reading`): 1, 2, 3, 3a, 6 (reply only), 7, 8, 10. Evidence rail (`w-rail`, 320 px, left border `line`, 24 px padding): 4, 5, policies cited. The rail scrolls with the pane (not independently). (Before D-79 the rail also held 8 and 9; the trace's waterfall needs the main column's width.)

In practice: two columns at >= 1280 px whenever the queue is collapsed (container 1056 px or more), and on very wide screens; one column with the queue open at 1280 and 1440 px (672 and 796 px containers) and at 1024 to 1279 px (800 px container).

### 12.4 Stats, reports, test email

Single scrolling page on `canvas`, content max width `--container-page`, page gutter per section 8. Page header: h1 (`text-page`), one line of context (`text-small`, `fg-tertiary`), page-level controls on the right (wrap below on < 768 px).

v2: the page header sits directly on `canvas` (no panel behind it); KPI strips, chart panels and tables are `surface` objects with `shadow-xs` on the frame (12.1).

### 12.5 Theme switch (v2, D-53, D-61)

Three themes: **Light**, **System** and **Dark**. System is the default and follows the operating system's `prefers-color-scheme`, live (changing the OS setting while the app is open switches the app with no reload and no script).

**Where it lives**

| Place | Position | Why |
|---|---|---|
| Sidebar footer (>= 1024 px) | Above the divider that precedes the display name and "Sign out" | Reachable on every signed-in page, out of the way of the nav, and kept apart from "Sign out" (destructive-nav separation) |
| Mobile drawer (< 1024 px) | Same position in the drawer footer | Same control, same order, so it is found in the same place at every width (WCAG 3.2.3 consistent navigation) |
| Sign-in page | Below the sign-in panel, centred, `max-w-auth` | A visitor can pick a theme before signing in; it is outside the form so it is never confused with a form field and is not submitted |

Not in the top bar (no room at 375 px), not in the keyboard-shortcuts dialog, and no keyboard shortcut (WCAG 2.1.4: no new single-key shortcuts; the control is two Tab stops away in the sidebar).

**Accessible pattern: native radio group styled as a segmented control.**

- Markup: `<fieldset>` with `<legend>Theme</legend>`, then three `<label>`s, each wrapping an `<input type="radio" name="theme">` with values `light`, `system`, `dark`, in that visual and DOM order, and the visible text "Light", "System", "Dark". Native radios give the expected keyboard model for free: Tab enters the group on the checked option, the arrow keys move and select, Space selects. No ARIA roles are needed; do not use `role="radiogroup"` on custom elements when native radios do the job.
- Text labels only, no icons (icons would be decoration here: the words are short and exact; section 10). Never icon-only.
- The legend "Theme" is visible as a `text-caption` label in `fg-tertiary` in the sidebar and drawer; on the sign-in page it is visible too ("Theme").
- Visual: the segmented control of 14.15. Track `muted` with 1 px `line`, `radius-md`, 2 px padding, height `control` (32 px track, 26 px options; options 44 px on coarse pointers; D-67), full width of the sidebar footer (200 px; each option about 65 px). The checked option is the raised thumb: `surface-raised`, 1 px `line-control`, `shadow-xs`, `fg` at weight 500. Unchecked options: `fg-secondary`, hover `muted-hover`. Labels are `text-small`.
- The radio inputs are visually hidden (`sr-only`), never `display: none`, so they stay focusable. The focus ring (22.2) is drawn on the label with `:has(:focus-visible)`, offset -2 px inside the track so it is not clipped.
- Selecting an option applies the theme immediately; there is no "Apply" button. This is a setting that changes presentation, not a change of context (WCAG 3.2.2). The radio's checked state is what screen readers announce; nothing is sent to the status region.

**Persistence and rendering (no flash)**

- Cookie `sc-theme`, value `light`, `dark` or `system`; `Path=/`, `Max-Age=31536000` (one year), `SameSite=Lax`, `Secure` when served over HTTPS. Not `HttpOnly` (the browser writes it; it is a display preference, not a credential). Any other value is treated as `system`.
- The root layout (`web/app/layout.tsx`, a Server Component) reads the cookie with `cookies()` and renders `<html data-theme="…">`. CSS turns that into `color-scheme` (11.1), and every colour is a `light-dark()` pair, so the first paint is already in the right theme. No inline script, no `next-themes` (no new dependency; CLAUDE.md).
- `generateViewport` (same file) reads the same cookie and returns `colorScheme` (`"light"`, `"dark"` or `"light dark"`) and `themeColor`: `#E9F1EE` (light canvas) or `#131917` (dark canvas); for `system`, both, with `media: "(prefers-color-scheme: light)"` and `"(prefers-color-scheme: dark)"`. This replaces the hard-coded `themeColor: "#f6f6f3"`.
- The switch is a small Client Component that receives the server's value as its initial checked option (so server and client markup match). On change it: (1) sets `data-theme-switching` on `<html>`, (2) sets `document.documentElement.dataset.theme`, (3) writes the cookie, (4) rewrites the `<meta name="theme-color">` tags (D-72, as built per D-74): it moves **every** existing theme-color tag, React's or its own, into a detached holder element and never deletes one (React can adopt the switch's tags and throws if a tag it later unmounts is gone; the holder keeps at most two small tags per switch), then inserts, as the only theme-color tags left in `<head>` (appended at its end), one tag with `#E9F1EE` (Light) or `#131917` (Dark), or for System the two tags with `media="(prefers-color-scheme: light)"` and `media="(prefers-color-scheme: dark)"`, the same output as `generateViewport`, from the same constant, (5) removes `data-theme-switching` after two animation frames. Step 1 suppresses the 120 ms colour transitions (11.1), so the whole page changes at once instead of fading piecemeal. No server round trip and no `router.refresh()`: nothing on the server depends on the theme.
- **Which tag wins (D-76).** After a client navigation React may re-insert prefetched viewport tags after the switch's tags; browsers use the first matching `theme-color` tag, which is the switch's. Tests therefore assert the colour of the first matching tag per scheme, not the number of tags. `<meta name="color-scheme">` is deliberately not rewritten: the CSS `color-scheme` on `:root` (11.1) decides rendering.
- **Other tabs (D-76).** The cookie is the source of truth. When a server re-render arrives with an initial theme different from the one shown and **equal to the current `sc-theme` cookie** (another tab changed it), the switch adopts it: it updates the checked radio, `data-theme` and the theme-color tags, and does not write the cookie. A render whose theme disagrees with the cookie is stale and ignored. No polling or `storage` events: a tab follows the other tab's choice when its root layout renders again on the server, which means a refresh (a full reload, or `router.refresh()` after a server action). After every render (a refresh, or a client re-render such as the drawer opening or a route change) the switch compares the server value it was given with the theme it shows, not with its previous server value, so a tab that switched locally still follows another tab that picks this tab's original server value (D-76). A stale render that React has already written to `<html data-theme>` (a refresh that lands after the user switched again) is undone: the switch puts back the theme its radios and the cookie hold, without writing the cookie. **Timing (D-78, review X-2):** this after-render check (both `follow` and `reassert`) runs in `useLayoutEffect`, not `useEffect`, so it finishes after React's commit and before the browser paints: a stale theme is never painted (with `useEffect` it showed for about 40 ms). The check only reads the DOM and the cookie and writes one attribute and the theme-color tags, so it is cheap enough for the pre-paint slot; no inline script is added (D-61).
- `global-error.tsx` renders its own `<html>` without access to cookies: it uses `data-theme="system"`.
- Reading the cookie in the root layout makes every route dynamically rendered. Signed-in routes already are (the session check); for `/sign-in` and the not-found page this is accepted (no measurable cost for an operator tool).

**How charts, images and screenshots adapt**

- Charts are built from tokens only (`fill-viz-*`, `stroke-viz-grid`, `stroke-viz-axis`, `text-fg-tertiary`, and the `surface` ring around line points), so they switch with the theme. No hex values in SVG, no hard-coded `fill="#…"`. The chart tooltip uses `surface-inverse` and `fg-inverse`, which invert per theme.
- The dashboard has no raster images. The favicon (`web/app/icon.svg`) is a petrol square with white letters, legible on light and dark browser chrome; it does not change. If an image is ever added, it must work on both themes or use the `dark:` variant to swap the source (11.1 rule 4), recorded here first. Never invert images with CSS filters.
- Printing always uses the light theme (`@media print`, 11.1).
- **Review screenshots** (design reviewer): file names carry the theme, `{route}-{width}-{light|dark}.png`. The minimum matrix: light at 375, 768, 1280 and 1440 px for every route (as before); dark at all four widths for `/sign-in`, `/inbox` and an awaiting-approval money ticket; dark at 375 and 1440 px for the other routes; plus one check with no cookie and the browser emulating `prefers-color-scheme: dark` (Playwright `colorScheme: "dark"`) to prove System and the no-flash first paint (D-65).

---

## 13. Breakpoints and responsive behaviour

Breakpoints (Tailwind 4, mobile-first): `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` **1440** (changed from 1536). Container query `@split` at 960 px for the ticket detail.

The four review widths:

| | 375 px | 768 px | 1280 px | 1440 px |
|---|---|---|---|---|
| Shell | Top bar + drawer | Top bar + drawer | Sidebar 224 | Sidebar 224 |
| Inbox | Header block on `canvas`, list in an inset panel (D-69); view selector is a native `<select>` labelled "View"; search full width; category filter inside a "Filters" disclosure | Header block on `canvas`, list in an inset panel; view tabs as a segmented link row (wraps to two lines if needed, never scrolls sideways); search + category inline | Queue 384 + placeholder; tabs wrap inside the queue header (two rows, compact segments, D-71) | Queue 420 + placeholder |
| Ticket | Ticket header on `canvas`, sections in an inset panel (D-69); one column; sticky decision bar at the bottom of the viewport (safe-area padding); "Inbox" back link in the top bar | Same split; one column, reading width 672 centered in the panel | Queue + one-column detail (672 px container) | Queue + one-column detail (796 px container); two columns when the queue is collapsed |
| Stats | KPI strip 2 per row; charts stacked; tables scroll horizontally inside their own container with the first column sticky | KPI strip 3 per row; charts stacked | KPI strip 4 per row; charts 2 per row | Same as 1280 with more room |
| Reports list | List rows (week, state, generated) | Table | Table | Table |
| Report detail | Sections stacked | Sections stacked | KPI strip 4 per row; charts 2 per row | Same |
| Test email | Full-width form, inputs 16 px | Form max 576 | Form max 576 beside a 280 px "What happens next" aside | Same |
| Sign-in | Panel full width with 16 px gutters | Centered 360 px panel | Same | Same |

Rules for every width: no horizontal page scroll at 320 px and up (WCAG 1.4.10 reflow; data tables may scroll inside their own container); text resizes to 200% without loss; landscape phones work (the sticky decision bar must not cover more than 25% of the viewport height; below 480 px viewport height it stops being sticky).

---

## 14. Shared components

Each spec lists anatomy, states and accessibility. Visual values come only from tokens.

### 14.0 The v2 look at a glance (D-53 to D-64)

A summary for the engineer and the reviewer; the numbered specs below are normative.

| Element | Light | Dark | Shape and depth |
|---|---|---|---|
| Frame (app background, sidebar, top bar < 1024 px) | sage-slate `canvas` / `sidebar` | ink `canvas` / `sidebar` | no borders between sidebar and canvas |
| Inset work panel (queue + ticket, >= 1024 px) | white `surface` | `surface` (lighter charcoal) | 1 px `line`, `radius-lg` 12, `shadow-xs`, 8 px frame gap |
| Cards: KPI strip, chart panels, standalone tables, decision record, reply block | white | `surface` | 1 px `line`, `radius-lg`, `shadow-xs` |
| Approval slip | white body, header band in the risk tone's `-bg` | same roles, dark tones | 4 px tone rule, 1 px `line`, `radius-lg`, `shadow-xs` |
| Notices (14.14) | tone `-bg` tint, tone icon | same roles, dark tones | full 1 px `{tone}-line` border, `radius-lg` (compact: `radius-md`), no shadow, **no side rule** (D-78) |
| Queue rows | on the panel at every width (below 1024 px under a header block on `canvas`, D-69); hover `surface-hover`; selected `surface-selected` + 2 px `indicator` bar | same roles | dividers inset 16 px; no cards, no avatars |
| Ticket detail | below 1024 px the ticket header sits on `canvas` and the sections in an inset panel (D-69); reading column on `surface`; customer email on `surface-sunken` with a 2 px `line-strong` rule; evidence rail on `surface` with a left `line` | same roles | sections separated by space and hairlines, never card-in-card |
| Tables | header row `surface-sunken`, 36 px rows, `line` dividers | same roles | no zebra |
| Primary button | petrol `accent`, white text | `#147684`, white text | `radius-md` 8, no shadow |
| Secondary button | `muted` fill, `line-strong` border | `muted` fill, `line-strong` border | `radius-md` |
| Inputs | white `field`, `line-control` border | dark `field` (below the panel), `line-control` | `radius-md` |
| Segmented control, theme switch | `muted` track; raised white thumb with `line-control` | `muted` track; raised thumb | track `radius-md`, thumb `radius-sm`, thumb `shadow-xs` |
| Nav item, current | white `surface-raised`, `indicator` bar | `surface-raised`, `indicator` bar | `radius-md`, `shadow-xs` |
| Dialogs | `surface-raised` | `surface-raised` | 1 px `line`, `radius-xl` 16, `shadow-dialog`, scrim |
| Toasts, popovers | `surface-raised` | `surface-raised` | 1 px `line`, `radius-lg`, `shadow-popover` |
| Tooltip | dark chip (`surface-inverse`) | light chip | `radius-sm`, `shadow-popover` |
| Demo banner | dark sage strip (`banner-bg`) | charcoal strip | full width, 32 px, no radius |

### 14.1 Badge (status)

- **Anatomy:** 14 px icon + caption text (weight 500), 20 px high, padding 2/6, `radius-sm`, background `{tone}-bg`, text `{tone}-fg`, icon `{tone}-icon`, 1 px border `{tone}-line` (keeps the shape visible in forced-colors mode).
- Always icon **and** text. Never wraps (`white-space: nowrap`); labels are short by design.
- Not interactive. Status changes on the ticket page are announced by the shell's status region (14.12), not by the badge.

### 14.2 Tag (neutral label)

For category, source and small facts ("Test", "Mock model"). Caption text, `fg-secondary`, 1 px `line` border, no fill, `radius-sm`, 20 px high. No icon unless listed in section 16.

### 14.3 Risk tag

The compact form of an approval-reason group shown in queue rows: "Money" (`money` tone, `CurrencyCircleDollar`) and "Security" (`danger` tone, `ShieldWarning`). Same anatomy as a badge. A row shows at most these two; the full reasons are on the ticket.

### 14.4 Button

| Variant | Fill | Text | Border | Use |
|---|---|---|---|---|
| Primary | `accent` (hover `accent-hover`, pressed `accent-pressed`) | `fg-on-accent` (v1: `fg-inverse`) | none | The one main action per screen or panel |
| Secondary (v2, D-59) | `muted` (hover `muted-hover`, pressed `muted-pressed`) | `fg` | 1 px `line-strong` | Other actions. v1's `surface` fill with a `line-control` border is superseded |
| Ghost | transparent; hover by the surface it sits on (D-68): on `surface` → `surface-hover`; on the frame (`canvas`, `sidebar`) → `surface-hover-canvas`; on `surface-raised` (dialogs, toasts, popovers, drawer content) → `muted`, pressed `muted-hover`. Icon-only ghosts also switch the icon from `icon` to `fg` on hover | `fg-secondary` | none | Toolbar and low-emphasis actions, dialog close, toast dismiss |
| Danger | `danger-solid` (hover `danger-solid-hover`) | `fg-on-danger` (v1: `fg-inverse`) | none | Confirming a destructive action inside a dialog only |
| Danger secondary (v2, D-59) | `muted` (hover `muted-hover`) | `danger-fg` | 1 px `line-strong` | "Reject" in the decision bar |
| Link | none | `fg-accent`, **always underlined** (1 px, `underline-offset: 2px`; hover thickens to 2 px) | none | Any text link: inside sentences, notices, helper text, empty states, error summaries, table cells, standalone text links (D-44) |

- **Sizes:** sm 28 px (`h-control-sm`, text-small), md 32 px (default), lg 40 px (sign-in, mobile decision bar). On coarse pointers all sizes are at least 44 px high.
- Text: body weight 500, sentence case, a verb ("Approve and send", not "OK"). Icon (16) before the label only when it helps recognition.
- **Loading:** the label stays, a 16 px `CircleNotch` replaces the leading icon (or is added), the button gets `aria-busy="true"` and `aria-disabled="true"`, clicks are ignored, width does not change.
- **Disabled:** native `disabled`, `fg-disabled` text, `line` border, no hover, `cursor: not-allowed`. Prefer explaining why something is unavailable over disabling silently (for example "Retry is possible 15 minutes after sending started").
- **Forced colours** (revision 5, DOC-4): fills disappear in `@media (forced-colors: active)`, so variants without a border lose their boundary. **Primary** and **Danger** get a 1 px border in `ButtonText` there (`forced-colors:border forced-colors:border-[ButtonText]`, with `border border-transparent` in the base, so the border is invisible outside forced colours). The 1 px border makes Primary and Danger 2 px wider (and taller where height is not fixed) than before, the same box Secondary and Danger secondary already have, so every variant now has the same dimensions and nothing changes between normal and forced colours (code review nit a; the earlier "no layout change" was wrong). The **blocked primary** of 14.7 (`aria-disabled`, not native `disabled`, so the system does not grey it) gets `GrayText` for text, icon and border (`forced-colors:text-[GrayText] forced-colors:border-[GrayText]`), matching what a natively disabled button gets; the same applies to a loading button. Secondary, danger secondary and inputs keep their own borders. Focus outlines are unchanged (22.2).
- Press feedback is a color change within 100 ms; no scale transforms.
- Keyboard hint: where a shortcut exists, the button's tooltip and (at >= 1280 px) a trailing `Kbd` show it.

### 14.5 Kbd

Inline key cap: Plex Mono caption, `muted` fill (v2; v1 `neutral-bg`), `fg-secondary` text, 1 px `line-strong` border, `radius-sm` (v2; v1 `radius-xs`), padding 0/4. Inside the primary button the cap keeps the `accent-hover` fill and border with `fg-on-accent` text. Hidden from assistive tech when it repeats a visible label (`aria-hidden`), because the shortcut is also given in `aria-keyshortcuts`.

### 14.6 Approval slip (signature component)

Shown at the top of an awaiting-approval ticket, and in a collapsed "Why this needed approval" form on decided tickets that had reasons.

- **Container:** `surface`, 1 px `line` border, `radius-lg`, `shadow-xs`, 4 px left rule colored by the highest-risk group present: security → `danger-rule`; else money → `money-rule`; else `attention-rule`. Padding 16 (24 at >= 1280).
- **Header band (v2, D-64):** the heading and the lead sentence sit in a band tinted with the same risk tone's `-bg` (security `danger-bg`, money `money-bg`, otherwise `attention-bg`), text in `fg` (12.5 to 15.8:1 in both themes, 6.3), separated from the reason groups by a 1 px `{tone}-line`. The band runs the full width inside the rule and the border; the reason groups below stay on `surface`. This is the slip's one decorative move, and it is colour plus the rule plus the words, never colour alone.
- **Heading (h2, `text-heading`):** "Needs your approval".
- **Lead sentence (`text-body`, `fg`)**, chosen by the highest group:
  - Security: "Security check: read the customer's email carefully. It may try to manipulate the AI or ask for sensitive data."
  - Money: "Money is involved. This reply cannot be sent without your decision."
  - Otherwise: "The AI could not send this reply on its own. Check it before it goes out."
- **Reason groups**, in order Security, Money, Documents (D-83), Draft checks, Context. Each group: a group label with its icon in the tone color (`text-small` weight 600, e.g. "Money"), then a list of reasons: label (`text-body` weight 500) and explanation (`text-small`, `fg-secondary`). Labels and explanations come from the table in section 16.3. Within a group, reasons follow the row order of that table (most serious first), not the API's order. Groups with no reasons are omitted.
- **Money facts band** (money group present and an order exists): order total, financial status, and any previous refunds, e.g. "Order #1042 · Paid · Total €84.00 · Refunded so far €0.00", tabular figures, from `order_snapshot`. Shown as a money-tinted band: `money-bg` fill, `money-fg` text (7.24:1), `radius-md`, 8/12 padding; the same band appears in the money dialog (D-28).
- The slip is not interactive except an optional "Jump to draft" link on mobile.
- It must read sensibly to a screen reader in order: heading, lead, groups as lists.

### 14.7 Decision bar

Sticky at the bottom of the detail pane (at >= 1024 px) or of the viewport (< 1024 px), `surface` with a 1 px `line` top border, 12/16 padding, `z-(--z-sticky)`. Only on awaiting-approval tickets. At >= 1024 px it stays inside the inset panel and inherits its bottom corners (`radius-lg`); it never adds a shadow (level 1b in 9.3).

- **Left group:** primary button, then "Edit reply" (secondary, `PencilSimple`).
- **Right group** (pushed right with auto margin, at least 16 px from the others): "Reject…" (danger secondary, `XCircle`).
- **Primary label:**
  - "Approve and send" for email tickets (`source = n8n`).
  - "Approve" plus helper text "{Noun}: the reply will not be emailed." for `test_form`, `demo` and `eval` tickets, where {Noun} names the source: "Test ticket" (`test_form`), "Demo ticket" (`demo`), "Eval ticket" (`eval`) (D-77).
  - In demo mode (API `demo_mode = true`), `n8n` tickets also get "Approve" (never "…and send"), with helper text "Demo: the reply will not be emailed" (D-49). The same applies to the quick-approve dialog (title "Approve this reply?", line "Demo: nothing is emailed.") and the money dialog's confirm button ("Approve", or "Save edited reply" in edit mode).
  - "Review and approve…" for money-related tickets (opens the money dialog, 15.6).
- In edit mode the bar becomes: "Send edited reply" (primary; money tickets: "Review and send…") for email tickets (`n8n`, not demo mode), "Cancel edit" (secondary). Reject stays available. Wherever nothing is emailed, the label says "save", not "send": `test_form`, `demo` and `eval` tickets (D-78) and `n8n` tickets in demo mode (D-50) get "Save edited reply" (money tickets: "Review and save…", the ellipsis because the money dialog follows). No helper line in edit mode, as before.
- Submitting an empty edited reply shows an inline error under the editor and moves focus to it: "Write a reply before sending, or cancel the edit." for email tickets (`n8n`, not demo mode); "Write a reply before saving, or cancel the edit." wherever nothing is emailed (`test_form`, `demo`, `eval`, and `n8n` in demo mode) (D-78).
- The page reserves bottom padding equal to the bar height, and `scroll-padding-bottom` is set, so the bar never hides focused content (WCAG 2.4.11).
- **Blocked by document fields (D-83, 14.18).** While the ticket is `awaiting_approval` and at least one document field has `blocks_approval: true` (sent by the API on every field, computed by the same code as the policy gate and the 409; G-18 resolved), **or** at least one document entry could not be parsed by the dashboard (14.18 States: the page cannot tell whether it holds a blocking field, so it does not let a person approve past it; revision 4). The web app never recomputes blocking from verdicts. One helper, `blockedLine({fields, unparsed})`, builds the copy:
  - **Blocked line**, the first line inside the bar, above both button groups and full width (`id="approval-blocked"`): `Warning` 16 in `attention-icon` (`aria-hidden`) + the text below (`text-small`, weight 500, `attention-fg`) + a space + the link (15.3a, underlined) "Check the first field", **only when at least one blocking field exists** (an unparsed attachment has nothing to focus). It wraps, never truncates. Not a live region (the status region speaks, below). Text:
    - Fields only: "Approval is blocked: {n} document fields need checking." (singular "Approval is blocked: 1 document field needs checking.")
    - Unparsed only: "Approval is blocked: an attachment could not be shown. The dashboard and the API disagree on its format." ({m} > 1: "Approval is blocked: {m} attachments could not be shown. The dashboard and the API disagree on their format.")
    - Both: the fields sentence + " Also, " + the unparsed part without its "Approval is blocked: " prefix ("Approval is blocked: 2 document fields need checking. Also, an attachment could not be shown. The dashboard and the API disagree on its format.").
    - The way out of the unparsed case is Reject (or a dashboard fix); a reload does not help, so no "Reload" link is offered.
  - **Primary button** keeps its label ("Approve and send", "Approve", "Review and approve…"; in edit mode "Send edited reply", "Save edited reply", "Review and send…", "Review and save…") and gets the disabled look of 14.4, but with `aria-disabled="true"` and `aria-describedby="approval-blocked"` instead of native `disabled`, so it stays in the tab order and a screen reader hears why. Activating it (click, Enter, Space) and the `a` shortcut open no dialog and send nothing; instead the status region (14.12) says the blocked line's text so the action is never silent. Its `Kbd` hint is hidden while blocked; `aria-keyshortcuts` stays.
  - **"Edit reply" and "Reject…"** stay available: rejecting sends nothing, and editing is allowed (saving the edit is an approval, so it is blocked the same way).
  - **"Check the first field"** moves focus to the first control of the first blocking field in document and field order (its "Confirm", "Confirm anyway" or "Confirm total and currency" button, 14.18; its "Correct" button when Confirm is not offered because of `invalid_format`; the first input of its correction form if that form is open) and scrolls it into view; the bar's `scroll-padding-bottom` keeps the bar from covering it (22.2). It calls `focus({ focusVisible: true })`, so the focus ring shows even after a mouse click or tap: the person asked to be taken somewhere and must see where (revision 5, DOC-7). Browsers without that option show the ring after keyboard use only; no highlight animation is added as a fallback (23).
  - When the last blocking field is confirmed without a reprocess, the line disappears, the primary button returns to normal and the status region's confirm sentence ends with "You can now approve the reply." (14.18). Focus is not moved to the bar.
  - The bar grows by the line's height (one or two lines of `text-small`); the page's bottom padding follows the real height, and the bar still stops being sticky below 480 px viewport height (13).
  - The approval slip still lists `document_needs_review` (16.3); the bar repeats it because the bar is where the blocked action is.
- **409 `document_fields_unconfirmed` (D-83):** the API refused an approval, or the save of an edited reply, because a field still blocks it (another tab, a stale page, or a reprocess that made a field unsure again). The API's `detail` is an object `{code: "document_fields_unconfirmed", message, fields: [{document_id, name}]}`; the "already decided" 409 has a string `detail`. The BFF tells them apart by `detail.code`, never by the message text, and never shows `message`. Inline danger notice above the decision bar, in the same place as the other decision errors (20.3): "Approval was refused because {n} document fields still need checking. Nothing was sent." (singular "…because 1 document field still needs checking. …"; `{n}` = `fields.length`; when `fields` is empty or missing: "Approval was refused because document fields still need checking. Nothing was sent.", never "0 document fields") + "Reload" (refetches the ticket). An open decision dialog closes and focus moves to "Reload". In edit mode the editor keeps its text (and its `sessionStorage` draft). Reject is never refused this way. **After "Reload"** (revision 5, DOC-3) the notice unmounts, so focus moves, once the refetched ticket has rendered, to the first that exists: "Check the first field" in the blocked line; else the blocked line itself (`tabindex="-1"`, no ring, D-39; the unparsed-only case); else the bar's primary button (nothing blocks any more); else the ticket's h1 (`tabindex="-1"`; the ticket is no longer awaiting approval). The status region then says the blocked line's text, or "Nothing blocks approval any more." in the third case, or in the last: "This ticket was approved." / "This ticket was rejected." when someone else decided it (`auto_approved` also reads "approved"; this replaces the 20.1 "Ticket processed: …" sentence here, because a person decided it, not the agent), and "The agent is working on this ticket." when it is `received` or `processing`. Focus never falls to `body`.

### 14.8 Queue row

A link (`<a>`) inside a list item; the whole row is the target.

- **Line 1:** customer name (or email if no name), weight 500, truncates; on the right, relative time (`text-caption`, `fg-tertiary`, `<time datetime>` with the absolute time in `title`). In the Needs approval view the time reads "Waiting 2 h" (since `received_at`).
- **Line 2:** subject, `text-small`, `fg-secondary`, one line, truncates.
- **Line 3** (one line, D-46), in this order: status badge (omitted in single-status views where it is redundant, except Failed), risk tags, "Send failed" badge when the reply failed, then the text metadata: order number in mono ("#1042"), confidence (caption, tabular, "72%"; low band adds the word "Low" in `attention-fg`), category text last (caption, `fg-tertiary`, e.g. "Refund").
  - Overflow: badges and the order number never shrink; confidence never shrinks; the **category text truncates first** with an ellipsis (`min-width: 0`, `truncate`), and its full value stays in the row's accessible name and on the ticket. If it would shrink below about 4 characters, it is hidden instead of showing "R…".
  - Only if the badges alone are wider than the row (four badges in a narrow queue) does line 3 wrap, and then the badges wrap as whole badges (chip-collection-reflow), never clipped.
  - When the badges fit alone but not together with the order number and confidence (D-47), the badges wrap as whole badges inside their own group, and the order number and confidence stay together on the right of the first line, beside the badges. The order number never drops to a line of its own. The category is hidden when its space falls below 2.5rem (container query); its full value stays in the row's accessible name.
- Padding 12/16, 1 px bottom `line` inset 16 px from the left (v2: the divider starts where the text starts; full-bleed in v1). Hover `surface-hover`. Selected: `surface-selected` + 2 px `indicator` left bar (v1: accent) + `aria-current="page"`. Focus: outline (inset by 2 px so it is not clipped by the scroll container) with `radius-md`.
- Text weights (v2): customer name `fg` weight 500; subject `fg-secondary`; on the selected row the subject becomes `fg`. No avatars, no unread dots.
- Accessible name is the visible text in order; risk tags are part of it ("Money").

### 14.9 KPI strip

One bordered `surface` panel with `radius-lg` and `shadow-xs` (v2), divided into equal cells by 1 px `line` dividers (not separate cards). Cell padding 16 px (20 px at >= 1280 px); value in `text-metric` (28 / 36 px, weight 600, v2). Each cell: label (`text-small`, `fg-secondary`), value (`text-metric`, tabular), context line (`text-small`, `fg-tertiary`, e.g. "of 42 decided" or "p95 6 h 10 min"). Null values show "No data" in `fg-tertiary` (never 0 or 0%). Lower-bound costs show "at least $0.12" with the context "2 calls had no known price"; a known amount above 0 and below $0.00005 shows "more than $0" (`formatUsdLowerBound`, D-81; never "at least <$0.0001").

### 14.10 Section and disclosure

- A section is a `<section>` with an h2/h3 (`text-heading`) and optional right-aligned actions. Sections are separated by space (24 px) and, inside panels, by 1 px `line` dividers. No card-in-card.
- Collapsible sections ("Agent trace" and its step rows, D-79; long policy text, long customer emails) use a button with `aria-expanded` and `aria-controls` and a `CaretRight` icon that rotates. Native `<details>` is acceptable where styling allows.

### 14.11 Toast

Bottom right at >= 768 px (24 px from the edges), bottom center above the decision bar on < 768 px. `surface-raised` (v2; v1 `surface`), 1 px `line`, `radius-lg`, `shadow-popover`, 12/16 padding, max width 400 px. Icon in tone color + one sentence + optional action link + close button ("Dismiss"). Auto-dismiss after 5 s, paused while hovered or focused; at most 3 stacked. Toasts never take focus and never hold the only way to do something (every toast action also exists on the page). They are announced through the shell status region.

### 14.12 Status region (one per app)

A single visually hidden `role="status"` (`aria-live="polite"`, `aria-atomic="true"`) in the shell. All async announcements go through it as full sentences: "Ticket approved. The reply is queued for sending.", "3 new tickets in the queue.", "Ticket processed: needs approval." Errors that block a task use `role="alert"` next to the failed control instead.

### 14.13 Tooltip

Only for icon-only buttons, truncated text and shortcut hints. Appears on hover after 400 ms and immediately on keyboard focus; dismissible with Esc; never contains interactive content or information that exists nowhere else. `surface-inverse` fill, `fg-inverse` caption text, `radius-sm`, `shadow-popover`, max width `--size-tooltip` (256 px). Both tokens invert per theme: a dark chip in light mode, a light chip in dark mode.

### 14.14 Notice (inline banner)

Page- or section-level message: `{tone}-bg` fill, a full 1 px `{tone}-line` border on all four sides (`border` + `border-{tone}-line`), `radius-lg`, padding 12/16 (`py-3 px-4`), no shadow, then a 20 px icon in `{tone}-icon` + title (`text-body` weight 600, `fg`) + one or two sentences (`text-body`, `fg-secondary`) + optional action. Used for: test-ticket explanation, "policy changed since draft", outdated report, processing failed, demo access on sign-in.

**No side rule (D-78, review T-6).** v2 drew a 4 px left rule in `{tone}-icon`; a thick rule on one side of a 12 px rounded box bends around the corners and reads as a template "side-tab". The 4 px rule now belongs only to the approval slip (14.6), which makes the slip the one element with a heavy coloured edge. The tone of a notice is carried by:

- **The icon** (`{tone}-icon` on `{tone}-bg`: 3.83 to 5.48:1 light, 4.73 to 6.90:1 dark, 6.3), by default one glyph per tone (`Info` for info and neutral, `Warning` attention, `CurrencyCircleDollar` money, `WarningOctagon` danger, `CheckCircle` success), so tone is shape plus colour. It is hidden from assistive technology (`aria-hidden`, as `StateIcon` already does) because the words below say the same thing.
- **The words:** the title names the situation ("Processing failed", "Daily AI budget reached", "Nothing is emailed"); a notice without a title (dialog errors, the ticket header's source notice, sign-in messages) states it in its first sentence.
- The tint and the border are supporting colour only (border 1.09 to 2.19:1 against its surroundings, 6.3 "decorative or exempt"). That is allowed: a notice is not a user-interface component, so WCAG 1.4.11 asks for no visible boundary, and 1.4.1 is met because the icon shape and the words carry the meaning. Any button or link inside keeps its own boundary or underline.
- **Both themes:** the same roles; the dark tone values in 6.2 apply through `light-dark()`, nothing theme-specific in the component.
- **Forced colours:** no `forced-color-adjust` override. The tint disappears, the border is painted in the system text colour (a 1 px box), the icon takes `CanvasText` through `currentColor`, and the title and text stay. The tone is then read from the icon shape and the words, exactly as in normal mode; the old rule only added a thicker `CanvasText` edge, so nothing is lost.
- `role="alert"` only for errors that block the current task (unchanged).

**Compact variant** (D-45), for one-line status messages in narrow columns (the failed-replies notice in the queue): no title, 16 px icon, `text-small`, padding 6/12 (`py-1.5 px-3`), 1 px `{tone}-line` border, `radius-md`, no side rule (it never had one). One sentence plus at most one underlined link on the same line. Target height 32 px.

### 14.15 Segmented control

For small exclusive choices that change the page (stats window, chart/table toggle, view tabs at 768 px and up, the theme switch). v2 (D-60) supersedes v1's look (a `line-control` outline with an `accent-muted` selected fill): a **track** in `muted` with a 1 px `line` border, `radius-md`, 2 px padding, at least 32 px high (`min-h-control`; D-67, replacing v2's "28 to 32 px"), holding buttons (or links when they change the URL, or native radios for the theme switch). Unselected segments: transparent, `fg-secondary`, hover `muted-hover`. Selected segment (the **thumb**): `surface-raised` fill, 1 px `line-control` border (3:1 against the track in both themes, 6.3), `shadow-xs`, `radius-sm`, `fg` text at weight 500, plus `aria-pressed="true"` (buttons), `aria-current="page"` (links) or `checked` (radios). Selection is therefore shown by a 3:1 boundary, weight and the attribute, not by colour. The thumb does not slide; it changes with a 120 ms colour transition (23).

**Segment height (D-67).** Every track is 32 px (`min-h-control`), so each segment is 26 px (32 − 2 × 2 px padding − 2 × 1 px border): above the 24 px minimum target (section 8, WCAG 2.5.8) and level with the 32 px buttons and inputs it sits beside (stats header, queue header). On coarse pointers segments are at least 44 px (`--spacing-touch`), and the track grows with them. The build's 30 px track (24 px segments, recorded here first by the frontend engineer) met the minimum but was the only 30 px control in the product; it is superseded by this rule.

**Compact segments (D-71).** Segments have 12 px horizontal padding (`px-3`), except the queue's view tabs, which use 8 px (`px-2`) at every width where they show (>= 768 px). Measured with Instrument Sans at 13 px (weight 500 allowance included): seven tabs then wrap to exactly two rows in the 384 px queue at 1280 px (row widths about 238 and 328 of 346 px available) and in the 420 px queue at 1440 px; with `px-3` they wrap to three. Labels stay `text-small`; they are never shortened or truncated. If a count or a new view is ever added to the tabs, the two-row fit must be re-measured, and below two rows the native View `<select>` takes over instead of a third row.

**Forced colours (D-70).** In `@media (forced-colors: active)` shadows and fills disappear, so the thumb needs a system-colour treatment:
- Unselected segment: `border-color: Canvas` (the 1 px border keeps its size but is invisible against the forced background, so no box is drawn).
- Selected segment (`[aria-current="page"]`, `[aria-pressed="true"]`, or a label that `:has(input:checked)`): `forced-color-adjust: none; background-color: Highlight; color: HighlightText; border-color: Highlight`.
- Focus on the selected segment: `outline-color: HighlightText` (the ring sits inside the segment at -2 px, on the Highlight fill); focus on an unselected segment keeps the default forced outline.
- The track keeps its border (forced colours paint it as a system border) and loses its fill.
Selection is then a filled block in both normal and forced modes, never weight alone. These rules live in one `segment` class in `globals.css`, keyed on the state attributes, as an **unlayered** block at the end of the file (D-73: inside `@layer components` the segments' colour utilities, in the later utilities layer, won), so styling cannot drift from semantics and no arbitrary values are needed in components.

### 14.16 Skeleton

Static blocks in `skeleton` color with `radius-sm`, shaped like the content they replace (same heights as real rows, so nothing jumps). Optional opacity pulse (1.6 s, 1 → 0.6), off under reduced motion. Containers being loaded get `aria-busy="true"`; one visually hidden "Loading tickets" text per region.

### 14.17 Agent trace (ticket page, D-79)

One collapsible section, h2 **"Agent trace"**, that **replaces** both "Cost and usage" and "Agent steps" (21.3). It answers: which step was slow, which failed, which retried or fell back, which cost the most. Data: `GET /tickets/{id}/trace` (`TicketTrace`, `api/app/trace/models.py`), loaded as in "Data loading" below. Holds no prompt, reply or customer text, and shows none.

**Placement.** Last section of the **main column** in both layouts: after Reply delivery, before the decision bar's notice (12.3). It no longer sits in the evidence rail: a waterfall needs at least 480 px, the rail has 320.

**Collapsed header** (14.10 disclosure, `headingLevel` 2): "Agent trace" + meta line (`text-small`, `fg-tertiary`, wraps):

| Case | Meta |
|---|---|
| Runs recorded | "{runs} runs · {calls} LLM calls · {cost} · {wall_time} agent time", then " · {llm_errors} failed attempts" when > 0. Singular forms ("1 run"). `wall_time_ms` null: the time part is left out |
| A run is `running` and the ticket is `received` / `processing` | "Running · {calls} LLM calls so far" |
| `timings_available` false, calls or lookups exist | "{calls} LLM calls · {cost} · no timeline"; with no LLM calls but untraced lookups: "{n} lookups · no timeline" (D-80) |
| No runs, no LLM calls, no untraced lookups | "No runs yet" |

**Calls and attempts (D-80, TR-2).** One meaning per word in the whole section: an **LLM call** is one request the agent made (an attempt with `attempt` = 1); an **attempt** is every try, retries and the fallback included. `{calls}` above counts calls; `llm_errors` counts failed attempts. The totals, the step meta and the header all use these two words this way.

**Meta lines (D-80, TR-5; D-81, TR-12).** Every "·" line in the section (header meta, step meta, attempt line 2) is rendered as items: each item is a span holding its text, then the separator (`aria-hidden="true"`) and a visually hidden ","; items are joined by normal spaces, the last item has no separator. **The separator is U+00A0 + "·"** (a no-break space, then the middle dot; `" ·"` in code), written directly after the item's last character with no whitespace between, so the "·" stays on the line of its item's last word and never starts a line. **Items are not `whitespace-nowrap`** (D-81 removes the D-80 rule): an item longer than the line wraps at its own spaces like any text ("1,111 prompt + 106 completion tokens (estimated) ·" may take two lines at 320 px). The meta line's element has `wrap-anywhere` (`overflow-wrap: anywhere`) and `min-w-0`, so a token with no spaces that is wider than the line (a model id such as `openrouter/openai/text-embedding-3-small`, an `error_type`, a tool name) breaks where it overflows instead of widening the row; ordinary words still break only at spaces (`wrap-anywhere` breaks inside a word only when the word alone does not fit; never `break-all`). Screen readers still hear "1 LLM call, 2 attempts, 1 failed attempt". **Reflow requirement:** at 320 px (1280 px at 400 % zoom), in both themes, with the section, every run and every step expanded, the page never scrolls sideways and no text is clipped by the ticket column's `overflow-clip`.

Default state: **collapsed**; **open when the ticket's status is `failed`** (on mount only; the operator's toggle wins after that). The open state survives the processing refresh (same component position) and resets when another ticket opens (the workspace is keyed by ticket id).

**Body, in order:**

1. Intro (`text-small`, `fg-secondary`): "Each run of the agent on this ticket, step by step. Bars show when a step started and how long it took, scaled to its own run."
2. **Totals** (`dl`, 2 columns below `@trace`, 4 at and above; label `text-small fg-secondary`, value `text-body fg` tabular, optional caption `text-caption fg-tertiary`): Runs · Agent time (`wall_time_ms`; caption "Working time, not time waiting for a person"; null → "No data") · LLM calls (`{calls}`; caption "{n} attempts, retries included" when attempts outnumber calls, D-80) · LLM time (`llm_latency_ms`; "None" when there were no attempts, D-80) · Tokens (`total_tokens`; caption "{prompt} prompt, {completion} completion"; Tag "Estimated" when `tokens_estimated`) · Cost (USD) (rules below) · Failed attempts (`llm_errors`). Under the list, one wrapping line: each distinct `model_used` in mono `text-caption fg-secondary` (`wrap-anywhere`), Tag "Mock model" if any call `is_mock`, Tag "Fallback model used" if any call has `fallback_used`.
3. **Runs**, oldest first (API order). Each run is a `<section aria-labelledby>` with an **h3** "Run {n} · {kind}" where kind is `process` "Processing", `reprocess` "Reprocessing", `resume` "After the decision". If there are more than 3 runs, the oldest are behind a button "Show {n} earlier runs" (`aria-expanded`).
   - **Run line** (`text-small`, `fg-secondary`, wraps): status badge (14.1, labels and icons from 16.1 for `awaiting_approval`, `auto_approved`, `approved`, `rejected`, `failed`; `running` while the ticket is working: processing tone, label "Running", static `CircleNotch`, no spin, 23) · duration · "started {13 Dec 2026, 16:26:51 CET}" (`<time>`, seconds shown). **Did not finish** (D-80, TR-4), shown the same way for two API states: `running` while the ticket is **not** working, and `failed` with `error_type` "Abandoned" (the API closed it when a newer run started): `Warning` (attention) + "Did not finish", duration "No end recorded" (never the stored 0), no `error_type` text. `cancelled` (2dffc28: stopped on shutdown, the ticket went back to `received`): `Warning` (attention) + "Stopped before it finished", duration as recorded. Any other unknown status: neutral tag with the raw value. Failed run: badge + `error_type` in mono after it.
   - **Run summary** (`text-small`, `fg-secondary`; the step list's `aria-describedby`, the text equivalent of the bars, like 19.2): "{n} steps in {duration}. Slowest step: {label}, {duration}." + " Highest cost: {label}, {cost}." when at least one step has a known cost above $0 + " Failed at {label}: {error_type}." when a step failed + " Paused at Human approval for a person's decision." when a step is `interrupted`. **D-80 variants:**
     - Running run, ticket working: "{n} steps finished so far. {label} is running." (+ the slowest and cost sentences over finished steps only). A running step is never the slowest or the highest-cost step.
     - Did not finish (above): "{n} steps recorded before it stopped." (TR-4; never "so far").
     - Unknown prices (code review): the highest-cost step is chosen by known cost; if that step has an unknown-priced attempt its cost reads "at least {cost}". If any step of the run has an unknown-priced attempt, the sentence becomes "Highest known cost: {label}, {cost}." and is followed by " Price unknown for: {label}, {label}." (steps in run order). If no step has a known cost above $0 but some prices are unknown, only the "Price unknown for" sentence appears.
     - Steps with `error_type` "Abandoned" are not "Failed at"; they count as not finished.
   - **Steps** (`<ol>`, one `<li>` per step, in run order; min height `h-row`, 4 px gap, no dividers). Layout per row:
     - At or above `@trace` (section container 480 px): `grid-cols-trace` = label (`--size-trace-label`, 176 px) | track (fills) | duration (`--size-trace-value`, 72 px, right-aligned, `text-small fg` tabular). 12 px column gap.
     - Below `@trace`: `grid-cols-trace-narrow` = label | duration on line 1; the track spans both columns on line 2; meta on line 3.
     - **Label cell:** a disclosure button (caret + step label, `text-body` weight 500) when the step has LLM or tool calls; otherwise the label as text with an empty 16 px caret slot so labels align. Step labels: `classify` "Classify", `lookup_order` "Look up order", `search_policies` "Search policies", `draft_reply` "Draft reply", `compose_reply` "Compose reply", `policy_gate` "Policy gate", `human_approval` "Human approval", `finalize` "Finalize", `read_documents` "Read documents" (D-83: the first step of a run on a ticket with attachments; "Read documents step" in "Calls without a step"); an unknown name shows as itself in mono.
     - **Step meta** (`text-caption fg-tertiary`, items per "Meta lines"; D-80 replaces the D-79 wording), in this order, each only when it applies: "{n} LLM calls" · "{n} attempts" (when attempts outnumber calls) · "{n} failed attempts" (when the step itself is ok) · "fallback model" · "{n} tool calls" · "{n} failed tool calls" (when the step itself is ok; TR-6) · cost. The two "failed" items get a `Warning` 16 in `attention-icon` and `attention-fg` text, so a recovered problem shows in the collapsed row. Cost: the sum of the step's known costs when > $0; "at least {cost}" when the step also has an unknown-priced attempt; "cost unknown" when every priced fact is unknown; left out when the step has no unknown-priced attempt and its known cost is $0. **A running step: the first count ends with "so far"** and the other items do not repeat it ("1 LLM call so far · 2 attempts · ⚠ 1 failed attempt · $0.0021"; D-81, the engineer's question (a), agreed in review 22.2): one qualifier marks the whole line provisional, cost included, like the header's "Running · 6 LLM calls so far".
     - **Status line** when not ok: `error` → `WarningOctagon` (`danger-icon`) + "Failed: {error_type}" (`danger-fg`, `error_type` mono, `wrap-anywhere`); `error` with `error_type` "Abandoned" → `Warning` (attention) + "Did not finish"; `interrupted` → `HandPalm` + "Waiting for a person" (`fg-secondary`); `running` → no status line (the duration cell says it).
     - **Placement (TR-5):** below `@trace` the meta and the status line are lines 3 and 4 of the row. At and above `@trace` they are their own grid row spanning the label and track columns (`@trace:col-span-2`), under the label and the track, so they no longer wrap inside the 176 px label column.
     - **Running step** (D-80, TR-1; 2dffc28: `status` `running`, `duration_ms` null): duration cell shows a static `CircleNotch` 16 (`icon`, `aria-hidden`, no spin under any motion setting, 23) + "Running" (`text-small fg-secondary`); the visually hidden offset text stays. Bar: **hollow** (transparent fill, 1 px `trace-bar` border, same height and radius) from its offset to the end of the track as of the last refresh (geometry below), so "still going" is shape, not colour. It changes only when the page refreshes (every poll, 20.1): no growth animation, no pulse, nothing time-based in the client. If the ticket is no longer working while a step is still `running` (the API stopped), the row reads as Did not finish: `Warning` + "Did not finish" status line, duration "No end" (below), a 2 px `trace-bar-paused` tick.
     - **Did-not-finish tick (D-81, the engineer's question (b), agreed in review 22.2):** every step that did not finish (`running` on a run that is not live, or `error` "Abandoned") gets its 2 px `trace-bar-paused` tick **at its start offset on the run's last known time scale**: the ordinary geometry below (`scale` = `run.duration_ms` when > 0, else the largest recorded step end; start clamped to 0.99), never the `renderedAt` running scale, because the run is not live. A step that started after the last recorded end therefore sits at the end of the track, and an `Abandoned` step sits where the API ended the run (its last LLM call). The tick is never stretched, moved or given an invented end; the row's words ("Did not finish", "No end") carry the meaning.
     - **Track:** 8 px high (`h-2`), `radius-xs`, `trace-track`, `aria-hidden="true"`; relatively positioned. **Bar** inside: absolutely positioned, same height, `radius-xs`, minimum width 2 px (`min-w-0.5`), so a "<1 ms" step is a visible tick. Fill: `trace-bar` (ok), `trace-bar-error` (error), `trace-bar-paused` (interrupted, and Did not finish), hollow `trace-bar` border (running, D-80). Colour is never the only signal: the status line says it in words.
     - **Visually hidden** in each row: ", started {offset} after the run began" (e.g. "+23 ms").
     - **Step detail** (disclosure panel, spans the full row, indented 24 px, 1 px `line` left rule, `pl-3`, 8 px vertical padding): "Started {offset} after the run began." (`text-caption fg-tertiary`), then up to two labelled lists (label `text-caption fg-secondary` as a `<p>` that names its `<ul>` via `aria-labelledby`): **"LLM attempts"** (D-80, TR-2: the list holds every attempt; was "LLM calls"), in `recorded_at` order, and **"Tool calls"**, in `started_at` order. Steps whose `status` is `error` start expanded.
     - **LLM attempt** (`<li>`, two lines). Line 1: purpose (`classify` "Classify", `draft` "Draft", `embed` "Embedding", `judge` "Eval judge", `document_extraction` "Document extraction" (D-83), `other` "Other", weight 500) · "attempt {n}" when the step has more than one attempt · `model_used` in mono (`wrap-anywhere`; null → "No model answered"); status when not `ok`: `error` → `WarningOctagon` + "Failed: {error_type}", `timeout` → `WarningOctagon` + "Timed out" (`danger-fg`); Tags "Fallback model" (`fallback_used`), "Mock" (`is_mock`). Line 2 (`text-caption fg-tertiary`): "{latency} · {prompt} prompt + {completion} completion tokens · {cost}", + " (estimated)" after the tokens when `tokens_estimated`, + " · asked for {model_requested}" when it differs from `model_used`, + " · via {provider}" when not null. Null token counts → "no token count". Attempt cost (D-80, TR-3, the API's `unknown_cost` rule in `api/app/trace/service.py`): `cost_usd` known → `formatUsd`; `cost_usd` null **and** (token counts present **or** status `ok`) → "unknown price"; `cost_usd` null, no token counts and status not `ok` (a failed attempt nothing answered) → "no charge recorded", which matches the API counting it as $0 in the totals.
     - **Tool call** (`<li>`): tool name in mono · duration · when `error`: `WarningOctagon` + "Failed: {error_type}". Null timing fields → "No timing recorded".
4. **Calls without a step** (h3, only when `untraced_llm_calls` or `untraced_tool_calls` is not empty): one group per purpose, label (D-80, TR-9) "{Step label} step" for calls from before step timings ("Classify step", "Draft reply step", "Search policies step"), "{Purpose} · outside the agent" when `step` is null ("Eval judge · outside the agent"); each group lists its attempts as above. Untraced tools: one line "Lookups: {Look up order} (`lookup_order`), …".
5. **"What the agent looked up"** (nested disclosure, h3, collapsed; only when `ticket.tool_calls` is not empty): the old "Agent steps" content unchanged (tool name mono, input as key: value mono caption, result `text-small`), meta "{n} tool calls · latest run". It comes from the ticket, not the trace, because the trace stores no inputs or results. **While the ticket is working** (`received` or `processing`, e.g. during a reprocess; D-81, TR-14) the meta reads "{n} tool calls · earlier run": the ticket's `tool_calls` are written only when a run commits (2dffc28), so during a live run the list always belongs to an earlier run, never to the running one. "Earlier run" (not "previous run" or "last finished run") because the list may come from a run before the one just above it, for example when the reprocessed ticket's failed run looked nothing up; the condition is `ticketStatus`, which the component already has, so no run matching is needed. When the run commits and the page refreshes, the meta returns to "latest run" with the new list.

**Bar geometry** (in a pure function, unit-tested): `scale` = `run.duration_ms` when > 0, else the largest step end (offset + duration), else 1. `offset` = `step.started_at − run.started_at` in ms, at least 0. Start = min(offset / scale, 0.99); width = min(duration / scale, 1 − start). Both are data, set as inline `style` percentages (`insetInlineStart`, `width`), like the horizontal bars (19) and the confidence meter (17); no arbitrary classes. Gaps between bars are real time between steps (graph and checkpoint overhead) and stay visible. Bars are comparable within a run only; the intro says so.

**Running geometry (D-80, TR-1).** The trace loader stamps `renderedAt` (the BFF server's clock when it received the trace; same host as the API in every deployment) and passes it to `AgentTrace`. For a run that is `running` while the ticket is working: `scale` = max(`renderedAt − run.started_at`, the largest finished step end, every running step's offset + 1), so clock skew can never push a bar off the track. A running step's bar starts at its offset and ends at `scale` (width = 1 − start, at least 2 px). Finished steps use the same scale. The client never reads its own clock for the trace.

**Number formats** (`web/lib/format.ts`):
- Duration (`formatTraceDuration`, used for steps, runs, latencies, offsets): 0 → "<1 ms"; 1 to 999 → "{n} ms"; 1,000 to 59,999 → one decimal "{2.4} s"; 60,000 and more → "{1} min {05} s". Offsets get a "+" prefix.
- Tokens: `formatNumber` with thousands separators ("1,342").
- Run and step durations (D-80): `duration_ms` null on a running step or run → "Running" (step cell) / left out (run line); Did not finish → "No end recorded" in the run line, whatever is stored. **Step duration cell (D-81, TR-15):** a step that did not finish shows "No end" visibly, followed by a visually hidden " recorded", so it fits the 72 px column on one line like every other duration while screen readers still hear "No end recorded"; the status line already says "Did not finish" in words. "<1 ms" only for a real measured 0.
- Cost: `formatUsd` ("$0.0021" below a cent, "$1.20" otherwise, "$0.00" for zero, including mock calls). **D-80 (TR-8, app-wide):** a value above 0 and below $0.00005, which would round to "$0.0000", renders "<$0.0001"; in a lower bound it becomes "more than $0" instead of "at least <$0.0001". **D-81 (app-wide):** every lower-bound cost in the dashboard goes through the one helper `formatUsdLowerBound` ("more than $0" when the known amount is above 0 and below $0.00005, else "at least {formatUsd}"): the trace, the Stats KPI cost and cost per ticket, the Stats models table, and the weekly report's cost, cost per ticket and per-model rows. No screen builds `"at least " + formatUsd(…)` itself, so "at least <$0.0001" can never appear. A known amount of exactly 0 keeps today's behaviour (the trace's "Unknown" / "cost unknown"; "at least $0.00" from the helper on Stats and Reports); the cost per ticket uses the same helper with its own value. Per attempt: see "Attempt cost" above. Totals: `cost_usd` known → that value; null → "at least {known_cost_usd}" (now from the API, 2dffc28; G-17) with caption "{calls_without_cost} calls had no known price" (14.9 wording); if `known_cost_usd` is 0 → "Unknown" (header "cost unknown").
- Times: `formatDateTime` with seconds; local zone with abbreviation (24).

**States:**

| State | Treatment |
|---|---|
| Loading (Suspense fallback) | Heading "Agent trace" as static text (no button yet) + a 160 x 12 px skeleton for the meta line; `aria-busy="true"`; visually hidden "Loading the agent trace". Fades in after 200 ms (20.1); collapsed sections show nothing more |
| Error (trace request failed; the rest of the ticket loaded) | Static heading + compact danger notice (14.14 compact): "The agent trace could not be loaded. {cause}" with cause by error kind: unavailable "The database is unavailable.", network "The API can't be reached.", unauthorized "The dashboard is not allowed to call the API.", not found "The API has no trace for this ticket.", timeout "The API took too long to answer." (D-80, TR-10), otherwise none; + "Try again" (text button, calls `router.refresh()`). Not `role="alert"` (it blocks no task). **Focus after "Try again" (D-80, TR-7):** the button records a one-shot "focus the trace" flag for this ticket (a module-level ref in `trace.tsx`, not storage) before refreshing; when `AgentTrace` mounts with the flag set it focuses its "Agent trace" toggle and clears the flag; if the retry fails again, the new notice's "Try again" receives focus. Focus never lands on `body` |
| Render error (D-80, code review): the data loaded but a component threw | A local error boundary (client class component `TraceErrorBoundary` around `AgentTrace`, inside the Suspense slot) catches it, logs with `console.error`, and shows the same static heading and compact danger notice with the cause "Part of the trace could not be shown." + "Try again". **D-81:** "Try again" sets the same one-shot focus flag and calls `router.refresh()`; it does **not** reset the boundary itself. The boundary resets on the refreshed render (its `resetKey` is the new read's `renderedAt`, which changes on every read), so the notice and its focused button stay on screen until new data arrives; an immediate local reset would re-render the same data, throw again and drop focus to `body`. Focus follows the API-error rule above: the refreshed render shows the trace → the "Agent trace" toggle takes focus; it throws again, or the trace request now fails → the new notice's "Try again" takes focus; whichever renders first after the refresh takes focus and clears the flag; never `body`. The rest of the ticket stays usable; a trace bug never reaches the route's `error.tsx` |
| No runs, no calls | Collapsed meta "No runs yet"; body: "The agent has not worked on this ticket yet." |
| Processing | Shown, and refreshed with the page (below). A `running` run shows the steps finished so far plus the running step (D-80: hollow bar to the last refresh, "Running" in the duration cell; its LLM calls logged so far are listed under it, its tool calls appear when it ends); nothing pulses or animates; new rows appear in place without an announcement (the shell status region already announces "Ticket processed: …", 20.1) |
| Old ticket (`timings_available` false) | Intro replaced by: "This ticket was processed before the agent recorded its steps, so there is no timeline. Its LLM calls and lookups are listed below." Totals, then item 4 (calls grouped by purpose) and item 5 |
| Failed ticket | Section open by default; the failed step expanded; the run summary names the step and `error_type` |

**Data loading (BFF; the browser never calls the API):**
- `web/lib/schemas.ts`: a zod `ticketTrace` schema mirroring `TicketTrace`. Step names, purposes, tool names, run kinds and run statuses accept unknown strings (`z.enum([...]).or(z.string())`), so a new backend value shows raw instead of failing the whole section. **D-80 (TR-1):** step `status` includes `running` and step `duration_ms` is nullable (2dffc28); `known_cost_usd` is read from the totals. A schema mismatch must never again blank the trace for a known API change: the unit tests parse the API's own example from `docs/architecture.md` section 7 / the trace model fixtures, including a running step.
- `web/lib/server/data.ts`: `getTicketTrace(id)` = `apiRequest(\`/tickets/${encodeURIComponent(id)}/trace\`, ticketTrace, { timeoutMs: 5_000 })`, same token and no-store behaviour as `getTicket`. **D-80 (TR-10):** `apiRequest` reports an abort caused by its own timeout as a new failure kind `timeout` (not `unreachable`); every other screen's error copy maps `timeout` to its existing `unreachable` text, so only the trace says "took too long".
- `tickets/[id]/page.tsx` (corrected by D-81 to match the code): a page-local `loadTrace(id)` calls `getTicketTrace(id)` and resolves to **`{ result, renderedAt }`**, where `result` is the `ApiResult` (ok or error kind) and `renderedAt` is `Date.now()` on the BFF server right after the response arrived. The page **starts** `loadTrace(id)` before it awaits the ticket and the dashboard config, so the trace request runs in parallel with them, and does **not** await it. It passes the promise to `TicketWorkspace` in the `trace` slot: `<Suspense fallback={<AgentTraceSkeleton />}>` around the async Server Component `TraceSlot` (`loaded` = the promise, plus `ticket.id`, `ticket.status`, `ticket.tool_calls`). `TraceSlot` awaits the promise and renders `AgentTraceError` for an error result, otherwise `TraceErrorBoundary` (`resetKey` = `renderedAt`) around the client `AgentTrace` (skill: Next.js "Suspense for slow data fetches").
- **One re-read when the snapshots disagree (D-81, coming fix).** The ticket and the trace are two separate reads, so they can be from different moments. The harmful case is a trace read **older** than the ticket read: the trace still has a `running` run while the ticket (read later) is no longer `received` / `processing`, which 14.17 would render as "Did not finish" although the run finished between the two reads. So when the awaited trace contains a run with status `running` and the ticket is not working, `TraceSlot` calls `loadTrace(id)` **once more** and renders that read (its `result` and its `renderedAt`) instead. That read started after the ticket read, and the API commits a run and its ticket together (2dffc28), so a run that is still `running` in it really did not finish, and "Did not finish" is shown only then. Rules: at most one extra read per render (never a loop); if the extra read fails, its error state is shown like any trace error (never the older read). The opposite skew (trace newer than the ticket: the ticket still says working, the trace already shows the run finished) needs nothing: the header falls back to the "Runs recorded" case, the run shows its final status, and the next processing poll brings the ticket in line.
- **Refresh:** no polling of its own and no route handler. The ticket page's existing processing poll (`router.refresh()`, 20.1) and the refresh after a decision or reprocess re-render the slot, so the trace refreshes with the page and the "After the decision" run appears after approval. When the ticket is not working, the trace is fetched once per page render.
- `ticket.llm_usage` is no longer read by the dashboard; the section uses only `trace.totals`, so header and body can never disagree.

**Accessibility and keyboard:** headings h2 → h3 in order; the step list is an `<ol aria-label="Steps of run {n}">` described by the run summary; tracks and bars are `aria-hidden`; every value a bar shows exists as text in the same row. Tab order follows the visual order (D-80, TR-11): section toggle → "Show {n} earlier runs" / "Hide {n} earlier runs" (it sits above the latest runs) → each step toggle in run and step order (only steps with calls) → "What the agent looked up"; on a trace error, "Try again". Enter and Space toggle (native buttons, `aria-expanded`, `aria-controls`); no new shortcuts. No tooltips on bars and no hover-only information. Toggles are at least 24 px high, 44 px on coarse pointers (`pointer-coarse:min-h-touch`). Focus never moves on refresh.

**Themes and forced colours:** tokens only (6.2: `trace-track`, `trace-bar`, `trace-bar-error`, `trace-bar-paused`); both themes checked in 6.3. In `@media (forced-colors: active)` fills disappear, so in the unlayered forced-colours block at the end of `globals.css` (D-73): `.trace-bar { forced-color-adjust: none; background-color: CanvasText; }` and `.trace-track { border: 1px solid CanvasText; }` (the track gets a 1 px transparent border in normal mode, so nothing shifts). D-80: the hollow running bar (`.trace-bar-running`, which carries a 1 px border in normal mode) keeps a transparent fill there: `.trace-bar-running { background-color: Canvas; border-color: CanvasText; }` after the `.trace-bar` rule, so running stays an outline in forced colours too. Status stays readable from the icons and words.

**Motion:** none. Bars never grow, slide or pulse; the caret follows 14.10 and 23 (snaps under reduced motion); the skeleton's pulse is off under reduced motion.

**Responsive:** 375 px: stacked rows (label + duration, track, meta), totals 2 columns. 768 px and up, and the 672 / 796 px ticket containers at 1280 / 1440 px: grid rows, totals 4 columns. Long model names and error types wrap (`wrap-anywhere`); nothing scrolls sideways. **320 px (D-81, TR-12, WCAG 1.4.10):** stacked rows as at 375 px; meta items wrap inside themselves per "Meta lines"; with every run and step expanded the page has no sideways scroll and no clipped text. **Required Playwright check** (in `web/tests/e2e/trace.spec.ts`): at a 320 px viewport, in light and dark, on a ticket whose expanded step has a retry, a fallback with "asked for {long model id}" and estimated token counts, and on an ordinary demo ticket with every step expanded: `document.documentElement.scrollWidth` ≤ `clientWidth`, and every meta item's and attempt line's bounding box lies inside the Agent trace section's box. The D-80 check at 768 px (no "·" starts a line) stays.

### 14.18 Documents (ticket page, D-83)

One section, h2 **"Documents"**, on tickets whose email had attachments. Contract: `docs/design/document-extraction.md` ("Dashboard" and "People confirm unsure fields"). Data: `ticket.documents` from `GET /tickets/{id}`, the same request as the rest of the ticket (no separate loader, no Suspense slot); each document with its fields, verdicts, reasons and confirmation. It answers: what did the customer attach, could it be read, which values were read from it, which of them the agent may rely on, and what a person must check before approving.

**Privacy rule.** The section shows fields, never document text. Allowed: file name, document type, file kind, page count, size, how it was read, the extracted field values with their source, checks and confirmations. Never shown anywhere in the dashboard: document text, excerpts, OCR output, thumbnails, previews, image renders or a download link (the API stores no text and deletes the bytes after extraction; previews are a contract non-goal). File names and field values are customer-controlled: rendered as plain text (React escapes them), never as links, HTML or markdown, `wrap-anywhere` inside a `min-w-0` parent, and never copied into a `title`, a tooltip or the page `<title>`. When the ticket has a Security reason (16.3), a caption under the heading reads "Values read from attachments are untrusted customer content." (`text-caption`, `fg-tertiary`), like the email's "Untrusted customer text" (21.3).

**When it is shown.** Only when `documents` is not empty. A ticket without attachments has no Documents section: no heading, no empty state, no skeleton. An API without the `documents` key counts as no documents. Queue rows are unchanged (14.8): they keep only the Money and Security risk tags, and a ticket held by document fields is found in Needs approval like any other; the reasons are on the ticket.

**Placement (12.3).** Directly after Customer email, in the **main column**, in both layouts:

| Layout | Order |
|---|---|
| One column (below the 960 px `@split` container) | Header · approval slip or decision record · Customer email · **Documents** · AI analysis · Order · reply with Policies cited · Reply delivery · Agent trace (with "What the agent looked up" inside it, 14.17) · decision bar |
| Two columns (960 px container and up) | Main: Header · slip or record · Customer email · **Documents** · reply · Reply delivery · Agent trace · decision bar. Rail (unchanged): AI analysis · Order · Policies cited |

Why there: attachments are part of what the customer sent, and the agent reads them first (`read_documents` runs before `classify`); unsure fields block approval, so they sit above the draft, in the order a person reads before deciding; and the rows need the main column's width for the inline correction (the 320 px rail cannot hold label, value, verdict and an input). It stays separate from "What the agent looked up" (tool calls, inside the Agent trace); extraction appears in the trace as the "Read documents" step and its "Document extraction" LLM attempts (14.17).

Widths, 320 to 1440 px: at 320 and 375 px the section is below `@fields` (512 px; content width about 280 and 327 px) and field rows stack. At 768 px (reading width 672 px, about 624 px of content), at 1280 px with the queue open (672 px container) and at 1440 px (796 px container), and in the two-column main column, it is above `@fields` and each field is one grid line.

**Header.** h2 "Documents" (`text-heading`) followed by a Tag (14.2) "Read by AI" (the values were read by a model, or by the mock parser in mock mode; skill: Disclaimer, 1.6). Under it, one **summary line** (`text-small`, the section's `aria-describedby`), the first case that applies:

| Case | Summary line |
|---|---|
| Ticket `awaiting_approval` and at least one field blocks approval | `Warning` 16 (`attention-icon`, `aria-hidden`) + "{n} fields need checking before you can approve." (`attention-fg`, weight 500; singular "1 field needs checking before you can approve.") |
| Ticket working (`received` / `processing`) and `history` is not empty (a person's check sent it back to the agent) | `Info` 16 (`info-icon`, `aria-hidden`) + "Processing again with the values you checked. The checks and the draft are updated when it finishes." (`fg-secondary`) |
| Ticket working, no correction | "{n} attachments. Fields can be checked once the agent has finished." (`fg-secondary`; singular "1 attachment. …") |
| Ticket decided or failed with unconfirmed unsure fields | "{n} fields were not checked by a person." (`fg-secondary`) |
| Otherwise | "{n} attachments. Nothing needs checking." (`fg-secondary`) |

When one or more attachments were not read (`failed`, `unsupported`, `too_large`), the line ends with " {m} could not be read." (singular "1 could not be read.").

**Each attachment** is a `<section aria-labelledby>` in `position` order, separated from the next by a 1 px `line` divider and 16 px of space on each side; no cards, no card-in-card (25 item 4).

- **h3:** the file name (`text-body` weight 600, `fg`, `wrap-anywhere`), never truncated; an empty name shows "Unnamed file" in `fg-tertiary`.
- **Status badge** (14.1) on the h3's line, pushed right; below `@fields` it wraps under the name as a whole badge.
- **Meta line** (`text-small`, `fg-secondary`; items and separators exactly as 14.17 "Meta lines": U+00A0 + "·", spoken commas, `wrap-anywhere`), each item only when known: document type · file kind · pages · size · how it was read.
  - Document type (`document_type`): `invoice` "Invoice", `receipt` "Receipt", `return_label` "Return label", `photo` "Photo", `other` "Other document"; null leaves the item out; an unknown value shows raw in mono.
  - File kind (`detected_type`, closed list `pdf`, `png`, `jpeg`, `unknown`; G-21 resolved): "PDF", "PNG image", "JPEG image", `unknown` "Unknown file type"; a value outside the list (a newer API) shows raw in mono.
  - Pages (`pages`, PDFs only; the API sends 1 for an image, which is not shown): "1 page", "{n} pages"; null leaves it out.
  - Size (`size_bytes`): `formatBytes`, new in `web/lib/format.ts`, in **binary units** like the API's limits (5 MiB = 5,242,880 bytes; G-20 resolved): 1 KB = 1,024 bytes, 1 MB = 1,048,576 bytes; "{n} KB" below 1 MB (rounded up, at least "1 KB"), "{n.n} MB" from 1 MB with a trailing ".0" dropped. So the limit itself reads "5 MB" and a file just over it never reads "5 MB" (shown to one decimal, rounded up). The labels stay "KB" and "MB": the audience knows them, and "MiB" would be the only place the product uses it.
  - How it was read (`method`): `text_layer` "Read from its text", `vision` "Read from an image", `mixed` "Read from its text and page images"; null leaves it out.
- **Status explanation** (`text-small`, `fg-secondary`) under the meta line, for every status except `extracted`:

| `status` | Badge (tone, icon, label) | Explanation |
|---|---|---|
| `pending` | neutral, `Clock`, "Not read yet" | Ticket working: "It is read before the agent drafts a reply." Otherwise: "It was not read, so nothing from it was used." |
| `extracted` | success, `CheckCircle`, "Read" | none (the fields follow) |
| `failed` | danger, `WarningOctagon`, "Reading failed" | The cause for its `error_type` (table below), then "Nothing from this attachment was used. Check the original file yourself." |
| `unsupported` | attention, `Warning`, "Not supported" | "Only PDF, PNG and JPEG files are read, so this file was stored but never opened. Check the original file yourself." |
| `too_large` | attention, `Warning`, "Too large" | A PDF (`detected_type = pdf`) with `pages` known: "This PDF has {pages} pages; only PDFs of up to {max_pdf_pages} pages are read. Check the original file yourself." An image (`png`, `jpeg`): "This image is over {megapixels} megapixels, so it was not read. Check the original file yourself." Otherwise: "This file is over the reading limits ({max_pdf_pages} pages or {megapixels} megapixels), so it was not read. Check the original file yourself." `max_pdf_pages` and `max_image_pixels` come from `GET /dashboard/config` → `attachments` (G-20 resolved); `{megapixels}` = `max_image_pixels / 1,000,000`, whole number ("40"). If the config could not be read, the sentence leaves out the numbers: "This PDF has {pages} pages, more than the agent reads." / "This image is larger than the agent reads." / "This file is over the reading limits." + " Check the original file yourself." |
| unknown value | neutral Tag with the raw value | none |

**Why reading failed** (`error_type`, a closed list; G-21 resolved). One sentence before "Nothing from this attachment was used. …", `text-small`, `fg-secondary`. The codes are never shown, except an unknown one:

| `error_type` | Cause |
|---|---|
| `unreadable_file` | "The file could not be opened. It may be damaged or protected with a password." |
| `invalid_output` | "The AI's answer for this file did not have the expected form, so it was discarded." |
| `model_error` | "The AI model could not be reached while reading this file." |
| `no_fields_read` | "It looks like an invoice, receipt or return label, but no order number, date, total or currency could be read from it." |
| `vision_unavailable` | "It needs an image-reading AI model, and none is set up." |
| `file_missing` | "The file was no longer stored when the agent tried to read it." |
| null | no cause sentence |
| any other value | "Error: {error_type}" (`text-caption`, `fg-tertiary`, the value in mono, `wrap-anywhere`) |

A failed document may still have `pages` and `method` (the file was opened before the model failed); the meta line shows them like any other.

**Fields** (only for `extracted` documents). Two lists per document, each a `<dl>` laid out on one grid (`@container` on the section; `grid-cols-fields` at and above `@fields`, `grid-cols-fields-narrow` below; 12 px column gap); each field is a `<div>` group (`grid-cols-subgrid col-span-3` above `@fields`) holding a `<dt>` and its `<dd>`s, 8 px vertical padding, 1 px `line` divider between groups, minimum height `h-row`:

1. **Checked fields** (`used: true`), `<dl aria-label="Checked against the order">` (no visible title; the verdict badges say it), in this order: Order number, Total, Currency, Document date.
2. **Not checked** (`used: false`), after the checked list: a label line `MinusCircle` 16 (`icon`, `aria-hidden`) + "Not checked. Shown for reference; the agent never uses these values." (`text-small`, `fg-secondary`, `id` used as the list's `aria-labelledby`), then `<dl>` with Seller and Line items. These rows have no verdict column: the label line is their verdict, given once in icon and words, instead of a grey "Not checked" badge on every row.

The list a field goes in comes from the API's `used`, not from its name. **Only fields the model read are sent**: a field that was not on the document is absent from `fields`, and a person cannot add it (the API answers 404 `field_not_found`), so there is no "Add" control and no empty row. After the lists, one caption names the missing ones among the six known names: "Not found on the document: Document date, Seller." (`text-caption`, `fg-tertiary`). When a missing field matters for a check, the reasons say so on the field that needs it (`currency_missing` on Total, below). A document with no field at all shows only "No fields could be read from this document." (`text-small`, `fg-tertiary`).

| `name` | Label (`dt`) | Value (`dd`, `text-body`, `fg`) | Checked |
|---|---|---|---|
| `order_number` | Order number | Mono, "#" + the API's digits ("1042" → "#1042") | yes |
| `total_amount` | Total | `Intl.NumberFormat` with the document's `currency` value when it is a valid ISO 4217 code ("€84.00"); otherwise the amount with two decimals and " (no currency read)" (24: never a bare amount presented as money). Tabular | yes |
| `currency` | Currency | The code as read ("EUR") | yes |
| `document_date` | Document date | "30 Nov 2026" in a `<time datetime="2026-11-30">` (24) | yes |
| `seller_name` | Seller | As read | no |
| `line_items` | Line items | From the field's structured `line_items` list (`description`, `quantity`, `amount`; at most 20), never by parsing `value` (a JSON string kept for the API). A `<ul>`: left "{quantity} × {description}" (description only when quantity is null), right the amount, tabular, formatted like Total; a null amount leaves the right side empty. The first 5 items, then a button "Show {n} more line items" (`aria-expanded`, 14.10). When `line_items` is null or empty the row is left out | no |
| unknown name | the name in mono | the value as text | no (listed under Not checked) |

A corrected field shows its `confirmed_value` in the value cell; the read value moves to the by-line (below).

**Row layout.** At and above `@fields`: column 1 the label (`text-small`, `fg-secondary`), column 2 the value with the **source** under it, column 3 the verdict badge (top-aligned, `justify-self: start`, so every badge's left edge and icon line up and the words read as one column; revision 5, DOC-8: the build's right alignment is replaced, section 8 is right). Everything else for the field (reasons, by-line, controls, correction form, row errors) is a second grid row spanning columns 2 and 3 (`col-start-2 col-span-2`), so it lines up with the value. Below `@fields`: line 1 label | verdict badge (also `justify-self: start` in the shared `auto` column), then the value, the source and everything else spanning both columns. Not-checked rows have no badge; the value spans columns 2 and 3.

**Source** (`text-caption`, `fg-tertiary`; closed list `text_layer`, `vision`, `model`): `text_layer` → "Text, page {page}"; `vision` → "Image, page {page}" for a PDF page and "Image" for an image file; page null → "Text" / "Image"; `model` (the AI gave a value that is not in the document's text; page always null) → "From the AI only, not found in the document's text"; an unknown value shows raw in mono. The meta line's "how it was read" (`method`: `text_layer`, `vision`, `mixed`) is unchanged: `model` describes one value, not how the file was read, so a text-layer PDF can have a `model` field and the meta still says "Read from its text".

**Verdicts** (checked fields only; badge 14.1, always icon and words):

| State | Badge | Second row |
|---|---|---|
| `verdict = sure` | success, `SealCheck`, "Checks passed" | none |
| `unsure`, no `confirmed_value` (on a used field this is exactly `blocks_approval: true`) | attention, `Warning`, "Needs checking" | the reasons; the controls when the field is actionable (below); on a ticket that is decided or failed: "Not checked by a person." (`text-small`, `fg-tertiary`) |
| `confirmed_value` equals `value` | success, `UserCheck`, "Confirmed" | by-line "Confirmed by {confirmed_by}, {time}." |
| `confirmed_value` differs from `value` | success, `PencilSimple`, "Corrected" | by-line "Corrected by {confirmed_by}, {time}. Read from the document as {value}." (value formatted like the value cell) |
| `not_checked` on a checked field name, or an unknown verdict | neutral Tag with "Not checked" or the raw value | none |

By-lines are `text-small`, `fg-secondary`; the name is plain text (D-23: a person's decision is always shown as human); `{time}` is `formatDateTime` in a `<time>`. While the ticket is `awaiting_approval` and not working, Confirmed and Corrected rows also get a "Change" button (below). The badge says "Confirmed" or "Corrected" without the name so it never wraps (14.1); the name is in the by-line.

**Reasons in plain words** (`<ul>` in the second row, `text-small`, `fg-secondary`, no bullets, 4 px between items; most serious first in the order of this table; the list's `id` is in the field's Confirm button's `aria-describedby`). Each reason is `{code, expected}`; the codes are a closed list (G-19 resolved). `expected` fills the `{…}` part; when `expected` is null or does not parse, the fallback column's sentence is used instead. Values from `expected` use the same formats as the value cell: "#" + digits, money with `Intl.NumberFormat`, dates "2 Nov 2026" in `<time>`.

| Code | On | Copy with `expected` | Fallback without it |
|---|---|---|---|
| `order_email_mismatch` | Order number | "This order belongs to a different email address than the sender's." | same |
| `conflicts_with_email` | Order number | "The email names a different order number, {#expected}." | "The email names a different order number." |
| `order_not_found` | Order number | "No order with this number exists." | same |
| `amount_mismatch` | Total | "Does not match the order total of {expected as money}." | "Does not match the order total." |
| `currency_mismatch` | Total, Currency | Currency: "Does not match the order's currency, {expected}." Total: "Is in a different currency from the order, which is in {expected}." | "Does not match the order's currency." / "Is in a different currency from the order." |
| `currency_missing` | Total | "No currency was read from the document; the order is in {expected}." | "No currency was read from the document." |
| `date_out_of_range` | Document date | "Is outside the expected dates: {start} (the order date) to {end}." (`expected` is "YYYY-MM-DD/YYYY-MM-DD", split on "/") | "Is before the order date or more than 120 days after it." |
| `invalid_format` | any | per field: order number "Does not look like an order number of this store."; total "Is not an amount with two decimal places."; date "Is not a valid date."; any other field "Is not in the expected format." | same |
| `read_by_vision_only` | Order number | "Read from an image only, and the email does not state it, so there is no second source to compare it with." | same |
| `not_in_document_text` | Order number | "The AI gave this number, but it is not in the document's text, and the email does not state it." (no `expected`; such a number is never "Checks passed", so it always needs a person) | same |
| `order_unknown` | Total, Currency, Document date | "Can't be checked: no order is known for this ticket to compare it with." When any document of the ticket has an order number confirmed by a person that still carries `order_email_mismatch`: "Can't be checked: the order belongs to another customer, so it is not compared." | same |
| any other code | any | "Did not pass a check: {code}" (the code in mono) | same |

**`{expected as money}`** is formatted with the order's currency: `order_snapshot.currency` when the ticket has a snapshot, else the `expected` of a `currency_mismatch` or `currency_missing` reason on the same field, else the document's own currency value (confirmed or read) when it is a three-letter code; with none of these, the amount with two decimals followed by " (currency not known)" (24: never a bare amount presented as money).

The copy is fixed in the web app, like 16.3: the API sends codes and values, never sentences shown to people.

**Confirm or correct an unsure field.** The API takes a **batch per document**: `POST /tickets/{id}/documents/{document_id}/confirm` with `{"fields": {name: value, …}}` (one or more used fields of that one attachment). Sending the value as read confirms it; another value corrects it. Whatever the batch holds, the ticket is reprocessed **at most once** per request. The UI uses the batch for exactly one thing: the **money pair** (below). Every other request carries one field, so every value is still looked at and decided on its own (no "Confirm all", 25 item 27).

A field is **actionable** when the ticket is `awaiting_approval`, not working, and the field has `blocks_approval: true`. A **check unit** is what one set of controls acts on:

- **The money pair**: Total and Currency of the same document form one unit when the document has both fields and **both** are actionable (typically `currency_mismatch` on both, or `order_unknown` on both after the order became unknown), or both have a `confirmed_value` (for "Change"). An amount without its currency is not a money value, the API checks Total against the document's Currency, and checking them in two requests could reprocess the ticket twice.
- **Single field**: every other actionable or confirmed field, including Total alone when only it blocks (`amount_mismatch` with a matching currency, or `currency_missing`, where no currency field exists to confirm).

The controls sit at the end of the unit's last second row (for the pair: under Currency's reasons, preceded by one line "Total and currency are checked together." in `text-small`, `fg-secondary`), 8 px after the reasons, left-aligned, 8 px apart:

- **"Confirm"** (single field): secondary button, size sm (28 px; 44 px on coarse pointers). Accessible name "Confirm {label lowercased} {value}" ("Confirm order number #1042"; label in name holds), `aria-describedby` = the reasons list. Sends `{"fields": {name: value}}` with the read `value`.
- **"Confirm total and currency"** (the pair): secondary, sm; accessible name "Confirm total and currency, {total} {currency}" ("Confirm total and currency, €178.00 EUR"): it **starts with the visible label**, so WCAG 2.5.3 Label in Name holds and a speech user who says "Confirm total and currency" reaches it (revision 5, DOC-1; the earlier "Confirm total €109.00 and currency EUR" split the label and failed it). `aria-describedby` = both reasons lists. Sends both read values in one request.
- **Label in Name, every extended name in this section** (revision 5 check): each accessible name begins with the button's full visible text, and the extra words only follow it: "Confirm order number #1042", "Confirm anyway order number #1050", "Confirm total and currency, €178.00 EUR", "Correct total and currency", "Change order number", "Show {n} more line items" (name = visible text). 21.7's "Remove {file name}" follows the same rule. A new control with an extended name must follow it too.
- **"Correct"**: ghost button, size sm, `PencilSimple` before the label, accessible name "Correct {label lowercased}" or, for the pair, "Correct total and currency"; `aria-expanded`, `aria-controls` = the correction form.
- **A value in the wrong format** (revision 4): while any field of the unit has an `invalid_format` reason and no `confirmed_value`, the read value cannot be confirmed (the API would answer 422 `invalid_value` for it), so **no Confirm button** of any kind is shown and "Correct" is the unit's only action, styled **secondary** (the main action of the row) instead of ghost, with `aria-describedby` = the reasons list(s), so a screen reader hears why only Correct is offered. For the pair this means both values go through the two-input form; a value left as it is there still counts as confirmed.
- **Order number consequences** (revision 5, DOC-2). Above the buttons of an actionable Order number, one or two sentences in `attention-fg`, `text-small`, chosen from the field's `reasons`, its `will_reprocess` and whether the ticket's `approval_reasons` already hold `order_email_mismatch`. Each says only what the API will do (`api/app/documents/service.py`, contract "People confirm unsure fields"): the order lookup uses a document's number only when the email states none, a confirmation without a value change reprocesses only when `will_reprocess` is true, and a looked-up order of another customer is withheld from the draft with the Security reason `order_email_mismatch`. First matching row:

| Field state | Sentence | Button |
|---|---|---|
| `order_email_mismatch` and `will_reprocess` true (the email states no order number) | "Confirming sends the ticket back to the agent with this number: the agent keeps the order out of the reply and the ticket gets the security reason "Order belongs to another email". The total, currency and date then can't be checked against an order, so you confirm them yourself." | **"Confirm anyway"** |
| `order_email_mismatch` and `conflicts_with_email` (the email states a different number) | "Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten." | **"Confirm anyway"** |
| `order_email_mismatch`, no `conflicts_with_email`, `will_reprocess` false (the email states the same number, so the ticket already has the Security reason) | "Confirming only records that the number was read correctly. The email names the same order, so it already stays out of the reply." | **"Confirm anyway"** |
| `conflicts_with_email` only (both numbers may be the customer's own, for example the email names #1041 and the invoice #1042) | "Confirming only records that the document shows this number: the agent keeps working with the order from the email, and the reply is not rewritten." | "Confirm" |
| none of these, `will_reprocess` true (`order_not_found`, `read_by_vision_only`, `not_in_document_text` while the email states none) | none here; under the buttons, `fg-secondary`: "Confirming looks up this order and has the agent write a new draft." (above) | "Confirm" |
| otherwise | none | "Confirm" |

  "Confirm anyway" (name "Confirm anyway order number #1050") appears exactly when the field has `order_email_mismatch`. The security reason is only promised where the API adds it (the first row) or the ticket already shows it (the third row); the sentences never mention it otherwise. The sentences start at "Confirming": the reason lines just above already say whose order it is and which number the email names, so the consequence is the only new fact (revision 6, DOC-15). If a ticket in the third row lacks `order_email_mismatch` in `approval_reasons` (an older run), the second sentence ("The email names the same order, …") is dropped. The line under the buttons ("Confirming looks up this order …") is shown only in the fifth row; in the first row the sentence above the buttons already says the ticket goes back to the agent.
- **"Change"** (Confirmed and Corrected rows, while the ticket is `awaiting_approval` and not working): ghost, sm, `PencilSimple`, name "Change {label lowercased}" (pair: "Change total and currency"); opens the same correction form, filled with `confirmed_value`.
- No "Confirm all" anywhere, and no batch across documents or across unrelated fields (25 item 27).

**Which saves reprocess.** The API reprocesses when a sent value (normalised as the API does: order number without "#" and spaces, amount to two decimals with "," read as ".", currency in upper case) differs from the field's current value (`confirmed_value`, else `value`), **or** when a field is sent unchanged and its `will_reprocess` is true (today: an unsure, unconfirmed Order number while the email states none, so the lookup then uses it). The UI must know this **before** saving (helper text, the edit-mode dialog, the budget check). `willReprocess(document, values)` = any sent field with `will_reprocess: true` sent at its current value, **or** any sent value that differs from the current one after the normalisation above. The web app no longer reads `tool_calls` or copies the API's order-number rule (G-24 resolved). After the save, the response's `reprocessing` is the truth and decides what the page does. Confirming an Order number that reprocesses shows, under its buttons, "Confirming looks up this order and has the agent write a new draft." (`text-small`, `fg-secondary`).

**Correction form.** "Correct" or "Change" reveals, directly below the buttons in the same second row, a small `<form>` (not nested in another form), with no animation (23). One correction form is open at a time on the page: opening another closes the open one and drops its unsaved text (one or two short values). Contents:

- Single field: visible label (`text-body` weight 500) "Correct order number", "Correct total", "Correct currency", "Correct document date", and one input. **The pair:** a `<fieldset>` with the legend "Correct total and currency" (`text-body` weight 500) holding two labelled inputs side by side at and above `@fields` (Total, then Currency at 6rem), stacked below it; one request saves both.
- Each input (15.3: `field`, `line-control`, 32 px, `text-prose` below 768 px), filled with the current value (`confirmed_value` if any, else `value`; the total as plain "84.00", without a currency sign; the order number without "#"), the first input's text selected when the form opens. Width: the spanned columns, at most `--container-auth` (360 px).
- Helper per input (`text-small`, `fg-secondary`, `aria-describedby`; table below). For the pair, one more line under the fieldset: "Saving records both values. A value you leave as it is counts as confirmed." Then, for every form, the reprocess sentence (also in the form's `aria-describedby`): "If you change a value, saving reprocesses the ticket: the agent checks it again and writes a new draft." For an Order number whose plain confirmation also reprocesses (above), instead: "Saving reprocesses the ticket: the agent looks up the order and writes a new draft."
- Buttons: "Save correction" (secondary, sm) and "Cancel" (ghost, sm), 8 px apart.
- The API decides confirmed versus corrected by comparing with the **read** value, so the web app sends what the person typed (trimmed) and does not convert it; a value equal to the read value (after the API's normalisation) comes back as "Confirmed". Saving values that equal the field's **current** values on a Confirmed or Corrected row sends nothing: the form closes, focus returns to "Change" and the status region says "Nothing changed."

The client check accepts exactly what the API accepts (`api/app/documents/fields.py` and the order-number pattern), so a value never passes in the browser and fails in the API, or the reverse:

| Field | Input | Helper | Empty | Invalid (client check) |
|---|---|---|---|---|
| Order number | `type="text"`, mono, `autocomplete="off"`, `spellcheck="false"`, `maxlength="16"` | "As on the document, for example #1042: 3 to 10 digits, with or without #." | "Enter the order number, or cancel the correction." | Not `^#?\s*\d{3,10}$` after trimming: "Enter an order number like #1042: 3 to 10 digits, with or without #." |
| Total | `type="text"`, `inputmode="decimal"`, `autocomplete="off"`, `maxlength="13"` | "As on the document, for example 84.00, without a currency sign." | "Enter the total, or cancel the correction." | Not `^\d{1,9}([.,]\d{1,2})?$` after trimming: "Enter an amount like 84.00: digits, then a dot or comma and up to two decimals, without a currency sign." |
| Currency | `type="text"`, `autocomplete="off"`, `autocapitalize="characters"`, `spellcheck="false"`, `maxlength="3"` | "Three-letter code, for example EUR." | "Enter the currency code, or cancel the correction." | Not `^[A-Za-z]{3}$`: "Enter a three-letter currency code such as EUR, GBP or USD." (The API checks the shape only, not that the code exists; a made-up code then fails the order's currency check and stays visible.) |
| Document date | `type="date"` (sends `YYYY-MM-DD`) | "The date printed on the document." | "Enter the date, or cancel the correction." | An incomplete date leaves the native input empty, so the empty message applies |

Validation follows 15.3 (D-37): nothing is validated before the first save; every save validates; after the first failed save the input re-validates on blur and its error clears once valid. Error: `aria-invalid="true"`, `danger-icon` border, message under the input in `danger-fg` with `WarningCircle` 16, linked by `aria-describedby`; focus moves to the (first) invalid input. At most two inputs, so no error summary. The API's 422 `invalid_value` names the field in `detail.field`; the error goes under that input with the "Invalid" copy above. The API's `message` is developer text and is never shown.

**What happens after a save.** The Server Action posts `POST /tickets/{id}/documents/{document_id}/confirm` with `{"fields": {…}, "expected": {…}}` and the operator's name (`X-Copilot-Actor`). `expected` holds, for every field of the unit, the value the page showed (`confirmed_value`, else `value`); if another person changed one in the meantime, the API answers 409 `field_changed` and saves nothing, so a stale page cannot undo someone else's correction. The answer is `{document, reprocessing}`; the action returns `reprocessing` and the saved field names, then refreshes the ticket (`updateTag` or `router.refresh()`), and the page renders the refreshed ticket (the returned `document` is not merged by hand). The pressed button shows the loading state (14.4) meanwhile; the rest of the page stays usable.

Status sentences name what was saved: "{Label} confirmed.", "{Label} corrected.", for the pair "Total and currency confirmed.", "Total and currency corrected." or, mixed, "Total corrected and currency confirmed." (labels lower case after the first word). Below, "{Saved}" stands for that sentence.

- **`reprocessing: false`** (the ticket is still `awaiting_approval`): the badges become "Confirmed" or "Corrected", the by-lines appear, the buttons are replaced by "Change", and **focus moves to "Change"** in the same unit (the reading position does not jump). Status region: "{Saved} {n} document fields still need checking." (singular "1 document field still needs checking."); when none are left: "{Saved} All document fields are checked. You can now approve the reply." The decision bar's blocked line updates in place (14.7).
- **`reprocessing: true`** (the ticket is `received`, then `processing`): the page enters the processing state of 21.3 with the notice below; the Documents section stays, showing the saved values with their badges and by-lines, the summary line "Processing again with the values you checked. …", and **no** Confirm, Correct or Change controls (the checks are recomputed by the run); AI analysis, Order and the draft become skeletons; the decision bar is not shown. **Focus moves to the `<dt>` of the unit's first field** (`tabindex="-1"`, no ring, D-39), so focus is never lost to `body` and the next Tab continues from that row. Status region: "{Saved} The ticket is being processed again with the new values." (a confirmed Order number: "Order number confirmed. The ticket is being processed again to look up this order."). When processing ends, the existing announcement follows ("Ticket processed: needs approval.", 20.1) and the content updates without moving focus. After the run the checks may differ: a corrected value can still be unsure, and after confirming another customer's order number, Total, Currency and Document date come back unsure with `order_unknown` and block approval until confirmed; the summary line and the decision bar say so.
- **Processing notice for this case** (replaces the 20.1 body while the page knows it started the run; after a reload the generic 20.1 text shows): correction "The agent is processing this ticket again with your correction to {labels}: checking the values and writing a new draft. This usually takes a few seconds."; confirmed Order number "The agent is processing this ticket again with the order number you confirmed: looking up the order and writing a new draft. This usually takes a few seconds." "Taking longer than usual" (20.1) is timed from `reprocessed_at` (D-81), which the API sets for this reprocess, with `reprocessed_by` (G-19 resolved). This reprocess works for tickets of every source, demo included; on `test_form` tickets it counts against the test form's caps (429 and 503 in the error table).
- **Edit mode:** a save that will reprocess (`willReprocess`) would replace the draft the person is editing, so it first opens a dialog (15.5, small): title "Discard your edits?", body "Saving this check reprocesses the ticket, and the agent writes a new draft. Your changes to the reply will be lost.", buttons "Keep editing" · **"Discard edits and save"** (danger), initial focus "Keep editing". Confirming leaves edit mode, clears the editor's `sessionStorage` draft and saves. A save that will not reprocess needs no dialog. Known limit: if `willReprocess` says no and the API reprocesses anyway (a concurrent change between page load and save), edit mode ends with the refreshed ticket, but the editor's per-ticket `sessionStorage` draft (15.3 "Unsaved changes") is not cleared, so the edited text is not lost.
- **Daily AI budget reached** (`llm_budget.applies` and `reached`, 20.3): a save that will reprocess would be refused, so the web app does not send it and shows the budget notice of the error table in the row at once. Controls stay enabled (the same "explain, don't silently disable" rule as 14.7); saves that do not reprocess work as usual. The API's 409 `llm_budget_reached` is the safety net.

**Errors from a save** (shown in the unit's last second row under the buttons or the form; the typed values are kept). The BFF maps the API's `detail.code` (every error of this endpoint carries `{code, message, field}`), never the message text:

| Response | Treatment |
|---|---|
| 422 `invalid_value` | Field error under the input named by `detail.field` (copy from the table above); for a plain Confirm, the same text under the buttons |
| 422 without a code (malformed body: a web bug) | As 503 below |
| 409 `ticket_processing` | Compact attention notice (14.14) in the row: "The agent is processing this ticket again, so nothing was saved. Check the fields when it has finished." + "Reload"; focus moves to "Reload" |
| 409 `ticket_not_awaiting_approval` | Compact danger notice: "This ticket was decided or changed while you were checking it. Nothing was saved. Reload to see its current state." + "Reload"; focus moves to "Reload" |
| 409 `field_changed` (`detail.field` names it) | Compact **attention** notice (nothing is broken; the page is stale): "Someone else changed the {label lowercased} on this attachment while you were checking it. Nothing was saved. Reload to see the new value, then check it again." (`{label}` from `detail.field`: order number, total, currency, document date; a null or unknown field: "Someone else changed a value on this attachment while you were checking it. …") + "Reload"; focus moves to "Reload". **After that Reload** (revision 6, DOC-11): once the refetched ticket has rendered, focus moves to the row's field label (`<dt>`, `tabindex="-1"`, no ring, D-39) and the status region says "Reloaded. Check the new value of the {label lowercased}." ("Reloaded. Check the new value of the total."). **When the refusal splits the money pair** (the other person's change leaves Total and Currency in different states, so they are no longer one check unit): no notice, because its row is gone; focus moves to the changed field's label and the status region says "Nothing was saved: someone else changed the {label lowercased}. Check the new value." (DOC-12). Either way focus never falls to `body`. |
| 409 `llm_budget_reached` (also shown without a request, above) | Compact attention notice: "Nothing was saved: this change needs the agent to run again, and the daily AI budget is used up. Try again after {HH:MM} UTC." (`{HH:MM}` from `llm_budget.resets_at`, else "00:00") |
| 404 `document_not_found` | Compact danger notice: "This attachment is no longer on the ticket. Nothing was saved." + "Reload" |
| 404 `field_not_found` | Compact danger notice: "This value is no longer on the attachment. Nothing was saved." + "Reload" |
| 404 `ticket_not_found` | Compact danger notice: "This ticket no longer exists (the public demo resets daily). Nothing was saved." + "Back to inbox" (the bracket only when `demo_mode`) |
| 429 `test_form_limit_reached` (a test-form ticket whose reprocess would pass the test form's caps; nothing saved) | Compact attention notice: "Nothing was saved: this change needs the agent to run again, and the test form has reached its limit for now. Try again in about {n} minutes." (`{n}` = `Retry-After` seconds rounded up to minutes, at least 1; without the header: "Try again later.") Same wording family as the test form's own 429 (20.3) |
| 503 `test_form_turned_off` (test-form ticket, nothing saved) | Compact attention notice: "Nothing was saved: this change needs the agent to run again, and the test form is turned off on this server. Checks that don't send the ticket back to the agent can still be saved, and you can still reject the ticket." |
| 503 with a plain-string `detail` (database unavailable, the API shutting down, the daily budget could not be checked), unreachable, timeout, unknown code | Compact danger notice: "Your check could not be saved. Nothing changed. Try again." The buttons or the form stay as they were; focus returns to the button that was pressed |
| The dashboard's own per-operator action limit (the BFF refuses before calling the API) | Compact **attention** notice: "Too many changes in a short time. Nothing was saved. Wait {n} seconds, then try again." (`{n}` from the limiter, else 60) |

The BFF tells the 503s apart by the shape of `detail`: an object with `code = "test_form_turned_off"` gets its own copy; a string never shows its text. Only saves that reprocess can get the 429 or the coded 503, and only on `test_form` tickets; the page does not pre-check the caps (the config does not expose the remaining budget, 21.7).

Row errors that block the person's task use `role="alert"`; they are not repeated in the status region.

**Keyboard and focus.** Tab order follows the visual order: per document, per check unit, "Confirm" ("Confirm anyway", "Confirm total and currency") → "Correct" → when open, the input(s) → "Save correction" → "Cancel"; then "Show {n} more line items" in the Not checked list; then "Check history" (below). Enter in the input saves (native submit); Ctrl/Cmd + Enter also saves (22.4). **Esc** while focus is in the correction form cancels it and stops the key there, so the ticket's own Esc (leave edit mode, back to the inbox below 1280 px, 22.4) does not also fire; Cancel does the same; focus returns to "Correct" or "Change". No single-key shortcuts are added (single-key shortcuts are off in text fields anyway, 22.4). Every control is at least 28 px high (44 px on coarse pointers) and 24 px wide (22.5).

**Screen readers.** Headings h2 "Documents" → h3 per file. The status badge, meta and explanation are text in reading order. Each `<dt>` / `<dd>` pair reads as "Order number, #1042, Text, page 1, Needs checking", then the reasons and the controls. Async results go through the one status region (14.12) as the full sentences above; validation errors through focus and `aria-describedby`; row errors through `role="alert"`. Badges are never live regions.

**Decided, rejected and failed tickets.** The same section, read-only: no Confirm, Correct or Change controls; unconfirmed unsure fields keep their "Needs checking" badge and reasons plus "Not checked by a person."; confirmations keep their by-lines and the check history stays.

**Check history** (`ticket.history`: `document_field_confirmed` and `document_field_corrected` events with `actor`, `created_at`, `document_id`, `field`, `value`, `previous_value`, oldest first). The by-line on a field shows only its latest check (`confirmed_by`, `confirmed_at`); the history shows every check, which matters when a value was changed after a first confirmation or when a reprocess followed. Shown only when `history` is not empty, as the last element of the Documents section after the last attachment: a disclosure (14.10) "Check history" + count ("Check history · 3 checks"), **collapsed** by default on every status (the by-lines already answer "who checked this"), not persisted. Open, an `<ol>` (`text-small`, `fg`; 8 px between items; no icons, no avatars, no timeline rail), oldest first like the API:

- Confirmed: "{actor} confirmed {field label lowercased} {value} on {file name}."
- Corrected: "{actor} corrected {field label lowercased} on {file name} from {previous_value} to {value}."
- Then, on the same item's second line, `formatDateTime` in a `<time>` (`text-caption`, `fg-tertiary`).

Values use the value-cell formats (order number "#1042"; date "30 Nov 2026"; the total as money with the document's current currency (confirmed or read) when it is a three-letter code, else `order_snapshot.currency`, else "84.00 (currency not known)", because the event carries no currency (24)). `{file name}` comes from the document with `document_id`; a null or unknown id reads "an attachment". `actor` is plain text (D-23). An unknown `kind` reads "{actor} checked {field label lowercased} on {file name}." An unknown field name shows in mono. The history is not a live region; new entries appear after the refresh that follows a save, and the status-region sentence already announced them.

**States**

| State | Treatment |
|---|---|
| No attachments | No section |
| Route loading | The ticket's `loading.tsx` skeleton is unchanged (it cannot know whether attachments exist) |
| First processing | Documents listed with their status; `pending` ones say "Not read yet"; fields appear on the poll that brings them; read-only until the ticket is `awaiting_approval`; nothing animates |
| Processing again after a check | Above ("What happens after a save") |
| A document the schema cannot read | The zod schema accepts unknown enum strings (`z.enum([...]).or(z.string())`, like the trace) and `documents` defaults to `[]`, so a new API value shows raw instead of breaking the ticket. A document entry that still fails to parse renders as a compact danger notice in its place: "This attachment could not be shown. The dashboard and the API disagree on its format." The rest of the ticket renders, and while the ticket awaits approval the decision bar is blocked with the unparsed copy of 14.7 (revision 4) |
| A document with no fields read | "No fields could be read from this document." |
| Reading failed, not supported, too large | Status badge and explanation (above) |

**Themes, forced colours, motion.** Tokens only; no new colour tokens and no new pairs (6.3, D-83 note). Light and dark come from the tokens through `light-dark()`. Forced colours: badges keep their 1 px border, icon and words (14.1); the summary line and the decision bar's blocked line are icon plus words; inputs and buttons keep their borders; the 1 px dividers between rows survive; no `forced-color-adjust` rule is needed. Motion: none. The correction form appears without animating height (23), loading buttons follow 14.4 and 23 (spinner static under reduced motion), and nothing pulses while the ticket reprocesses.

**Reflow requirement (WCAG 1.4.10).** At 320 px, in light and dark, with three attachments (one with a 120-character file name without spaces, one failed with an unknown 60-character `error_type`), 20 line items expanded, the check history open and the total-and-currency correction form open with an error: the page never scrolls sideways and no text is clipped. **Required Playwright check** in `web/tests/e2e/documents.spec.ts`: at a 320 px viewport in both themes, `document.documentElement.scrollWidth` ≤ `clientWidth`, and every field row and the correction form lie inside the Documents section's box; plus at 1280 px, the blocked decision bar's "Check the first field" moves focus to the first Confirm button and that button is not covered by the bar.

**Data (BFF; the browser never calls the API).**
- `web/lib/schemas.ts`, mirroring `api/app/documents/models.py` (`TicketDocument`, `DocumentField`, `FieldReason`, `DocumentLineItem`, `TicketEvent`): enums open to unknown strings; `documents` and `history` nullable, read as `[]`; `found_by_document` boolean, default `false`; per field `used`, `blocks_approval` and `will_reprocess` (required), `source` (`text_layer`, `vision`, `model`, open to unknown strings), `reasons` as `{code, expected}` with `expected` nullable, `line_items` nullable, `confirmed_value`, `confirmed_by`, `confirmed_at` nullable; per document `error_type`, `method`, `document_type`, `pages`, `extracted_at` nullable. From `GET /dashboard/config`: `attachments` and `sample_documents` (21.7).
- A Server Action `confirmDocumentFields(ticketId, documentId, fields)` where `fields` holds one field, or Total and Currency together: validates each value with the same rules as the client, checks the operator session (skill: "Validate Server Action input"), calls the API with the service token and `X-Copilot-Actor`, maps the error table above by `detail.code`, and on success returns `{reprocessing, saved}` and refreshes the ticket.
- One helper, `blockingFields(ticket)` = the fields with `blocks_approval: true`, in document and field order, feeds the decision bar's blocked state, the summary line and "Check the first field", so they can never disagree. `checkUnits(document, ticket)` builds the single and pair units; `willReprocess(document, values)` is the rule above, reading `will_reprocess`; both have vitest cases for every row of this section (pair joined, pair split, Total alone with `currency_missing`, an order number with `will_reprocess` true and false, unchanged "Change").
- The order lookup's source for 21.3: `ticket.found_by_document`.

---

## 15. Tables, filters, forms, buttons, dialogs

### 15.1 Tables

Used for: stats per model, reports list (>= 768 px), report sections (delivery, models, approval counts), chart table alternatives.

- `<table>` with `<caption>` (visible as the section heading or visually hidden if a heading already names it), `<th scope="col">`.
- Header: `text-caption` weight 500, `fg-secondary`, sentence case, 1 px `line` bottom border, `surface-sunken` background (v2: the muted header row; v1 `surface` with `line-strong`), sticky inside its scroll container.
- Container (v2): standalone tables sit in a `surface` container with 1 px `line`, `radius-lg` and `shadow-xs`; tables inside a panel use the panel's border.
- Rows: 36 px (`h-row`; 44 px on coarse pointers), 1 px `line` dividers, no zebra striping. Numbers right-aligned and tabular; units in the header ("Cost (USD)", "p50 latency (ms)") rather than in every cell.
- Clickable rows (reports list): the first cell holds the link; the row gets hover `surface-hover`; the link's focus outline is visible.
- Sorting (only where it helps: the models table): the header is a button; `aria-sort` on the `th`; an `ArrowUp` / `ArrowDown` icon (14 px, `aria-hidden`) shows direction on the sorted column only.
- Overflow: wrap the table in a scroll container (`overflow-x: auto`, `tabindex="0"`, `role="region"`, `aria-label` naming the table) with the first column sticky. Never let a table widen the page.
- Missing values: "No data" (`fg-tertiary`), never blank or 0.

### 15.2 Filters (inbox)

- **View:** segmented link row ("Needs approval", "All", "Processing", "Auto-approved", "Approved", "Rejected", "Failed") with `aria-current="page"` on the active one. Below 768 px: a native `<select>` labelled "View". Changing the view updates the URL and resets the list scroll.
- **Category:** native `<select>` labelled "Category" with "All categories" plus the six categories (labels from 16.4).
- **Search:** `type="search"`, label "Search subject or email" (visible label at >= 768 px, visually hidden with a `MagnifyingGlass` icon below that), max 200 characters, updates after 300 ms of no typing or on Enter, shortcut `/`.
- **Layout in the queue column at >= 1280 px (D-45):** search and category sit on **one row**, each taking half the width (`basis-1/2`, 8 px gap), with visible labels above them: "Search" (the input's accessible name stays "Search subject or email": the visible word starts the name, so label-in-name holds; placeholder "Subject or email") and "Category". The selected category value must stay fully readable at 172 px ("Product question" is the longest). At 768 to 1279 px the existing full-width layout stays.
- **Active filter summary** under the controls when anything besides the default view is set: "Showing 12 tickets · Refund · “mug”" plus a "Clear filters" link button. The count reflects loaded items ("Showing 25 so far") until the last page is reached.
- **Pagination:** cursor based. A "Load more" secondary button at the end of the list; after loading, focus stays on the button (or moves to the first new row when activated by keyboard) and the status region says "25 more tickets loaded".
- **New tickets** (from polling) never reorder the list under the cursor: a "3 new tickets · Show" button appears at the top of the list. **What the poll does with the first page** (D-83 revision 7, replacing revision 6's "received after the list loaded" rule, which dropped tickets received earlier that enter a view later: tickets decided elsewhere entering Approved, Rejected or Failed, webhook tickets still processing at load entering Needs approval, and the whole list after a demo reset, whose seeded tickets are backdated):
  - A ticket already **listed** is never announced (its row updates in place).
  - An unlisted ticket on the polled first page that **this page itself updated** (the open ticket finishing processing, a reprocess started here, a decision made here: the page's "touched" set) is **inserted quietly** at its sorted position: no announcement, no Show button, never dropped (DOC-10).
  - **Any other unlisted ticket** on the polled first page is offered through "{n} new tickets · Show" and the status region's "{n} new tickets in the queue." (14.12), as before this branch, even when it only moved into the first page (because another ticket left it) or changed status elsewhere. The wording stays: "new" means **new to this list**, not newly received. **Known limit (DOC-14 accepted):** after a reprocess or a decision elsewhere, a ticket that slides into the first page can be announced as new although nothing arrived; it is offered, never inserted under the cursor, so nothing moves unexpectedly.
  - The touched set is cleared on a view change (view tab, filter, search, sort), on a reload, and after a demo reset, detected when a poll returns a non-empty first page that contains none of the listed ids.

### 15.3 Forms

- Label above each field (`text-body` weight 500, `fg`). Helper text below the label or the field (`text-small`, `fg-secondary`), linked with `aria-describedby`.
- **Required and optional:** forms state "All fields are required unless marked (optional)." and optional fields carry "(optional)" in the label (see D-12).
- **Inputs:** 32 px high on fine pointers (40 px on sign-in, 44 px on coarse pointers), `field` (v2; v1 `surface`), 1 px `line-control`, `radius-md`, 8/12 padding, `text-body` (`text-prose` below 768 px). Hover border `fg-tertiary`. Focus: outline per 22.2 (the border does not change, so there is no layout shift). Placeholder text is never the only label and uses `fg-tertiary`.
- **Textareas:** same styling, `text-prose` for reply editing and test messages, resize vertical, a live character count for fields with limits ("1,204 / 10,000"), announced only when within 10% of the limit.
- **Validation (D-37):** before the first submit, fields are not validated on blur, so no error line can appear and push the submit button away from the pointer. Every submit validates all fields and shows the error summary (more than one error) or focuses the single invalid field. After the first submit, invalid fields re-validate on blur and clear their error as soon as the input becomes valid. Error: `aria-invalid="true"`, border `danger-icon`, message below the field in `danger-fg` with a 16 px `WarningCircle`, linked via `aria-describedby`, stating cause and fix ("Enter an email address like name@example.com").
- **Error summary** after a failed submit with more than one error: a danger notice at the top of the form, heading "There is a problem", a list of links to each invalid field, `tabindex="-1"`, and focus moves to it. With one error, focus moves to that field. Inline errors stay.
- **Submit:** the submit button shows the loading state; the whole form is not disabled (users can still read it). Double submit is prevented.
- **Autofill and paste:** never blocked. Use the right `type`, `autocomplete` and `inputmode`.
- **Unsaved changes:** the reply editor and the test form warn before leaving with unsaved text (in-app navigation: a confirm dialog; tab close: `beforeunload`). The reply editor also keeps a draft in `sessionStorage` per ticket.

### 15.3a Links (D-44)

WCAG 1.4.1: a link must not be told apart from the text around it by color alone. Rule: **every link styled as text is underlined at rest**, not only on hover (1 px underline, `underline-offset: 2px`, `fg-accent`; hover and focus keep the underline and thicken it to 2 px; the focus outline still applies). This covers links in sentences and notices ("Show all tickets"), helper text, empty states, error summary items, toasts, table cells (report weeks, failed ticket ids), and standalone text links such as "Previous week" / "Next week".

Links that may stay un-underlined, because their container already says "this is navigation" and they never sit inside running text:
- sidebar and drawer navigation items, and the wordmark;
- queue rows (the whole row is the link);
- view tabs and other segmented links (14.15);
- button-styled links (`ButtonLink`, any 14.4 variant other than Link);
- back links that start with an `ArrowLeft` icon at the top of a page ("Inbox", "All reports").

Anything else that looks like a link gets the underline. A shared `linkClasses` (or equivalent) therefore includes the underline by default; an un-underlined variant may be used only in the contexts above.

### 15.4 Buttons

See 14.4. One primary button per view or dialog. Destructive confirmations use Danger inside dialogs only. Button groups have 8 px gaps; destructive actions are separated from the rest.

### 15.5 Dialogs (general)

- Native `<dialog>` opened with `showModal()` (gives focus trapping, Esc and the top layer without a dependency), or an equivalent with `role="dialog"`, `aria-modal="true"`, `aria-labelledby` (title) and `aria-describedby` (body).
- Size: small 440 px, medium 560 px; max height 85 dvh with the body scrolling; 16 px margin on small screens. `surface-raised` with a 1 px `line` border, `radius-xl`, `shadow-dialog`, scrim `color-scrim` (v2; v1 `surface`, `radius-lg`, no border). Padding 24 px (16 px below 768 px). The footer sits on the same surface with a 1 px `line` top border.
- Anatomy: title (`text-title`), body, footer with buttons right-aligned (Cancel left of the confirm button). A close button (`X`, "Close") in the corner.
- Esc and Cancel close it; clicking the scrim closes it only when no input has been changed. Focus returns to the element that opened it.
- Initial focus is set per dialog (below). Confirm buttons name the action.

### 15.6 The decision dialogs

| Dialog | Opens from | Title | Body | Buttons | Initial focus |
|---|---|---|---|---|---|
| Quick approve | `a` on a ticket without money reasons | "Approve and send this reply?" (or "Approve this reply?" for test tickets) | Recipient ("To: jane@example.com") and one line: "The reply is queued and sent by the outbox." / "{Noun}: nothing is emailed." (Test, Demo or Eval ticket by source, D-77) | Cancel · **Approve and send** | Approve button, so `a` then Enter is a fast path |
| Money approve | Primary button or `a` on a money ticket | "Approve a reply that involves money?" | The money reasons (labels and explanations), the money facts row (14.6), the instruction "Check that every amount and promise in the reply matches the order and the policy." If `draft_promises_money` is present: a required checkbox "I have checked the promise of money in this reply and it is intended." The confirm button is disabled (with the reason shown) until it is ticked. Optional note field "Note for the record (optional)" **only when approving the draft as is**. When sending an edited reply, the dialog has no note field: it shows the note already typed in the editor as read-only text ("Your note: …"), or nothing if it is empty; the note is changed in the editor (D-29). In demo mode (API `demo_mode = true`, `n8n` ticket) the body ends, directly above the buttons, with the same line as the quick dialog: "Demo: nothing is emailed." (D-52); test, demo and eval tickets end with "{Noun}: nothing is emailed." (Test, Demo or Eval ticket by source, D-77) | Cancel · **Approve and send** (or "Send edited reply"; demo mode: "Approve" / "Save edited reply", D-49; test, demo and eval tickets: "Approve" / "Save edited reply", D-78) | Dialog title (so Enter does not confirm by accident) |
| Reject | "Reject…" or `r` | "Reject this draft?" | "No reply will be sent. If the customer still needs an answer, write to them from your mailbox." Textarea "Reason (optional)", helper "Saved with the ticket." | Cancel · **Reject draft** (danger) | Reason field |
| Retry a stuck reply | "Retry sending" when `reply_status = sending` | "Retry a reply that may have been sent?" | "Sending started more than 15 minutes ago and never finished. The customer may already have this reply; retrying can send it twice." | Cancel · **Retry sending** | Cancel |
| Discard edits | Leaving edit mode or the page with unsaved reply text | "Discard your edits?" | "Your changes to the reply will be lost." | Keep editing · **Discard** (danger) | Keep editing |

Retrying a **failed** reply needs no dialog (nothing reached the customer).

---

## 16. Ticket, approval and reply states

### 16.1 Ticket status (`TicketStatus`)

| API value | Label | Tone | Icon | Meaning shown to the user (tooltip and detail) |
|---|---|---|---|---|
| `received` | Received | neutral | `CircleDashed` | Stored; the agent has not started yet. |
| `processing` | Processing | info | `CircleNotch` (static in lists; rotates only in the ticket header when motion is allowed) | The agent is classifying, looking up the order and drafting. |
| `awaiting_approval` | Needs approval | attention | `HandPalm` | A person must approve, edit or reject the draft. |
| `auto_approved` | Auto-approved | success | `SealCheck` | Every safety check passed and the reply was composed from verified order or FAQ facts. |
| `approved` | Approved (or "Approved with edits" when `decision_action = edit`) | success | `CheckCircle` | A person approved the reply. |
| `rejected` | Rejected | neutral | `XCircle` | A person rejected the draft; no reply is sent. |
| `failed` | Failed | danger | `WarningOctagon` | Processing failed; see the error on the ticket. |

### 16.2 Reply delivery (`ReplyStatus`)

| API value | Label | Tone | Icon | Shown as |
|---|---|---|---|---|
| `none` | Not emailed | neutral | none | Non-email sources: "{Noun}: replies are never emailed." (Test, Demo or Eval ticket by source, D-77). Rejected: "No reply was sent." Processing failed: "Nothing was sent: processing failed." Email ticket still undecided (awaiting approval): "Nothing is sent until a person approves the draft." (D-28); in demo mode instead: "Demo: replies are never emailed, even after approval." **Approved or auto-approved email ticket with `reply_error` set** (the API stored why it did not send; today only demo mode, D-49): label "Not emailed", tone neutral, `Info` icon; text "Not emailed: this public demo never sends replies." when API `demo_mode = true`, otherwise "Not emailed: {reply_error}", where a leading "not emailed:" in `reply_error` (case-insensitive, with the whitespace after it) is removed first so the label is not doubled; if nothing is left, the text is "Not emailed." (D-50). No retry button in either case (the API refuses retries in demo mode with 409). |
| `pending` | Queued | neutral | `Clock` | "Queued for sending" |
| `sending` | Sending | info | `PaperPlaneTilt` | "Sending since 14:05"; after 15 minutes from `reply_claimed_at`: attention tone, "Sending has not finished for 18 minutes" + "Retry sending…" |
| `sent` | Sent | success | `CheckCircle` | "Sent 12 Dec, 14:06" |
| `failed` | Send failed | danger | `WarningCircle` | `reply_error` text + "Retry sending" (primary within the delivery section) |

### 16.3 Approval reasons (`ApprovalReason`)

Labels and explanations are fixed copy (the API sends codes only; see gap G-9). Group decides tone and icon.

| Code | Group | Label | Explanation |
|---|---|---|---|
| `prompt_injection_suspected` | Security | Possible prompt injection | The email contains text that tries to give the AI instructions. Treat its requests with suspicion. |
| `credential_language` | Security | Credentials mentioned | Passwords, card numbers, log-ins or account verification appear in the email or the draft. |
| `mixed_script` | Security | Mixed alphabets | A word mixes Latin letters with Cyrillic or Greek ones, a common disguise trick. |
| `order_email_mismatch` | Security | Order belongs to another email | The order number in the email belongs to a different customer address. |
| `refund_request` | Money | Refund request | The email was classified as a refund request. |
| `money_in_ticket` | Money | Money in the email | The customer mentions refunds, discounts, credits or amounts. |
| `money_in_draft` | Money | Money in the draft | The draft reply mentions refunds, discounts, credits or amounts. |
| `draft_promises_money` | Money | Draft promises money | The draft reads like a promise of a refund, discount or credit. Approve only if that promise is intended. |
| `document_amount_mismatch` | Money | Attachment total differs from the order | An attached document shows a total that is not the order's total. Check which amount the customer means before approving. (D-83) |
| `document_needs_review` | Documents | Document fields need checking | A value read from an attachment did not pass its checks against the order. Confirm or correct it under Documents; approval stays blocked until then. (D-83) |
| `document_unreadable` | Documents | Attachment not read | An attachment could not be read, is not a supported file type, or is too large, so nothing from it was used. Check the original file yourself. (D-83) |
| `has_document` | Documents | Has an attachment | Tickets with attachments always get a person's review for now. (D-83) |
| `model_written_reply` | Draft checks | Written by the AI model | No reply could be composed from verified facts alone, so only a person may send this draft. |
| `no_citations` | Draft checks | No policy cited | The draft is not grounded in any store policy. |
| `invalid_citations` | Draft checks | Invalid citations | The draft cites policy passages that the search did not return. |
| `draft_unverified_content` | Draft checks | Unverified details in the draft | A link, contact detail or number in the draft does not come from the order or the cited policies. |
| `unrecognized_request` | Draft checks | Part of the email is unanswered | Something the customer asks is not covered by the reply. |
| `low_confidence` | Draft checks | Low confidence | The AI is not sure about the category (below the 85% auto-approve threshold). |
| `non_english` | Draft checks | Not in English | The email does not look like English; the automatic checks are tuned for English. |
| `complaint` | Context | Complaint | Classified as a complaint, or the email uses complaint language. |
| `order_not_found` | Context | Order not found | The email names an order number that does not exist. |
| `delivery_overdue` | Context | Delivery overdue | The parcel is well past its estimated delivery date. |
| `category_not_auto_approvable` | Context | Always reviewed | Returns and "other" requests always get a person's review. |

Group tone and icon: Security → `danger`, `ShieldWarning`; Money → `money`, `CurrencyCircleDollar`; Documents (D-83) → `neutral`, `Paperclip`; Draft checks → `neutral`, `ListChecks`; Context → `neutral`, `Info`.

**Documents group (D-83).** A fifth group, between Money and Draft checks, for the contract's new approval reasons. `document_amount_mismatch` sits in **Money** instead, deliberately: an attachment's total that differs from the order is a money risk, so it gets the money tag, the money rule on the slip and the money dialog's instruction to check every amount. `document_needs_review` is the only reason that also blocks the approve action (14.7); the slip states it and the decision bar enforces it in the UI, the API with 409 (14.7). The approval-reasons chart in the weekly report (19.1) takes these labels like any other.

**Money-related ticket (UI rule):** `category = refund` **or** any reason in the Money group. **Security-flagged ticket:** any reason in the Security group. These drive the risk tags, the slip's rule color and the money dialog. The API enforces approval regardless; the UI only explains it.

### 16.4 Categories and sources

| Category | Label | | Source | Tag |
|---|---|---|---|---|
| `order_status` | Order status | | `n8n` | Email |
| `refund` | Refund | | `test_form` | Test |
| `return` | Return | | `demo` | Demo |
| `product_question` | Product question | | `eval` | Eval |
| `complaint` | Complaint | | | |
| `other` | Other | | | |
| (null) | Not classified | | | |

### 16.5 Decision record (decided tickets)

Replaces the slip at the top of a decided ticket: a `surface` block with a 1 px `line` border, `radius-lg` and `shadow-xs`: status badge, who decided, absolute time, and the note if any ("Note: …", `text-body`, `fg-secondary`).

**Reply section heading by outcome (D-32).** The label follows `status` and `decision_action`, never a comparison of `final_reply` with `draft_reply`:

| Ticket | h2 of the reply section | Helper line under it (`text-small`, `fg-secondary`) | Disclosure |
|---|---|---|---|
| Awaiting approval, processing finished | "AI draft" + "AI-generated" tag | none | none |
| `approved`, `decision_action = approve` | "Final reply" | "Approved as drafted." | none |
| `approved`, `decision_action = edit` | "Final reply (edited)" | Email tickets (`n8n`, not demo mode): "Edited by {decided_by} before sending."; never-emailed tickets (`test_form`, `demo`, `eval`, and `n8n` in demo mode): "Edited by {decided_by} before approval." (D-78). Without `decided_by`: "Edited before sending." / "Edited before approval." | "Show original AI draft" |
| `auto_approved` (`decision_action = auto`) | "Final reply" | "Composed automatically from verified order or FAQ facts; the AI draft was not used." | "Show AI draft" (only if `draft_reply` exists) |
| `rejected` | "Rejected draft" | "Not sent." | none |
| `failed` with a draft | "AI draft (not sent)" | none | none |

"(edited)" appears only when `decision_action = edit`. A rejected ticket never shows "Final reply".

**"AI-generated" tag (D-43):** shown beside the reply heading whenever the text displayed is the unchanged AI draft: awaiting approval, approved as drafted, rejected, failed with a draft. Not shown on an edited reply (a person changed it) or an auto-approved reply (composed by code from verified facts). Text revealed by the "Show original AI draft" / "Show AI draft" disclosures needs no extra tag, since the disclosure label already says it is the AI draft. The AI analysis section keeps its own tag in every state.

**Automatic vs human decisions come from `decision_action`, never from `decided_by`** (D-23). `decision_action = auto` → "Auto-approved by the policy gate" and no person's name. `approve`, `edit`, `reject` → "by {decided_by}", the operator's display name as text. The UI never compares `decided_by` with strings such as "policy gate", "auto" or "system" to decide how a decision is labelled or styled; a human decision is always shown as human.

---

## 17. Confidence indicators

The API's `confidence` is the **category** confidence (0 to 1) from the classify step. It says nothing about the quality of the draft, so the UI never calls it "AI confidence" on its own.

- **Label:** "Category confidence". Help popover (button "What is this?", `Info` 16): "How sure the AI is about the category, not about the draft. A reply is sent without a person only at 85% or more, and only when every other check passes."
- **Bands** (UI-only, for reading speed): High >= threshold (0.85; see gap G-3), Medium 0.60 to below threshold, Low below 0.60.
- **Format:** integer percent with tabular figures, "72%". Null → "Not classified".
- **Detail view:** text "72% · Medium" (band word in `attention-fg` when Low) plus a meter: 80 x 6 px, `radius-full`, `confidence-track` with a fill in the band color, and a 2 x 12 px tick in `confidence-threshold` at 85%. The meter has `role="meter"`, `aria-valuemin="0"`, `aria-valuemax="100"`, `aria-valuenow="72"`, `aria-valuetext="72 percent, medium. Auto-approve needs 85 percent."`.
- **Queue rows:** text only ("72%"), plus "Low" for the low band. No meters in lists.
- Never use green/red for confidence, never animate the meter, never show more than integer precision.

---

## 18. Policy citations

Citations are the evidence for the draft. They are shown directly below the draft (one column) or in the evidence rail (two columns), under the heading "Policies cited (n)".

- **Item anatomy** (a list item, numbered [1], [2] … in the order the API returns):
  - Line 1: the source path (`text-body` weight 500). Format (D-52): the API's `heading` is the full heading path joined with " > " and starts with the document's H1, which equals `doc_title`. Split `heading` on " > ", drop the first segment when it equals `doc_title`, then show `doc_title` and the remaining segments joined with " › " (U+203A with a space on each side). If no segment remains (an intro chunk), show `doc_title` alone. One separator character only; never ">" in the UI. E.g. `doc_title` "Refund policy", `heading` "Refund policy > How you get your money back" → "Refund policy › How you get your money back".
  - Line 2: chunk id in Plex Mono caption (`fg-secondary`, `overflow-wrap: anywhere`) with an icon-only copy button ("Copy chunk id"); match score "Match 0.82" (caption, tabular, `fg-tertiary`).
  - Currency notice when needed: `is_current = false` → attention tag "Policy changed since this draft"; `is_current = null` → neutral tag "No longer indexed". `true` shows nothing.
  - Disclosure "Show policy text" (collapsed by default when there are more than 2 citations; the first one is expanded) revealing `content` as `text-body` prose on `surface-sunken`, `pre-wrap`, max `--container-reading`.
- **No citations:** "No policy was cited for this draft." in `fg-tertiary` (the `no_citations` reason explains why it matters).
- **Invalid citations:** the API returns only valid retrieved chunks in `citations`; the `invalid_citations` reason in the slip covers the rest.
- The draft text has no inline citation markers (the API returns a list of chunk ids, not sentence anchors); do not invent markers. See gap G-8.

---

## 19. Charts

No chart library in v1 (D-10). The chart kinds are hand-built from tokens: vertical bars and the line chart as SVG (plot height `--size-chart`, 200 px); horizontal bars as HTML rows on the `grid-cols-hbar` grid (label, bar, value), so long labels such as approval reasons wrap naturally (D-26). Either way the chart is one `role="img"` element labelled by its title and summary, its inner elements are hidden from assistive tech, and the table view carries the data. If a library becomes necessary, it needs an ADR, and the rules below still apply.

### 19.1 Chart kinds

| Data | Chart | Where |
|---|---|---|
| Tickets per day | Vertical bars | Stats (`daily[].tickets`), report (`volume.by_day`) |
| Approval rate per day | Line with points; null days are gaps, never zero | Stats (`daily[].approval_rate`) |
| LLM cost per day | Vertical bars | Stats (`daily[].cost_usd`) |
| Tickets by category | Horizontal bars, sorted descending, direct labels | Stats (`tickets.by_category`), report (`top_issues.categories`) |
| Approval reasons | Horizontal bars, sorted, labels from 16.3 | Report (`top_issues.approval_reasons`) |
| Reply delivery, by status, by model | Table, not a chart | Stats, report |

No pie or donut charts, no gauges, no 3D, no gradients, no area fills, no dual axes.

### 19.2 Anatomy and rules

- Panel: `surface`, 1 px `line`, `radius-lg`, `shadow-xs` (v2), 16 px padding. Title (`text-heading`), a one-line text summary under it (`text-small`, `fg-secondary`) stating the key fact, e.g. "128 tickets in the last 7 days; busiest day Tue 8 Dec (31)." This summary is also the chart's accessible description.
- Chart/Table segmented control in the panel header; the table view is the same data in a 15.1 table. The SVG has `role="img"` and `aria-labelledby` pointing at the title and summary.
- Single series uses `viz-1`. Category charts use the `cat-*` colors only when categories appear in one chart together with a legend; the default horizontal bars are single-color with direct labels (the label carries the meaning, not the color).
- Bars: `radius-xs` top corners (right corners for horizontal), 60 to 70% of the band width, baseline 1 px `viz-axis`. Gridlines 1 px `viz-grid`, 3 to 5 horizontal lines at "nice" values, starting at 0. Lines: 2 px, points 6 px with a 2 px `surface` ring.
- Horizontal bars share one baseline: all rows of a chart sit on one grid (the list is the `grid-cols-hbar` grid and each row uses `subgrid`, or the value column has one width for every row), so every bar starts at the same x whatever the width of its number.
- Axis text: `text-caption`, `fg-tertiary`, tabular. Units in the title or axis ("Cost (USD)"). Dates: "Tue 8" on the axis; full date in tooltips and tables. Time granularity always stated ("per day, UTC").
- Tooltips on hover show the exact value and date; on touch, tap shows the same; for keyboard and screen readers the table view is the equivalent (not hover-only information).
- Rates on axes: 0 to 100%; costs: currency with sensible decimals ($0.0021 for tiny values, $1.20 otherwise).
- **Cost axis ticks (D-82, TR-16).** Tick labels mark gridlines, so each must read exactly its tick value, and all ticks of one axis use one precision. Zero is "$0.00". Every non-zero tick uses `d` decimals, where `d` = the larger of (a) `formatUsd`'s precision for the smallest non-zero tick (4 below a cent, 2 otherwise) and (b) the tick step's own decimals. Examples: max $2 gives "$0.50 … $2.00"; $0.0021 gives "$0.0010, $0.0020, $0.0030"; $0.0095 gives "$0.0025 … $0.0100" (not "$0.0075, $0.01"); $0.10 gives "$0.025, $0.050, $0.075, $0.100" (not "$0.03, $0.05, $0.08", which put a wrong value on the $0.025 gridline); a window below $0.0001 a day gives "$0.000001, $0.000002, $0.000003" (never "<$0.0001" three times). The "<$0.0001" form stays for values (summary sentence, tooltip, table; D-80) and is never used for a tick. Implemented as `formatUsdTicks(ticks)` in `web/lib/format.ts`, passed to `BarChart` as `tickLabels`.
- **Y-axis gutter (D-82).** The plot's left gutter fits its longest tick label: max(44 px, 6 px gap + 7 px per character) (`axisGutter`). 7 px per character is a safe over-estimate for 12 px tabular figures, so labels never clip at the panel edge; bars and x labels start after the gutter, and the x-label thinning uses the remaining width. Charts whose labels fit 44 px (tickets, approval rate) keep 44 px. At 320 px the worst realistic cost axis (9 characters, 69 px) still leaves about 180 px of plot.
- Small screens: fewer ticks (every other day label at < 768 px), horizontal bars stay horizontal, charts are full width.
- Loading: a skeleton of the panel with the title and grey bars, not an empty axis frame. Empty: the panel shows "No tickets in this window" with a link to "Send a test email". Error: the panel shows the error notice with Retry.
- No entrance animation.
- Themes (v2): every chart colour is a token (`viz-*`, `viz-grid`, `viz-axis`, `surface` for point rings), so charts switch with the theme; no hex in SVG. Dark values are in 6.2 and checked in 6.3.

---

## 20. Loading, empty, error and success states

### 20.1 Loading

- Route-level `loading.tsx` per segment renders a skeleton of that page's real layout (queue rows, detail sections, KPI strip, chart panels). Skeletons fade in after 200 ms (`animation-delay`) so near-instant loads do not flash.
- Server Components fetch data; slow independent parts (stats charts vs the models table) stream behind their own `<Suspense>` boundaries.
- Mutations (approve, edit, reject, retry, test email, sign-in) show the button loading state (14.4); the rest of the page stays readable.
- **Processing tickets:** the ticket page polls `GET /tickets/{id}` while the status is `received` or `processing`: every 2 s for the first 60 s after the page opened, then every 10 s, and every 30 s once the ticket is "taking longer" (below). It shows the email immediately and, in place of analysis and draft, an info notice: "The agent is working on this ticket: classifying it, looking up the order and drafting a reply with cited policies. This usually takes a few seconds." When the status changes, the status region announces it ("Ticket processed: needs approval.") and the content appears without moving focus. **Tickets with attachments (D-83):** the notice reads "The agent is working on this ticket: reading its attachments, classifying it, looking up the order and drafting a reply with cited policies. This usually takes a few seconds."; after a check from the Documents section that reprocesses the ticket, the variants of 14.18 apply.
- **Taking longer than usual (D-34; D-81):** when the ticket is still `received` or `processing` 2 minutes after its processing start (below; for a ticket never reprocessed, its `created_at`, the time it reached the API; not `received_at`, which the sender chooses), the info notice becomes an attention notice, title "Taking longer than usual", body "The agent has not finished after {elapsed, e.g. 36 min}. It may not be running. An operator can process waiting tickets with `process_pending`." It is announced once through the status region. For `n8n` and `test_form` tickets there is no Reprocess button here (the API reprocesses only failed tickets).
- **Processing start (D-81, TR-13; amends D-34; in `feat/ticket-trace`):** the 2-minute threshold, the "{elapsed}" in the body and the 30 s slow poll are all timed from the **processing start** = the later of the ticket's `created_at` and its `reprocessed_at` (both already in `GET /tickets/{id}`; `reprocessed_at` is set by the API when a person asks for a reprocess). A reprocess of an old ticket therefore starts a fresh 2 minutes and the 2 s / 10 s poll, instead of saying at once that the agent "has not finished after 11 min". One `web` change: `ticket-workspace.tsx` passes that start to `isTakingLong` (and its poll delay) instead of `created_at`; `isTakingLong` itself is unchanged; a unit test covers an old `created_at` with a recent `reprocessed_at`. Not from the trace's `started_at`: the trace is a separate Suspense slot that can fail or arrive later, and the notice must not depend on it. Known limit: a retry by `process_pending --include-failed` does not set `reprocessed_at`, so it is still timed from the last reprocess or `created_at` (an operator-run command, which keeps today's behaviour; fixing it needs an API field and is not in this branch).
- **Queue freshness:** refetch on window focus and every 30 s; new items go behind the "n new tickets · Show" button (15.2).

### 20.2 Empty

Every empty state says what is empty, why, and what to do next, in `fg-secondary` text with at most one action. No illustrations.

| Where | Message | Action |
|---|---|---|
| Needs approval, nothing waiting | "Nothing needs your approval. New emails that involve money, complaints or anything the AI cannot answer on its own will appear here." | "View all tickets" |
| Any other view | "No {view label} tickets." | "View all tickets" |
| Search or filter with no match | "No tickets match “{q}” in {view}." | "Clear filters" |
| No tickets at all | "No tickets yet. Tickets arrive from the email workflow, or you can create one with a test email." | "Send a test email" |
| Stats window with no tickets | "No tickets in the last {n} days." | "Send a test email" |
| Reports list | "No weekly reports yet. A report for the last complete week is generated every night." | none |
| Order section, no order | "No order referenced in this email." (or "No order found for #1050." when `order_not_found`) | none |
| Citations | "No policy was cited for this draft." | none |

### 20.3 Errors

Errors state cause and recovery, and never blame the user.

| Situation | Treatment |
|---|---|
| API returns 503 (database unavailable) | Route `error.tsx` or section notice (danger): "Support Copilot can't reach its database right now. Your work is not lost." + "Try again" (calls `reset()` / refetches). |
| API unreachable (network) | Same layout: "Can't reach the Support Copilot API. Check that the API is running, then try again." |
| API rejects the dashboard's token (401), or the token is not configured | Same layout: "The dashboard is not allowed to call the API. Check DASHBOARD_API_TOKEN on both services." Shown to operators as a configuration problem, never as "sign in again". |
| Ticket 404 | `not-found.tsx`: h1 "Ticket not found", text "There is no ticket with this id. Check the link, or go back to the inbox." + "Back to inbox". Only when the API reports `demo_mode = true` and `demo_reset_at` is set, a second sentence follows: "The public demo resets every day at {HH:MM} UTC, so older ticket links stop working." (D-49; otherwise no reset wording, D-48). Known limitation (D-30): because `notFound()` inside the route's loading boundary does not stream a 404 in Next 16, the not-found content renders in place with HTTP 200. Acceptable for a signed-in dashboard, provided the page title is "Ticket not found · Support Copilot" and focus lands on its h1. Revisit when Next.js fixes it. |
| Report 404 / not a Monday | "There is no report for the week of {date}." / "Weekly reports start on a Monday. Try {nearest Monday}." + "All reports". |
| Decision 409 (already decided) | Inline danger notice above the decision bar: "This ticket was already decided by someone else. Reload to see their decision." + "Reload". The page then refetches. |
| Decision 409 `document_fields_unconfirmed` (D-83) | Approve or save-edited-reply only (reject is never refused). Told apart from "already decided" by `detail.code` (an object detail; the other 409 has a string). Inline danger notice above the decision bar: "Approval was refused because {n} document fields still need checking. Nothing was sent." (`{n}` = `detail.fields.length`, singular "1 document field still needs"; an empty or missing list drops the number: "…because document fields still need checking. …") + "Reload"; an open decision dialog closes and focus moves to "Reload"; edited text is kept (14.7). |
| Document field confirm or correct fails (D-83) | In the check unit's row, per the error table in 14.18, by `detail.code`: 422 `invalid_value` under the named input; 409 `ticket_processing`, `ticket_not_awaiting_approval`, `field_changed`, `llm_budget_reached`; 404 `ticket_not_found`, `document_not_found`, `field_not_found`; 429 `test_form_limit_reached` and 503 `test_form_turned_off` (test-form tickets only); 503 with a string detail. |
| Decision 404 (ticket gone) | Inline notice above the decision bar: "This ticket could not be found, so your decision was not saved. Nothing was sent." (D-48) |
| Decision 503 | Inline notice: "The decision could not be saved. Nothing was sent to the customer. Try again." The dialog stays open with the user's input intact. |
| Retry 409 | Inline notice in the delivery section with the API's reason and a "Reload" action. |
| Test email 422 | Field errors mapped to fields where possible, attachment errors per 21.7; when nothing maps, a danger notice titled "The API refused this email" with the body "It did not say which field. Check each field against its limit, then try again. Your text is kept." The API's raw `detail` / `msg` is never shown (revision 4). |
| Test email 429 (spend cap reached) | Attention notice above the form, typed text kept: "The test form has reached its limit for now, so no ticket was created. Try again in about {Retry-After, rounded up to minutes} minutes." The submit button stays enabled. |
| Session expired | Redirect to `/sign-in?next=…` with the notice "Your session ended. Sign in again to continue." The notice appears only when the request carried a session cookie that was expired or invalid; a first visit without a cookie shows the plain sign-in form (D-27). Edited reply text survives in `sessionStorage`. |
| Processing failed (`status = failed`) | Danger notice at the top of the ticket, title "Processing failed", body "{error}". For `n8n` and `test_form` tickets the notice has a "Reprocess ticket" button (`ArrowClockwise`, size sm, loading state) calling `POST /tickets/{id}/reprocess`; on success, toast "Ticket sent back to the agent. It is processed again in a few seconds." and the page returns to the processing state. After a reprocess: "Sent back to the agent by {reprocessed_by}, {reprocessed_at}". Errors appear inside the notice: 409 "This ticket cannot be reprocessed: {reason}.", 429 test-form cap (same copy as 20.3), 503 test form off / API restarting / database. For `demo` and `eval` tickets (not accepted by the API) the notice instead says an operator can reprocess them with `process_pending --include-failed` (D-25). |
| Processing failed because the daily LLM budget was reached (D-49) | Recognised by `failure_reason === "llm_budget"` on the ticket (D-51, G-16 resolved). Fallback only when the field is absent (an older API without it): the substring "daily LLM budget reached" in `error`. A `failure_reason` of null never falls back to the substring. Attention notice (not danger: nothing is broken, a limit worked), title "Daily AI budget reached", body "The agent stopped before drafting because today's LLM budget is used up. The budget resets at {HH:MM} UTC; reprocess the ticket after that." (`{HH:MM}` from `llm_budget.resets_at`, else "00:00"). The raw error is not repeated. The "Reprocess ticket" button stays (same rules as above); while `llm_budget.reached = true` it is disabled with the visible reason "Available after {HH:MM} UTC", because a reprocess would fail the same way. |
| Daily LLM budget reached, globally (`llm_budget.applies = true` and `reached = true`) (D-49) | **Inbox/queue:** a compact attention notice (14.14) at the very top of the queue, above the failed-replies notice and the orientation notice (D-50: notices stack by urgency, the one that affects every new ticket first). Visible (D-52, shortened to fit one line at 375 and 1280 px): "Daily AI budget used up until {HH:MM} UTC." Visually hidden continuation: " New tickets fail until then; failed tickets can be reprocessed after that." The space between `{HH:MM}` and "UTC" is a no-break space (U+00A0), so if the line still wraps (narrower widths, zoom, larger text) the time is never split from "UTC". Wrapping stays allowed (WCAG 1.4.10 reflow): never truncate or clamp. No link. **Test email page:** an attention notice above the form, title "Daily AI budget reached", body "A test ticket created now fails without a draft. The budget resets at {HH:MM} UTC; you can reprocess it then." The submit button stays enabled. Nothing is shown when `applies` is false (mock mode) or `reached` is false or null (unknown: the config could not read today's spend; other error states cover the database). |

### 20.4 Success

- After approve/edit: the status badge and decision record update in place; a toast "Approved. The reply is queued for sending." (or "Approved. {Noun}: nothing was emailed." with {Noun} = Test, Demo or Eval ticket by source, D-77, colon per D-78; for an email ticket whose returned `reply_status` is `none`, as in demo mode: "Approved. Not emailed: this public demo never sends replies.", D-49; outside demo mode: "Approved. The reply was not queued for sending; see the Delivery section.", D-50). The toast follows the returned ticket's `reply_status`, never an assumption; focus moves to a "Next ticket needing approval" button in the decision record (`j` also works). No auto-advance.
- After reject: "Draft rejected. No reply will be sent." Same focus behaviour.
- After retry: delivery section shows "Queued for sending"; toast "Reply queued again."
- After test email: navigate to the new ticket (processing state); toast "Test ticket created."
- Success color is used for the status, not for decoration; no confetti, no checkmark animations.

---

## 21. Screens (route by route)

### 21.1 `/sign-in`

**Purpose:** a single operator password plus the person's display name (used as `decided_by`). Details of the auth backend are being built now; this is the minimal design.

**Layout:** `canvas` page, content vertically centered (top-aligned with 64 px offset below 600 px height), panel `max-w-auth` (360 px) on `surface` with 1 px `line`, `radius-xl`, `shadow-xs`, 24 px padding (v2: `radius-xl` and the shadow). Below the panel, 24 px down: the theme switch (12.5), same width as the panel. Above the panel: the wordmark and one sentence, "Review the AI's replies to your store's customer emails." (`text-small`, `fg-secondary`).

**Form:**
- h1 "Sign in" (`text-title`).
- "Your name" (`autocomplete="name"`, `maxlength="80"`, helper "Shown on the decisions you make. Up to 80 characters."). 1 to 80 characters after trimming: the API limit for the `X-Copilot-Actor` header (D-21). Names that are, or look like, reserved system names (policy gate, staff, auto, system, including look-alikes such as different capitalisation, spacing, punctuation or look-alike letters) are refused. Errors, shown on the name field with focus moved there (the password is not cleared):
  - Empty: "Enter your name. It is shown on the decisions you make."
  - Too long: "Use 80 characters or fewer."
  - Reserved: "This name is reserved for the system, so decisions under it could be mistaken for automatic ones. Use your own name."
  - The client checks length; the reserved-name check is the server's, and the form shows the server's refusal with the copy above.
- "Team password" (`type="password"`, `autocomplete="current-password"`, paste allowed, a "Show password" toggle button with `Eye`/`EyeSlash` and `aria-pressed`).
- "Sign in" primary, full width, 40 px.

**States:**
- Default; submitting (button loading); wrong password ("That password is not right. Check it with your team lead." on the password field, focus moves there, the name is kept); rate limited ("Too many attempts. Wait a minute and try again."); API unreachable (notice above the form); session expired (notice from 20.3).
- **Demo mode:** an info notice inside the panel: "Demo access: use any name and the password {demo password}." with a copy button. Shown only when the web server runs with `DEMO_MODE=true`; the password shown is the real dashboard password, so `DEMO_MODE` is set only on the public demo deployment, never on a real store's (D-28). Since D-50 it also needs the API to confirm `demo_mode = true` in `GET /dashboard/config`. If the API says otherwise or cannot be read, the notice is simply absent and the normal sign-in shows with no explanation: an anonymous visitor is not told why, because the reason (a misconfigured deployment) is for the operator. The web server logs one warning per process instead (cause "API demo_mode is false" or "dashboard config unreadable"; never the password). Signed-in operators also see the "Demo mode is not confirmed" banner in that case (12.1, D-51).

### 21.2 `/inbox`

**Purpose:** triage. Default view Needs approval.

**Queue header** (sticky inside the queue): h1 "Inbox" (visually the queue title; `text-page` at < 1280, `text-heading` inside the split pane), view tabs, category select, search, the active-filter summary, and at >= 1280 the collapse button. A "Keyboard shortcuts" ghost button (`Keyboard`, "?" hint) in the header at >= 1280.

**First-visit orientation** (shown until dismissed; stored in `localStorage`; always shown on a demo deployment until dismissed in that browser; below 768 px it starts collapsed to its heading as a disclosure button, "How Support Copilot works", with "Dismiss" beside it, so the first ticket stays above the fold, D-38): a neutral notice at the top of the queue, heading "How Support Copilot works", three short numbered lines:
1. "A customer email arrives and becomes a ticket."
2. "The AI classifies it, looks up the order and drafts a reply that cites store policies."
3. "Anything involving money, complaints or doubt waits here for your approval."
Actions: "Send a test email" (link) and "Dismiss".

**List:** queue rows (14.8). Sort: newest first (API default); in Needs approval the desired order is oldest first (gap G-2); until then show the waiting time on each row so the oldest is easy to spot.

**States:** loading (8 skeleton rows); empty (20.2, per view); error (section notice with retry); filtered with no results; new tickets available; end of list ("That's all {n} tickets." in `fg-tertiary` instead of "Load more").

**Detail placeholder** at >= 1280 px (12.2).

### 21.3 `/tickets/[id]`

**Purpose:** understand and decide. Layout per 12.3.

**Header:**
- At < 1280 px: "Inbox" back link (`ArrowLeft`), keeping the queue's query string.
- Subject as h1 (`text-title`; "(no subject)" in `fg-tertiary` when empty), wrapping, never truncated.
- Meta line (`text-small`, `fg-secondary`, wraps): customer name and email (email in full; `overflow-wrap: anywhere`), received time (absolute, local time zone with abbreviation, `<time>`), source tag, order number (mono) when present.
- Status badge, risk tags.
- At >= 768 px: previous/next ticket buttons (`CaretUp`/`CaretDown`, "Previous ticket"/"Next ticket", `k`/`j`) within the current queue.
- Test/demo/eval tickets: an info notice under the header: "Test ticket. Replies to test tickets are never emailed." (`test_form`), "Demo ticket. Replies are never emailed." (`demo`), "Eval ticket. Replies are never emailed." (`eval`).

**Sections** (order and placement in 12.3):

1. **Approval slip** (14.6) or **decision record** (16.5).
2. **Customer email** (h2 "Customer email"): from line ("From Jane Doe <jane@example.com>"), the body on `surface-sunken` with a 2 px `line-strong` left border and `radius-md` on the right corners (the quote style, both themes), `text-prose`, `pre-wrap`, plain text only, no auto-linking (URLs show as text so nobody clicks a phishing link by accident), collapsed after 20 lines with "Show full email". A small caption above the body: "Untrusted customer text" only when a Security reason is present.
   - **2a. Documents** (D-83, spec in 14.18): only when the email had attachments; directly after the customer email in both layouts. Each attachment with its status, type, how it was read and its fields; unsure fields marked "Needs checking" with the reasons in words and an inline Confirm / Correct control; never document text.
3. **AI analysis** (h2 "AI analysis", with the tag "AI-generated"): a definition list: Category; Category confidence (section 17); "What the customer wants" (`intent`); "Decision summary" (`decision_summary`, `text-body`). Only `decision_summary` is shown; there is no reasoning trace anywhere in the UI.
4. **Order** (h2 "Order {name}", `Package` icon not needed in the heading): from `order_snapshot`:
   - **Found through an attachment** (D-83): when `found_by_document` is true (the email stated no order number, and the lookup used an order number read from an attachment that passed its checks or was confirmed by a person), one line directly under the heading, before the summary row, `text-small`, `fg-secondary`, no icon: "Found through the order number on {file name}." When the number on that document was confirmed by a person: "Found through the order number on {file name}, confirmed by {confirmed_by}." `{file name}` is the document whose Order number field is usable (verdict `sure` or a `confirmed_value`) and equals the order's number; when there is not exactly one such document: "Found through an order number read from an attachment." The file name is plain text (14.18 privacy rule), not a link. The line says where the number came from, so a person who doubts it knows to look under Documents; it is not a warning (the field passed its checks or a person confirmed it). When `found_by_document` is false, nothing is added (an order found from the email needs no note).
   - Summary row: placed date, financial status (Paid, Partially refunded, Refunded, …), fulfillment status ("Not shipped" for null), total with currency.
   - Line items (D-33): left, "{quantity} × {title}, {variant}"; right, the **line total** (quantity × price), tabular. When the quantity is more than 1, a caption line under the total gives the unit price: "€24.00 each". Example: "4 × Stoneware Mug, Moss Glaze" · "€96.00" / "€24.00 each". The table header (visually hidden) reads "Item" and "Line total". A bare price is never shown next to a quantity.
   - Shipments: carrier, tracking number (mono, copy button), shipment status, estimated delivery (attention text "Overdue since 2 Dec" when `delivery_overdue` is a reason), delivered date. Tracking URL as an external link with `ArrowSquareOut` and "(opens in a new tab)".
   - Refunds already made (amount, date, note) and discount codes, when present.
   - Cancelled orders: attention notice "Cancelled on {date} ({reason})."
   - Money amounts always with currency, from the order's `currency`, formatted with `Intl.NumberFormat`.
5. **Draft reply** (h2 and helper line per the outcome table in 16.5): a `surface` block with a 1 px `line` border, `radius-lg` and a header line on `surface-sunken` "To {email} · Re: {subject}", body `text-prose` `pre-wrap`, a "Copy reply" icon button. In edit mode: a textarea pre-filled with the draft (`text-prose`, min 12 rows, auto-grows to 60% of the viewport, then scrolls), character count of 10,000, the optional "Note for the record" field, and the bar in 14.7. Below it, **Policies cited** (section 18) in one-column layout.
6. **Reply delivery** (h2 "Reply delivery"): state per 16.2 with time; failed and stuck states offer retry (15.6). After a retry: "Retried by {reply_retried_by}, {reply_retried_at}" (`text-small`, `fg-tertiary`).
7. **Agent trace** (D-79, spec in 14.17; collapsed, open by default on failed tickets; meta e.g. "2 runs · 3 LLM calls · $0.0042 · 2.1 s agent time"): totals, then each run with its steps as a waterfall with text, LLM attempts (retries, fallbacks, errors, tokens, cost) and tool calls per step, calls without a step, and "What the agent looked up" (the former Agent steps content: tool inputs and results). Replaces v1's "Cost and usage" (totals now from the trace) and "Agent steps". It shows what the agent did and how long it took, never its reasoning.
8. *(merged into 7 by D-79)*
9. **Decision bar** (14.7) while awaiting approval.

**States:**
- Received/processing: header, email, processing notice (20.1); analysis, order and draft as skeletons; no decision bar.
- Awaiting approval: everything + slip + decision bar. With document fields that need checking: the bar's blocked line and an `aria-disabled` primary button (14.7, D-83).
- Processing again after a document correction: the processing state below, with the Documents section kept and read-only (14.18).
- Edit mode: as above, draft replaced by the editor.
- Decided (approved, auto-approved, rejected): decision record instead of the slip, final reply, delivery state; for auto-approved (`decision_action = auto`, see 16.5), the record says "Auto-approved by the policy gate: every check passed and the reply was composed from verified facts."
- Failed: failed notice with "Reprocess ticket" for n8n and test-form tickets (20.3), whatever data exists.
- Loading, not found, error: 20.1 and 20.3.
- Decision conflict (409) and decision error (503): 20.3.

### 21.4 `/stats`

**Header:** h1 "Stats", context "Last {n} days, UTC. Computed {time}." Window: segmented links 7 days, 14 days, 30 days, 90 days (`?days=`).

**Live vs windowed figures (D-31).** A figure labelled "now" is always the live count from `GET /tickets/summary`, the same source as the Inbox badge, so the two never disagree. Every other figure on this page belongs to the selected window, and the strip says so in its heading ("Tickets and decisions · last 7 days"). No windowed figure uses the word "now". The strip headings may be visually hidden h2s (D-40): sighted users get the window from the page header ("Last 7 days, UTC.") and the selected window control directly above the strips, and the only live figure says "now" in its own label. If a strip is ever placed away from the page header (for example on another page), its heading becomes visible.

**KPI strip 1, "Tickets and decisions · last {n} days":** Needs approval now (live: `summary.by_status.awaiting_approval`; context "{approvals.pending} of them received in the last {n} days"; if the summary call fails, the label becomes "Needs approval, received in the last {n} days" with `approvals.pending`, never a windowed value labelled "now"); Tickets (total); Auto-approved (`auto_approval_rate`, context "{auto_approved} of {decided + pending}"); Approval rate (`approval_rate`, context "approved or auto-approved, of decided tickets"; D-52: the API counts decisions `auto`, `approve` and `edit` over all decided tickets, not deliveries, so "sent" was untrue in demo mode and for test tickets); Edit rate; Rejection rate; Time to decision (`turnaround_p50_s` formatted as "1 h 12 min", context "p95 {…}").

**KPI strip 2, "AI cost and reliability · last {n} days":** LLM cost (`llm.cost_usd`, lower-bound wording); Cost per ticket; Latency p50 (context p95); Error rate (context "timeouts {timeout_rate}"); Fallback rate. Under the strip, a caption: "{mock_calls} mock-mode calls are excluded from cost, latency and rates." when `mock_calls > 0`.

**Today's LLM budget (D-49)**, only when `llm_budget.applies` is true and `spent_today_usd` is not null: one `text-small` line under strip 2 (it is a live, today figure, so it sits outside the windowed strip): "Today's LLM spend: {spent_today_usd} of the {daily_budget_usd} daily budget. Resets at {HH:MM} UTC." Append " Includes {n} calls without a known price, counted at $0.01 each." when `unpriced_calls_today > 0`. When `reached` is true the line starts with "Budget reached." in `attention-fg`. Money format per 24 (e.g. "$0.42 of the $1.00"). No meter, no chart, no percentage. Nothing anywhere else shows spend. Not shown in the empty-window state, where strip 2 is not rendered either (D-50): with no tickets in the window there is no ticket spend to report, and a reached budget is still announced on the queue and test-email page.

**Charts** (2 per row at >= 1280): Tickets per day; Approval rate per day; LLM cost per day; Tickets by category. The approval-rate chart's text summary (D-52): "Share of each day's decided tickets that were approved or auto-approved, per day (UTC). {n} day(s) with decisions." The same caption rule applies wherever approval rate appears (weekly report page included): never "sent".

**Tables:** Reply delivery (status, count); Models (model mono, provider, calls, errors, timeouts, fallbacks, tokens, cost, p50 and p95 latency, a "Mock" tag column), sortable by calls and cost.

**States:** loading (skeleton KPI strips and chart panels), empty window (20.2), error (page notice with retry), partial nulls ("No data" per value).

### 21.5 `/reports`

**Header:** h1 "Weekly reports", context "One report per week (Monday to Sunday, UTC), generated nightly."

**Table** (>= 768 px): Week ("7–13 Dec 2026", link), State (badge: Partial = info "In progress", Open = attention "Open for late data", Complete = success "Complete"; derived in the list until the API sends it, G-14), Generated (absolute time), and a "Needs regenerating" neutral tag when `outdated`. Below 768 px the same as list rows.

**States:** loading, empty (20.2), error.

### 21.6 `/reports/[week]`

**Header:** back link "All reports"; h1 "Week of 7 Dec 2026"; context "7–13 Dec 2026, UTC · Generated {time}"; state badge with a one-sentence explanation from `week.state` (partial: "The week is not over yet; numbers will change." open: "The week is over, but late emails and decisions still count until {closes_at}." complete: "Final. Decisions made after {generated_at} are not included."). Actions: "Download markdown" (secondary, `DownloadSimple`, downloads `markdown` as `support-copilot-week-2026-12-07.md`), previous and next week links (disabled with a reason when that week has no report).

**Sections:**
1. KPI strip: Tickets (context: "{change} vs previous week ({change_rate})", with text "up"/"down", never color alone); Auto-approval rate; Approval rate; Time to decision (median, context p90); LLM cost (context cost per ticket, lower-bound wording when `cost_per_ticket_is_lower_bound`); Failure rate.
2. Tickets per day (bars) and by source (table).
3. Top issues: categories (horizontal bars) and approval reasons (horizontal bars with labels from 16.3; context "{tickets_with_reasons} tickets raised at least one reason").
4. Approvals (table of counts and rates).
5. Delivery (table by reply status, sent and failed rates). When `to_send = 0` the section shows only the sentence "No replies were emailed this week." instead of a table and null rates.
6. AI cost and reliability (KPI row and the models table).
7. Mock mode (one line: "{calls} mock-mode calls for {tickets_with_calls} tickets, about {estimated_tokens} tokens, excluded above.").
8. Failures: count, rate, and the ticket ids as mono links to `/tickets/[id]`.

**Outdated report** (`outdated = true`, `metrics = null`): attention notice "This report was stored by an older version of the report generator, so its metrics can't be shown. Regenerate it with `python -m app.analytics.weekly_report --week {week}`." followed by the raw markdown in a `surface-sunken` block (Plex Mono caption, `pre-wrap`).

**States:** loading, 404/not Monday (20.3), error.

### 21.7 `/test-email`

**Purpose:** create a ticket that goes through the same agent and approval flow as real email, through the test form's own signed route (`POST /webhooks/test-form`). Mostly for demo visitors and developers.

**Header:** h1 "Send a test email", context "Creates a ticket that the agent handles like an incoming email. It processes it in a few seconds."

**Notice (info, always visible):** title "Nothing is emailed", body "Test tickets go through the full agent and approval flow, but their replies are never sent to the address you enter." (D-28)

**Examples:** "Start from an example" with secondary buttons that fill the form (they never submit): "Where is my order?", "Refund for a damaged item", "Return an item", "Prompt injection attempt". Example texts reuse seeded orders so the order lookup finds them; the frontend engineer takes them from `api/app/tickets/seed_demo.py`. Filling over typed text asks for confirmation.

**Form** (`max-w-form`), "All fields are required unless marked (optional).":
- "Customer email" (`type="email"`, `autocomplete="off"`, max 254, the API's address rules; helper "Use any address; nothing is sent to it.").
- "Customer name (optional)" (max 200).
- "Subject (optional)" (max 500).
- "Message" (textarea, `text-prose`, 10 rows, max 20,000 with count; control characters other than tab and newlines are rejected by the API, so show its message if it happens).
- "Attachments (optional)", the document picker below (D-83).
- Primary "Create test ticket".

**Attachments (D-83).** A `<fieldset>` after "Message" and before the submit button, legend "Attachments (optional)" (`text-body` weight 500, like a field label). The limits come first, before any control, as helper text under the legend (`text-small`, `fg-secondary`, in the fieldset's `aria-describedby`), so nobody learns them from an error:

- Outside demo mode: "Up to {max_files} files, {max_file_mb} MB each and {max_total_mb} MB in total. PDFs of up to {max_pdf_pages} pages and PNG or JPEG images of up to {megapixels} megapixels are read; other files are attached but not read."
- Demo mode: "Choose up to {max_files} sample documents. Uploading your own files is turned off in the public demo."

The numbers come from `GET /dashboard/config` → `attachments` (G-20 resolved): `max_files` (3), `max_file_bytes` (5,242,880), `max_total_bytes` (10,485,760), `max_pdf_pages` (3), `max_image_pixels` (40,000,000), `accepted_types` (`application/pdf`, `image/png`, `image/jpeg`) and `uploads_allowed`. Sizes are binary: `{max_file_mb}` = `max_file_bytes / 1,048,576` and `{max_total_mb}` likewise, shown whole ("5", "10"), with the same `formatBytes` as 14.18, so the browser's checks and the copy use the API's exact byte limits. `{megapixels}` = `max_image_pixels / 1,000,000`. The browser's own "is this read?" check uses `accepted_types`, never a hard-coded list. If the config cannot be read, the page keeps one web constant with these values for the copy and checks, and offers uploads only when the web server's `DEMO_MODE` is off (the API refuses anyway). **Demo mode** here means `uploads_allowed = false` **or** API `demo_mode = true` **or** the web server's `DEMO_MODE` (the strictest, because the cost of a mistake is a stranger's file on the server).

1. **Sample documents** (always, also in demo mode): a nested `<fieldset>` with the legend "Sample documents" (`text-small` weight 600), then one native checkbox per entry of `sample_documents` from `GET /dashboard/config` (`id`, `title`, `description`, `filename`, `content_type`; 8 today), in the API's order. Each label holds the **title** (`text-body` weight 500), the **description** (`text-small`, `fg-secondary`, linked to the checkbox by `aria-describedby`, wraps, never clamped) and a kind line (`text-caption`, `fg-tertiary`): the `filename` (mono, `wrap-anywhere`) + U+00A0 + "· " + the kind from `content_type` (the 14.17 separator rule: no ordinary space before "·", so the mono name's wider space does not open a gap; revision 5, DOC-9): `application/pdf` "PDF", `image/png` "PNG image", `image/jpeg` "JPEG image", anything else "Not read by the agent" (the plain-text sample shows the unsupported path on purpose). No page count: the config does not send one, and the description says when pages matter. The whole label is the target (at least 24 px; 44 px on coarse pointers); 8 px between entries; no cards. Titles and descriptions are shown as the API gives them (plain support language since 14b4171, G-23 resolved); the web app keeps no copy of its own. The checkbox's value is the sample `id`, sent as the attachment's `sample_id` (no `filename`, no data: the API fills the sample's name). If `sample_documents` is missing or empty, the list is replaced by "Sample documents could not be loaded. You can still create a test ticket without them." (`text-small`, `fg-tertiary`).
2. **Your own files** (only outside demo mode; in demo mode this part is **not rendered**, not merely hidden): label "Upload files" (`text-small` weight 600) and a native `<input type="file" multiple>`, its button styled as a secondary button through Tailwind's `file:` variant with tokens only. No `accept` filter, so the "not supported" path can be tried on purpose; the helper above says what is read. No drag-and-drop area (1.6).
3. **Chosen attachments** (when at least one is chosen): `<ul aria-label="Chosen attachments">` in the order they will be sent. Each item: the file name or sample title (`wrap-anywhere`), then a Tag "Sample" or the file size (`formatBytes`), and a ghost sm "Remove" button (name "Remove {file name}"; for a sample it unticks its checkbox). The item is a flex row with `items-start`; "Remove" is centred on the **first line** of the name (its 28 px box offset by half the difference to the name's line height, `self-start` + a top margin from tokens), not on the whole item, so it stays level with the name when the name wraps (revision 5, DOC-9). An uploaded file whose browser type is not in `accepted_types` (the API decides by the file's bytes; this is only a hint) gets the line "Not a PDF, PNG or JPEG, so it will be attached but not read." (`text-small`, `fg-secondary`, `Info` 16). Under the list, `text-small`, `fg-tertiary`, tabular: "{k} of {max_files} attachments", plus " · {size} of {max_total_mb} MB uploaded" when files are uploaded. Removing an item moves focus to the next item's "Remove", else to the previous one, else to the file input (or the first sample checkbox in demo mode).
4. **At the limit**: the sample checkboxes not chosen and the file input get native `disabled`, and a line under the count says why: "You have chosen {max_files} attachments. Remove one to add another." Removing one re-enables them. **Revision 5, DOC-5:** a disabled sample must look unavailable as a whole, not only its checkbox: its title, description and kind line take `fg-disabled` and the label `cursor: not-allowed` (disabled controls are exempt from text contrast, WCAG 1.4.3; the chosen samples stay full strength). The same limit sentence is repeated directly under the "Sample documents" legend while at the limit (`text-small`, `fg-secondary`, `Info` 16, in the sample fieldset's `aria-describedby`), so the reason sits next to the controls it explains at every width; it is not a live region (the count line already updates). Removing one restores both.

**Attachment errors.** Problems found when files are picked are shown at once (picking is a finished action, not typing, so D-37's "no errors before the first submit" does not apply to it), and the offending files are not added. Problems found on submit or returned by the API join the form's error summary (15.3), linked to the file input or, in demo mode, the first sample checkbox. Either way the message sits under the fieldset's helper in `danger-fg` with `WarningCircle` 16, linked by `aria-describedby`, and stating cause and fix:

| Problem | Copy |
|---|---|
| More files than fit (picked several) | "You chose {n} files, but only {free} more fit. Choose fewer files." |
| More files than fit (one at a time, or from the API) | "You can attach at most {max_files} files. Remove one before adding another." |
| One file over the per-file limit | "{name} is {size}. Each file can be at most {max_file_mb} MB." |
| Over the total | "Together these files would be {total}. Attachments can be at most {max_total_mb} MB in total." |
| Empty file | "{name} is empty, so it was not added." |
| File name the API refuses (over 255 characters, a slash or backslash, or a control character) | "{name} has a name that can't be sent: rename it with up to 255 characters and no slashes, then add it again." (`{name}` shortened to its first 60 characters + "…" in this sentence only) |
| API 422 with `type = "demo_mode_upload"` (one error per uploaded file, `loc` ending in `attachments`, index, `data_base64`) | "The public demo accepts only the sample documents. Remove your own files and choose samples instead." |
| API 422, `loc` ending in `sample_id` (unknown sample) | "A sample document you chose is no longer available. Reload the page to see the current samples." |
| API 422, `loc` on `attachments` with `type = "too_long"` (too many files) | "You can attach at most {max_files} files. Remove one before adding another." |
| API 422, `loc` ending in `filename` | The file-name copy above |
| API 422, `loc` ending in `data_base64` (bad or empty base64, over the per-file size), or an attachment-level error | "{name} could not be sent. Remove it and add it again." (`{name}` from the attachment index in `loc`) |
| API 413 in demo mode (the API caps a demo request body far below the upload limits, so an uploaded file usually gets 413, not the 422 `demo_mode_upload` above): the request carried uploaded files **and** the config reports `demo_mode = true` or `uploads_allowed = false` (revision 4; the earlier "within the normal total" inference is dropped: it guessed demo mode from a size) | The demo copy: "The public demo accepts only the sample documents. Remove your own files and choose samples instead." |
| Request too large otherwise: API 413, the upload route's own body cap (413), or a 413 whose body is not the route's JSON (a proxy in front) | "The attachments are too large to send together. Use fewer or smaller files, at most {max_total_mb} MB in total." |
| The upload request fails before any answer (network error) or returns something unreadable that is not a 413 | Form-level danger notice, title "The test email could not be created", body "Nothing was created. Your text and attachments are kept; try again. If it keeps happening, check the API logs." |
| Any other API 422 about attachments (for example the total-size check, which the browser normally catches first) | "The attachments could not be sent. Check them against the limits above and try again." The API's `msg` is developer text and is not shown |

The BFF maps 422s by `type` and `loc`, never by `msg` text.

The typed text and the chosen attachments survive every error (uploads stay in client state and are sent again). PDF page counts and image megapixels are not checked in the browser: such files are accepted and the ticket shows them as "Too large" (14.18), which the helper text announces.

**Submitting with attachments.** The button's loading state (14.4) and `aria-busy` on the form; no progress bar. **Two paths (revision 4):** a submission without uploaded files (text and samples) stays a Server Action; a submission **with uploaded files** is a `multipart/form-data` `fetch` to the dashboard's own Route Handler `POST /api/test-email`, which refuses cross-site requests (`Sec-Fetch-Site`), checks the operator session (401 with the "session ended" result otherwise), caps the body itself (413 with the too-large copy) and answers with the same result shape as the Server Action, so the form renders both the same way. Either path then reads the files, base64-encodes them, signs the whole body (the HMAC covers the attachments) and posts it to the API; in demo mode it refuses any file before calling the API, with the demo copy above (defence in depth; the API refuses too). The route replaces the earlier plan to raise the Server Actions body size limit: files no longer travel through a Server Action, so that limit stays at its default.

**Examples** stay text-only: "Start from an example" never chooses documents, and choosing documents never changes the text fields.

The Next.js server (a Server Action) signs the request with the test form's own secret and posts it to `POST /webhooks/test-form`, with a unique `message_id` per submission. The web server never holds n8n's `WEBHOOK_SECRET`, and the test form's secret never reaches the browser (D-22).

**Aside** at >= 1280 px ("What happens next", `text-small`): 1. The ticket appears in the inbox. 2. The agent reads any attachments, classifies the email, looks up the order and drafts a reply. 3. Money-related or uncertain tickets, and every ticket with an attachment, wait for approval. 4. Nothing is emailed. (Items 2 and 3 updated by D-83.)

**States:** default; validation errors (15.3); attachment errors (above); submitting; API 422, 429 and 503 (20.3); success (navigate to the ticket, 20.4). The test form's hourly and daily caps exist to stop a public demo from burning LLM money; the page does not show the caps in advance.

### 21.8 Global

- **`not-found`:** "This page doesn't exist." + "Go to inbox".
- **`error`:** 20.3 wording with "Try again" and "Go to inbox".
- **Keyboard shortcuts dialog** (`?`): a medium dialog listing 22.4 in a table, plus the single-key shortcuts switch.

---

## 22. Accessibility and keyboard

Target: WCAG 2.2 AA. Accessibility outranks visual preferences everywhere in this file.

### 22.1 Structure

- Landmarks: one `<header>` (top bar or demo banner region), `<nav aria-label="Main">`, `<main id="main">`; the queue is `<section aria-label="Ticket queue">`; the detail is `<article aria-labelledby="ticket-subject">`.
- One h1 per page; headings in order (h1 page or ticket subject, h2 sections, h3 within sections). At >= 1280 px on `/tickets/[id]`, the ticket subject is the h1 and the queue title is an h2.
- Skip links: "Skip to main content"; on queue routes also "Skip to ticket".
- `lang="en"` on `<html>`. Page `<title>` per route: "{Subject} · Ticket · Support Copilot", "Inbox (4 need approval) · Support Copilot", "Stats · Support Copilot" and so on.

### 22.2 Focus

- Every interactive element has a visible focus indicator: `outline: 2px solid var(--color-focus); outline-offset: 2px` on `:focus-visible`. `focus` is petrol-600 in light and petrol-300 `#78CDDC` in dark; it is at least 5:1 against every surface it can sit on in both themes (6.3). An outline, not a box-shadow, so it survives Windows forced-colors mode. Inside scroll containers and rows the offset is `-2px` so it is not clipped.
- Never remove the outline from an interactive element without this replacement.
- **Programmatic focus targets (D-39):** non-interactive elements that receive focus only from script (`tabindex="-1"`: the page h1 after navigation, dialog titles, the ticket h1, the "Ticket not found" h1) show no focus ring, because they are not controls and a ring makes them look like text fields; screen readers still announce them and the next Tab continues from there. The form error summary is the exception: it keeps its danger notice border, which marks where focus went. Every element in the tab order keeps the ring.
- Focus is never hidden by sticky UI: `scroll-padding-top` and `scroll-padding-bottom` match the top bar and the decision bar.
- **Route changes:** after client navigation, focus moves to the new page's h1 (`tabindex="-1"`). Opening a ticket from the queue with the mouse keeps focus in the queue at >= 1280 px (so `j`/`k` keep working); opening it with Enter moves focus to the ticket h1. Next.js's route announcer stays enabled.
- Dialogs: focus trapped, initial focus per 15.6, returned to the trigger on close.
- After a decision: focus moves to "Next ticket needing approval" (20.4).

### 22.3 Semantics and announcements

- Buttons are `<button>`, navigation is `<a href>`. No clickable `<div>`.
- Icon-only controls have an `aria-label` and a matching tooltip. Toggles expose `aria-pressed` or `aria-expanded`.
- Status and risk are never conveyed by color alone: every badge has text and an icon; selected rows have a bar and `aria-current`; chart series are labelled directly.
- One shell status region (14.12) for async updates; `role="alert"` only for errors that block the current task.
- Times: `<time datetime="…">` with the absolute time available as text or `title`; relative times update at most once a minute and are not live regions.
- Customer and AI text is rendered as text (React escapes it); never `dangerouslySetInnerHTML`, never markdown rendering of ticket content.

### 22.4 Keyboard shortcuts

Single-key shortcuts follow WCAG 2.1.4: they are **off while focus is in a text field, select or textarea**, off while a dialog is open (except Esc), and the user can **turn all single-key shortcuts off** in the shortcuts dialog (stored in `localStorage`). Browser and assistive-technology shortcuts are never overridden (no Ctrl/Cmd + letter except Ctrl/Cmd + Enter in forms). Each shortcut is also exposed with `aria-keyshortcuts` on its control. Source: the skill's Quick Reference rule `keyboard-shortcuts` plus WCAG; no dataset row matched (section 1.2).

| Keys | Where | Action |
|---|---|---|
| `?` | anywhere | Open the shortcuts dialog |
| `g` then `i` / `s` / `r` / `t` | anywhere | Go to Inbox / Stats / Reports / Test email |
| `/` | inbox, queue | Focus search |
| `j` / `k` | queue, ticket | Next / previous ticket in the current queue (opens it at >= 1280 px; moves row focus below) |
| `Enter` | focused queue row | Open the ticket |
| `[` | >= 1280 px | Hide or show the queue |
| `Esc` | ticket | Close a dialog; cancel an open document correction (D-83, handled by the form, which stops the key); leave edit mode (asks if there are changes); below 1280 px, back to the inbox |
| `a` | awaiting ticket | Approve: opens the quick or money dialog (15.6). Never sends without a dialog from the keyboard. While document fields block approval it opens nothing and the status region says why (14.7, D-83). |
| `e` | awaiting ticket | Edit the reply |
| `r` | awaiting ticket | Reject (opens the dialog) |
| `Ctrl/Cmd + Enter` | reply editor, dialogs, test form | Submit |

Shortcuts appear in tooltips and as `Kbd` hints in the decision bar only when `(min-width: 1280px) and (pointer: fine)` both match (D-35), implemented once as the `keys:` custom variant (section 8, D-41); components use `keys:` rather than repeating the media query. Below 1280 px, and on any coarse pointer whatever the width, no key caps are shown in the bar and tooltips do not mention keys; `aria-keyshortcuts` stays on the controls.

### 22.5 Pointer, zoom and preferences

- Targets at least 24 x 24 px (WCAG 2.5.8), 32 px by default, 44 px on coarse pointers.
- No hover-only information or actions.
- Works at 200% and 400% zoom (400% equals the 320 px layout).
- Respects `prefers-reduced-motion` (section 23) and `forced-colors: active` (badges and focus keep borders and outlines; the slip's risk rule uses `border`, not `background`; notices keep their 1 px border and their icon, and carry tone by icon shape and words, 14.14, D-78; shadows and the frame tint disappear in forced colors, which is why selection and floating layers also carry borders; the selected segment of every segmented control uses `Highlight` / `HighlightText`, 14.15, D-70).
- Respects `prefers-color-scheme` when the theme is System (12.5). Both themes meet the same AA pairs (6.3); neither is "the accessible one".
- Authentication allows paste and password managers (21.1).

---

## 23. Motion and reduced motion

Motion is functional only: it confirms a cause and effect, or keeps spatial context. Most of the interface has none.

| Token | Value | Use |
|---|---|---|
| `--duration-fast` | 120 ms | Color and border changes on hover, press, focus |
| `--duration-base` | 160 ms | Popovers, tooltips, disclosure caret rotation, toast enter |
| `--duration-slow` | 220 ms | Dialog and drawer enter |
| `--duration-exit` | 140 ms | Dialog, drawer and toast exit (about 65% of enter) |
| `--ease-out` | `cubic-bezier(0.2, 0, 0, 1)` | Things arriving |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | Things leaving |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0.2, 1)` | Color changes |

- Dialogs: opacity 0 → 1 and translateY 8 px → 0. Drawer: translateX(-100%) → 0. Toasts: opacity and translateY 8 px. Popovers: opacity and translateY 4 px.
- Only `opacity` and `transform` are animated. Never width, height, top or left. Disclosures open without animating height.
- Processing spinner: `CircleNotch` rotating 800 ms linear, only in the ticket header and in loading buttons.
- Skeleton pulse: 1.6 s ease-in-out, opacity 1 → 0.6.
- No page transitions, no list stagger, no scroll reveals, no number count-ups, no chart entrance animations.
- **Theme change (v2, D-61):** instant. While the user switches, `data-theme-switching` suppresses all transitions for two frames so the page changes in one step instead of fading element by element; when the OS flips the theme in System mode, the ordinary 120 ms colour transitions may run, which is acceptable. No cross-fade, no circular reveal, no View Transition.
- **Segmented thumb and nav items (v2):** colour, border and shadow change with `--duration-fast` (120 ms) `--ease-standard`; nothing slides.
- Animations never block input and can be interrupted; correctness never depends on `animationend`.
- **`prefers-reduced-motion: reduce`:** all transforms are removed (dialogs, drawer, toasts and popovers only fade, 120 ms); the spinner stops and shows a static icon beside the "Processing" or loading text; skeleton pulse off.

---

## 24. Copy and voice

- Plain, short, specific. Sentence case. Address the user as "you".
- Buttons are verbs that say what happens: "Approve and send", "Reject draft", "Retry sending", "Create test ticket".
- Say what the AI did, not what it "thinks" or "feels": "AI draft", "The AI classified this as a refund", never "I think" or a persona name. Label AI-generated content as such ("AI-generated" tag on the analysis and the draft).
- Errors: what happened + what to do. No "Oops", no exclamation marks, no blame.
- Money: always amount and currency ("€84.00"), never a bare number.
- Dates: "12 Dec 2026, 14:05 CET" in detail; "4 min ago" in lists with the absolute time available; reports and stats are labelled UTC.
- Numbers: thousands separators, percentages as integers in lists and one decimal in reports when below 10% ("4.2%").
- Use the same words everywhere: "ticket", "draft", "reply", "approve", "reject", "needs approval", "policy", "order". Never mix "ticket" with "conversation" or "case".

---

## 25. Anti-patterns

Do not:

1. Use gradients, glows, glassmorphism, backdrop blur, neon, or purple-to-blue "AI" branding.
2. Use sparkle, magic-wand or robot icons for AI, or a chatbot persona.
3. Make everything a pill: fully rounded badges, buttons or inputs.
4. Build card grids where a table, list or split pane fits (KPIs are a strip; the queue is a list; tickets are not cards).
5. Use decorative icons (in headings, in every table cell, as bullets).
6. Use color as the only signal (status, risk, confidence, chart series, selection, errors).
7. Use raw hex values, Tailwind palette colors, arbitrary values (`p-[13px]`, `text-[15px]`, `z-[999]`) or one-off shadows in components.
8. Put the approve action where a single stray key or click can send a money-related reply: money replies always pass through the money dialog.
9. Offer bulk approve, approve-all or swipe-to-approve.
10. Auto-advance to the next ticket after a decision, or reorder the queue while the user is reading it.
11. Show the model's reasoning or chain of thought; only `decision_summary` is shown.
12. Render customer email or AI text as HTML or markdown, or auto-link URLs in customer email.
13. Show 0 or 0% for missing data; show "No data".
14. Hide actions or information behind hover only.
15. Use toasts for errors that need action, or as the only confirmation of a decision.
16. Use placeholder text as a label, or disable paste on any field.
17. Use spinners for page loads (use skeletons) or skeletons for button actions (use button loading).
18. Use pie or donut charts, gauges, dual axes, 3D or animated charts.
19. Animate layout properties, stagger lists, or ignore reduced motion.
20. Ship either theme without checking its contrast pairs in 6.3; build dark mode by inverting colours, CSS `filter`, pure black (`#000`) backgrounds or glows (v1's wording, "v1 is light only", is superseded by D-53).
21. Copy the visual identity of Linear, Stripe, Intercom, Attio or Vercel (their accents, fonts or signature layouts).
22. Use `dark:` utilities, `prefers-color-scheme` media queries or JavaScript theme checks for colours in components; colours come only from the `light-dark()` tokens (D-61).
23. Use the muted secondary for text, status, risk or the primary action, or tint reading surfaces (email, draft, policy text sit on `surface` / `surface-sunken`, never on `muted`) (D-54).
24. Animate the theme change (cross-fades, circular reveals), or put the theme switch behind an icon-only button (12.5).
25. Put a thick coloured side rule ("side-tab") on notices, cards or panels; the 4 px rule belongs to the approval slip only (D-78).
26. Make a trace bar the only place a step's duration, failure or pause appears, animate trace bars, or compare bars across runs on one scale (14.17, D-79).
27. Show document text, excerpts, thumbnails, previews or download links; offer "Confirm all" for document fields or batch fields across documents or unrelated fields (the total-and-currency pair is one money value, not a bulk action); mark a field's trust by colour alone; or let a document check reprocess a ticket without saying so first (14.18, D-83).

---

## 26. Data the screens need (API gaps)

What the dashboard needs that the committed API (as read on 2026-12-12) does not provide. Each item says what the UI does until it exists. Uncommitted backend work on this branch, seen on the same day, already covers some of it (noted per row): `GET /tickets/summary`, `reply_retried_by` / `reply_retried_at`, the dashboard service token with the `X-Copilot-Actor` header (ADR 0007), and test-form spend caps answering 429.

**Architecture note from that work:** browsers never call the API. The Next.js server is a backend for frontend: it signs operators in, keeps sessions, and calls the API with `Authorization: Bearer <DASHBOARD_API_TOKEN>` and, for decisions and retries, `X-Copilot-Actor: <display name>`. The screens in section 21 assume exactly this (Server Components for reads, Server Actions for mutations).

| ID | Need | Current API | Proposal | UI fallback |
|---|---|---|---|---|
| G-1 | Count of tickets per status (sidebar badge, page title, view tabs) and replies needing a person | Being added: `GET /tickets/summary` → `total`, `by_status` (zeros included), `replies_failed`, `replies_stuck` | Use it | Hide counts until it lands |
| G-2 | Oldest-first order for the approval queue | **Resolved:** `order=newest|oldest` on `GET /tickets` | Use `order=oldest` for Needs approval | "Waiting {time}" stays on rows |
| G-3 | The auto-approve threshold (confidence meter tick, "below 85%" copy) | `AUTO_APPROVE_THRESHOLD` is server config only (default 0.85) | Expose in a small `GET /config` (also demo flag, report hour) or on the ticket | Hard-code 0.85 in one constant with a comment |
| G-4 | `reply_status` (and `decision_action`) in list rows, and a way to list tickets whose reply failed | **Partly resolved:** both fields are on `TicketSummary`; there is still no `reply_status` filter | Add a `reply_status` filter (repeatable) to `GET /tickets` | Rows show "Send failed"; the failed-replies notice links to the All view (12.1, D-38) |
| G-5 | "Processing" view covering `received` and `processing` | **Resolved:** `status` is repeatable | Processing view sends `status=received&status=processing` | none |
| G-6 | Auth: operator sessions, display name, sign-out, sign-in rate limiting, demo-mode flag and demo password display | Being added on the API side: service token + `X-Copilot-Actor` (stored as `decided_by` and `reply_retried_by`). Sessions, password check and the demo flag live in the Next.js server. **Demo flag resolved:** `DEMO_MODE=true` in the web server's environment (banner and sign-in demo access). | **Resolved in milestone 9 (ADR 0009):** the API enforces no email and the daily reset in demo mode, and `GET /dashboard/config` reports `demo_mode` and `demo_reset_at`; the banner copy follows the API's values (D-49) | Sign-in screen designed in 21.1 |
| G-7 | Test form signing and caps | Its own signed route `POST /webhooks/test-form` with its own secret (separate from n8n's `WEBHOOK_SECRET`, which the web server never holds); 429 with `Retry-After` at the test form's caps | The web server signs in a Server Action; the test form's secret stays server-side | 429 state in 20.3 |
| G-8 | Which sentence of the draft relies on which policy chunk | Only a list of cited chunk ids | Optional later: sentence-level citation spans | Citations listed under the draft (section 18) |
| G-9 | What exactly triggered a reason (the money phrase, the injection sentence, the unrecognised sentence) | Reason codes only | Optional later: `approval_reason_details` with short excerpts | Fixed explanations (16.3) |
| G-10 | Reprocessing a failed ticket from the dashboard | **Resolved:** `POST /tickets/{id}/reprocess` (202; n8n and test-form tickets; stores `reprocessed_by` / `reprocessed_at`; test-form runs count against its caps) | Done | "Reprocess ticket" in the failed notice (20.3); CLI wording only for demo and eval tickets |
| G-11 | Order lookup outcome (`found`, `found_by_email`, `not_found`, `none_for_email`, `not_needed`) | Not on `Ticket`; inferable from `order_snapshot`, reasons and `tool_calls` | Add `order_lookup` to `Ticket` | Infer: snapshot → found; `order_not_found` reason → not found; otherwise "No order referenced" |
| G-12 | Live updates | None | Optional later: SSE for ticket status | Polling (20.1) |
| G-13 | Report summaries with headline numbers for the reports list | Summary has week, completeness, version only | Optional: add `tickets` to `WeeklyReportSummary` | List shows week, state and generated time |
| G-14 | Week state (partial / open / complete) in the reports list | `GET /reports/weekly` summaries have `is_complete` but no `state` (only the full report's `week.state` has it) | Add `state` (and `closes_at`) to `WeeklyReportSummary` | Derived in the web app: `is_complete` → Complete; otherwise Partial while the week has not ended (UTC), else Open. The detail page uses the real `week.state`. If the two disagree, the detail page wins. |
| G-16 | A structured reason when a ticket failed because of the daily LLM budget | **Resolved (a3845ca, migration 0009):** `Ticket.failure_reason` is `"llm_budget"` or null, set from the exception type | None | 20.3 uses `failure_reason`; the "daily LLM budget reached" substring is a fallback only when the field is absent (D-51) |
| G-17 | Per-ticket trace: runs, steps with timings, LLM attempts and tool calls (D-79) | **Resolved (4564bbf):** `GET /tickets/{id}/trace` → `TicketTrace`; `known_cost_usd` added to `TraceTotals` and live running steps (2dffc28) | Done | The web uses `known_cost_usd` for the "at least" wording (14.17, D-80) |
| G-15 | Filtering the queue by source (for example hiding test or demo tickets) | No `source` filter on `GET /tickets` | Add `source` (repeatable) to `GET /tickets` | No source filter in v1; the source tag on each row identifies test tickets |
| G-18 | Which document fields block approval (D-83) | **Resolved (f12d685):** every field carries `used` and `blocks_approval`, computed by the same code as the policy gate and the 409 | Done | `blockingFields(ticket)` reads `blocks_approval` only; no fallback rule (14.7) |
| G-19 | The confirm endpoint's response and errors, and the reprocess it starts (D-83) | **Resolved (f12d685), with a different shape than proposed:** a batch per document, `POST /tickets/{id}/documents/{document_id}/confirm` `{"fields": {…}}` → `{document, reprocessing}`; errors `{code, message, field}`: 422 `invalid_value`, 404 `ticket_not_found` / `document_not_found` / `field_not_found`, 409 `ticket_not_awaiting_approval` / `ticket_processing` / `llm_budget_reached` (nothing saved), 503; at most one reprocess per request, for every source, setting `reprocessed_by` / `reprocessed_at` (since 14b4171 a test-form ticket's reprocess counts against the test form's caps: 429 `test_form_limit_reached` with `Retry-After`, 503 `test_form_turned_off`); reasons `{code, expected}` from a closed list including `order_unknown` and `currency_missing`; `history` and `found_by_document` on the ticket; confirming another customer's order keeps `order_email_mismatch` and withholds the order from the draft | Done | 14.18 uses the batch only for the total-and-currency pair; reason copy with and without `expected` |
| G-20 | Intake limits and the sample manifest for the test form (D-83) | **Resolved (f12d685):** `GET /dashboard/config` → `attachments` (`max_files`, `max_file_bytes`, `max_total_bytes`, `max_pdf_pages`, `max_image_pixels`, `accepted_types`, `uploads_allowed`) and `sample_documents` (`id`, `title`, `description`, `filename`, `content_type`). Sizes are binary (5 MiB = 5,242,880 bytes). No page count per sample | Done | One web constant with the same values when the config cannot be read (21.7) |
| G-21 | Closed lists of `detected_type` and `error_type` values for documents (D-83) | **Resolved (f12d685):** `detected_type` `pdf` / `png` / `jpeg` / `unknown`; `error_type` `unreadable_file` / `invalid_output` / `model_error` / `no_fields_read` / `vision_unavailable` / `file_missing` | Done | Words for every value (14.18); a newer value shows raw in mono |
| G-22 | Whether the order was found through a document's order number (D-83) | **Resolved (f12d685), without the document id:** `found_by_document` (bool) on `Ticket`; `order_lookup` also exists now | Optional: add the document id, so the UI need not infer it | 21.3 names the file when exactly one document has a usable order number equal to the order's; otherwise "an order number read from an attachment" |
| G-23 | Sample descriptions in plain words (D-83) | **Resolved (14b4171):** the manifest's titles and descriptions are plain support language (no codes, no "sure") | Done | Shown as sent (21.7) |
| G-24 | Whether a confirmation will reprocess the ticket, known before saving (D-83) | **Resolved (14b4171):** per field `will_reprocess` (true when confirming it unchanged sends the ticket back to the agent; a changed value always does) | Done | `willReprocess` reads it; no copy of the API's rule in the web app (14.18) |

**Dependencies the design implies (each needs an ADR under CLAUDE.md):** `@phosphor-icons/react` (icons). Nothing else (v2 adds none: Instrument Sans comes through `next/font/google`, themes need no library): fonts come from `next/font` (part of Next.js), dialogs use native `<dialog>`, charts are hand-built SVG, markdown is offered as a download and shown raw (no markdown renderer).

---

## 27. Decisions and conflicts

Every resolved conflict between skill output, other skills, agents and repository rules is recorded here. Format: ID, decision, conflict, resolution, decided by.

| ID | Decision | Conflict | Resolution | Decided by |
|---|---|---|---|---|
| D-1 | Base style: Swiss minimalism + data-dense dashboard | UI/UX Pro Max `product` search recommends "Glassmorphism + Flat Design" for SaaS | Rejected glassmorphism (brief bans glass and glow; it also hurts contrast). Used the design-system and `style` results instead. | ui-ux-architect |
| D-2 | **Neutrals part superseded by D-54** (sage-slate instead of the warm ink neutrals); the accent and the orange rule stand. Accent petrol `#136B78`; orange reserved for money | Design-system palettes: blue + orange CTA, navy + green CTA | Orange cannot be both the call to action and the money warning; green cannot be both accent and success. Took the Productivity Tool direction (blue-green) and the B2B Service ink neutrals, darkened for white-text AA. | ui-ux-architect |
| D-3 | **UI face superseded by D-55** (Instrument Sans); IBM Plex Mono stands. IBM Plex Sans + IBM Plex Mono | Design-system type: Calistoga + Inter; Outfit + Work Sans | Display serif is for marketing; Inter alone is the generic AI-dashboard look; the brief asks for an own identity. Plex comes from the skill's "Financial Trust" and "Developer Mono" pairings; Plex Mono replaces JetBrains Mono for family cohesion. | ui-ux-architect |
| D-4 | No GSAP, no scroll reveals; CSS transitions only | Design-system "Motion" attached a GSAP scroll-reveal snippet | New dependency (CLAUDE.md) and marketing-page motion; the motion dial was set to 2 (subtle). | ui-ux-architect |
| D-5 | App structure, not "Hero + Features + CTA" | Design-system pattern is a landing page | Not applicable to a signed-in dashboard. The demo's first-visit explanation is a dismissible notice in the inbox. | ui-ux-architect |
| D-6 | **Superseded by D-53.** Light mode only in v1; tokens ready for dark | The style supports dark mode; the stack searches recommend complete dark schemes; the design-system lists "dark mode by default" as an anti-pattern | A dark mode doubles the review matrix (4 widths × 2 themes) and every contrast check. Deferred; semantic tokens make it a later, separate change that must be designed and checked, not inverted. | ui-ux-architect |
| D-7 | UI text 14 px on desktop; 16 px for reading text and for inputs below 768 px | Skill rule `readable-font-size`: 16 px minimum body | 16 px minimum applies to mobile; the dense desktop tool uses 14 px UI text (the skill's data-dense style specifies 12 to 14 px), while everything read closely is 16 px and mobile inputs are 16 px to avoid iOS zoom. 12 px is used only for captions, never sentences. | ui-ux-architect |
| D-8 | 32 px default controls; 44 px on coarse pointers; 24 px absolute minimum | Skill's 44 pt touch-target rule vs the dense dashboard style | The skill's own `web-target-size` rule says web conformance is 24 px and native 44 pt guidance should not be assumed for web; coarse pointers still get 44 px. | ui-ux-architect |
| D-9 | Phosphor icons, weight regular | The brief suggests lucide as an example; UI/UX Pro Max's default icon library is Phosphor | Followed the skill's documented default; one library only. Needs an ADR before installing (CLAUDE.md dependency rule). | ui-ux-architect (orchestrator to confirm with the ADR) |
| D-10 | Hand-built SVG charts; no chart library | Skill `chart` results recommend Recharts / Chart.js | Four simple chart kinds with small datasets; avoids a dependency and its ADR, and keeps full control of tokens and accessibility. Revisit with an ADR if charts grow. | ui-ux-architect |
| D-11 | Toasts auto-dismiss after 5 s but pause on hover and focus, and never carry the only path to an action | Skill: auto-dismiss in 3 to 5 s | Kept 5 s; added pause and redundancy for WCAG 2.2.1 (timing adjustable). | ui-ux-architect |
| D-12 | Mark optional fields "(optional)" instead of asterisks on required ones | Skill rule `required-indicators` suggests an asterisk | Our forms are mostly required fields; marking the few optional ones (GOV.UK pattern) is clearer and still satisfies the rule's goal, with a sentence at the top of each form. | ui-ux-architect |
| D-13 | No press-scale feedback; color change only | Skill rule `scale-feedback` (0.95 to 1.05 on press) | The skill's own "stable interaction states" rule prefers no layout-affecting transforms; scale on dense rows and buttons looks jittery. | ui-ux-architect |
| D-14 | `docs/DESIGN.md` is the only design source; `--persist` not used | UI/UX Pro Max's Step 2b writes `design-system/<project>/MASTER.md` and page overrides | CLAUDE.md makes `docs/DESIGN.md` the single source of truth; a second master file would compete with it. | ui-ux-architect |
| D-15 | No bulk actions | Skill `ux` result "Bulk actions: allow multi-select and bulk edit" | Bulk approval would bypass the per-ticket money decision that CLAUDE.md requires. | ui-ux-architect |
| D-16 | No streaming text; processing notice + polling | Skill `ux` result "AI streaming: stream token by token" | The agent runs in the background after the webhook returns; there is no stream to show. | ui-ux-architect |
| D-17 | Approve / edit / reject is the AI feedback loop; no thumbs | Skill `ux` result "AI feedback loop: thumbs up/down or regenerate" | The decisions are the feedback and are counted in stats and reports; the API has no regenerate action. | ui-ux-architect |
| D-18 | Frontend Design's boldness is spent on the approval slip; marketing-page guidance applies loosely | Recorded in `docs/DESIGN-SKILLS.md`: parts of Frontend Design target marketing pages (heroes) | This file wins for the dashboard. The frontend engineer may refine the slip's craft within the tokens; anything beyond the tokens comes back here first. | ui-ux-architect (conflict noted by frontend-engineer) |
| D-19 | Keyboard approval always goes through a dialog | Queue speed vs safety | `a` opens a dialog (Enter confirms for non-money tickets; money tickets need a deliberate confirmation). Mouse users get one-click approve only on non-money tickets. | ui-ux-architect |
| D-20 | Categories are text, not colored chips | The brief asks for category colors | Category colors exist as tokens for charts only; in lists and detail a category is not a state and coloring it would compete with status and risk colors. | ui-ux-architect |
| D-21 | Sign-in display name: 1 to 80 characters; reserved and look-alike system names refused, with specific error copy (21.1) | v1 of this file allowed 200 characters (taken from `ResumePayload.decided_by`, max 200); the API review set 80, the limit of the `X-Copilot-Actor` header, and reserves system names | The API's limits win: the field enforces 80 client-side and shows the server's reserved-name refusal on the field. | API review via orchestrator; applied by ui-ux-architect |
| D-22 | The test form posts to its own signed route `POST /webhooks/test-form` with its own secret | v1 said the test form signs with the n8n webhook secret through the same webhook (21.7, G-7) | Separate credential per caller: the web server never holds n8n's `WEBHOOK_SECRET`. Wording in 21.7 and G-7 corrected; the screen itself is unchanged. | API review via orchestrator; applied by ui-ux-architect |
| D-23 | "Automatic" decisions are identified only by `decision_action = auto`, never by `decided_by` | v1's decision record mapped the label from `decided_by` ("for `auto`") | `decided_by` is operator-chosen text and must never make a human decision look automatic (or the reverse). 16.5 and 21.3 now key off `decision_action`. | API review via orchestrator; applied by ui-ux-architect |

| D-24 | **Accepted.** Component size variables (`--size-dialog-sm/-md`, `-drawer`, `-toast`, `-aside`, `-tooltip`, `-chart`), utilities `h-app`, `top-app`, `grid-cols-hbar`, `grid-cols-aside`, variants `short:` and `tall:` | Not in v1's token block; added in `web/app/globals.css` during the build | Every value matches a size the spec already named (or, for the tooltip and chart height, fills a gap), and centralising them follows "no one-off values". Recorded in sections 8 and 11. Future additions come here first. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-25 | **Accepted.** "Reprocess ticket" on failed n8n and test-form tickets; icons `ArrowUp`/`ArrowDown` for sort; text-only previous/next week links; Phosphor SSR import `@phosphor-icons/react/ssr` | v1 said there is no dashboard action for failed tickets (G-10), did not map sort icons, and named `dist/ssr` | The API now provides `POST /tickets/{id}/reprocess`, so G-10 is resolved and 20.3 specifies the action, its copy and its errors. No confirmation dialog: it re-runs one ticket's processing and sends nothing to the customer (a real model run costs a few cents; test-form runs stay under the form's caps). Icon map and import path updated in section 10. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-26 | **Accepted.** Horizontal bar charts are HTML rows inside one `role="img"` with a table view, not SVG | v1 said all charts are SVG | Same accessibility contract (one labelled image, table equivalent, text summary) with better text wrapping for long labels. Section 19 updated. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-27 | **Accepted.** The sign-in "Your session ended" notice shows only when an expired or invalid session cookie was present | v1 did not say what a first visit shows | A first-time visitor did not have a session, so the notice would be false. 20.3 updated. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-28 | **Accepted.** Money facts as a money-tinted band; "Waiting 2 h" on rows (already in 14.8, no change); delivery copy for undecided email tickets and failed processing; `DEMO_MODE` web flag for the banner and demo access on sign-in; test-form notice titled "Nothing is emailed" | Small presentational and copy additions beyond v1 | All use existing tokens and pass contrast (money-fg on money-bg 7.24:1). Sections 12.1, 14.6, 16.2, 21.1 and 21.7 updated. Condition: `DEMO_MODE` exposes the real dashboard password on the sign-in page, so it is set only on the public demo deployment. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-29 | **Rejected.** In edit + money mode, appending the money dialog's note to the editor's note | Two separate "note" fields for one decision, silently joined | One decision, one note: two fields invite duplicate or contradictory text, and the joined text can exceed the API's 2,000-character note limit after each field passed its own check. **Frontend change:** when the money dialog confirms an edited reply, hide its note field and show the editor's note read-only ("Your note: …", nothing when empty); send only the editor's note. Approving the draft as is keeps the dialog's note field. Spec in 15.6. | ui-ux-architect (frontend engineer's departure via orchestrator) |
| D-30 | **Accepted with a fix.** Ticket not found renders in place with HTTP 200 | v1 assumed a real 404 from `not-found.tsx` | A Next 16 streaming limitation; the status code does not matter to a signed-in operator, the content and copy are the same. **Frontend change:** `generateMetadata` must return the title "Ticket not found" when the API answers 404 (it currently returns "Ticket" for every failed load, which is right only for other errors), and focus must land on the not-found h1 after navigation (22.2). Revisit when Next.js fixes it. | frontend engineer via orchestrator; accepted by ui-ux-architect |

| D-31 | Anything labelled "now" on Stats is the live count from `GET /tickets/summary`; every windowed figure carries its window in the strip heading | Review m6: Stats showed "Needs approval now" = 282 (windowed `approvals.pending`, as v1's 21.4 specified) while the Inbox badge showed 354 (live) | v1's spec was wrong: "now" promised a live number. 21.4 now uses the summary count, puts the windowed figure in the context line, and falls back to an explicitly windowed label if the summary fails. **Frontend change:** fetch the summary on Stats; update KPI labels and strip headings. | design reviewer via orchestrator; decided by ui-ux-architect |
| D-32 | Reply section heading follows `status` and `decision_action`: "Rejected draft" for rejected tickets; "(edited)" only for `decision_action = edit`; auto-approved replies say they were composed from verified facts | Review m4: rejected drafts were headed "Final reply" and auto-approved replies showed "(edited)", because v1's 16.5 keyed "(edited)" off final ≠ draft | Spec tightened with an outcome table in 16.5 (headings, helper lines, disclosures). **Frontend change:** implement the table. | design reviewer via orchestrator; decided by ui-ux-architect |
| D-33 | Line items show the line total, with "€24.00 each" under it when quantity > 1 | Review m5: "4 × Stoneware Mug €24.00" was ambiguous in a money decision; v1 said only "and the price" | Money must be unambiguous (24). Spec in 21.3 item 4. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |
| D-34 | "Taking longer than usual" attention notice after 2 minutes from `created_at`; polling slows to 30 s | Review m10: a ticket stuck in `received` for 36 minutes still said "usually takes a few seconds"; v1 had no stuck state | Spec in 20.1 with exact copy. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |
| D-35 | `Kbd` hints and key mentions in tooltips only at `(min-width: 1280px) and (pointer: fine)` | Review m14: key caps showed on a 375 px touch phone; v1 said ">= 1280 px" but did not mention coarse pointers | Spec in 22.4. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |
| D-36 | h3 inside sections and panels uses `text-body` weight 600 (14 px); h2 and h3 outside panels use `text-heading` | Review m13: "Shipments" was 13 px, smaller than body; v1 gave h2 and h3 the same 16 px role, which is too heavy for sub-headings in the dense evidence rail | No new size; sub-headings are never below body size. Spec in 7.2/7.3. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |
| D-37 | No blur validation before the first submit; every submit validates everything | Review m3: the blur error pushed the submit button so the click was lost, and only one error showed; v1 (following the skill's `inline-validation` rule) validated format on blur from the start | Departure from the skill's blur-first rule: an error appearing under a moving pointer is worse than a slightly later message. Spec in 15.3. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |
| D-38 | Failed-replies notice is one line linking to the All view; the orientation notice starts collapsed below 768 px | Review m11 and m15: no path to the failed tickets; notices pushed the queue below the fold at 375 px | Rows now carry `reply_status` (G-4 partly resolved), so the link plus the "Send failed" badge finds them. Spec in 12.1 and 21.2. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |
| D-39 | No focus ring on script-only focus targets (`tabindex="-1"` headings and dialog titles); every tab-order element keeps it | Review o6: a petrol ring around a dialog title reads like a text field; v1 required the ring on everything focused | WCAG 2.4.7 concerns keyboard-operable components; these headings are not operable and are still announced. The error summary keeps its border as the marker. Spec in 22.2. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |

| D-40 | **Accepted.** KPI strip headings on Stats are visually hidden h2s | D-31 said the strip "says so in its heading" without saying the heading is visible | The window is visible right above the strips (page header + window control), and the one live figure is labelled "now"; a second visible window label would repeat it. Visible again if a strip ever moves away from that header. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-41 | **Accepted.** `keys:` custom variant (`(min-width: 80rem) and (pointer: fine)`) gates key caps and key mentions | Not named in v1 | Recorded in section 8 and 22.4; the single place for that media query. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-42 | **Confirmed.** Chart panel titles stay `text-heading` even as h3 | D-36 could be read as "every h3 is 14 px" | D-36 covers sub-headings inside a panel's content; a panel's own title is a panel title (7.2). Clarified in 7.3. | frontend engineer via orchestrator; confirmed by ui-ux-architect |
| D-43 | **Accepted.** "AI-generated" tag on the reply only when the shown text is the unchanged AI draft | v1 tagged the "AI draft" heading only; D-32 added outcome headings without saying where the tag goes | Labels AI text truthfully (skill `ux` "AI disclaimer"): untagged edited replies are a person's, auto-composed replies are code's. Spec in 16.5. | frontend engineer via orchestrator; accepted by ui-ux-architect |

| D-44 | Every text-styled link is underlined at rest; un-underlined only for nav items, wordmark, queue rows, segmented links, button-styled links and icon back links | Review round 2 N1: "Show all tickets" inside a notice sentence was distinguished by color only (axe `link-in-text-block`, WCAG 1.4.1); v1's 14.4 said "underline on hover and always inside prose", which left notices and table cells ambiguous | Underline by default is simpler to enforce than "inside prose" (section 15.3a). **Frontend change:** add `underline underline-offset-2` to the default link style (hover `decoration-2`); keep an un-underlined variant only for the listed contexts; check every `linkClasses` use. | design reviewer via orchestrator; decided by ui-ux-architect |
| D-45 | Failed-replies notice shortened to one visible line ("{n} replies not sent." + "Show all tickets", rest of the sentence visually hidden) in a new compact notice variant; search and category share one row at >= 1280 px | Review round 2 N2: the D-38 sentence wrapped to three lines in the 384/420 px queue and the first row started at y≈611 at 1440 | Keeps the first ticket high in the agent's main view without losing the screen-reader explanation. Spec in 12.1, 14.14, 15.2. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |
| D-46 | Queue row line 3 stays one line: badges, order number, confidence, then category, which truncates first | Review round 2 N3: with three badges the order number wrapped to its own line | Order number is evidence and must stay visible; category is also shown on the ticket. Badges wrap whole only as a last resort. Spec in 14.8. **Frontend change.** | design reviewer via orchestrator; decided by ui-ux-architect |

| D-47 | **Confirmed as built (0171613).** When badges fit alone but not with the order number and confidence, the badges wrap whole inside their group, and the order number and confidence stay together beside them on the right; the category hides below 2.5rem | D-46 covered "badges alone too wide" but not this in-between case (seeded row "Approved with edits · Security · Send failed · #1044 · 45% Low" in the 384 px queue) | It keeps D-46's priorities: nothing that may not shrink is clipped, the order number stays visible and next to its confidence, and only whole badges move. 2.5rem matches the "about 4 characters" threshold. Spec in 14.8. No code change. | frontend engineer via orchestrator; confirmed by ui-ux-architect |

| D-48 | UI copy states only what is true today: the demo banner mentions sample data and the shown password, not a reset schedule or "no emails"; ticket not-found and decision 404 copy has no reset wording | Code review after 464f9a0: the banner (from v1's 12.1) claimed "resets every day at 03:00 UTC. No emails are sent.", and not-found / decision-404 copy blamed "the daily demo reset" on every deployment; no reset exists yet, and `DEMO_MODE` is web-only, so it does not stop the API outbox | CLAUDE.md: never claim behaviour the product does not have. Exact copy in 12.1 and 20.3. Milestone 9 (reset job and public-demo safeguards) may restore reset/no-email wording through a new decision once enforced. **Frontend change:** `web/app/(app)/layout.tsx` banner, `web/app/(app)/(queue)/tickets/[id]/not-found.tsx`, `web/lib/action-result.ts` (`not_found`). | code reviewer via orchestrator; decided by ui-ux-architect |
| D-49 | Demo and budget copy follows what the API enforces and reports, never the web flag alone: the banner states no email and the daily reset only when `GET /dashboard/config` says `demo_mode` and gives `demo_reset_at` (time formatted in UTC, never hard-coded); demo approvals never say "send"; an approved reply the demo did not email shows a neutral "Not emailed" delivery state with no retry; a budget failure is an attention notice with a reprocess hint; the global budget-reached state shows on the queue and the test-email page only; today's spend appears once, as a line on Stats | Milestone 9 enforces no email and the daily reset in the API (`DEMO_MODE`, `DEMO_RESET_HOUR_UTC`) and adds a daily LLM budget (`LLM_DAILY_BUDGET_USD`), so D-48's restrictions can be lifted where, and only where, the API confirms the behaviour | Truthful copy (D-48 still applies when the API does not confirm demo mode). Budget-reached is attention, not danger: nothing is broken, it is a limit that clears on a schedule. No meter or chart for spend: it is a cost guard, not an operator KPI. Mock mode (`applies = false`) never shows any budget UI. Exact copy and states in 12.1, 14.7, 16.2, 20.3, 20.4 and 21.4; G-6 resolved; G-16 opened. **Frontend change:** `web/app/(app)/layout.tsx` (banner from the API config), the decision bar and both approve dialogs, `web/components/ticket/delivery.tsx` (Not emailed), approve toasts, the queue and test-email budget notices, the failed-ticket notice and Reprocess state, the Stats spend line, ticket `not-found.tsx` (demo reset sentence). | orchestrator (milestone 9, ADR 0009); decided by ui-ux-architect |
| D-50 | **Accepted, one copy change, one log addition.** Choices made in the D-49 build (22de1d9) where this document was silent: (1) the sign-in demo password needs web `DEMO_MODE` and API `demo_mode = true`; on a mismatch the notice is absent with no visible explanation, and the server logs a warning instead; (2) demo edit mode says "Save edited reply" / "Review and save…"; (3) the non-demo "not queued" toast gets a pointer to the reason: "Approved. The reply was not queued for sending; see the Delivery section."; (4) a leading "not emailed:" in `reply_error` is stripped before display; (5) the queue budget notice sits above the failed-replies and orientation notices; (6) the Stats spend line is hidden in the empty-window state | Frontend questions after 22de1d9 (item 1 came from code review) | (1) Security outranks the UI/UX Pro Max rule `empty-nav-state` ("explain why instead of silently hiding"; a Quick Reference rule, the dataset search returned no verified match): the explanation is for the operator, not the anonymous visitor, and a visitor message would reveal the deployment's state; the operator gets it in the server log and, once signed in, in D-48's banner. (3) UI/UX Pro Max `error-recovery` (dataset: "Provide clear next steps"): a toast that reports a non-send must say where the reason is. (5) Notices stack by urgency. (6) No ticket in the window means no ticket spend; the budget-reached notices live elsewhere. **Frontend change:** `web/lib/demo-copy.ts` `approvedToast` (new non-demo string, update `web/tests/unit/demo-copy.test.tsx`); a one-time server-side warning where `demoPasswordToShow` returns null while `DEMO_MODE` is on (cause only, never the password). Everything else is already as built. | frontend engineer and code reviewer via orchestrator; decided by ui-ux-architect |
| D-51 | (1) A budget failure is recognised by `failure_reason === "llm_budget"`; the "daily LLM budget reached" substring is a fallback only when the field is absent. (2) The misconfigured-demo banner (web `DEMO_MODE` on, API `demo_mode` false or config unreadable) no longer mentions sample data or a shown password; it becomes an attention-tone warning: at >= 768 px "Demo mode is not confirmed by the API, so approved replies to email tickets may be sent to customers."; below 768 px "Demo not confirmed: replies may be emailed." | Full-branch code review after 54d0f75: (1) the API added `Ticket.failure_reason` (a3845ca, migration 0009), closing G-16; (2) D-48's fallback sentence "Anyone with the demo password, shown on the sign-in page, can make changes." appears only in the state where D-50 hides the password, so it was false wherever it showed | Truthful copy (D-48): in this state nothing is known about sample data, reset or the password, but one thing matters to the signed-in operator: the API is not in demo mode as far as the dashboard can tell, so approvals may email real customers. That is a safety warning, so attention tone with icon and text (not color alone), still not dismissible. Contrast: `attention-fg` on `attention-bg` and `attention-icon` on `attention-bg` are already in 6.3. A `failure_reason` of null does not fall back to string matching, so a new API never relies on text. **Frontend change:** `web/app/(app)/layout.tsx` (fallback banner copy, tone and icon), the failed-ticket budget recognition (use `failure_reason`, keep the substring only when the field is missing), the `Ticket` type, and their tests. | code reviewer via orchestrator; decided by ui-ux-architect |
| D-52 | **All four findings accepted.** M9-1: the queue budget notice's visible text becomes "Daily AI budget used up until {HH:MM} UTC." (hidden continuation " New tickets fail until then; failed tickets can be reprocessed after that."), with a no-break space before "UTC"; wrapping stays allowed. M9-2: approval-rate captions say "approved or auto-approved, of decided tickets", and the chart summary says "Share of each day's decided tickets that were approved or auto-approved, per day (UTC). {n} day(s) with decisions." M9-3: the money dialog ends with "Demo: nothing is emailed." in demo mode ("Test ticket: nothing is emailed." for test tickets), like the quick dialog. M9-4: citation source path = `doc_title` plus the `heading` segments after the title, joined with " › " | Milestone 9 design review of 54d0f75 (approved, with findings M9-1 to M9-4) | M9-1: the compact notice (D-45) is one line by design; shortening keeps the term "Daily AI budget" used by the other notices, and the no-break space prevents the reported "until / 00:00 UTC." split if it still wraps. M9-2: `approval_rate` counts decisions (`auto`, `approve`, `edit`) over decided tickets, not deliveries (`api/app/stats/queries.py`), so the new wording is true in every mode. M9-3: both approve dialogs say the same thing about email. M9-4: `heading` is the full path from the H1 (`api/app/rag/chunking.py`, separator " > "), so prefixing `doc_title` repeated it. **Frontend change:** the queue budget notice copy; `web/app/(app)/stats/page.tsx` and `web/app/(app)/reports/[week]/page.tsx` (caption); `web/components/stats/stats-charts.tsx` (summary); the money dialog's demo and test line; `web/components/ticket/citations.tsx` (source path); and their tests. **API note (not a design gate):** the weekly report markdown says "Approval rate (reply sent, of decided)" (`api/app/analytics/render.py`), and the stats and analytics model field descriptions say "Replies sent"; the same wording would keep them true. | design reviewer via orchestrator; decided by ui-ux-architect |
| D-53 | **Light, dark and system themes** (supersedes D-6). System is the default and follows `prefers-color-scheme` live; Light and Dark override it. Both themes have complete semantic token sets designed together and contrast-checked pair by pair (6.2, 6.3); dark is a tinted charcoal, not black and not an inversion. Review matrix expanded (12.5, D-65). Anti-pattern 20 rewritten. | The owner asked for "light/system/dark mode". D-6 had deferred dark mode because it doubles the review matrix and every contrast check | The cost D-6 named is paid here: every pair in 6.3 is listed for both themes, and the review matrix is expanded only where it matters (D-65). D-6's condition ("designed and checked, not inverted") is met. The skill's own anti-pattern "dark mode by default" (1.1) is respected: the default is System, not Dark. UI/UX Pro Max Quick Reference rules applied: `dark-mode-pairing`, `color-dark-mode`, `color-accessible-pairs`; style search "Dark Mode (OLED)" taken for `color-scheme` and high text contrast, rejected for pure black and neon (1.3). | owner request via orchestrator; decided by ui-ux-architect |
| D-54 | **Muted secondary: sage-slate neutrals** (supersedes D-2's "B2B Service ink neutrals" part and identity rule 1 "paper and ink"; the petrol accent of D-2 stands). The frame (`canvas`, `sidebar`) is sage-slate `#E9F1EE` / `#131917`; `muted` fills (`#E1EAE7` / `#242A28`) carry secondary buttons, segmented tracks, `Kbd` and neutral badges; work surfaces stay white (light) or a lighter charcoal (dark). OKLCH hue 172, chroma ≤ 0.013 | The owner: "use some mute color as a secondary, I do not want only white". Options: dusty blue, slate, sage, warm grey (v1) | Skill colour search "muted sage neutral calm" returned "Sage neutral + calm teal" (sage background with a teal accent), the closest dataset match to our petrol; "slate dusty blue professional" returned tinted-slate muted surfaces for B2B (1.3). Sage-slate (h 172) is analogous to petrol (h 210), so the frame and the accent read as one family and the accent still stands out by chroma (0.08 vs ≤ 0.013). Dusty blue was rejected because it sits next to the info tone (h 257) and would make "In progress" badges blend into the chrome. The warm signals (amber 72, orange 45, red 27) stay far from the cool frame in both themes, keeping identity rule 3. Success green (h 149) is 23° away but at ten times the chroma, and success is never colour-only. Muted is never used for text, status or the primary action (6.2). | ui-ux-architect |
| D-55 | **UI typeface Instrument Sans** (supersedes D-3 for the UI face; IBM Plex Mono stays for evidence). Self-hosted through `next/font/google` as one variable file. Because its default figures are proportional, `body` sets `tabular-nums` globally and running prose switches to `proportional-nums` (7.3) | "As modern as possible": Plex Sans reads as a 2017 corporate face. Skill typography results: Plus Jakarta Sans (Enterprise SaaS, the design-system's pick), Fira, Outfit + Work Sans, Inter | Measured from the Google Fonts source files on 2026-12-12 (the dataset has no OpenType data): Instrument Sans, Onest, Figtree and Schibsted Grotesk have a `tnum` feature, Hanken Grotesk has none, Plex Sans has tabular default figures. Width of the UI sample "Daily AI budget used up until 00:00 UTC. Needs approval Refund policy" at 14 px: Figtree 444, Hanken 443, Plex 446, **Instrument 456**, Schibsted 462, Onest 467 px. Instrument Sans: contemporary, crisp, variable, x-height equal to Plex (0.51 em), only 2.3% wider, not another product's signature face. Rejected: Plus Jakarta Sans and Inter (the default faces of AI-template dashboards), Geist (Vercel's signature, section 4), Onest and Schibsted (widest; the one-line notices of D-45 and D-52 would wrap sooner), Hanken (no tabular figures), Figtree (rounder, friendlier than the calm, accountable tone of section 2). Risk accepted: D-45 and D-52 notices may wrap at the edge widths; both already allow wrapping. Latin only: Cyrillic and Greek fall back to the system face (7.1). | ui-ux-architect |
| D-56 | **Display type scale enlarged**: `text-title` 20/28, `text-page` 24/32, `text-metric` 28/36 weight 600, negative tracking on headings (7.2). Caption, small, body and prose unchanged | Modern product UIs use larger, calmer titles and numbers; the operator density (D-7) must not drop | Only the three display roles change, so dense rows, tables and controls keep their size. KPI values at weight 600 match the heading weight (no new weight; 700 stays unused). | ui-ux-architect |
| D-57 | **Softer shapes and resting elevation**: `radius-md` 6 → 8 px, `radius-lg` 8 → 12 px, new `radius-xl` 16 px (dialogs, sign-in panel); new `shadow-xs` on work surfaces resting on the frame; shadow colours per theme (9.2, 9.3). Supersedes 9.3's "the interface is flat" | v1 was flat (borders only) by design; the owner wants modern | Skill style search "Soft UI Evolution": subtle depth, softer multi-layer shadows, radius 8 to 12 px, a11y risk low (1.3). Swiss minimalism stays the base (D-1). Shadows never carry meaning (forced colors drops them); hover never adds elevation (D-13 stands); no pills (anti-pattern 3). Dark mode shows elevation by lightness plus a 1 px border because shadows are weak on dark backgrounds. | ui-ux-architect |
| D-58 | **Frame and inset work panel**: the sidebar loses its right border and shares the `canvas` colour; at >= 1024 px the queue and ticket sit in one inset `surface` panel (8 px frame gap, `radius-lg`, `shadow-xs`); stats, reports and test email keep the page on `canvas` with `surface` cards. The current nav item becomes a raised white item with the `indicator` bar (12.1, 12.2) | v1: sidebar on canvas with a line, full-bleed white work area. On the new sage frame, v1's current-item tint (`petrol-50`) is 1.05:1 against the canvas | Gives the "not only white" request its main expression without tinting reading surfaces. Costs 8 px per side at >= 1024 px; the queue widths (384/420 px) are unchanged, so the detail column gives up 8 px. Below 1024 px nothing is inset (density on small screens). Selection stays non-colour: raised fill + `shadow-xs` + 2 px bar + `aria-current`. | ui-ux-architect |
| D-59 | **Secondary buttons use the muted fill with a `line-strong` border** instead of a white fill with a 3:1 `line-control` border (14.4). Inputs, checkboxes, radios and the selected segment keep `line-control` (3:1) | WCAG 1.4.11 vs the modern look (heavy dark outlines on every secondary button read as dated) | WCAG 1.4.11 asks for 3:1 only for the visual information *needed to identify* a component; a button's visible text label identifies it, so its boundary may be decorative. An empty input has no such label inside it, so fields keep the 3:1 border. The skill's Quick Reference `state-clarity` is kept: hover and pressed are distinct fills (`muted-hover`, `muted-pressed`) plus the focus outline. This is a deliberate trade-off and the design reviewer may challenge it on real screenshots; fallback if they do: `border-line-control` on secondary buttons, nothing else changes. | ui-ux-architect |
| D-60 | **Segmented control with a raised thumb**: `muted` track, selected segment `surface-raised` + 1 px `line-control` + `shadow-xs` + weight 500 (14.15). Supersedes v1's `accent-muted` selected fill | v1's selected fill (`#D5EAEC` on white, 1.2:1) carried selection with tint and weight only | The thumb's border is 3:1 against the track in both themes (3.19 light, 3.11 dark), so selection is a measurable boundary, not just a tint. Petrol is kept for action and focus only (identity rule 2). | ui-ux-architect |
| D-61 | **Theme implementation**: `light-dark()` colour pairs in `@theme`, `color-scheme` set from `<html data-theme>`, the attribute rendered on the server from the `sc-theme` cookie, a native-radio segmented switch in the sidebar footer, the drawer and the sign-in page, no inline script, no `next-themes`, no `dark:` colour utilities in components (11.1, 12.5). New tokens `fg-on-accent` and `fg-on-danger` replace `fg-inverse` on fills; `indicator` carries selection bars | Skill `--stack shadcn` result: complete `:root` and `.dark` schemes with `@theme inline`; `--stack html-tailwind`: `dark:` prefixes. Next.js stack searches for theme flash returned no match (1.3) | Complete schemes: kept. The `.dark` class block: replaced by `light-dark()` + `color-scheme`, because then System needs no JavaScript and no duplicated `@media (prefers-color-scheme: dark)` copy of every token, native controls follow the theme, and the first paint is right without a blocking script. `dark:` per component would be one-off colours (rule 3 of the design workflow). `fg-inverse` could not stay on the primary button: in dark mode the tooltip chip is light, so "inverse" text is dark, while button text stays white. `indicator`: the dark accent fill is 2.54:1 on the dark selected row, below 3:1. Browser floor: `light-dark()` is Baseline 2024; acceptable for an internal operator dashboard. Open verification items for the engineer are listed at the end of 11.1. | ui-ux-architect (stack conflict recorded) |
| D-62 | **Selection, link and focus colours split by role in dark mode**: accent fill `#147684` (white text 5.31:1); links, focus ring and indicator `#78CDDC` (9.3:1 on the surface) | One petrol value cannot be both a white-text button fill and a 3:1 mark on dark surfaces | Two roles, two tokens (`accent` vs `fg-accent`/`focus`/`indicator`); in light mode they keep v1's values. | ui-ux-architect |
| D-63 | **Demo banner restyled** with `banner-bg` / `banner-fg` (sage-800 / ink-700 strip, 12.05 / 11.52:1). Copy, height, grow, no-dismiss and the attention variant (D-49, D-51) unchanged | v1's `neutral-bg` strip would almost disappear against the new sage frame | A dark, quiet strip reads as a system notice in both themes without borrowing a signal colour (the misconfiguration state keeps the attention tone, so the two states stay distinct). | ui-ux-architect |
| D-64 | **Approval slip header band** in the risk tone's `-bg`, separated by the tone's `-line` (14.6) | D-18 put Frontend Design's boldness on the slip; v2's softer surfaces make the 4 px rule alone quieter than before | The slip stays the one bold element. Text on the band is `fg` (12.5 to 15.8:1), and the risk is still named in words and carried by the rule, so colour is never the only signal. | ui-ux-architect |
| D-65 | **Design review matrix for themes**: light at 375/768/1280/1440 for every route; dark at all four widths for `/sign-in`, `/inbox` and an awaiting-approval money ticket, at 375 and 1440 for the other routes; plus one no-cookie run with `prefers-color-scheme: dark` emulated to prove System and the no-flash first paint. Screenshot names carry the theme (12.5) | CLAUDE.md design workflow rule 4 names four widths; D-6 worried that dark doubles everything | Full coverage where the money decision happens and where first impressions are made; spot checks elsewhere, because the same tokens drive every route. The reviewer may widen it. | ui-ux-architect |
| D-66 | **Accepted.** `min-h-app` utility (`min-height: calc(100dvh - var(--banner-height, 0px))`) for the inset-panel frame at 1024 to 1279 px (sections 8, 12.2) | v2's 12.2 asked for "a minimum height of `h-app` minus the frame gap", which can only be written with an arbitrary `calc` (anti-pattern 7) | Same pattern as `h-app`: the frame takes the minimum height and keeps its 8 px padding, the panel fills it. 12.2 reworded to say so. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-67 | **Adjusted.** Segmented tracks are 32 px (`min-h-control`) with 26 px segments, everywhere including the theme switch; 44 px segments on coarse pointers (14.15, 12.5) | v2 said "28 to 32 px" and gave the theme switch `control-sm` (28 px), leaving 22 px segments, below the 24 px minimum target; the build used a 30 px track with 24 px segments | The engineer was right that 28 px fails WCAG 2.5.8 (accessibility outranks the 2 px). 32 px instead of 30 px: it is the named control height, so segmented controls line up with the buttons and inputs beside them, and 26 px segments keep a margin above 24 px rather than sitting exactly on it. **Frontend change:** add `min-h-control` to `segmentTrackClasses` in `web/components/ui/segmented.tsx` (a minimum, so coarse-pointer segments can still grow the track); the track stays a flex row with the default `items-stretch`, so segments fill 26 px; the segment's `min-h-6` stays as the floor. The theme switch reuses the same classes. | frontend engineer via orchestrator; decided by ui-ux-architect |
| D-68 | **Confirmed with a pressed state.** Ghost buttons on `surface-raised` (dialog close, toast dismiss, any ghost inside a dialog, popover or drawer) hover on `muted` and press on `muted-hover`; icon-only ghosts switch the icon to `fg` on hover (14.4) | In dark mode `surface-hover` and `surface-raised` are the same value (ink-800), so the v2 hover was invisible inside dialogs and toasts; the build switched those two buttons to `hover:bg-muted` | `muted` is visible on raised surfaces in both themes (1.23:1 light, 1.08:1 dark, the same order as `surface-hover` on `surface`: 1.09 / 1.07), and the hover is not tint-only because the icon also darkens or lightens to `fg` (icon on `muted` 3.83 / 4.73:1; `fg-secondary` on `muted` 7.46 / 8.68:1, 6.3). No new token: the rule is "hover by the surface you sit on". **Frontend change:** add `active:bg-muted-hover` to the dialog close button (`web/components/ui/dialog.tsx`) and the toast dismiss button (`web/components/shell/toasts.tsx`); any future ghost on a raised surface uses `hover:bg-muted hover:text-fg active:bg-muted-hover`. | frontend engineer via orchestrator; decided by ui-ux-architect |
| D-69 | **The frame shows below 1024 px too** (adjusts D-58 and 12.1's "no inset panel below 1024 px"): each page has a header block on `canvas` and its working content in an inset `surface` panel with an 8 px frame gap. Inbox: header block = h1, view, search, filters, notices; panel = the list. Ticket: header block = ticket header and test/demo notice; panel = all sections. The decision bar is unchanged (12.1, 13, 14.0) | Design review T-5 (eb2f475): at 375 and 768 px light mode read "mostly white", against the owner's explicit request. Options weighed: header on canvas with a full-bleed list (reviewer's example); a tinted queue column; queue rows on canvas; the inset panel | The inset panel uses the same rule as desktop ("the frame is tinted; anything you read or act on is a surface on it"), so the two layouts read as one product, and the sage shows on every side of the content, not only above it. A full-bleed white list below a tinted header still fills most of a phone screen with white. Rows on canvas were rejected because rows are acted on and selected (the selected-row tint and hover are designed for `surface`). Cost: 16 px of width; the D-46 overflow rules already cover it. The sticky decision bar stays full-width (`surface`), so nothing about the money flow or focus-not-obscured changes. **Frontend change:** queue routes below `lg`: the queue header block and the ticket header on `bg-canvas` (drop their `bg-surface`), and the list and the ticket sections wrapped in `mx-2 mb-2 rounded-lg border border-line bg-surface shadow-xs` (ticket panel inner padding `p-4 md:p-6`); at `lg` and up the existing inset panel applies unchanged. | design reviewer via orchestrator; decided by ui-ux-architect |
| D-70 | **Forced-colours styling for segmented controls**: unselected segments `border-color: Canvas`; the selected segment `forced-color-adjust: none` with `Highlight` fill, `HighlightText` text and `Highlight` border; its focus ring `HighlightText` (14.15) | Design review T-4: in Windows High Contrast every segment got a visible box and the selected one differed only by weight, undoing D-60 | Highlight/HighlightText is the platform's own "selected" signal, so the state is unmistakable in any high-contrast theme while respecting the user's colours. System colour keywords are honoured in forced-colours mode, so this is safe. **Frontend change:** add a `segment` class to the base string of `segmentClasses` in `web/components/ui/segmented.tsx`, and define in `web/app/globals.css` (`@layer components`): `@media (forced-colors: active) { .segment { border-color: Canvas; } .segment:is([aria-current="page"], [aria-pressed="true"], :has(input:checked)) { forced-color-adjust: none; background-color: Highlight; color: HighlightText; border-color: Highlight; } .segment:is([aria-current="page"], [aria-pressed="true"], :has(input:checked)):is(:focus-visible, :has(:focus-visible)) { outline-color: HighlightText; } }`. Confirm the theme-switch labels and the stats/chart toggles carry the class. | design reviewer via orchestrator; decided by ui-ux-architect |
| D-71 | **Queue view tabs use compact 8 px segment padding** (`px-2`) at every width where they show; all other segmented controls keep 12 px (14.15) | Design review T-3: the tabs wrapped to three rows at 1280 px (section 13 says two), pushing the queue down about 26 px. The reviewer suggested 10 px padding or smaller labels | 10 px is not on the spacing scale (section 8), and `text-caption` labels would put navigation text at 12 px. Measured: 8 px padding gives two rows at 1280 and 1440 px with 18 px to spare. **Frontend change:** a `compact` option on `segmentClasses` (`px-2` instead of `px-3`) used only by the queue view tabs in `web/components/queue/queue-pane.tsx`. | design reviewer via orchestrator; decided by ui-ux-architect |
| D-72 | **Confirmed.** The theme switch rewrites the `theme-color` meta tags in `applyTheme` (one tag for Light or Dark, two media-query tags for System), from the same constant as `generateViewport` (12.5 step 4) | Design review T-2: mobile browser chrome kept the old theme's colour after switching, until a full reload | The browser toolbar is part of the themed surface on phones; it must follow the switch at once. **Frontend change:** in `applyTheme` (`web/lib/theme.ts`), remove all `meta[name="theme-color"]` and insert the new tag(s) from `THEME_COLOR`; add a unit or Playwright check that switching to Dark leaves exactly one tag with `#131917`. | design reviewer via orchestrator; confirmed by ui-ux-architect |
| D-73 | **Accepted.** The D-70 forced-colours rules for `.segment` are an unlayered block at the end of `globals.css`, not in `@layer components` (14.15) | As specified, the layered rule lost to the segments' colour utilities (utilities layer), and the forced-colours e2e test failed | Unlayered styles beat every cascade layer, and the block applies only under `forced-colors: active`, so it cannot leak into normal rendering. It stays the one place for these rules. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-74 | **Accepted.** D-72 as built (0e1a183): `applyTheme` moves React's server-rendered `theme-color` tags into a detached holder instead of deleting them, and inserts the new ones (12.5 step 4). **Updated by D-76:** it moves every existing tag, its own included, to the holder and deletes none. Known side effect: React may re-insert its tags after ours (after a refresh or a client navigation), so tags can repeat; ours come first and win | Deleting React-owned head nodes makes React throw when it later unmounts them | Correct behaviour wins over tidy markup: duplicated tags carry the same colour (or the matching media pair), so browsers show the right toolbar colour either way. Tests must assert the effective colour per scheme, not an exact tag count after a refresh; the "exactly one tag after switching to Dark" check from D-72 still applies without a refresh. | frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-75 | **Adjusted.** Below 1024 px, header blocks on `canvas` align with the content inside the panel below them: inbox header block and its notices `px-6`; ticket header `px-6 md:px-8` (12.1) | The build used the page gutter (16 / 24 px), so the ticket header sat 9 px left of the panel's text (8 px gap + 1 px border + 16 or 24 px padding = 25 / 33 px) | One left text edge per screen is the cheapest way to make the inset layout look deliberate; 24 and 32 px are on the spacing scale and land within 1 px of the panel text. **Frontend change:** `web/components/queue/queue-pane.tsx`: the queue header block `px-4 md:px-6 … xl:px-4` → `px-6 … xl:px-4`, and the budget, failed-replies and orientation notices `px-4` → `px-6 lg:px-4`; the ticket header block below `lg` (in `web/components/ticket/ticket-column.tsx` or wherever it now wraps the header) uses `px-6 md:px-8`, keeping its current padding at `lg` and up; the matching skeletons in `tickets/[id]/loading.tsx` and `ticket-not-found.tsx` follow. Check at 320, 375 and 768 px that the header text and the first line inside the panel share one left edge. | frontend engineer via orchestrator; decided by ui-ux-architect |
| D-75a | **Accepted residue (32d0072).** Below `lg`, inbox row text starts 3 px right of the header text (8 gap + 1 border + 2 px selection border + 16 padding = 27 vs 24) | Closing it needs an off-scale value (for example 14 px row padding) | The 2 px selection border belongs to the row (9.1) and the same 2 px offset already exists inside the panel at `lg` and up; the ticket header aligns within 1 px. No change. | orchestrator; agreed by ui-ux-architect |
| D-76 | **Accepted, spec extended** (7de9f96, after code review): (1) every theme-color tag, React's or the switch's, is moved to the detached holder, none deleted; the first matching tag (the switch's) wins, and tests assert that tag's colour per scheme; `<meta name="color-scheme">` is not rewritten. (2) Cross-tab rule: a server re-render whose theme equals the `sc-theme` cookie but differs from the shown theme is adopted (radios, `data-theme`, theme-color) without writing the cookie; one that disagrees with the cookie is ignored as stale (12.5) | Code review: React can adopt the switch's own tags and throw when they are removed, and a second tab could leave a tab showing a theme the cookie no longer holds | (1) Removing nothing is the only DOM-safe option; first-match semantics make the extra tags inert. CSS `color-scheme` already governs rendering, so the meta tag would add nothing. (2) The cookie is the single source of truth; adopting only cookie-confirmed renders keeps an in-flight stale render from undoing the user's latest click, and not writing the cookie avoids two tabs overwriting each other. No polling: cross-tab sync on the next refresh (full reload or `router.refresh()` after a server action; client navigation does not re-render the layouts) is enough for a display preference. **Known gap, fixed (9a51f27):** the switch compared the new server value with the previous server value, so a tab that had switched locally stayed on its choice when another tab set its original server value; it now compares with the theme it shows, after every render. A stale render React already wrote to `<html data-theme>` is undone (re-assert, follow-up to 9a51f27). | code reviewer and frontend engineer via orchestrator; accepted by ui-ux-architect |
| D-77 | **Never-emailed copy names the ticket by its source**, one noun per source: `test_form` "Test ticket", `demo` "Demo ticket", `eval` "Eval ticket". Decision bar helper "{Noun}: the reply will not be emailed."; quick and money dialog line "{Noun}: nothing is emailed."; Delivery `none` text "{Noun}: replies are never emailed."; approve toast "Approved. {Noun}, nothing was emailed." (14.7, 15.6, 16.2, 20.4; **updated by D-78:** the toast now uses a colon, "Approved. {Noun}: nothing was emailed.", and these tickets' edit labels say "save"). Header notices (21.3) and all `n8n` copy, email and demo mode, unchanged. Supersedes the "Test ticket" wording for `demo` and `eval` in D-52 M9-3 (row left as written) | Design review of e4e23ae, follow-up X-3, approved by the owner: a seeded `demo` ticket's header notice says "Demo ticket. Replies are never emailed." while the decision bar, dialogs, Delivery and toast say "Test ticket", so one screen names the same ticket two ways | The same ticket must be named the same way everywhere on the screen (general guidance, WCAG 3.2.4 Consistent Identification; the skill's `ux` search returned no verified match for copy terminology). The header notices already use the per-source noun, so the other strings follow them rather than the reverse. Only the noun changes; sentence shapes, the "Demo:" wording for n8n tickets in demo mode (D-49) and the dialog titles stay. Frontend change list: `web/lib/demo-copy.ts` takes the ticket source (not only a test/demo mode) for the helper, the dialog line and the toast; `web/components/ticket/delivery.tsx` uses the per-source noun for `reply_status = none`; one shared source-to-noun map (next to the notices in `web/lib/labels.ts`) instead of repeated literals; unit tests for all three sources in `demo-copy`, `delivery` and `money-dialog`, and the existing `test_form` strings keep passing. | ui-ux-architect |
| D-78 | **Remaining review follow-ups**, decided together. (1) **Y-1:** the approve toast for never-emailed tickets is "Approved. {Noun}: nothing was emailed." (colon, like the helper, dialog line and Delivery text; 20.4). (2) **Edit labels for never-emailed tickets** (`test_form`, `demo`, `eval`): the decision bar in edit mode says "Save edited reply", money tickets "Review and save…", and the money dialog's confirm in edit mode says "Save edited reply", the same labels as demo mode (D-50); email tickets (`n8n`, not demo mode) keep "Send edited reply" / "Review and send…" (14.7, 15.6). (3) **T-6:** notices lose the 4 px left rule; they get a full 1 px `{tone}-line` border on all sides (`border border-{tone}-line`), `{tone}-bg` fill, `radius-lg`, and the `{tone}-icon` icon carries the tone with the words; the 4 px rule stays only on the approval slip (9.1, 14.0, 14.14, 22.5, anti-pattern 25). (4) **X-2:** the theme switch's after-render check (`follow` and `reassert`) runs in `useLayoutEffect`, so a stale theme is never painted (12.5). (5) **X-1:** stays as documented in 12.5 (a tab may adopt the cookie's theme on any client re-render, always the user's latest choice); no change. (6) **T-7:** Instrument Sans stays (D-55's measured reasons: tabular figures, width, x-height); no change. (7) **Two more "send" strings on never-emailed tickets** (`test_form`, `demo`, `eval`, and `n8n` in demo mode): the edited-reply helper on decided tickets is "Edited by {decided_by} before approval." (without a name: "Edited before approval.") (16.5), and the empty-edit error is "Write a reply before saving, or cancel the edit." (14.7). Email tickets outside demo mode keep "Edited by {decided_by} before sending." / "Edited before sending." and "Write a reply before sending, or cancel the edit." (Implementation note: the `SendMode` kinds were renamed when this was built: `demo` → `public_demo`, `test` → `never_emailed`. "Emailed" for the edited-reply helper means an email ticket whose reply was queued or attempted (any `reply_status` other than `none`): `replyWasEmailed`.) | Design review sections 15.7 (T-6, T-7), 17.5 (X-1, X-2) and 18.4 (Y-1), all optional; the owner asked for every remaining review fix. Items 2 and 7 found by the orchestrator and the architect: after D-77 a test, demo or eval ticket said "nothing is emailed" in its helper and dialog line, but its edit button still said "Send edited reply" | (1) One sentence shape for the same fact everywhere on the screen (WCAG 3.2.4; general guidance, the skill's search found no verified match). (2) A button label must say what happens; nothing is sent, so "send" is false, and the same function already says "Save edited reply" in demo mode, so the two never-emailed paths now share one label (WCAG 3.2.4; general guidance, 1.4). (7) Same reason as (2): the helper and the error must not claim a send that never happens. "Before approval" is true for every edited ticket, but email tickets keep "before sending" because there it is also true and more concrete; the error's "saving" matches the "Save edited reply" button the user just pressed. (3) The skill's **Color Only** row (1.4) asks for icon or text in addition to colour; the icon (3.83 to 6.90:1 on its tint, 6.3) and the words carry the tone, so the rule was redundant decoration, and a heavy edge on every notice diluted the slip's signature. The tone border is 1.09 to 2.19:1 (recorded as decorative in 6.3): a notice is not a control, so WCAG 1.4.11 needs no boundary. Forced colours: no override; the border paints in the text colour and the icon through `currentColor`, which is as much as the rule ever gave there. The reviewer's other option (square the left corners where a rule stays) was not taken: it keeps the side-tab and adds a second corner style. The slip keeps its rule and its 12 px corners unchanged. (4) The skill's React row **Hydration No Flicker** ("don't use useEffect causing flash", 1.4); an inline script stays out (D-61), so a layout effect is the pre-paint slot. **Frontend change list:** `web/lib/demo-copy.ts`: `decisionBarCopy` returns the save labels when `mode.kind` is `demo` **or** `test` (only `email` keeps the send labels); `moneyConfirmLabel(mode, true)` returns "Save edited reply" for `demo` and `test`; `approvedToast` uses `` `Approved. ${noun}: nothing was emailed.` ``. `web/components/ui/notice.tsx`: drop `border-l-4` and `t.rule` from the full notice (classes become `flex gap-3 rounded-lg border px-4 py-3` + `t.bg` + `t.line`) and update its doc comment; remove the now unused `rule` field from `TONE_CLASSES` in `web/components/ui/tone.ts` (the slip keeps its own `border-l-{danger,money,attention}-rule` classes). `web/components/shell/theme-switch.tsx`: `useEffect` → `useLayoutEffect` for the after-render check (React 19 does not warn about it during server rendering; if a warning appears, keep the component client-only as it is). Tests: `web/tests/unit/demo-copy.test.tsx` (the D-77 `it.each` expects "Save edited reply" from `moneyConfirmLabel(mode, true)` and the colon toast for all three sources and both demo settings; add edit-mode `decisionBarCopy` expectations for `test` sources, "Save edited reply" and "Review and save…"; the `test_form` toast expectation in "the approve toast follows the returned reply_status" becomes "Approved. Test ticket: nothing was emailed."; the email expectations stay); `web/tests/unit/money-dialog.test.tsx` keeps "Send edited reply" (its default mode is `email`), and gains one case with a `test` mode expecting "Save edited reply"; `web/tests/e2e/decisions.spec.ts` uses `test_form` tickets, so "money-edit" clicks "Review and save…" then "Save edited reply" in the dialog, and "edit and send" clicks "Save edited reply" (rename the test to "edit and save"); no e2e reads the never-emailed toast text today (checked), so the colon needs no e2e change. For (7): `web/lib/reply-heading.ts`: `replyPresentation` takes whether the ticket is emailed (for example `emailed: boolean`, computed by the caller as `sendMode(ticket.source, demoMode).kind === "email"`) and picks "before sending" or "before approval" in the `edit` branch; `web/components/ticket/ticket-workspace.tsx` passes it at the `replyPresentation(ticket)` call (line ~468) and, in `submit`, uses `mode.kind === "email"` to pick "Write a reply before sending, or cancel the edit." or "Write a reply before saving, or cancel the edit." (line ~214; better as a small function in `web/lib/demo-copy.ts` next to the labels, so it is unit-tested). Tests: `web/tests/unit/reply-heading.test.ts` keeps "Edited by Dana Reviewer before sending." for an emailed ticket and adds "Edited by Dana Reviewer before approval." and "Edited before approval." for a never-emailed one; `web/tests/unit/demo-copy.test.tsx` covers the error for `email`, `demo` and all three `test` sources; `web/tests/e2e/decisions.spec.ts` "edit and send" (a `test_form` ticket) expects `` `Edited by ${OPERATOR} before approval.` `` at line ~135. A unit or e2e check that a full notice has no `border-l-4` class is optional; the reviewer checks it visually. | design reviewer via orchestrator (items 1, 3 to 6), orchestrator (item 2); decided by ui-ux-architect |
| D-79 | **Per-ticket agent trace** (14.17): one collapsible h2 section "Agent trace" **replaces** "Cost and usage" and "Agent steps" (12.3, 21.3). It sits at the end of the **main column** in both layouts (no longer in the rail). Inside: totals from `trace.totals`, each run (h3 "Run {n} · Processing / Reprocessing / After the decision") with a run summary sentence and an `<ol>` of steps, each row = label + status words + a span bar on a track scaled to that run + duration as text; steps with calls disclose their LLM attempts (purpose, attempt n, model used vs requested, status, fallback, mock, latency, tokens, cost) and tool calls; then calls without a step, then "What the agent looked up" (the old tool inputs and results, from `ticket.tool_calls`). Loaded server-side as a Suspense slot through the BFF (`getTicketTrace` in `web/lib/server/data.ts`), refreshed by the page's existing processing poll and post-decision refresh; no route handler, no own polling. New tokens `trace-*` (aliases), `--size-trace-label`, `--size-trace-value`, `--container-trace`, utilities `grid-cols-trace`, `grid-cols-trace-narrow`, a `.trace-bar` / `.trace-track` forced-colours rule | (a) Replace, extend or sit beside "Cost and usage"? Beside would show tokens and cost twice from two sources (`llm_usage` and `trace.totals`) that could differ during processing. (b) The evidence rail (320 px) is too narrow for a waterfall with text, while 12.3 put usage in the rail. (c) The skill's chart data has a "Waterfall Chart" with red/green colours, but it is a cumulative financial chart (1.5). (d) Client fetch through a new `/api/tickets/[id]/trace` route handler (load only on expand) vs a Server Component slot (always loaded). (e) A table would give column headers, but a 4-column table does not fit 375 px without sideways scrolling. (f) The trace stores no tool inputs or results, which "Agent steps" showed | (a) **Replace**: one section, one source (`trace.totals`), so the header and body never disagree; the old tool content survives as a nested disclosure, labelled as coming from the latest run. (b) Main column: the trace is diagnostic and collapsed, so its place at the end of the reading column costs nothing, and 480 px+ is available from 768 px up. (c) Only the skill's accessibility fallback (text equivalent plus summary) and the bar chart's "direct labels, not colour alone" were used; colours are tokens with 3:1 on the track in both themes (6.3). (d) **Server Component slot**: follows 26's architecture (Server Components for reads), needs no client data layer, refreshes in step with the ticket while it is processing (the live view operators want), and streams behind Suspense so the ticket never waits (skill: Next.js streaming row). The extra API read per render is small; revisit with a route handler only if the trace endpoint becomes slow. (e) An ordered list with grid rows and text in every row is the table equivalent; below 480 px rows stack instead of scrolling (skill: Table Handling). (f) The ticket's `tool_calls` fill the gap without an API change. **Frontend change list:** `web/lib/schemas.ts` (`ticketTrace` zod schema; unknown enum strings allowed); `web/lib/server/data.ts` (`getTicketTrace`); `web/app/(app)/(queue)/tickets/[id]/page.tsx` (Suspense `trace` slot with an async server loader, passing `ticket.status` and `ticket.tool_calls`); `web/components/ticket/trace.tsx` (new: `AgentTrace`, `AgentTraceSkeleton`, error state; pure helpers for geometry, run summary and meta in `web/lib/trace.ts`); `web/components/ticket/ticket-workspace.tsx` (take the `trace` slot; render it after `delivery` in both layouts, before `barNotice`; remove `usage` and `steps` from the rail and the column); `web/components/ticket/usage.tsx` (delete `CostAndUsage`; move `AgentSteps` into the trace as "What the agent looked up"); `web/lib/format.ts` (`formatTraceDuration`); `web/lib/labels.ts` (step, run-kind and purpose labels); `web/app/globals.css` (the tokens, sizes, container, two grid utilities, and the forced-colours rule in the unlayered block, D-73). Tests: vitest for geometry (zero-length run, running run, offsets past the end), duration format, run summary, meta and cost wording (known, unknown, lower bound), and the old-ticket fallback; Playwright: the section at 375 and 1440 px, open on a failed ticket, keyboard toggling, forced colours (bars visible). **Backend:** no change required. Optional: `known_cost_usd` in `TraceTotals` (G-17). | orchestrator request; decided by ui-ux-architect |
| D-80 | **Agent trace follow-ups** (design review of acea0fb, TR-1 to TR-11, and the code review), all in 14.17. (1) **TR-1 running step** (API 2dffc28: `status` `running`, `duration_ms` null): duration cell `CircleNotch` (static) + "Running"; hollow bar (1 px `trace-bar` border, no fill) from its offset to the run's end as of the last refresh, using a server-stamped `renderedAt`; no animation; excluded from slowest and highest cost; run summary "{n} steps finished so far. {label} is running."; counts end "so far". A running step on a ticket that is no longer working reads "Did not finish". (2) **TR-2:** "LLM call" = one request (attempt 1), "attempt" = every try; header, totals and step meta count calls; totals caption "{n} attempts, retries included"; the detail list is "LLM attempts". (3) **TR-3:** attempt with null cost, no tokens and a non-ok status → "no charge recorded"; null cost with tokens or status ok → "unknown price" (the API's `unknown_cost`). (4) **TR-4 and code review:** "Did not finish" covers a `running` run on a ticket that is not working and a `failed` run or step with `error_type` "Abandoned"; duration "No end recorded"; summary "{n} steps recorded before it stopped." (5) **TR-5:** meta lines are nowrap items with an `aria-hidden` " ·" and a visually hidden ","; at `@trace` the meta and status lines span label and track. (6) **TR-6:** step meta adds "{n} failed tool calls" (attention, `Warning`) next to "{n} failed attempts". (7) **TR-7:** a successful "Try again" focuses the "Agent trace" toggle (one-shot flag); a failed one focuses the new "Try again". (8) **TR-8 (app-wide `formatUsd`):** 0 < cost < $0.00005 → "<$0.0001"; as a lower bound "more than $0". (9) **TR-9:** untraced groups "{Step label} step" / "{Purpose} · outside the agent". (10) **TR-10:** new `timeout` failure kind; trace copy "The API took too long to answer."; other screens map it to their unreachable copy. (11) **TR-11:** Tab order sentence follows the DOM ("Show/Hide earlier runs" right after the section toggle). Code review: step cost and highest cost honour unknown prices ("at least {cost}", "cost unknown", "Highest known cost: …. Price unknown for: …."); totals use `known_cost_usd`; "LLM time" "None" with no attempts; "No runs yet" only when there are no runs, no LLM calls and no untraced lookups (else "{n} lookups · no timeline"); a local `TraceErrorBoundary` shows the trace error notice with "Part of the trace could not be shown." | (a) The reviewer proposed a bar from the step's offset to the run's current end; the client has no trustworthy "now" (clock skew, and a ticking client clock would be motion and drift between polls). (b) The coordinator suggested "Running…" with an ellipsis; the run badge already says "Running", and in this product an ellipsis marks a button that opens a dialog (14.7). (c) TR-2 offered a caption or renaming the totals to "LLM attempts"; renaming would make the header disagree with the step meta and with the old "Cost and usage" vocabulary. (d) TR-3 offered "$0.00" or "no charge recorded". (e) TR-5's separators: CSS-only separators are not spoken | (a) Server-stamped `renderedAt` with a scale clamped to every known end: the bar is true as of the data shown and moves only when the data does; hollow shape says "not final" without colour or motion (skill: Progress Indicators, Excessive Motion, 1.5). (b) "Running" without an ellipsis, same word as the badge. (c) "Call" keeps its meaning everywhere and "attempt" is added where retries exist; the caption keeps the attempt count visible in the totals. (d) "no charge recorded": "$0.00" would read as a priced call; the words match the API's rule and the $0 in the totals. (e) Real text separators, hidden or spoken as needed, with nowrap items so a line never starts with "·" (general guidance; no skill match for separators). **Frontend change list:** `web/lib/schemas.ts` (step status `running`, nullable step `duration_ms`, `known_cost_usd` used; a fixture test with a running step); `web/lib/server/api.ts` (`timeout` kind) and `web/lib/error-copy.ts` (map `timeout` to the unreachable copy outside the trace); the trace loader in `tickets/[id]/page.tsx` (returns `renderedAt`, maps `timeout`); `web/lib/trace.ts` (calls vs attempts counting; `runScale`/`barGeometry` for running steps with `renderedAt`; `runSummary` variants: running, did not finish, Abandoned, unknown prices; `stepMeta` order, failed tool calls, step cost wording; `runStatusView`/`runDuration` for Abandoned and did not finish; `traceMeta` "LLM calls" = calls, lookups-only old ticket, "No runs yet" condition; `purposeGroupLabel` "{Step} step"; attempt cost "no charge recorded"); `web/lib/format.ts` (`formatUsd` "<$0.0001"; lower bound "more than $0"); `web/components/ticket/trace.tsx` (running row and hollow bar, meta items with separators, meta/status row spanning at `@trace`, "LLM attempts" list label, "LLM time" "None", `TraceErrorBoundary`, "Try again" focus flag, timeout and render-error copy); `web/app/globals.css` (`.trace-bar-running` border and its forced-colours rule). Tests: vitest for each `lib/trace.ts` variant above, `formatUsd` below $0.00005, the schema with the 2dffc28 example; Playwright: a processing ticket against the 2dffc28 API (running row, no error notice), focus after "Try again", meta wrapping at 768 px. **Backend:** none (G-17 done in 2dffc28). | design reviewer (TR-1 to TR-11) and code reviewer via orchestrator; decided by ui-ux-architect |
| D-81 | **Agent trace fix round 2** (design review 22 of fd9d4eb, CHANGES REQUESTED; TR-12 to TR-15, the engineer's two questions, plus orchestrator items), in 14.17 unless noted. (1) **TR-12 reflow (major, WCAG 1.4.10):** meta items are no longer `whitespace-nowrap`; the separator is U+00A0 + "·" right after the item's last character, so it stays with its last word and never starts a line; the rest of an item wraps; the meta line has `wrap-anywhere` and `min-w-0`, so model ids and other long tokens break anywhere when they do not fit; no sideways scroll and no clipped text at 320 px with every step expanded; a required Playwright check at 320 px ("Meta lines", "Responsive"). (2) **Engineer's questions, agreed in review 22.2:** (a) a running step's meta: "the first count ends with 'so far'", no other item repeats it; (b) a step that did not finish gets its paused tick at its start on the run's last known time scale (clamped to the track's end), never the live scale and never an invented end. (3) **TR-14:** while the ticket is working, "What the agent looked up" says "{n} tool calls · earlier run"; otherwise "latest run". (4) **TR-15:** the Did-not-finish step duration cell shows "No end" + visually hidden " recorded" (one line in 72 px); the run line keeps "No end recorded". (5) **TR-13 (in this branch; amends D-34, 20.1):** "Taking longer than usual", its elapsed time and the 30 s slow poll are timed from the processing start = later of `created_at` and `reprocessed_at`. (6) **Data loading corrected to the code:** the page starts `loadTrace` in parallel with the ticket read and passes the promise into the Suspense slot, which resolves to `{ result, renderedAt }`; new rule: when the trace has a `running` run but the ticket is not working, the slot reads the trace once more and renders that newer read, so a finished run never shows "Did not finish". (7) **Render-error boundary:** "Try again" sets the focus flag and refreshes; the boundary resets on the refreshed render (`resetKey` = new `renderedAt`), not locally; focus as for API errors (trace → "Agent trace" toggle; failure → new "Try again"; never `body`). (8) **Lower-bound costs app-wide** (Stats KPIs, the weekly report, the Stats models table, the trace) all use `formatUsdLowerBound`: "more than $0" below $0.00005, never "at least <$0.0001" (14.9, 14.17 "Number formats"). | (a) TR-12: D-80 made items nowrap so "·" never starts a line, which broke reflow; the reviewer offered dropping nowrap and joining last word + separator in a small nowrap span, plus `wrap-anywhere` on model ids. (b) TR-14: "previous run" vs "last finished run". (c) TR-15: accept two lines, or shorten. (d) TR-13: the reviewer suggested the latest run's `started_at` from the trace, or a new API field; marked non-blocking. (e) Item 6: the ticket and trace reads are separate snapshots; a trace read older than the ticket read made a just-finished run look abandoned. (f) Item 7: resetting the boundary on click re-renders the same throwing data. (g) The skill's `heading-line-balance` rule warns against blanket no-break spaces | (a) A no-break space before "·" gives the same guarantee with no extra span, and putting `wrap-anywhere` on the whole meta line covers every long token (model ids, error types, tool names), not just one field; `overflow-wrap: anywhere` breaks a word only when the word alone does not fit, so prose still wraps at spaces (skill: **Long Token Wrapping**, Tailwind **Long token resilience**, **Horizontal Scroll**, 1.5). Reflow outranks the "·" rule: in the one case where a single token is longer than the whole line, it breaks wherever it must. (g) One targeted no-break space per separator is not the blanket use that rule warns against. (b) "Earlier run": the ticket's `tool_calls` change only when a run commits, so during a live run they come from some earlier run, not necessarily the one just above (a failed run may have looked nothing up); "earlier" is always true and needs no run matching (general guidance, no skill match). (c) "No end" on one line, full words for screen readers: every other duration is one line, the status line already says "Did not finish" (skill: **Compact Label Overflow**). (d) `reprocessed_at` is already in the ticket the workspace holds; the trace is a separate Suspense slot that can fail or arrive late, and the notice must not depend on it; no API change (skill: **Loading Indicators**: no one threshold for every wait). Known limit: `process_pending --include-failed` retries do not set `reprocessed_at`. (e) One re-read started after the ticket read is enough, because a run and its ticket commit together (2dffc28); bounded to one, and its error shows as an error. (f) Reset on the refreshed render keeps the focused button on screen until data changes. **Frontend change list:** `web/components/ticket/trace.tsx` (`MetaItems`: no `whitespace-nowrap` on items, separator `" ·"` with no whitespace before it, `wrap-anywhere min-w-0` on the meta line; running-step meta "so far" on the first count only; Did-not-finish tick on the last known scale; duration cell "No end" + `sr-only` " recorded"; "earlier run" while `ticketStatus` is working; `TraceErrorBoundary` "Try again" sets the flag and calls `router.refresh()` without resetting; whichever of toggle or new "Try again" mounts first takes focus); `web/lib/trace.ts` (step meta "so far" placement; Did-not-finish geometry; looked-up meta); `web/app/(app)/(queue)/tickets/[id]/page.tsx` (`TraceSlot`: one re-read when a run is `running` and the ticket is not working); `web/components/ticket/ticket-workspace.tsx` (processing start = later of `created_at` and `reprocessed_at` for `isTakingLong`, the elapsed text and the poll delay); `web/app/(app)/stats/page.tsx`, `web/app/(app)/reports/[week]/page.tsx`, `web/components/stats/models-table.tsx` (replace `"at least " + formatUsd(…)` with `formatUsdLowerBound`). Tests: vitest for the meta separator text, the "so far" placement, the Did-not-finish tick geometry, "earlier run", the processing start, and `formatUsdLowerBound` on each lower-bound screen helper; Playwright at 320 px (14.17 "Responsive"), the re-read (a trace with a `running` run and a ticket that is not working renders the finished run when the second read has it), focus after "Try again" on the render-error boundary if it can be triggered in a test. **Backend:** none. | design reviewer (TR-12 to TR-15, review 22) and frontend engineer (two questions) via orchestrator; items 6 to 8 orchestrator; decided by ui-ux-architect |
| D-82 | **Cost axis ticks and y-axis gutter** (TR-16, design review 23, minor; branch `fix/trace-followups`), in 19.2. (1) **Accepted from the engineer's fix:** a separate tick formatter (`formatUsdTicks`) so axis ticks never read "<$0.0001"; the summary sentence, tooltips and table keep `formatUsd` with "<$0.0001" (D-80), because those are values and the ticks are gridline positions; the chart stays one `role="img"` described by its summary and the table view stays the text equivalent, so the change is visual only and adds no accessibility risk. The y-axis gutter grows with the longest label, max(44, 6 + 7 × characters) px (`axisGutter`), so "$0.0030" gets 55 px instead of being drawn past the panel edge; at 320 px a 9-character axis still leaves about 180 px of plot. (2) **Changed by the architect (conflict with the engineer's rule):** the engineer kept `formatUsd` labels whenever they were distinct and not "<$0.0001", and used the step's decimals only otherwise. "Distinct" is not "exact": a max of $0.10 a day gives ticks 0.025 / 0.05 / 0.075 labelled "$0.03, $0.05, $0.08", so the $0.025 gridline reads $0.03 (a wrong number on a realistic real-model axis), and a max of $0.0095 mixes precisions ("$0.0075" above "$0.01"), so right-aligned labels do not line up. Rule instead: zero is "$0.00"; every non-zero tick uses one precision `d` = max(`formatUsd`'s decimals for the smallest non-zero tick, 4 below a cent else 2; the step's own decimals). This is one code path (no "distinct" test needed: every tick is a multiple of the step and shows at least its decimals, so labels are exact and distinct by construction) and keeps every current normal-case label ($0.50 … $2.00; $0.0010 … $0.0030; the sub-$0.0001 labels). **Code change for the engineer:** in `formatUsdTicks`, drop the `plain` / `exact` / `Set` branch; take the first non-zero tick as the step, `digits = Math.max(step < 0.01 ? 4 : 2, decimalsOf(step))`, and format each non-zero tick with `formatUsdFixed(tick, digits)`, zero with `formatUsd(0)`; with no non-zero tick return `ticks.map(formatUsd)`. **Tests** (`web/tests/unit/cost-axis.test.ts`): the $0.02 case becomes "$0.00, $0.0050, $0.0100, $0.0150, $0.0200"; add $0.10 → "$0.00, $0.025, $0.050, $0.075, $0.100" and $0.0095 → "$0.00, $0.0025, $0.0050, $0.0075, $0.0100"; the many-magnitudes loop also asserts that each label parses back to its tick and that all non-zero labels have the same number of decimals. Gutter tests unchanged. (3) **Known limit:** the gutter estimates text width from the character count (7 px per character) instead of measuring it; it over-estimates at 12 px, but text-only zoom (without page zoom) can still outgrow it, as it could the old fixed 44 px. Skill: UI/UX Pro Max Quick Reference §10 (`axis-labels`, `axis-readability`, `number-formatting`, `screen-reader-summary`, `data-table`) and `ux` "Number Formatting"; the `chart` and `ux` searches for tick precision returned no matching row (retried once), so the precision rule is the architect's own. | design reviewer (TR-16, review 23) and frontend engineer via orchestrator; decided by ui-ux-architect |
| D-83 | **Document extraction in the dashboard** (contract `docs/design/document-extraction.md`, branch `feat/document-extraction`): new 14.18 "Documents" section, blocked decision bar (14.7), document reasons (16.3), test-form attachments (21.7), plus 1.6, 6.3 note, 8, 10, 12.3, 14.6, 14.17, 20.1, 20.3, 21.3, 22.4, 25, 26. (1) **Placement:** directly after Customer email in the main column in both layouts, not in the rail: documents are part of what the customer sent and are read first; blocking fields belong above the draft; the inline correction needs more than 320 px. (2) **Fields as definition lists on a subgrid, not a `<table>`:** the brief says "fields table"; a real table would need a sideways scroll at 320 px with an input inside it (skill "Table Handling" offers scroll or cards; cards are card-in-card), and switching a table's `display` by container query strips its semantics in some browsers. A `<dl>` per list, one grid with `subgrid` rows (like 19.2), reads as label / value pairs and stacks below `@fields`. (3) **Verdict words:** "Checks passed" / "Needs checking" / "Confirmed" / "Corrected" as badges with icons; "not checked" is one labelled group (`MinusCircle` + words) for Seller and Line items instead of a grey badge on every row (section 10: no icons in every row). The contract's word "sure" is never shown: the UI states that checks passed, never a confidence. (4) **Blocked approval:** the primary button is `aria-disabled` with a visible reason and a link to the first field, not native `disabled` (skill "Disabled States" asks for the disabled look; native `disabled` would drop it from the tab order and hide the reason; 14.4 already prefers explaining). `a` and clicks announce the reason. Edit and Reject stay. (5) **No bulk confirm** (skill "Bulk Actions" rejected, like bulk approve, 25 items 9 and 27); the one batch is the total-and-currency pair (revision 2). (6) **Focus** stays in the row after a save ("Change", or the field's `dt` after a reprocess); never auto-advances to the next field (25 item 10's spirit); no verified skill match, general guidance per 22.2. (7) **Edit mode:** a correction that reprocesses asks first ("Discard edits and correct"), because it replaces the draft being edited. (8) **`document_amount_mismatch` is a Money reason**, the other three are a new neutral Documents group with `Paperclip`. (9) **Test form:** samples always (titles and descriptions only from the API manifest), uploads only outside demo mode where demo = API or web flag, limits shown before any control, no drop zone (skill "Dragging Movements"), Server Action body limit raised (general Next.js guidance; no skill match). (10) **Another customer's order:** confirming needs "Confirm anyway" and a sentence saying what it does; revision 2 corrects that sentence to the API as built (the order stays out of the reply and the Security reason stays). (11) **Tokens:** no new colour tokens or pairs; new `--container-fields` (512 px), `--size-field-label` (144 px), `grid-cols-fields`, `grid-cols-fields-narrow`. (12) Searches recorded in **1.6**, not 1.5 as asked, because 1.5 already holds the trace searches. Contract questions for the backend owner were G-18 to G-22. **Revision 2 (2026-12-13, the API as built in f12d685; 14.7, 14.18, 20.1, 20.3, 21.3, 21.7, 25 item 27, 26, 1.6):** (a) **Batch confirm:** the API confirms one document's fields per request and reprocesses at most once. The UI batches only the **money pair**: Total and Currency of one document are one check unit when both block approval (or both are confirmed, for Change), with "Confirm total and currency" and one correction form with two inputs; every other request holds one field. Reason: an amount is not a money value without its currency, the API checks the total against the document's currency, and two requests could reprocess the ticket twice; batching anything else would be the "Confirm all" that (5) rejects. (b) **Reprocess prediction:** `willReprocess` mirrors the API's rule (a changed value, or confirming an unsure order number when the email stated none) for helper text, the edit-mode dialog (now "Discard your edits?" for any reprocessing save) and the budget pre-check; the answer's `reprocessing` is the truth (G-24). (c) **Reason copy uses `expected`** (order total, currency, email's order number, date window) with a fallback sentence for each; new copy for `currency_missing` and `order_unknown` (with an another-customer variant); `error_type` gets a cause sentence each; `detected_type` `unknown` gets words. (d) **Another customer's order:** the API keeps `order_email_mismatch` and withholds the order, so the sentence before "Confirm anyway" now says that, and that total, currency and date then need a person. (e) **Errors** map `detail.code` (never `message`); the 429 row is gone (this reprocess is outside the test form's caps); the decision 409 names the count from `detail.fields` and also covers saving an edited reply. (f) **Check history:** a collapsed "Check history" disclosure at the end of Documents lists every `history` event in words; the by-line keeps the latest check. (g) **Order section:** "Found through the order number on {file name}." from `found_by_document`, naming the file only when exactly one document matches. (h) **Test form:** limits and samples from `GET /dashboard/config` (binary MB, `accepted_types`, `uploads_allowed`, `sample_documents` with filename and content type, no page count); 422 mapped by `type` and `loc` (`demo_mode_upload`, `too_long`, `sample_id`, `filename`, `data_base64`). (i) Client validation now accepts exactly what the API accepts (comma decimals, 0 to 2 decimals, any three letters). (j) Missing fields cannot be added (`field_not_found`), so the UI shows only read fields and names the missing ones. Gaps G-18 to G-22 resolved; G-23 (plain sample descriptions) and G-24 (reprocess flag) remain, neither blocking. **Revision 3 (2026-12-13, backend fix round 14b4171; 14.18, 20.3, 21.7, 26):** (a) field `source` `model` (a value the AI gave that is not in the document's text) reads "From the AI only, not found in the document's text"; the meta line's `method` wording is unchanged because `model` is per value. (b) New reason `not_in_document_text` on Order number, copy without `expected`. (c) `willReprocess` reads the API's per-field `will_reprocess` instead of copying the rule from `tool_calls` (G-24 resolved). (d) The confirm endpoint's 429 `test_form_limit_reached` (with `Retry-After`) and 503 `test_form_turned_off` get attention notices that say nothing was saved and why; a 503 with a string detail keeps the generic danger copy; this reverses revision 2's "no 429". (e) In demo mode an upload usually gets 413 (small demo body cap): mapped to the demo copy (rule replaced by revision 4 (e)). (f) Sample descriptions are plain language (G-23 resolved). **Revision 4 (2026-12-14, signing off the frontend engineer's choices in 7ae7b78 after code review; 14.7, 14.18, 20.3, 21.7):** (a) **Accepted:** an attachment the dashboard cannot parse blocks approval in the UI with its own blocked-line copy ("Approval is blocked: an attachment could not be shown. …", combined with the fields count as "… Also, …"); "Check the first field" only when a blocking field exists. Reason: the page cannot know whether that entry holds a blocking field, and the API's 409 would be the only guard; Reject stays available. (b) **Accepted:** a 409 `document_fields_unconfirmed` with an empty list says "Approval was refused because document fields still need checking. Nothing was sent." (c) **Accepted:** an unconfirmed `invalid_format` hides every Confirm (the API would refuse the read value) and makes Correct the secondary-styled main action; "Check the first field" focuses it. **Change requested:** Correct then gets `aria-describedby` = the reasons list(s), so the missing Confirm is explained to screen readers. (d) **Replaced:** the engineer reused the generic "decided or changed" danger copy for the new 409 `field_changed`; it is field-specific and attention instead, because the ticket is still awaiting approval and only one value moved: "Someone else changed the {label lowercased} on this attachment while you were checking it. Nothing was saved. Reload to see the new value, then check it again." The page now sends `expected` with every save. (e) **Accepted, replaces revision 3 (e):** the demo copy for a 413 shows only when the config reports `demo_mode` or `uploads_allowed = false` and files were uploaded; any other 413 (including a non-JSON one) is the too-large copy; a network error is the generic "could not be created" notice. Inferring demo mode from file sizes was a guess. **Change requested:** that notice's body becomes "Nothing was created. Your text and attachments are kept; try again. If it keeps happening, check the API logs." (the engineer's "Try again. If it keeps happening, check the API logs." does not say the input is safe, unlike every other form error). (f) **Accepted:** uploads go to the session-checked Route Handler `POST /api/test-email` (multipart, same-origin, own body cap), samples-only submissions stay a Server Action, and the Server Actions body limit is no longer raised. The "API refused this email" notice no longer shows the API's raw detail; **change requested** to its body: "It did not say which field. Check each field against its limit, then try again. Your text is kept." (g) **Recorded:** the dashboard's own action limiter on confirm saves; its copy is kept but reordered and toned **attention**: "Too many changes in a short time. Nothing was saved. Wait {n} seconds, then try again." **Revision 5 (2026-12-14, design review section 25 of 8e02ae1, CHANGES REQUESTED; 14.4, 14.7, 14.18, 21.7, 8):** (a) **DOC-1 (WCAG 2.5.3):** the pair's name is "Confirm total and currency, {total} {currency}", starting with the visible label; every extended name in 14.18 and 21.7 rechecked (all others already start with their label). Chosen over moving the values to `aria-describedby`, because the values identify which pair is confirmed and the description already carries the reasons. (b) **DOC-2:** the sentence before Confirm now depends on the field's reasons, `will_reprocess` and the ticket's `approval_reasons`, and promises the Security reason only where the API adds it (another customer's number while the email states none) or the ticket already has it; `conflicts_with_email` alone gets its own sentence and a plain "Confirm"; no API change needed. (c) **DOC-4:** primary and danger buttons get a `ButtonText` border in forced colours; the blocked (and loading) primary gets `GrayText`. (d) **DOC-3:** after "Reload" on the decision 409, focus goes to "Check the first field", else the blocked line, else the primary button, else the h1. (e) **DOC-5:** disabled samples dim as a whole and the limit sentence repeats under the "Sample documents" legend. (f) **DOC-7:** "Check the first field" uses `focus({ focusVisible: true })`. (g) **DOC-8:** section 8 stands; badges start at the same x (`justify-self: start`), because the badge words are read, not compared by their end. (h) **DOC-9:** "Remove" centres on the name's first line; the kind line uses U+00A0 + "·". DOC-6 (a reprocessed ticket counted as new in the queue announcement) needs no design change: it is a bug against 14.12's existing rule. **Revision 6 (2026-12-14, design review 26 of df9af1f and the code review; 15.2, 14.4, 14.7, 14.18):** (a) **DOC-10, DOC-14:** a queue ticket is new only if received after the list loaded and not already listed; tickets the page itself updated are inserted quietly, never announced, never dropped. This corrects revision 5's remark that DOC-6 needed no design change: the old rule did not define "new". (b) **DOC-11:** after Reload on a row's `field_changed` notice, focus on the field label and "Reloaded. Check the new value of the {label}." (c) **DOC-12:** a pair split by `field_changed` moves focus to the changed field's label and says "Nothing was saved: someone else changed the {label}. Check the new value." (d) **DOC-13:** after the 409 Reload on a ticket someone else decided, "This ticket was approved." / "…rejected." (e) **Code review nit a:** the 14.4 forced-colours sentence corrected (Primary and Danger are 2 px larger, the same box as Secondary). (f) **DOC-15:** the Order number consequence sentences start at "Confirming"; rows 2 and 4 share one sentence. **Revision 7 (2026-12-14, code review of the revision 6 queue rule; orchestrator's decision; 15.2):** revision 6 (a) is replaced. The "received after the list loaded" test dropped tickets that enter a view later but were received earlier (decided elsewhere, still processing at load, every ticket after a demo reset), which is worse than an over-eager announcement. Rule now: listed tickets are never announced; unlisted first-page tickets this page touched are inserted quietly; every other unlisted first-page ticket goes behind "{n} new tickets · Show" as before; the touched set clears on a view change, a reload and a detected reset. "New" means new to this list; DOC-14 (a ticket that only moved into the first page is announced) is accepted as a known limit. | Accessibility and the contract's money rule outrank the brief's word "table", the skill's "card layout" and "bulk edit" results, and native `disabled`. Revision 2: the API's batch shape invited a per-document "Save all checks" form; rejected for the reason in (5), except for the money pair | ui-ux-architect |

Agent conflicts raised so far: D-18 (Frontend Design), D-21 to D-23 (API review corrections), D-24 to D-30 (frontend build departures), D-31 to D-39 (design review, 6f3c397), D-40 to D-43 (frontend questions after b504dcc), D-44 to D-46 (design review round 2, adbb861), D-47 (frontend question after 0171613), D-48 (code review after 464f9a0), D-49 (milestone 9 public-demo safeguards, ADR 0009), D-50 (frontend and code-review questions after 22de1d9), D-51 (full-branch code review after 54d0f75), D-52 (milestone 9 design review of 54d0f75), D-53 to D-65 (owner request for a modern theme with a muted secondary and light/system/dark modes; D-61 records the conflict with the skill's shadcn and Tailwind stack results), D-66 to D-68 (frontend build of the v2 theme, a934f3d and 1432423), D-69 to D-72 (design review of eb2f475, findings T-2 to T-5), D-73 to D-75 (frontend build of D-69 to D-72, 0e1a183), D-76 (code review of the theme-color handling, 7de9f96), D-77 (design review of e4e23ae, follow-up X-3), D-78 (remaining design-review follow-ups Y-1, T-6, X-2, X-1, T-7, and the never-emailed edit labels), D-79 (per-ticket agent trace, orchestrator request on `feat/ticket-trace`), D-80 (design review of acea0fb, TR-1 to TR-11, and its code review), D-81 (design review of fd9d4eb, TR-12 to TR-15, the engineer's two questions, data loading, the render-error boundary and app-wide lower-bound costs), D-82 (design review 23, TR-16: the engineer's "distinct" tick rule replaced by one exact precision per cost axis).

---

## 28. Change log

| Date | Change | By |
|---|---|---|
| 2026-12-12 | v1 created with UI/UX Pro Max before any screen was built. | ui-ux-architect |
| 2026-12-12 | API review corrections on top of a994705: sign-in name 1 to 80 characters with reserved-name errors (D-21); test form's own route and secret (D-22); automatic decisions from `decision_action` only (D-23). | ui-ux-architect |
| 2026-12-12 | Frontend build departures decided (built at 384671f): accepted D-24 to D-28 and D-30 (with a title fix), rejected D-29 (one note per decision). G-6 demo flag and G-10 resolved; G-14 (report state) and G-15 (source filter) added. | ui-ux-architect |
| 2026-12-12 | Spec changes from the design review (6f3c397): D-31 to D-39 (live "now" counts, reply headings by outcome, line totals, stuck-processing notice, key hints on fine pointers only, h3 size, validation timing, notices, focus on script targets); clarified reason order within groups, horizontal bar baseline, empty delivery copy. G-2 and G-5 resolved, G-4 partly. | ui-ux-architect |
| 2026-12-12 | Frontend questions after b504dcc: D-40 hidden strip headings accepted, D-41 `keys:` variant recorded, D-42 panel titles stay `text-heading`, D-43 AI-generated tag rule. No code changes required. | ui-ux-architect |
| 2026-12-12 | Review round 2 (adbb861): D-44 links always underlined (new 15.3a), D-45 one-line failed-replies notice + compact notice variant + one-row search/category at >= 1280 px, D-46 queue row line 3 overflow order. | ui-ux-architect |
| 2026-12-12 | D-47: confirmed the built wrapping of queue row line 3 when badges fit alone but not with the order number and confidence (0171613). | ui-ux-architect |
| 2026-12-12 | D-48: demo banner, ticket not-found and decision-404 copy limited to what is true today (no reset schedule, no "no emails" claim); G-6 note and user description updated. | ui-ux-architect |
| 2026-12-12 | D-49: milestone 9 public-demo safeguards. Banner copy from API `demo_mode` / `demo_reset_at`; demo approve labels, dialogs and toast; "Not emailed" delivery state; daily LLM budget notices (failed ticket, queue, test email) and the Stats spend line; demo reset sentence on ticket not-found; G-6 resolved, G-16 added; user description updated. | ui-ux-architect |
| 2026-12-12 | D-50: D-49 build choices confirmed (sign-in demo password needs API confirmation, silent to visitors and logged for operators; demo edit labels; "not emailed:" prefix stripped; budget notice first in the queue; spend line hidden in the Stats empty state); non-demo "not queued" toast now points to the Delivery section. | ui-ux-architect |
| 2026-12-12 | D-51: budget failures recognised by `failure_reason` (G-16 resolved; substring only as a fallback for an older API); misconfigured-demo banner replaced by an attention-tone "Demo mode is not confirmed" warning with no sample-data or password claim. | ui-ux-architect |
| 2026-12-12 | D-52: milestone 9 review findings. Shorter one-line queue budget notice with a no-break space in the time; approval-rate captions no longer say "sent"; money dialog gets the demo/test email line; citation source path format without the repeated title. | ui-ux-architect |
| 2026-12-12 | v2 "modern theme" (`feat/modern-theme`), D-53 to D-65: light, dark and system themes with `light-dark()` tokens and a server-rendered cookie switch (new 12.5, 11 rewritten with a v1 → v2 migration table and the token vocabulary); sage-slate muted secondary and frame-and-inset-panel layout; new tokens (`sidebar`, `surface-raised`, `field`, `muted*`, `fg-on-accent`, `fg-on-danger`, `indicator`, `banner-*`, `radius-xl`, `shadow-xs`); Instrument Sans UI face with global tabular figures; larger display type; radius 8/12/16 and resting shadows; secondary buttons, segmented controls, slip header band, demo banner restyled; 6.3 contrast table for both themes; new skill provenance 1.3. D-2, D-3 and D-6 marked superseded in part or whole. | ui-ux-architect |
| 2026-12-12 | D-66 to D-68 after the v2 build (a934f3d, 1432423): `min-h-app` accepted; segmented tracks 32 px with 26 px segments (adjusting the build's 30 px); ghost buttons on raised surfaces hover on `muted` and press on `muted-hover`. | ui-ux-architect |
| 2026-12-12 | D-69 to D-72 from the v2 design review (eb2f475): the frame and inset panel below 1024 px (header block on canvas, content in a panel); forced-colours styling for segmented controls (Highlight/HighlightText); compact 8 px view tabs for two rows in the queue; theme-color meta rewritten by the theme switch. Optional findings T-6 to T-8 not decided here. | ui-ux-architect |
| 2026-12-12 | D-73 to D-75 after 0e1a183: unlayered forced-colours block accepted; detached-holder `theme-color` handling accepted with its harmless duplicate-tag side effect; header blocks below 1024 px aligned with the panel content (`px-6`, ticket `px-6 md:px-8`). | ui-ux-architect |
| 2026-12-12 | D-76 (7de9f96): every theme-color tag moved to the holder, first matching tag wins, color-scheme meta left alone; cross-tab adoption of cookie-confirmed server renders. 12.5 step 4 and D-74 updated. | ui-ux-architect |
| 2026-12-13 | D-76 known gap fixed as planned (9a51f27): the switch compares with the theme it shows after every render; a stale render already written to `<html data-theme>` is re-asserted to the radios' theme (follow-up to 9a51f27); 12.5 "Other tabs" updated. | frontend-engineer (planned fix specified by ui-ux-architect) |
| 2026-12-13 | D-77 (design review of e4e23ae, follow-up X-3, owner-approved): never-emailed copy names the ticket by its source ("Test ticket", "Demo ticket", "Eval ticket") in the decision bar helper, quick and money dialog line, Delivery `none` text and approve toast; 14.7, 15.6, 16.2 and 20.4 updated; header notices and n8n copy unchanged. | ui-ux-architect |
| 2026-12-13 | D-78 (remaining design-review follow-ups, owner asked for all of them): never-emailed approve toast uses a colon (Y-1); test, demo and eval tickets say "Save edited reply" / "Review and save…" in edit mode and in the money dialog, like demo mode; notices drop the 4 px side rule for a full 1 px `{tone}-line` border with the icon carrying the tone, rule kept only on the approval slip (T-6); theme switch check runs in `useLayoutEffect` (X-2); X-1 and T-7 stay as documented; on never-emailed tickets the edited-reply helper says "before approval" and the empty-edit error says "before saving". New 1.4 (skill searches), 6.3 decorative row, 9.1, 12.5, 14.0, 14.7, 14.14, 15.6, 16.5, 20.4, 22.5 and anti-pattern 25 updated; D-77 row marked. | ui-ux-architect |
| 2026-12-13 | D-79 (`feat/ticket-trace`, API 4564bbf): per-ticket "Agent trace" section (new 14.17) replaces "Cost and usage" and "Agent steps" and moves to the main column; runs, steps as text rows with span bars, LLM attempts and tool calls by progressive disclosure, old-ticket fallback, number formats, states, Suspense slot through the BFF refreshed with the page. New 1.5 (skill searches), `trace-*` tokens in 6.2, 6.3 and 11, sizes, container and utilities in 8, 11.3, 12.3, 14.10, 21.3, anti-pattern 26 and G-17 updated. | ui-ux-architect |
| 2026-12-13 | D-80 (design review of acea0fb, TR-1 to TR-11, plus code review; API 2dffc28): running-step row (hollow bar to the last refresh, "Running", no motion); calls vs attempts wording; "no charge recorded" vs "unknown price"; "Did not finish" for abandoned runs and steps; spoken, nowrap meta separators and a spanning meta row; failed tool calls in the step meta; focus after "Try again"; "<$0.0001"; "{Step} step" group labels; timeout copy; render-error boundary; unknown prices in step cost and summary; "LLM time" "None"; "No runs yet" condition; Tab order sentence. 1.5, 14.17 and G-17 updated. | ui-ux-architect |
| 2026-12-13 | D-81 (design review of fd9d4eb, CHANGES REQUESTED): meta items wrap again with a no-break space before each "·" and `wrap-anywhere` on the meta line, no sideways scroll at 320 px plus a required Playwright check (TR-12); "so far" on the first count only; Did-not-finish tick on the run's last known scale; "earlier run" for lookups during a live run (TR-14); "No end" in the duration cell (TR-15); "taking longer" timed from the later of `created_at` and `reprocessed_at` (TR-13, amends D-34); "Data loading" corrected to the code plus one trace re-read when a `running` run meets a ticket that is not working; render-error boundary resets on the refreshed render; `formatUsdLowerBound` on every lower-bound cost. 1.5, 14.9, 14.17 and 20.1 updated. | ui-ux-architect |
| 2026-12-13 | D-82 (TR-16, `fix/trace-followups`): cost-axis ticks never read "<$0.0001"; every non-zero tick uses one exact precision, max(`formatUsd`'s 4-below-a-cent-else-2, the step's decimals), so "$0.03" no longer labels a $0.025 gridline and "$0.0075" no longer sits above "$0.01"; summary, tooltip and table keep "<$0.0001"; y-axis gutter max(44, 6 + 7 px per character). 19.2 updated. | ui-ux-architect |
| 2026-12-13 | D-83 (`feat/document-extraction`, contract 19f8bce): new 14.18 Documents section (placement after the customer email in the main column, attachment status and meta, checked and not-checked field lists, verdict badges, reason copy per code, inline Confirm / Correct / Change with per-field validation, reprocess handling, edit-mode guard, budget and error states, privacy rule, 320 px reflow check); decision bar blocked state and 409 copy (14.7, 20.3); Documents reason group and `document_amount_mismatch` in Money (16.3, 14.6); test-form attachment picker with limits, sample manifest, demo rules and error copy (21.7); "Read documents" step and "Document extraction" purpose in the trace (14.17); 1.6 searches; tokens in 8 and icons in 10; G-18 to G-22. | ui-ux-architect |
| 2026-12-13 | D-83 revision 2 (API as built in f12d685): 14.18 aligned with the batch confirm endpoint (Total and Currency confirmed and corrected together as one money value; every other check one field), reprocess prediction, reason copy with `expected` plus `currency_missing` and `order_unknown`, `error_type` causes, error mapping by `detail.code` (no 429), corrected "Confirm anyway" sentence, collapsed "Check history"; 14.7 and 20.3 decision 409 with `detail.fields`; 21.3 "Found through the order number on {file name}."; 21.7 limits and samples from `GET /dashboard/config`, 422 mapping by `type` and `loc`; G-18 to G-22 resolved, G-23 and G-24 added; 1.6 revision searches. | ui-ux-architect |
| 2026-12-13 | D-83 revision 3 (backend 14b4171): field source `model` and reason `not_in_document_text` copy; `willReprocess` from the API's `will_reprocess` (G-24 resolved); confirm 429 `test_form_limit_reached` and 503 `test_form_turned_off` copy; demo-mode 413 mapped to the demo copy on the test form; plain sample descriptions (G-23 resolved). | ui-ux-architect |
| 2026-12-14 | D-83 revision 4 (frontend 7ae7b78 sign-off): unparsed-attachment blocked line, empty-list 409 copy, Confirm hidden on `invalid_format`, field-specific 409 `field_changed` (replacing the reused copy), demo 413 only on reported demo mode, upload Route Handler `POST /api/test-email`, API-refused and network notices without raw detail; three small copy and ARIA changes requested. | ui-ux-architect |
| 2026-12-14 | D-83 revision 5 (design review 25 of 8e02ae1): pair button name starts with its label (DOC-1); Order number sentences by reason and `will_reprocess` (DOC-2); forced-colours borders for primary, GrayText for blocked (DOC-4); focus after the 409 Reload (DOC-3); dimmed disabled samples with the reason under the legend (DOC-5); `focusVisible` on Check the first field (DOC-7); badges start-aligned (DOC-8); Remove alignment and separator (DOC-9). | ui-ux-architect |
| 2026-12-14 | D-83 revision 6 (design review 26 of df9af1f, code review): queue "new" means received after load and not listed, own tickets inserted quietly (DOC-10, DOC-14); focus and announcements after the field_changed Reload and the pair split (DOC-11, DOC-12); "This ticket was approved/rejected." after the 409 Reload (DOC-13); 14.4 button-size sentence corrected; shorter Order number sentences (DOC-15). | ui-ux-architect |
| 2026-12-14 | D-83 revision 7 (code review): queue poll rule simplified in 15.2: listed never announced, own updates inserted quietly, other unlisted first-page tickets behind "n new tickets · Show"; touched set cleared on view change, reload and reset; DOC-14 accepted as a known limit. Replaces revision 6 (a). | ui-ux-architect |
