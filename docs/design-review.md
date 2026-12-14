# Design review: Support Copilot dashboard (milestone 8)

- **Reviewer:** `design-reviewer` agent (independent of the frontend engineer), skill Impeccable.
- **Date:** 2026-12-12
- **Branch:** `feat/dashboard`
- **Standard:** `docs/DESIGN.md` v1 including decisions D-1 to D-30.
- **Stage:** 4 (initial visual review) and 5 (Impeccable audit), screenshots in `docs/screenshots/before/`; then 7 (final review: round 2 in section 10, round 3 in section 11, round 4 in section 12), screenshots in `docs/screenshots/after/`.
- **Round 1 result (commit `5912f0b`):** 0 critical, 2 major, 16 minor, 9 optional.
- **Round 2 result (commit `0904b79`):** 0 critical, 1 major, 1 minor, 1 optional (section 10).
- **Round 3 result (commit `464f9a0`):** 0 critical, 0 major, 1 minor, 1 optional (section 11).
- **Round 4 result (commit `9023d8d`):** 0 critical, 0 major, 0 minor, 2 optional (section 12).
- **Milestone 9 result (commit `54d0f75`, branch `docs/release`):** 0 critical, 0 major, 2 minor, 2 optional (section 13).
- **Milestone 9 round 2 result (commit `6d90519`):** 0 critical, 0 major, 0 minor, 1 optional; M9-1 to M9-4 fixed (section 14).
- **Modern theme v2 result (commit `eb2f475`, branch `feat/modern-theme`):** 0 critical, 0 major, 5 minor, 3 optional (section 15).
- **Modern theme v2 round 2 result (commit `a619d9c`):** T-1 to T-5 and T-8 fixed; 0 critical, 0 major, 0 minor, 3 optional (T-6, T-7 and the new R2-1) (section 16).
- **Theme cross-tab fix result (commit `e4e23ae`, branch `fix/theme-cross-tab`):** R2-1 closed; 0 critical, 0 major, 1 minor (pre-existing copy, outside the change), 2 optional (section 17).
- **Demo ticket wording result (commit `b59cb64`, branch `fix/demo-ticket-wording`):** X-3 closed; 0 critical, 0 major, 0 minor, 1 optional (Y-1) (section 18).
- **Review follow-ups result (commit `22892cc`, branch `fix/review-follow-ups`):** Y-1, T-6 and X-2 closed; no new findings (section 19).
- **Comments removed result (commit `fd039d9`, branch `chore/remove-comments`):** 111 of 112 views pixel-identical to `e3c6230`, one 13-pixel anti-aliasing outlier that does not reproduce; no findings (section 20).
- **Agent trace result (commit `acea0fb`, branch `feat/ticket-trace`, D-79):** 0 critical, 1 major (the branch's later API commit `2dffc28` sends running steps the web cannot parse), 6 minor, 4 optional; changes requested (section 21).
- **Agent trace round 2 result (commit `fd9d4eb`, D-80):** TR-1 to TR-11 resolved; 0 critical, 1 major (new: the no-wrap meta items clip and scroll sideways at 320 px, a reflow regression from the TR-5 fix), 2 minor (both pre-existing behaviour that live runs now expose), 1 optional; changes requested (section 22). The only verdict line is at the end of the file.
- **Documents result (commit `8e02ae1`, branch `feat/document-extraction`, D-83):** 0 critical, 1 major (the "Confirm total and currency" button's accessible name does not contain its visible label, WCAG 2.5.3), 4 minor, 4 optional; changes requested (section 25).
- **Documents fixes result (commit `df9af1f`, branch `feat/document-extraction`, D-83 revisions 4 and 5):** DOC-1 to DOC-5 and DOC-7 to DOC-9 fixed, DOC-6 partly; 0 critical, 1 major (new: a ticket whose page you have open while it finishes processing never enters the queue list, a regression from the change that stopped announcing your own tickets), 2 minor, 3 optional; changes requested (section 26).
- **Queue fix result (commit `9955664`, branch `feat/document-extraction`, D-83 revisions 6 and 7):** DOC-10 to DOC-13 and DOC-15 fixed, DOC-14 accepted as a known limit (revision 7); revision 6 at `bf22e73` dropped tickets that enter a view after load, which `9955664` fixes; 0 critical, 0 major, 1 minor (pre-existing, outside the diff), 1 optional; approved (section 27).

DEGRADED: single-context (delegated run). Impeccable's critique normally runs its design review and its detector pass as two isolated sub-agents. I ran both in this one context because I am already a delegated sub-agent and a second agent would have changed the same shared database. To keep the design judgement independent of the detector, I wrote every finding from the browser before I read any detector output.

---

## 1. Method

### Impeccable playbooks used

| Playbook | What I took from it |
|---|---|
| Setup (`impeccable context`) | Ran from the project root. No PRODUCT.md; `docs/DESIGN.md` loaded as the design authority. |
| Mode | **Operate**: users finish tasks here, so I judged scanability, consistency and how the product is really used. |
| `critique` + `critique-rubric.md` | Nielsen heuristics scored 0 to 4, the cognitive-load checklist, personas (Alex power user, Sam accessibility user, plus two project personas from DESIGN.md section 3.1), and P0 to P3 severity. |
| `audit` | The five audit dimensions with a health score, axe, and the detector (Assessment B). |
| `adapt` | Behaviour at 320, 375, 768, 1280 and 1440 px, an 812x375 landscape phone, coarse pointers and 400% zoom reflow. |
| `harden` | Long text, long tokens, large lists, missing data, an API outage, 409/503/429 responses, an expired session, a stuck reply. |
| `craft-floor.md` | Used as the quality bar. Where DESIGN.md pins a choice (the 4 px left rules, the 2 px selected bar), DESIGN.md wins over Impeccable's general defaults. |
| `polish` | Not run: this review only reports problems and fixes nothing. Polish runs after the fixes. |

### Running the app

- **Commit reviewed:** `5912f0b74ef5bbe450d44f08fb87663dbba77f75`. The working tree was clean apart from the new screenshot folder.
- **API:** `uv run uvicorn app.main:app` on 127.0.0.1:8100 with `LLM_MOCK=true` and throwaway secrets that existed only in the shell and in a scratch file outside the repository. Before starting it I ran `app.migrate`, `app.rag.ingest` and `seed_demo --extra 60`. The demo tickets already existed, so it created none.
- **Dashboard:** production build (`pnpm build`, then `pnpm start -H 127.0.0.1 -p 3100`). `next start` warns that the config sets `output: standalone`. It served correctly, but production runs `node .next/standalone/server.js` (the Dockerfile).
- **Database:** the existing `support-copilot-db-1` container (left running).
- **Data:** 997+ tickets (e2e and eval history plus seeds). I created 16 more through the signed n8n webhook and the test-form route: a money refund, an unknown order, an 80-line email from a 98-character address with a long URL, a prompt-injection email, a product question with no order, a non-English email, a long-reply ticket, three delivery tickets, a ticket whose processing failed and a test-form ticket. Following the e2e suite's own method, I set some states directly in the database: `draft_promises_money` added to the refund ticket; the long-reply draft made longer; one n8n ticket set to `failed` with an error message; and one reply's `reply_claimed_at` moved 20 minutes back so it counts as stuck. I drove delivery outcomes through the real outbox (claim, then report the result). Draining the outbox also marked other approved replies as failed, which is why the inbox notice rises from 5 to 10 failed replies in later screenshots.
- **Browser:** Playwright (Chromium, from `web/node_modules`) driven by scripts kept in the session scratchpad. Viewports: 375x812 (touch, coarse pointer), 768x1024, 1280x800 and 1440x900, plus 320x640 and 812x375.
- **Accessibility:** axe-core 4.14.1, installed in a scratch folder outside the repository and injected into the page. Rule sets: WCAG 2.0/2.1/2.2 A and AA plus best practice. 35 scans covering every screen at 1440 and 375, the money dialog, the mobile drawer and sign-in with errors.
- **Deterministic scan (Assessment B):** `impeccable detect --json` on `web/app` and `web/components`, on the live `/sign-in` page at 1440x900 and 390x844, and on saved snapshots of five signed-in pages with their CSS inlined. The detector cannot sign in, so these snapshots were its only way to see the signed-in pages.
- **Interactions tested for real:**
  - Keyboard flow from the skip link through the shell.
  - `j`/`k`, `/`, `[` and `?`; switching single-key shortcuts off (the `j`, `a` and `?` keys then did nothing) and on again; a `j` typed in the search field.
  - Quick approve: `a` then Enter.
  - The money dialog: initial focus on the title, the confirm button disabled with its reason, Esc returning focus, Cancel sending nothing, then the checkbox, a note and the approval.
  - Mouse approve on n8n tickets; edit with Esc, the discard dialog and send edited; reject with a reason.
  - Retrying a failed reply (no dialog) and opening the stuck-reply dialog (focus on Cancel).
  - Reprocessing a failed ticket.
  - Filters, views, search with no match and Load more by keyboard (focus moves to the first new row).
  - The test form: examples, the replace-text confirmation, validation, a successful submission, 429, the form turned off (503) and the API down.
  - Sign-in: empty name, a reserved look-alike name ("P0licy Gate"), a wrong password, the rate limit, show password and an expired cookie.
  - A decision made while the API was down (503 copy, dialog kept open).
  - Reduced motion (dialog transforms removed, 120 ms fade) and forced colours.

---

## 2. Verdict summary

The approval moment, the core of the product, is well built: the slip, the money facts band, the money dialog with its required checkbox, keyboard approval that always opens a dialog, and a decision record with a next-ticket button. Copy, error handling and keyboard support are better than most dashboards. Two defects break the layout or a control at the primary desktop widths, so this commit cannot be approved:

1. **M1:** on every ticket with an order (most tickets), the document becomes scrollable at 1280 px and wider, so the whole app shell can scroll out of view.
2. **M2:** at 768 px and wider the inbox category filter collapses to an empty 58 px box with no visible label or value.

Both fixes are small and local.

---

## 3. Findings

Severity: **critical** = blocks a task (P0); **major** = significant difficulty or a WCAG AA failure, fix before merge (P1); **minor** = has a workaround, fix in the next pass (P2); **optional** = polish (P3). All screenshot paths are under `docs/screenshots/before/`.

### Critical

None.

### Major

**M1. At 1280 px and wider, tickets with an order make the whole page scrollable, and the app shell scrolls away**
- **Screen:** `/tickets/[id]` for any ticket with an `order_snapshot`. Seen on the money, security, test-form and approved tickets.
- **Viewport:** 1280, 1440 (anything 1280 px or wider).
- **Evidence:**
  - `ticket-awaiting-money-1440.png` and `ticket-awaiting-money-1280.png`: full-page captures, 1477 and 1521 px tall instead of 900 and 800, with a blank canvas below the app.
  - `bug-document-scroll-after-wheel-1440.png`: one mouse-wheel turn over the sidebar scrolls the window 577 px. The wordmark and navigation leave the screen and the lower 64% of the window is empty.
  - `dialog-money-approve-unchecked-1440.png`: the same shifted state behind the money dialog, after the browser scrolled the page to bring the decision bar's button into view.
- **Cause (verified in the DOM):** three `sr-only` elements in the order section have no positioned ancestor, so they are placed against the whole page, below the 900 px viewport. They are the table caption "Items in order #1047", the `<thead>`, and "(opens in a new tab)" in the tracking link. That makes the document taller than the viewport. Tickets without an order (`ticket-awaiting-nonmoney-1440.png`) are not affected.
- **Why major:** DESIGN.md 12.2 says "The page itself does not scroll at >= 1280 px". Breaking it costs agents their navigation and context in the middle of a decision at the widths they work at (3.1). Windows also shows a second, page-level scrollbar.
- **Fix:**
  - Give the `sr-only` elements a containing block: `relative` on the order section, or better on the detail pane's scroll container.
  - Also clip the shell at 1280 px and wider (`overflow: hidden` on the `h-app` root), so no hidden element can make the page scroll again.
  - Add an e2e assertion that `document.documentElement.scrollHeight <= innerHeight` on a ticket with an order at 1440 px.

**M2. The inbox category filter has no visible label or value at 768 px and wider**
- **Screen:** `/inbox` and the queue beside `/tickets/[id]`.
- **Viewport:** 768, 1280, 1440.
- **Evidence:**
  - `inbox-768.png`, `inbox-1280.png` and `inbox-1440.png`.
  - `bug-category-select-collapsed-1440.png`: after choosing "Refund", the select is 58x32 px and shows only its chevron.
  - `inbox-filter-refund-1440.png`: the "Refund" filter is only visible in the summary line below the controls.
- **Cause:** in `components/queue/queue-pane.tsx`, `categorySelect` puts `md:w-1/3` on an element whose parent is the content-sized wrapper `hidden md:block`. One third of a content-sized box shrinks to almost nothing. The "Category" label is `md:sr-only`, so sighted users see an empty, unlabelled control.
- **Why major:** this is the only control for filtering by category (DESIGN.md 15.2), and sighted users cannot read its label or its current value at any desktop width. A label that exists only in code fails WCAG 3.3.2 (Labels or Instructions).
- **Fix:**
  - Size the wrapper rather than the inner div, for example a `md:basis-1/3 md:shrink-0` wrapper and `w-full` on the select. A named size token is fine too, recorded in DESIGN.md section 8 first.
  - Make sure the selected value ("All categories" or "Refund") is fully readable at 768 px and wider.
  - Show the "Category" label at 768 px and wider, or give the select an always-visible value that names it (for example "All categories").

### Minor

**m1. KPI strips paint empty cells as solid grey blocks**
- **Screen and viewport:** `/stats` and `/reports/[week]`, all widths; also the stats skeleton.
- **Evidence:** `stats-1440.png` (1 and 3 empty cells), `stats-375.png`, `report-week-1440.png` (2 and 2 empty cells), `loading-stats-1440.png`.
- **Cause:** the strip is `grid gap-px bg-line` (`components/ui/kpi-strip.tsx`), so empty grid tracks show the `line` (neutral-200) background. The result reads like a broken or loading cell. The detector's "cramped padding" warnings on these `dl` grids come from the same thing.
- **Fix:** draw the dividers with borders on the cells instead of the gap background, or fill the trailing empty cells with `bg-surface` (DESIGN.md 14.9: "one bordered `surface` panel divided into equal cells").

**m2. The queue search has no visible label at 768 px and wider, and its placeholder is cut off**
- **Screen and viewport:** `/inbox` at 768, 1280 and 1440.
- **Evidence:** `inbox-1440.png` shows "Search subject or ema"; the label is `sr-only` at every width.
- **Fix:** DESIGN.md 15.2 asks for a visible label at 768 px and wider ("Search subject or email"). Anti-pattern 16 forbids placeholder-only labels. M2's layout fix gives the room.

**m3. The test form's first submit click is lost when the email is invalid**
- **Screen and viewport:** `/test-email`, 1440.
- **Evidence:** `test-email-validation-errors-1440.png`.
- **What happens:** typing "not-an-email" and clicking "Create test ticket" moves focus off the email field, which shows that field's error. The error line pushes the button down, so the click does not land: nothing is submitted and focus stays on the button. Only the email error appears; the empty required Message gets no error and no error summary. An empty submit at 375 px does show the summary (`test-email-validation-errors-375.png`), so the two paths behave differently.
- **Fix:** keep the space for field errors reserved, or validate on blur only after a first submit, so the button does not move under the pointer. Make sure every submit runs full validation and shows the error summary (DESIGN.md 15.3).

**m4. Decision records mislabel the reply**
- **Screen and viewport:** `/tickets/[id]`, rejected and auto-approved tickets, 1440.
- **Evidence:** `ticket-rejected-1440.png`, `ticket-after-reject-1440.png`, `ticket-auto-approved-1440.png`.
- **What happens:** a rejected ticket heads its draft "Final reply", which suggests something was sent. An auto-approved ticket shows "Final reply (edited)" because the composed reply differs from the draft, which suggests a person edited it.
- **Fix:** label a rejected draft "Rejected draft". Show "(edited)" only when `decision_action = edit`. This tightens DESIGN.md 16.5, so the UI/UX architect should change the spec first.

**m5. Line-item prices are ambiguous in a money decision**
- **Screen and viewport:** `/tickets/[id]` Order section, all widths.
- **Evidence:** `ticket-awaiting-money-queue-collapsed-1440.png`: "4 × Stoneware Mug, Moss Glaze €24.00", where €24.00 is the unit price (order total €164.00 = 4 × 24 + 68).
- **Why it matters:** in a refund for one mug, the agent has to work out whether €24.00 is the line total or the price of one mug.
- **Fix:** "€24.00 each" or a separate line-total column (DESIGN.md 21.3 item 4 and 24: money always unambiguous).

**m6. "Needs approval" shows different numbers on Stats and in the Inbox**
- **Screen and viewport:** `/stats` versus the navigation, 1440.
- **Evidence:** `stats-1440.png` shows "Needs approval now 282"; the Inbox badge in the same session shows 354 (`inbox-1440.png`).
- **Cause:** the KPI counts only tickets received within the stats window.
- **Fix:** either use `GET /tickets/summary` for this KPI, or label it "Needs approval (received in the last 7 days)". This is a spec issue (21.4 maps it to `approvals.pending`), so it goes to the UI/UX architect.

**m7. Horizontal bars do not start from a common baseline**
- **Screen and viewport:** `/stats` "Tickets by category" and `/reports/[week]` "Categories" and "Approval reasons", all widths.
- **Evidence:** `report-week-1440.png`: bars start between x=480 and 487 depending on how wide each row's number is.
- **Cause:** each row is its own `grid-cols-hbar` grid with an `auto` value column, so the bar column moves with each row's number.
- **Fix:** give the value column a fixed width shared by all rows (a token, or `subgrid` on the list). DESIGN.md 19.2.

**m8. The collapsed long email cuts a line in half**
- **Screen and viewport:** `/tickets/[id]`, 1440 and 375.
- **Evidence:** `ticket-long-email-body-1440.png`: the 21st line shows clipped through the middle of its letters above "Show full email".
- **Fix:** set the clamp height to exactly 20 × the prose line-height (or use `line-clamp`), and let "Show full email" sit right after the last full line (DESIGN.md 21.3 item 2).

**m9. Skeleton blocks touch each other**
- **Screen and viewport:** `/tickets/[id]` while processing, the stats loading state and the ticket loading state, 1440 and 375.
- **Evidence:** `ticket-processing-1440.png`, `loading-stats-1440.png`, `loading-ticket-1440.png` and `loading-ticket-375.png`.
- **What happens:** the label and body bars in the processing skeleton have no gap between them. The stats skeleton's second KPI strip touches the chart panels, unlike the 32 px section spacing of the real page.
- **Fix:** give skeletons the same spacing as the real layout (DESIGN.md 14.16: "shaped like the content they replace").

**m10. The processing notice never notices a stuck ticket**
- **Screen and viewport:** `/tickets/[id]` with status `received`, 1440.
- **Evidence:** `ticket-processing-1440.png`: a ticket received 36+ minutes earlier still says "This usually takes a few seconds".
- **Fix (harden):** after about 2 minutes, switch to an attention notice: "This is taking longer than usual. The agent may not be running; an operator can run `process_pending`." Slow the polling down too.

**m11. The failed-replies notice gives no way to find the tickets**
- **Screen and viewport:** `/inbox`, all widths.
- **Evidence:** `inbox-1440.png` says "5 replies could not be sent. Open a ticket to retry."; there is no filter or link to those tickets.
- **Fix:** this is known gap G-4, but the notice should at least link to the Approved view and say the failed rows are marked there. The API work in G-4 (`reply_status` on list rows plus a filter) should be scheduled.

**m12. Category chart summary contradicts the chart**
- **Screen and viewport:** `/stats`, all widths.
- **Evidence:** `stats-375.png`: the summary says "Unclassified tickets are not counted", yet the chart shows "Not classified 99".
- **Fix:** make the summary match the data (DESIGN.md 19.2: the summary states the key fact and is also the accessible description).

**m13. The "Shipments" heading is smaller than body text**
- **Screen and viewport:** `/tickets/[id]` Order section, all widths.
- **Evidence:** `ticket-awaiting-money-queue-collapsed-1440.png`. The detector also flagged it: h3 13 px, body 14 px.
- **Fix:** use `text-heading` for h3 (DESIGN.md 7.2 gives h2 and h3 the same role). If a smaller sub-heading is wanted, the architect adds it to the scale.

**m14. Keyboard hints show on touch phones**
- **Screen and viewport:** `/tickets/[id]` decision bar at 375 (coarse pointer).
- **Evidence:** `ticket-awaiting-money-375.png` and `ticket-long-reply-375.png` show the `a`, `e` and `r` key caps.
- **Fix:** DESIGN.md 14.4 and 22.4 show `Kbd` hints only at 1280 px and wider. Hide them below that, and on `pointer: coarse`.

**m15. The orientation and failure notices push the queue below the fold on phones**
- **Screen and viewport:** `/inbox`, 375.
- **Evidence:** `inbox-375.png`: the first ticket starts at y≈690 of 812.
- **Fix:** acceptable on first visit because the notice can be dismissed. Make the failure notice a single line with its link, and let the orientation notice collapse to its heading on narrow screens. This is the "urgent approval on a phone" job in DESIGN.md 3.1.

**m16. Two axe "moderate" findings**
- **Screen and viewport:** all screens, 1440 and 375.
- **Evidence:** axe results, section 4.
- **What happens:** the toast stack sits outside every landmark (`region`, 28 scans). On `/stats` and `/reports/[week]` two `section` landmarks share an accessible name (`landmark-unique`).
- **Fix:** put the toast stack inside the shell's landmark structure, or give it `role="region"` with `aria-label="Notifications"`. Give the duplicated sections distinct names.

### Optional

- **o1.** The failed-processing notice adds a full stop to an error that already ends with one ("No draft was written..") (`ticket-processing-failed-1440.png`). Only add one when it is missing.
- **o2.** The reserved-name copy differs from DESIGN.md 21.1 ("That name is used by the system. Enter your own name." instead of the spec text that explains why) (`sign-in-error-reserved-name-375.png`).
- **o3.** The "Try again" button in the queue's error notice has no icon, while the one in the detail pane has `ArrowClockwise` (`error-api-down-ticket-1440.png`).
- **o4.** The search input uses `pl-9` (36 px), a spacing step DESIGN.md section 8 does not allow. Use `pl-8` or `pl-10`, or record the exception.
- **o5.** Within a reason group, reasons appear in API order. "Possible prompt injection" is listed last under Security (`ticket-security-1440.png`). Use the DESIGN.md 16.3 order so the most serious reason comes first.
- **o6.** Dialog titles that take initial focus show a petrol focus ring around plain text (`dialog-keyboard-shortcuts-1440.png`). This is correct but looks like a text field. A subtler indicator for `tabindex="-1"` headings would read better; the architect should decide.
- **o7.** The shortcuts dialog does not list Ctrl/Cmd + Enter (DESIGN.md 22.4).
- **o8.** Report delivery summary copy: "Sent no data, failed no data." reads badly. Prefer "No replies were emailed this week." (`report-week-1440.png`).
- **o9.** The sign-in name helper omits "Up to 80 characters." (DESIGN.md 21.1) (`sign-in-1440.png`).

---

## 4. Accessibility results

**axe-core 4.14.1** (WCAG 2.0/2.1/2.2 A and AA plus best practice), 35 scans:
- **Critical:** 0. **Serious:** 0. Colour contrast passed on every scan.
- **Moderate:** `region` (the toast stack is outside landmarks, 28 scans) and `landmark-unique` (stats and report week). See m16.

**Keyboard and screen reader (manual):**
- **Skip links:** "Skip to main content" is the first tab stop; "Skip to ticket" exists on queue routes.
- **Focus outline:** 2 px petrol with a 2 px offset (−2 px on queue rows) everywhere tested, including the primary button inside the white dialog (`focus-primary-button-in-dialog-1440.png`, `focus-queue-row-1440.png`).
- **Dialogs** use the native `showModal`. Initial focus follows DESIGN.md 15.6:
  - quick approve: the confirm button;
  - money: the title;
  - reject: the reason field;
  - discard: "Keep editing";
  - stuck retry: "Cancel".
- **Esc** closes and returns focus to the trigger or the ticket h1. The mobile drawer returns focus to "Menu".
- **Shortcuts:** they ignore key presses in text fields. The off switch stops `j`, `a` and `?`; the "Keyboard shortcuts" button stays available.
- **Approval slip reading order:** heading, lead sentence, money facts, then each group's label followed by its list. This matches DESIGN.md 14.6.
- **Headings:** one h1 per page. At 1440 px on a ticket the queue title is an h2.
- **Reflow:** no horizontal page scroll at 320 px on any screen.
- **Touch targets:** on coarse pointers everything is at least 44 px, except inline links, the wordmark (24 px) and skip links, which fall under the 24 px rule's exceptions. On fine pointers the sortable headers in the models table are 16 px tall but pass the 24 px spacing exception.
- **Reduced motion:** dialog transforms are removed, leaving a 120 ms fade.
- **Forced colours:** badges and rules stay visible (`forced-colors-ticket-security-1440.png`).
- **Not tested** with a real screen reader. The ARIA snapshot was inspected instead.

---

## 5. Critique (Impeccable `critique`, Operate mode)

**Design specificity:** authored for this product, not interchangeable.
- The approval slip's risk-coloured rule, the money facts band and the plain-language reasons belong to this product.
- So do the ledger-like paper neutrals with one petrol accent, and evidence (chunk ids, order and tracking numbers, models) set in mono.
- None of the generic AI-dashboard tells are present: no gradients, no glass, no sparkle or robot icons, no KPI card mosaic, no pill buttons.
- The two places that look unfinished are mechanical: the grey KPI fillers (m1) and the collapsed select (M2).

**Heuristics (0 to 4):**

| # | Heuristic | Score | Key issue / next point |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Toasts, the status region and delivery states are clear; the processing notice never escalates (m10). Next point: m10, m11. |
| 2 | Match with the real world | 3 | Plain, specific copy. "Final reply" on rejected drafts and the unit-price ambiguity mislead (m4, m5). |
| 3 | User control and freedom | 3 | Cancel and Esc everywhere, the discard dialog, a recoverable editor. M1 can throw the shell off screen. |
| 4 | Consistency and standards | 2 | Collapsed select (M2), grey filler cells (m1), 282 versus 354 (m6), key caps on touch (m14). Next point: M2, m1, m6. |
| 5 | Error prevention | 3 | The money checkbox, stuck-retry warning, discard and replace confirmations are excellent. The lost first submit (m3) costs a point. |
| 6 | Recognition rather than recall | 3 | Key caps, labelled actions, help popover. Unlabelled search and category controls (M2, m2). |
| 7 | Flexibility and efficiency | 3 | Full keyboard model with an off switch, Load more by keyboard. No saved views; bulk actions are deliberately absent (D-15). |
| 8 | Aesthetic and minimalist design | 3 | Quiet and focused; the grey filler blocks and half-clipped lines (m1, m8) are the noise. |
| 9 | Error recovery | 3 | API down, 409, 503, 429 and turned-off states all name the cause and keep the user's input. Uneven test-form validation (m3). |
| 10 | Help and documentation | 3 | First-visit orientation, "What is this?" on confidence, the shortcuts dialog, example fills. |
| **Total** | | **29/40** | **Good** |

**Cognitive load:** 1 failure out of 8, which counts as low. The ticket page asks for one decision at a time and the decision bar offers 3 actions. The failure is "minimal choices" on the inbox header: 7 view tabs plus search, category, collapse and shortcuts. That is acceptable for an expert queue but dense at 1280 px, where the tabs wrap to two rows.

**Emotional journey:** the high-stakes moment (money) is reassuring: the reasons are spelled out, the money facts repeat inside the dialog, the confirm button stays disabled with a reason until the box is ticked, and the decision record names the person. The weakest point is M1: the shell sliding away during a money decision undermines the "calm reviewer's desk".

**Personas:**
- **Alex (power user):**
  - `j`/`k`, `a`, Enter and `e`/`r` work, and focus lands on "Next ticket needing approval" after each decision.
  - Red flag: Alex filters by category constantly, and the filter's value is unreadable (M2).
- **Sam (keyboard and screen reader):**
  - Skip links, dialog focus, the slip's reading order, labelled controls and the off switch are all present.
  - Red flags: two moderate axe findings (m16), and a placeholder-only search label for sighted keyboard users (m2).
- **Support agent on a laptop (DESIGN.md 3.1):**
  - Red flags: the shell scrolling away (M1); line-item price ambiguity during a refund (m5); "Needs approval" counts that disagree (m6).
- **Demo visitor:**
  - The orientation notice, the example fills, the "Nothing is emailed" notice and the replace-text confirmation work well.
  - Red flag: the first submit with a typo in the email does nothing (m3).

---

## 6. Audit (Impeccable `audit`)

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | 3 | 0 serious or critical axe findings, strong keyboard model. The category select fails 3.3.2 visibly (M2), placeholder-only search (m2). |
| 2 | Performance | 3 | Production build, transform/opacity-only motion, no chart library, self-hosted fonts. Not profiled (no Lighthouse run), so this is based on limited evidence. |
| 3 | Theming | 4 | Tokens only: no arbitrary values, no raw hex in components (only `themeColor` in metadata), one off-scale spacing step (o4). |
| 4 | Responsive design | 3 | Clean at 320 to 1440 px, 44 px coarse targets, a non-sticky decision bar on short landscape screens. Page scroll at 1280 px and wider (M1). |
| 5 | Implementation integrity | 2 | Two verified layout defects at the primary widths (M1, M2) and the KPI grid background trick (m1). The system is otherwise coherent. |
| **Total** | | **15/20** | **Good** |

**Detector (Assessment B):**
- **Source** `web/app` and `web/components`: 0 findings.
- **Live `/sign-in`** at 1440x900 and 390x844: 0 findings.
- **Signed-in snapshots** (inbox, ticket, stats, report, test email; CSS inlined): 79 findings.
  - **Confirmed:**
    - `cramped-padding` on the KPI `dl` grids. Same cause as m1: the gap background reads as a filled boundary.
    - `flat-type-hierarchy` (m13).
  - **False positives for this project:**
    - `side-tab`: DESIGN.md 9.1 mandates the 4 px risk rules and 2 px selected bars, and the brief wins over the general rule. The 1 px "side-tab" hits are segmented-control borders.
    - `nested-cards`: chart panels with their tables are a single level, which DESIGN.md 19.2 specifies.
    - `low-contrast`: the hover state of the disabled "Previous week" button; disabled text is exempt.
    - The remaining `cramped-padding` hits: flush table cells inside bordered panels, which is the intended table style.

---

## 7. What is good

- **The approval slip (14.6)** is the right place for the product's boldness. It has:
  - a risk-coloured 4 px rule chosen by the highest group;
  - the money facts band, which reads at 7.24:1;
  - groups in the specified order, plain-language explanations and a sensible screen-reader order.
- **The money safeguard works as specified:**
  - The keyboard `a` always opens a dialog.
  - The confirm button stays disabled with its reason shown ("Tick the check above to continue.") until the checkbox is ticked.
  - Cancel sends nothing; I checked this against the API.
  - The note field is hidden when sending an edited reply (D-29).
- **Error states are excellent:**
  - The API outage is reported in place with Try again.
  - A decision made while the API is down shows "The decision could not be saved. Nothing was sent to the customer. Try again." and keeps the dialog open.
  - The 429 shows a rounded wait time and keeps the user's text.
  - The test form being off is a separate, accurate message.
  - An expired cookie redirects with `next`.
  - Not-found pages have the right titles (D-30).
- **The keyboard model** follows WCAG 2.1.4: off in fields, off in dialogs, a real off switch, and `aria-current` and focus handling on the queue.
- **Delivery states** are honest and specific: queued, sending since a given time, stuck after 15 minutes with a warning dialog focused on Cancel, sent with a time, and failed with the SMTP reason and Retry. Retries are attributed to the person ("Retried by Mira Reviewer, …").
- **Untrusted text is handled carefully:** shown as plain `pre-wrap` text with no auto-linking, a caption "Untrusted customer text" on security tickets, and no chain of thought anywhere.
- **Restraint:** one accent, tokens only, no decorative motion, reduced motion respected, reflow at 320 px.

---

## 8. Not tested, and limits

- No real screen reader (NVDA or VoiceOver) run; the ARIA snapshot and axe were used instead.
- No physical touch device; touch was emulated (`hasTouch`, `isMobile`, coarse pointer) in Chromium only. Firefox and Safari were not tested.
- No performance profiling (Lighthouse, Web Vitals).
- Not reproduced: the empty "Needs approval" queue (the database holds over 340 waiting tickets), an empty stats window and an empty reports list. Their copy was read in the source (`queue-pane.tsx`), not rendered. The filtered empty states (search with no match, the empty Processing view) were rendered.
- Not reproduced: the decision 409 conflict, the demo banner (`DEMO_MODE`) and the "policy changed since this draft" citation notice.
- Some states were set in the database for test purposes (listed in section 1); the dashboard rendered and acted on them through the real API.
- The detector cannot sign in, so it scanned saved signed-in page snapshots rather than the live signed-in pages.

---

## 9. Required before approval

1. Fix M1 and M2.
2. Re-capture `docs/screenshots/after/` at 375, 768, 1280 and 1440 px, at least for the inbox, a ticket with an order (including after a wheel over the sidebar at 1440 px), stats and the report week.
3. Re-review on the new commit.

The minor findings should be fixed or recorded as accepted in DESIGN.md section 27. m1, m3, m4 and m5 are the ones most worth fixing before a public demo.

Round 1 reviewed commit `5912f0b74ef5bbe450d44f08fb87663dbba77f75`; round 1 verdict: changes requested (superseded by round 2 below).

---

## 10. Round 2: final review (Stage 7)

- **Commit reviewed:** `0904b7936ddda13d77120d1bdda6d70538d908cf` (fixes in `b504dcc`, spec decisions D-31 to D-43 in `docs/DESIGN.md`). The working tree was clean apart from the new `docs/screenshots/after/` folder; the production build was made from this commit and `web/` has no changes after it.
- **Standard:** `docs/DESIGN.md` including D-31 to D-43. D-37 (no blur validation before the first submit), D-40 (visually hidden KPI strip headings) and D-43 (the "AI-generated" tag rule) are judged as written, not against round 1's suggestions.
- **Impeccable playbooks used:** setup (`impeccable context`; no PRODUCT.md, DESIGN.md as the authority), Operate mode, `critique` with `critique-rubric.md` (heuristics re-scored), `audit` (five dimensions, axe, detector), `adapt` (320, 375, 768, 1280, 1440, 812x375, coarse and fine pointers), `harden` (API down, 429, form turned off, decision while the API is down, stuck and failed replies, long text) and `craft-floor.md` as the bar. `polish` was not run: the reviewer fixes nothing.
- **DEGRADED: single-context (delegated run)**, as in round 1. I judged the running app first and read the detector output afterwards.
- **Setup:** API (`LLM_MOCK=true`, throwaway secrets in the shell only) on 127.0.0.1:8100 after `app.migrate`, `app.rag.ingest` and `seed_demo --extra 60` (nothing new to create); production dashboard (`pnpm build`, `pnpm start`) on 127.0.0.1:3300; the existing database container. The run was interrupted once by a session restart; I restarted the same build and the API and continued. Screenshots taken before the restart come from the same build of the same commit.
- **Test data:** 12 new tickets through the signed n8n webhook and the test form (money refund, unknown order, 80-line email with a 98-character address and a long URL, prompt injection, product question without an order, non-English, long reply, three delivery tickets, a failed one, a test-form one), plus fresh money and non-money tickets for the dialog and API-down checks. As in round 1, some states were set in the database: `draft_promises_money` on the money tickets, a lengthened draft, one ticket set to `failed` with an error ending in a full stop (to test o1), and one reply's claim moved back 20 minutes (stuck). Draining the outbox also marked older approved replies as failed, so the failed-replies count rises from 12 to 17 across the screenshots.
- **Screenshots:** `docs/screenshots/after/`, 124 PNGs, 14.7 MB. All 122 file names from `before/` exist in `after/` (every screen at 375, 768, 1280 and 1440, plus the same states), so the folders pair up by name. Two new files: `new-failed-notice-link-not-underlined-1440.png` (N1) and `inbox-all-send-failed-row-1440.png` (D-38 badge). The files keep their round-1 names even where the bug is gone (for example `bug-document-scroll-after-wheel-1440.png` and `bug-category-select-collapsed-1440.png` now show the fixed state).

### 10.1 Status of round 1 findings

| # | Finding | Status | Evidence (all in `docs/screenshots/after/`) |
|---|---|---|---|
| M1 | Document scrolls at 1280 px and wider | **Fixed** | `document.documentElement.scrollHeight` equals the viewport (800/800 at 1280, 900/900 at 1440) on 9 ticket types (with order, long email, edited, sent, stuck, test form, auto-approved, received, failed) and on `/inbox` and `/inbox?view=all`. A mouse-wheel turn over the sidebar leaves `scrollY` at 0 everywhere (`bug-document-scroll-after-wheel-1440.png`). Viewport shots are exactly 1280x800 and 1440x900 (`ticket-awaiting-money-1280.png`, `-1440.png`), and the money dialog opens over an unshifted shell (`dialog-money-approve-unchecked-1440.png`). |
| M2 | Category select collapsed, no visible label | **Fixed** | Visible "Category" label and a full-width select (387x32 px) showing "All categories" or "Refund" (`inbox-1440.png`, `inbox-768.png`, `bug-category-select-collapsed-1440.png`). |
| m1 | Grey KPI filler cells | **Fixed** | Empty cells are `surface` white on Stats, the report and the stats skeleton (`stats-1440.png`, `report-week-1440.png`, `loading-stats-1440.png`). |
| m2 | Search has no visible label | **Fixed** | Visible label "Search subject or email" and the full placeholder at 768 px and wider (`inbox-768.png`, `inbox-1440.png`). |
| m3 | Lost first submit on the test form | **Fixed (D-37)** | Typing "not-an-email" and clicking "Create test ticket" submits: the error summary lists both errors (email and empty message) and takes focus; the button did not move under the pointer (`test-email-validation-errors-1440.png`, `-375.png`). |
| m4 | "Final reply" on rejected drafts, "(edited)" on auto-approved | **Fixed (D-32, D-43)** | Headings read from the DOM: awaiting "AI draft" + tag; approved as drafted "Final reply" + "Approved as drafted." + tag; edited "Final reply (edited)" + "Edited by Mira Reviewer before sending." + "Show original AI draft", no tag; auto-approved "Final reply" + "Composed automatically from verified order or FAQ facts; the AI draft was not used." + "Show AI draft", no tag; rejected "Rejected draft" + "Not sent." + tag; failed "AI draft (not sent)". (`ticket-rejected-1440.png`, `ticket-auto-approved-1440.png`, `ticket-approved-edited-1440.png`.) |
| m5 | Ambiguous unit price | **Fixed (D-33)** | "4 × Stoneware Mug, Moss Glaze · €96.00 / €24.00 each"; quantity 1 shows only the line total (`ticket-awaiting-money-768.png`). |
| m6 | 282 vs 354 needs-approval counts | **Fixed (D-31)** | Stats "Needs approval now 382 · 310 of them received in the last 7 days" while the Inbox badge shows 382 in the same session (`stats-1440.png`). Strip headings "Tickets and decisions · last 7 days" and "AI cost and reliability · last 7 days" exist as hidden h2s (D-40). |
| m7 | Bars not on a common baseline | **Fixed** | All bars start at the same x in every list (`stats-1440.png`, `report-week-1440.png`). |
| m8 | Collapsed email cuts a line in half | **Fixed** | The clamp ends on a whole line with an ellipsis, "Show full email" right below (`ticket-long-email-body-1440.png`). |
| m9 | Skeleton spacing | **Fixed** | Gaps between label and body bars and between sections (`ticket-processing-1440.png`, `loading-stats-1440.png`, `loading-ticket-1440.png`, `loading-ticket-375.png`). |
| m10 | Processing notice never escalates | **Fixed (D-34)** | Attention notice "Taking longer than usual · The agent has not finished after 1 h 19 min. It may not be running. An operator can process waiting tickets with `process_pending`." (`ticket-processing-1440.png`). The slower 30 s polling was not measured. |
| m11 | No way to find failed replies | **Fixed as specified (D-38), with N1 and N2 below** | Notice "{n} replies could not be sent. Their tickets are marked “Send failed” in the queue. Show all tickets" linking to `/inbox?view=all`; the link is hidden when the All view is already shown; rows carry a "Send failed" badge (`inbox-all-send-failed-row-1440.png`). Finding 15+ failed rows among 1,000+ tickets still means scrolling and Load more until the API filter in G-4 exists. |
| m12 | Category summary contradicts the chart | **Fixed** | "Most common: Refund (371 tickets). 99 tickets not classified." (`stats-1440.png`). |
| m13 | h3 smaller than body | **Fixed (D-36, D-42)** | "Shipments" is 14 px / 600; chart panel titles stay 16 px. |
| m14 | Key caps on touch phones | **Fixed (D-35, D-41)** | Visible `kbd` in the decision bar: 0 at 375 (coarse), 0 at 768 (fine), 5 at 1280 and 1440 (fine), 0 at 1440 with a coarse pointer. |
| m15 | Notices push the queue below the fold at 375 | **Fixed** | The orientation notice starts collapsed to its heading; the first ticket starts at y=467 of 812 (was about 690) (`inbox-375.png`). |
| m16 | axe `region` and `landmark-unique` | **Fixed** | Neither rule fires in any of the 45 round-2 scans. |
| o1 | Double full stop | **Fixed** | "…No draft was written." then the next sentence (`ticket-processing-failed-1440.png`). |
| o2 | Reserved-name copy | **Fixed** | Matches DESIGN.md 21.1 word for word (`sign-in-error-reserved-name-375.png`). |
| o3 | "Try again" icon inconsistent | **Fixed** | Both notices show `ArrowClockwise` (`error-api-down-ticket-1440.png`). |
| o4 | `pl-9` | **Fixed** | No `pl-9` left in `web/`. |
| o5 | Reason order within a group | **Fixed** | Security: Possible prompt injection, Credentials mentioned, Order belongs to another email; Money and Draft checks also follow the 16.3 row order (ARIA snapshot of the slip; `ticket-security-1440.png`). |
| o6 | Focus ring on dialog titles | **Fixed (D-39)** | Ticket h1, money-dialog and shortcuts-dialog titles take focus with no outline; every tab-order control keeps the 2 px petrol ring; the error summary keeps its border (`dialog-keyboard-shortcuts-1440.png`, `focus-primary-button-in-dialog-1440.png`). |
| o7 | Ctrl/Cmd+Enter missing from the list | **Fixed** | Last row of the shortcuts table: "Ctrl + Enter · Reply editor, dialogs, test form · Submit (Cmd + Enter on a Mac)". At 900 px it sits just below the fold of the dialog's own scroll area. |
| o8 | "Sent no data" delivery copy | **Fixed** | "No replies were emailed this week." (`report-week-1440.png`). |
| o9 | Name helper missing the limit | **Fixed** | "Shown on the decisions you make. Up to 80 characters." (`sign-in-1440.png`). |

**Summary:** 2 of 2 major, 16 of 16 minor and 9 of 9 optional findings are fixed (m11 as specified, with the G-4 limit noted).

### 10.2 New findings

**N1 (major). The "Show all tickets" link in the failed-replies notice is told apart from the sentence by colour alone**
- **Screen and viewport:** every queue screen (`/inbox`, every `/tickets/[id]` at 1280 px and wider, the mobile inbox and the drawer route), all widths. 18 of 45 axe scans.
- **Evidence:** axe `link-in-text-block`, impact **serious**: "The link has insufficient color contrast of 1.11:1 with the surrounding text (minimum 3:1; link `#0e5762`, text `#4a4843`) … no styling (such as underline) to distinguish it". Computed style: `text-decoration-line: none`; the underline appears only on hover. `new-failed-notice-link-not-underlined-1440.png`, `inbox-1440.png`.
- **Cause:** `web/components/queue/queue-pane.tsx`, `DeliveryNotice`: the link sits inside the notice's sentence but uses `linkClasses` (`hover:underline`).
- **Why major:** it fails WCAG 1.4.1 Use of Color (level A; failure technique F73), which my severity scale counts as major, and it breaks DESIGN.md 14.4 ("underline on hover and always inside prose"). It is new in this commit (the round-1 notice had no link).
- **Fix:** give links inside notice or body text a permanent underline (for example an inline-prose variant of `linkClasses` with `underline underline-offset-2`), and add an axe or unit check for it. Check other inline links that use `linkClasses` inside sentences at the same time.

**N2 (minor). The top of the queue is taller at desktop widths, so fewer tickets show**
- **Screen and viewport:** `/inbox` and the queue beside `/tickets/[id]`, 1280 and 1440.
- **Evidence:** at 1440x900 the first ticket row starts at y=611 with the orientation notice and the failed-replies notice (round 1: about 480), and at y=388 once the orientation notice is dismissed. About three rows are visible instead of four and a half (`ticket-awaiting-money-1440.png` against `before/ticket-awaiting-money-1440.png`). The failed-replies notice takes three lines in the 420 px queue, while D-38 specifies a one-line notice (`new-failed-notice-link-not-underlined-1440.png`).
- **Why minor:** nothing is hidden or broken and the orientation notice can be dismissed, but the queue is the agent's main view (DESIGN.md 3.1, 12.2).
- **Fix (architect's call):** shorten the notice at 768 px and wider so it fits one line (for example "{n} replies not sent · Show all tickets", keeping the full sentence for screen readers), and consider putting search and category on one row at 1280 px and wider with labels above each, which keeps M2 and m2 fixed while saving about 60 px.

**N3 (optional). Row metadata wraps on rows with three badges**
- **Evidence:** "Approved · Money · Send failed · Refund · 75%" pushes "#1047" to its own line in the 420 px queue (`inbox-all-send-failed-row-1440.png`).
- **Fix:** let the order number drop first, or allow the badge line to truncate the secondary metadata, so rows keep one height.

### 10.3 Accessibility results (round 2)

**axe-core 4.14.1** (WCAG 2.0, 2.1 and 2.2 A and AA, plus best practice), 45 scans: 20 screens and states at 1440 and at 375 (inbox, All view, empty search, awaiting money, long email, approved, rejected, stuck sending, send failed, auto-approved, edited, non-English, ticket not found, processing, failed, stats, reports, report week, test email, page not found), the money dialog at both widths, the mobile drawer, and sign-in with and without errors.
- **Critical:** 0.
- **Serious:** 1 rule, `link-in-text-block`, on 18 scans: N1. Colour contrast passes everywhere else.
- **Moderate and minor:** 0 (m16 is fixed).

**Keyboard and interaction checks (re-run on this commit):**
- **Tab order** from "Skip to main content" through the wordmark, navigation, "Sign out", "Skip to ticket" and the queue controls; 2 px ring with a 2 px offset (−2 px on queue rows).
- **Shortcuts:** `j`/`j`/`k` move through tickets and focus the selected row; `/` focuses search; `?` opens the list (focus on its title, no ring, D-39). With single-key shortcuts off, `j`, `a` and `?` do nothing; on again, `j` navigates. A `j` typed in the search field is typed, not used as a shortcut.
- **Money dialog:** initial focus on the title; "Approve and send" disabled with "Tick the check above to continue."; Esc returns focus to the ticket h1 and Cancel leaves the ticket `awaiting_approval` (checked through the API); checkbox, note and approve give `approved` and a toast, focus on "Next ticket needing approval".
- **Quick approve** (`a`): focus on the confirm button; Enter approves.
- **Edit:** `e` focuses the editor; Esc with changes opens "Discard your edits?" focused on "Keep editing"; sending the edited reply records `decision_action = edit`.
- **Reject:** `r` focuses the reason field; rejecting gives `rejected`.
- **Delivery:** stuck reply ("Sending has not finished for 7 h.") opens the warning dialog focused on Cancel (`dialog-retry-stuck-1440.png`); a failed reply retries without a dialog and shows "Queued · Retried by Mira Reviewer, 12 Dec 2026, 12:46 EET"; a sent reply shows "Sent 12 Dec 2026, 05:16 EET."
- **Reprocess** of a failed ticket goes back to processing and then `awaiting_approval`.
- **Filters:** search with no match, the Refund filter, the Failed and empty Processing views; Load more by keyboard moves focus to the first new row.
- **Test form:** the replace-text confirmation, a successful submission (toast, then the processed ticket), validation (m3 above), 429 ("The test form has reached its limit for now · No ticket was created. Try again in about 58 minutes. Your text is kept."; text kept, button enabled) and the form turned off (`test-email-form-turned-off-*.png`).
- **API down:** inbox, ticket, stats, reports and the test form report "Can't reach the Support Copilot API" with Try again; a decision made after the API stopped shows "The decision could not be saved. Nothing was sent to the customer. Try again." and keeps the dialog open (`error-decision-api-down-1440.png`).
- **Sign-in:** empty name, reserved name, wrong password (focus on the password), rate limit, show password, and an expired session redirecting to `/sign-in?next=%2Fstats`.
- **Not found:** ticket not found, bad id and unknown page have the right titles.
- **Mobile:** the drawer opens and Esc returns focus to "Menu"; the money dialog fits at 375 (343x514 px).
- **Reflow:** no horizontal scroll at 320 px on any screen. **Coarse targets at 375:** all at least 44 px except skip links, the wordmark (24 px) and an inline link (20 px), which fall under the exceptions.
- **Reduced motion:** dialog transforms removed (`transform: none`, 120 ms fade). **Forced colours:** badges and rules stay visible (`forced-colors-ticket-security-1440.png`).

**Detector (Assessment B, read after the browser review):**
- **Source** `web/app` and `web/components`: 1 finding, `side-tab` on `customer-email.tsx` (`border-l-2`). False positive: DESIGN.md 21.3 item 2 specifies the 2 px `line-strong` left border on the email body.
- **Signed-in snapshots** (inbox, ticket, stats, report, test email; CSS inlined): 84 findings (round 1: 79). The same families as round 1: `side-tab` (the mandated 4 px risk rules and 2 px selection bars), `nested-cards` (chart panels with their tables), `low-contrast` (the disabled "Previous week" button), `cramped-padding` (flush table cells and bordered list rows), and `flat-type-hierarchy` on the ticket (h3 14 px = body 14 px, which D-36 now specifies on purpose; weight separates them). None is a new problem; the small increase comes from the new visible filter labels and notice rows.

### 10.4 Critique and audit (round 2)

**Heuristics (0 to 4):**

| # | Heuristic | Round 1 | Round 2 | Key issue / next point |
|---|---|---|---|---|
| 1 | Visibility of system status | 3 | 4 | Stuck processing escalates (m10), every delivery state is explicit, failed replies are marked on rows. |
| 2 | Match with the real world | 3 | 4 | Reply headings follow the real outcome; line totals with "each"; live "now" counts. |
| 3 | User control and freedom | 3 | 3 | The shell no longer scrolls away; decisions are final by design (no undo after sending). |
| 4 | Consistency and standards | 2 | 3 | Filters, KPI cells and counts are consistent; one link breaks the prose-link rule (N1). |
| 5 | Error prevention | 3 | 4 | No more lost submit; money checkbox, stuck-retry warning, discard and replace confirmations. |
| 6 | Recognition rather than recall | 3 | 4 | Visible labels on search and category; key caps only where keys exist. |
| 7 | Flexibility and efficiency | 3 | 3 | Full keyboard model with an off switch; no saved views or reply-status filter (G-4). |
| 8 | Aesthetic and minimalist design | 3 | 3 | Quiet and coherent; the queue header and stacked notices are heavy at desktop widths (N2). |
| 9 | Error recovery | 3 | 4 | Every failure names its cause, keeps input and offers the next step; the test form now reports every error at once. |
| 10 | Help and documentation | 3 | 3 | Orientation, "What is this?", complete shortcuts list; nothing beyond that. |
| **Total** | | **29/40** | **35/40** | **Good** (upper end of the band) |

**Cognitive load:** still 1 failure of 8 (low): the inbox header at 1280 to 1440 px now has 7 view tabs, two labelled controls, two icon buttons and up to two notices before the first ticket.

**Personas:** Alex (power user) can now read the category filter and gets key caps only where the keys work; the queue shows fewer rows (N2). Sam (keyboard and screen reader) gets a clean axe run except N1, which is exactly a colour-only cue for low-vision and colour-blind users. The support agent on a laptop no longer loses the shell, sees unambiguous line totals and matching counts. The demo visitor no longer loses the first submit.

**Audit:**

| # | Dimension | Round 1 | Round 2 | Key finding |
|---|---|---|---|---|
| 1 | Accessibility | 3 | 3 | One serious axe rule (N1, WCAG 1.4.1); otherwise clean, strong keyboard model. |
| 2 | Performance | 3 | 3 | Production build, transform/opacity motion, no chart library. Not profiled. |
| 3 | Theming | 4 | 4 | Tokens only; the off-scale `pl-9` is gone. |
| 4 | Responsive design | 3 | 4 | No page scroll at desktop widths, reflow at 320 px, 44 px coarse targets, collapsed orientation on phones. |
| 5 | Implementation integrity | 2 | 3 | Both layout defects fixed with e2e coverage (`web/tests/e2e/layout.spec.ts`); one regression (N1). |
| **Total** | | **15/20** | **17/20** | **Good** |

### 10.5 Not tested, and limits (round 2)

- No real screen reader, no physical touch device, Chromium only, no performance profiling (as in round 1).
- Not measured: the 30 s polling interval of D-34.
- Not reproduced: an empty "Needs approval" queue, an empty stats window, an empty reports list, the decision 409 conflict, the demo banner and the "policy changed since this draft" notice (as in round 1).
- Some states were set in the database (section 10, test data). The detector scanned saved signed-in snapshots, not live pages.
- Headless Chromium hides scrollbars, so the screenshots do not show the scrollbar of the shortcuts dialog's list.

### 10.6 Required before approval

1. Fix N1 (underline the "Show all tickets" link, and any other link inside running text) on a new commit.
2. Re-run axe on the queue screens and re-capture at least `inbox-1440.png`, `inbox-375.png` and the failed-notice close-up in `docs/screenshots/after/`.
3. Re-review that commit; this review does not carry over to it.

N2 and N3 can be fixed in the same pass or recorded as accepted in DESIGN.md section 27.

Round 2 reviewed commit `0904b7936ddda13d77120d1bdda6d70538d908cf`; round 2 verdict: changes requested (superseded by round 3 below).

---

## 11. Round 3 (Stage 7, final)

- **Commit reviewed:** `464f9a09db36034205966f721686ec104b0a1f65` (HEAD of `feat/dashboard`). The web fixes are in `0171613c8a7d5470885c12e5a9bc5805a81ab0b5`; `464f9a0` adds D-47 to `docs/DESIGN.md` only, and `web/` has no change after `0171613`. The working tree was clean apart from the screenshot updates below.
- **Standard:** `docs/DESIGN.md` with D-44 (links underlined at rest, 15.3a), D-45 (compact failed-replies notice, search and category on one row at 1280 px and wider), D-46 (queue row line 3 on one line) and D-47 (badges wrap whole beside the order number and confidence; category hidden below 2.5rem).
- **Impeccable playbooks used:** setup (`impeccable context`, run earlier in this session), Operate mode, `audit` (axe, links, the detector), `critique` with `critique-rubric.md` (heuristics re-scored), `adapt` (320, 375, 768, 1024, 1280, 1440, 812x375), `harden` (long badge rows, the longest category value, the All view) and `craft-floor.md` as the bar. `polish` was not run. **DEGRADED: single-context (delegated run)**, as in rounds 1 and 2.
- **Setup:** a new production build (`pnpm build`, then `pnpm start`) of this commit on 127.0.0.1:3300; the API (`LLM_MOCK=true`, throwaway secrets in the shell only) on 127.0.0.1:8100; the same database. I created a fresh awaiting money ticket and a fresh non-money ticket, because round 2's flows had decided the earlier ones. The round-2 failed ticket had been reprocessed, so I set it back to `failed` with the same error before retaking its screenshots.

### 11.1 Status of round 2 findings

| # | Finding | Status | Evidence (all in `docs/screenshots/after/`) |
|---|---|---|---|
| N1 | "Show all tickets" told apart by colour only | **Fixed (D-44)** | axe `link-in-text-block` no longer fires (0 violations in 45 scans). The link has a 1 px underline at rest with a 2 px offset, thickening to 2 px on keyboard focus with the 2 px petrol ring (`new-failed-notice-link-not-underlined-1440.png`, kept under its round-2 name so the pair lines up, now showing the fixed state; `focus-failed-notice-link-1440.png`; `failed-notice-375.png`). |
| N2 | Queue top too tall at desktop widths | **Fixed (D-45)** | The notice is one line, 32 px tall, at every width ("21 replies not sent. Show all tickets"; the rest of the sentence is read by screen readers; in the All view it reads "21 replies not sent. Look for “Send failed”.", `failed-notice-all-view-1440.png`). Search and category share one row at 1280 px and wider. First queue row: y=475 at 1440x900 (round 2: 611), y=495 at 1280x800, y=399 at 1024, y=455 at 768, y=413 at 375 (`inbox-1440.png`, `inbox-1280.png`, `inbox-768.png`, `inbox-375.png`). |
| N3 | Order number wrapped onto its own line | **Fixed (D-46, D-47)** | All view after 8 Load more (225 rows): line 3 is one line on every row at 768 px and wider except rows with three badges (10 rows at 1440, 18 at 1280), where the badges wrap whole and the order number and confidence stay beside them. The order number is never on a line of its own; the category truncates or hides as specified (`inbox-all-send-failed-row-1440.png`, `-1280.png`, `-375.png`, `queue-row-badges-wrap-1440.png`, `-1280.png`, `-375.png`). |

### 11.2 Link audit (D-44, 15.3a)

I collected every visible link on 17 routes at 1440 and at 375 (inbox, All view, empty search, five ticket states, a reply that failed, a ticket still processing, stats, reports, a report week, a non-Monday week, a missing week, test email, ticket not found, page not found) and read its computed `text-decoration-line`:
- **Underlined at rest (13 distinct links):** "Show all tickets", "Send a test email" (orientation), "Clear filters", "Track the parcel (opens in a new tab)", the week links in the reports table, and the failed ticket ids on the report. All use `fg-accent`, a 1 px underline and a 2 px offset. Buttons styled as text links ("Clear filters", "Show full email") use the same style, so they look the same.
- **Not underlined, all in the exempt contexts:**
  - skip links (they look like buttons once focused);
  - the wordmark and sidebar or drawer navigation;
  - the view tabs and the stats period selector (segmented);
  - queue rows (69 of them);
  - button-styled links ("Next ticket needing approval", "Next week", "Week of 30 Nov 2026", "Back to inbox", "Go to inbox");
  - the ArrowLeft back links ("All reports", and "Inbox" on the mobile ticket header).
- **From the source:** the error-summary links on the test form use their own `underline underline-offset-2` in `danger-fg`, and toast action links use `linkClasses`. No toast in the current code passes an action, so none was rendered. `plainLinkClasses` (no underline) is used once, for the "All reports" back link.
- **Result:** no text link in running text or standalone text is left without an underline.

### 11.3 New findings

**R3-1 (minor). At 1280 px the category select clips "Product question"**
- **Screen and viewport:** `/inbox` and the queue beside `/tickets/[id]`, 1280 (the 172 px select). The value fits at 1440 (190 px select) and below 1280, where the full-width layout applies.
- **Evidence:** `inbox-filter-product-question-1280.png` and `category-select-product-question-1280-zoom3x.png`, where the final "n" is cut off before the chevron. The 1440 comparison is `inbox-filter-product-question-1440.png`. The text is 107 px wide; the select has `px-3 pr-8` and `appearance: auto`, so Chromium reserves its own arrow area as well as the 32 px right padding.
- **Why minor:** D-45 says the selected value "must stay fully readable at 172 px". Only one letter of one value is lost, at one width range, and the summary line under the filters repeats the full value ("Showing 6 tickets · Product question"), so nobody is misled.
- **Fix:** reduce the right padding when the native arrow is drawn (for example `pr-2`), or switch to `appearance: none` with the chevron icon inside the 32 px padding. Then add an e2e check that `scrollWidth <= clientWidth` for the selected option text at 1280.

**R3-2 (optional). In wrapped rows the order number and confidence sit between the two badge lines**
- **Evidence:** in rows with three badges, the order number and confidence are vertically centred on the two-line badge group (14 px below the first badge line) (`queue-row-badges-wrap-1440.png`). D-47 describes them as "on the right of the first line".
- **Fix:** align them with the first badge line (`self-start` with the badge line height), or reword D-47 to "beside the badges, vertically centred". Either is fine; the architect confirmed the built version.

### 11.4 Accessibility and regression checks (round 3)

- **axe-core 4.14.1:** 45 scans, the same set as round 2. That covers every queue screen (inbox, All view, empty search and 12 ticket states at 1440 and 375), plus stats, reports, report week, test email, not found, both money dialogs, the drawer and sign-in. Result: **0 critical, 0 serious, 0 moderate, 0 minor.**
- **Page scroll (M1 regression check):** with the new screen-reader-only text in the notice and rows, the page still never scrolls at 1280 or 1440. `scrollHeight` equals the viewport on 9 ticket types and both inbox views, and `scrollY` stays 0 after a wheel turn over the sidebar.
- **Search and category (D-45):** at 1280 px and wider the visible label reads "Search" and the input's accessible name is "Search subject or email", so the visible word starts the name and label-in-name holds; the placeholder is "Subject or email". Below 1280 px the full label is visible; at 375 the label is visually hidden as before. Both controls are 172 px at 1280 and 190 px at 1440.
- **Keyboard:** the "Show all tickets" link is in the tab order and shows the 2 px petrol ring. Tab order from the skip link and `j`/`j`/`k` behave as in round 2. `/` focuses search, and Load more by keyboard moves focus to the first new row. The shortcuts dialog opens focused on its title with no ring (D-39). The stuck-retry dialog opens focused on Cancel.
- **Reflow:** no horizontal scroll at 320 px on any screen. Line 3 never overflows; at 320 px the badges wrap whole on 57 of 225 rows, which is the specified last resort.
- **Touch targets at 375 (coarse):** unchanged from round 2. Everything is at least 44 px except the skip links, the wordmark and inline links, which fall under the exceptions; "Show all tickets" is an inline link in a sentence.
- **Detector:**
  - Source: 1 finding, the same `side-tab` false positive on `customer-email.tsx` (the 2 px left border is specified in 21.3).
  - Snapshots: 82 findings (round 2: 84), in the same rule groups as before. Nothing new.

### 11.5 Screenshots (round 3)

- **Retaken from this commit's build (67 files, same names as before):**
  - every screen at 375, 768, 1280 and 1440;
  - all ticket states at 1440 and the 375 ticket states;
  - the queue interactions: skip link, row focus, split view, search with no match, Refund filter, Failed and Processing views, Load more, orientation dismissed, the category filter;
  - forced colours, the shortcuts and stuck-retry dialogs, the landscape phone, and the failed-notice close-up.
- **New (11 files):**
  - `failed-notice-375.png`, `failed-notice-all-view-1440.png`, `focus-failed-notice-link-1440.png`;
  - `inbox-filter-product-question-1280.png`, `-1440.png`, `category-select-product-question-1280-zoom3x.png`;
  - `queue-row-badges-wrap-1280.png`, `-1440.png`, `-375.png`;
  - `inbox-all-send-failed-row-1280.png`, `-375.png`.
- **Kept from round 2:** files for states that do not show the queue, or that need a fresh decision. These are mainly the dialogs that make a decision, the decision results, the error states with the API stopped or capped, sign-in, loading and not-found. The queue in the background of some of those still shows the round-2 layout.
- **Changed state:** `ticket-long-reply-1440.png` and `-375.png` now show the long reply after round 2's edit flow ("Final reply (edited)"), because that ticket was decided.
- **Folder:** `docs/screenshots/after/`, 135 PNGs, about 15.0 MB.

### 11.6 Critique and audit (round 3)

| # | Heuristic | Round 2 | Round 3 | Note |
|---|---|---|---|---|
| 1 | Visibility of system status | 4 | 4 | Compact, specific failed-replies notice; delivery and processing states unchanged. |
| 2 | Match with the real world | 4 | 4 | |
| 3 | User control and freedom | 3 | 3 | Decisions are final by design. |
| 4 | Consistency and standards | 3 | 3 | Links are now consistent everywhere. The 1280 select clip (R3-1) keeps this at 3. |
| 5 | Error prevention | 4 | 4 | |
| 6 | Recognition rather than recall | 4 | 4 | |
| 7 | Flexibility and efficiency | 3 | 3 | No reply-status filter yet (G-4). |
| 8 | Aesthetic and minimalist design | 3 | 4 | Queue header is compact again; rows are one line in nearly all cases. |
| 9 | Error recovery | 4 | 4 | |
| 10 | Help and documentation | 3 | 3 | |
| **Total** | | **35/40** | **36/40** | **Excellent** (lower edge of the band) |

| # | Audit dimension | Round 2 | Round 3 | Note |
|---|---|---|---|---|
| 1 | Accessibility | 3 | 3 | axe is clean. Kept at 3 because no real screen reader was used and the target-size results rely on the exceptions. |
| 2 | Performance | 3 | 3 | Not profiled. |
| 3 | Theming | 4 | 4 | Tokens only. The new compact notice and the container query use existing tokens. |
| 4 | Responsive design | 4 | 4 | 320 to 1440 px clean; layout switch at 1280 as specified. |
| 5 | Implementation integrity | 3 | 3 | N1 to N3 fixed with e2e coverage. R3-1 is a small spec miss at one width. |
| **Total** | | **17/20** | **17/20** | **Good** |

### 11.7 Not tested, and limits (round 3)

- Same as round 2: no real screen reader, no physical touch device, Chromium only, no performance profiling, and the D-34 polling interval was not measured.
- R3-1 was seen in Chromium on Windows. Other browsers draw the native select arrow differently, so the clip may differ there.
- Not re-run in round 3, because their code did not change in `0171613`: the decision dialogs that make a decision, the API-down, 429 and turned-off states, and sign-in. Their round-2 results stand.
- Test states set in the database are listed in sections 1, 10 and 11. The detector scanned saved signed-in page snapshots.

### 11.8 Verdict

No critical or major issues remain. The round-2 major (N1) is fixed and axe is clean on every screen. N2 and N3 are fixed as D-45 to D-47 specify. One new minor issue (R3-1, the select clip at 1280 px) and one optional note (R3-2) are left. They do not block the merge; fix them in the next pass or record them in DESIGN.md section 27.

Round 3 reviewed commit `464f9a09db36034205966f721686ec104b0a1f65`; round 3 verdict: approved for that commit (superseded by round 4 below, because `web/` changed afterwards).

---

## 12. Round 4 (focused re-review after `web/` changed again)

- **Commit reviewed:** `9023d8d451c8eee03d53d87ab762f793c07568d6`. The last `web/` change is in `f9aa153`, after `82626ce`, `9960157` and `4541f65`. D-48 (`9c76f07`) is the standard for the new copy.
  - While I was working, commit `11ec81b` landed on the branch. It touches only `CLAUDE.md` and 10 screenshots that this round had already replaced. It does not change `web/`, so it does not change what was reviewed.
- **Scope:**
  - R3-1 and R3-2.
  - The demo banner (D-48) at 375, 768, 1280 and 1440, with and without larger text.
  - The ticket not-found and page-not-found screens.
  - Tracking links that are not web URLs.
  - The select's focus and forced-colours states.
  - Demo sign-in and the safe redirect.
  - axe on the changed screens.
  - A page-scroll regression check.

  Screens and flows whose code did not change keep their round-3 results.
- **Impeccable playbooks used:** `audit` (axe, forced colours, focus), `adapt` (four widths plus 200% text), `harden` (a `javascript:` tracking URL, an unsafe `next` parameter, banner wrapping) and `craft-floor.md`. **DEGRADED: single-context (delegated run)**, as before.
- **Setup:**
  - A new production build of this commit, served twice:
    - normal mode on 127.0.0.1:3300;
    - `DEMO_MODE=true` on 127.0.0.1:3400. That instance ran with a placeholder demo password (`sample-demo-password`) so that no real or throwaway secret appears in the screenshots.
  - The API on 127.0.0.1:8100 in mock mode, with throwaway secrets in the shell only.
  - The same database.
- **Test data:** for the tracking test I set one decided ticket's `tracking_url` to `javascript:alert(document.cookie)` in the database, then restored the original URL afterwards.

### 12.1 Status of round 3 findings

| # | Finding | Status | Evidence (all in `docs/screenshots/after/`) |
|---|---|---|---|
| R3-1 | "Product question" clipped at 1280 px | **Fixed** | The select is `appearance: none` with a 16 px `CaretDown` inside the 32 px right padding. At 1280: 107 px of text in 126 px of room; the text ends at x=540 and the caret starts at x=563. At 1440: 144 px of room. See `category-select-product-question-1280-zoom3x.png`, `-1440-zoom3x.png`, `inbox-filter-product-question-1280.png` and `-1440.png`. The view and category selects at 375 (343x44) and the 768 select use the same caret (`inbox-375.png`, `inbox-768.png`). |
| R3-2 | Order number and confidence centred between badge lines | **Fixed** | In the All view (225 rows), the order number and confidence on every row are centred on the first badge line (offset 0 px; tolerance 1.5 px). That includes the wrapped rows: 8 at 1440, 16 at 1280, 19 at 375. The order number is never on a line of its own. See `queue-row-badges-wrap-1440.png`, `-1280.png` and `-375.png`. |

### 12.2 Checks on the changes

- **Select, focus and forced colours:**
  - Keyboard focus draws the 2 px petrol ring with a 2 px offset (`category-select-focus-1280-zoom3x.png`, `-1440-zoom3x.png`).
  - In emulated forced colours, the border and focus ring take the system colours and the caret stays visible (`category-select-forced-colors-1280-zoom3x.png`, `-1440-zoom3x.png`). See R4-1.
- **Demo banner (D-48):**
  - **Copy:** at 768 px and wider it reads "Public demo with sample data. Anyone with the demo password, shown on the sign-in page, can make changes."; below 768 it reads "Public demo with sample data." It says nothing about resets or emails.
  - **Size and semantics:** 32 px high at every width, with `--banner-height` = 32px. It is a labelled region ("Demo"), not a live region, and it cannot be dismissed.
  - **Screenshots:** `demo-banner-inbox-375.png`, `-768.png`, `-1280.png` and `-1440.png`; `demo-banner-ticket-375.png`, `-1280.png` and `-1440.png`.
  - **No page scroll at 1280 and 1440 with the banner on:**
    - `scrollHeight` equals the viewport (800/800, 900/900) on the inbox and on a ticket with an order.
    - A wheel turn leaves `scrollY` at 0.
    - The shell starts at y=32 and the decision bar ends exactly at the bottom of the viewport.
  - **Below 1280 the page scrolls, as designed:** the banner stays at the top and the mobile header sticks right below it at y=32 to 88. The decision bar stays at the bottom of the viewport (`demo-banner-ticket-scrolled-375.png`).
  - **Harden (200% root text size):**
    - At 1280 the banner wraps to two lines and grows to 97 px; `--banner-height` follows it (97px), the shell starts at 97 and the page still does not scroll (`demo-banner-wrapped-200pct-1280.png`).
    - At 768 it also grows to 97 px and the content starts below it.
- **Demo sign-in:**
  - The page shows "Demo access: use any name and the password sample-demo-password." (`sign-in-demo-1440.png`, `sign-in-demo-375.png`).
  - Signing in with `?next=//evil.example/x` lands on `/inbox`, so the external redirect is refused.
- **Not found (D-48):**
  - "Ticket not found · There is no ticket with this id. Check the link, or go back to the inbox." with "Back to inbox", titled "Ticket not found · Support Copilot". There is no reset wording (`ticket-not-found-1440.png`, `ticket-not-found-375.png`, `ticket-bad-id-1440.png`).
  - On client-side navigation, focus lands on the h1.
  - The unknown page reads "This page doesn't exist. Check the address, or start again from the inbox." with "Go to inbox".
- **Tracking URL that is not http(s):** shown as plain mono text under "Tracking page", with no link (no `a[href^="javascript"]` on the page) (`ticket-tracking-url-not-web-1440.png`).
- **Page scroll regression check (normal mode):** `scrollHeight` equals the viewport on 9 ticket types and both inbox views at 1280 and 1440.

### 12.3 axe (round 4)

axe-core 4.14.1, the same rule sets as before, 24 scans (the demo sign-in pages were scanned again after the restart with the placeholder password):
- **Normal mode:** inbox, All view, the Product question filter, a money ticket and a security ticket, each at 1440, 1280 and 375.
- **Not-found and tracking:** ticket not found at 1440 and 375, and the ticket with a non-web tracking URL.
- **Demo mode:** inbox and ticket with the banner at 1440 and 375, and demo sign-in at 1440 and 375.

**Result: 0 violations of any impact.**

### 12.4 New findings

- **R4-1 (optional).** In forced-colours mode, the select's caret keeps its token grey (`rgb(122, 119, 111)`) instead of taking a system colour, while the border and text do. It stays visible and it is decorative (`aria-hidden`), and the control is still clearly a select. For full system-colour fidelity, give the icon `forced-color-adjust: auto` with `currentColor` from the select, or the `CanvasText` system colour in forced-colours mode.
- **R4-2 (optional, existing behaviour).** When the ticket not-found page is opened directly (a full page load), focus stays on the document. Focus moves to the h1 only on client-side navigation. A full load starting at the top of the document is normal browser behaviour, and the title announces the state, but D-30's wording ("focus lands on its h1") could say "after in-app navigation". This is not a regression: `not-found.tsx` changed only its copy.

### 12.5 Screenshots (round 4)

- **Replaced (same names):**
  - `inbox-375.png`, `inbox-768.png`;
  - `inbox-filter-product-question-1280.png`, `-1440.png`, `category-select-product-question-1280-zoom3x.png`;
  - `queue-row-badges-wrap-1280.png`, `-1440.png`, `-375.png`;
  - `ticket-not-found-1440.png`, `ticket-bad-id-1440.png`.

  These 10 were swept into commit `11ec81b` while the round was running.
- **New (18):**
  - `category-select-product-question-1440-zoom3x.png`, `category-select-focus-1280-zoom3x.png`, `category-select-focus-1440-zoom3x.png`, `category-select-forced-colors-1280-zoom3x.png`, `category-select-forced-colors-1440-zoom3x.png`;
  - `demo-banner-inbox-375.png`, `demo-banner-inbox-768.png`, `demo-banner-inbox-1280.png`, `demo-banner-inbox-1440.png`;
  - `demo-banner-ticket-375.png`, `demo-banner-ticket-1280.png`, `demo-banner-ticket-1440.png`, `demo-banner-ticket-scrolled-375.png`, `demo-banner-wrapped-200pct-1280.png`;
  - `sign-in-demo-375.png`, `sign-in-demo-1440.png`;
  - `ticket-not-found-375.png`, `ticket-tracking-url-not-web-1440.png`.
- **Folder:** 153 PNGs, about 16.1 MB. That is slightly above the 15 MB guide: the new demo-mode set adds about 1 MB.

### 12.6 Not tested, and limits (round 4)

- Same limits as before: no real screen reader, no physical touch device, Chromium only, no profiling.
- Forced colours was emulated in Chromium, not a real Windows high-contrast theme.
- Not re-run in round 4, because their code did not change:
  - the decision dialogs that make a decision;
  - the API-down, 429 and turned-off states;
  - the stats and reports screens and the test form.
- The decision-404 copy (`action-result.ts`) was not rendered. It needs a ticket deleted between loading and deciding; the copy was read in the source and matches D-48.
- The rate-limit change (trusted client address) and clearing reply drafts at sign-in or sign-out are behaviour changes without a visual state; they were not exercised here.

### 12.7 Verdict

No critical or major issues remain. R3-1 and R3-2 are fixed, the D-48 banner and copy are right at every width (including wrapped text), the page never scrolls at 1280 or 1440 with or without the banner, and axe is clean on every changed screen. Two optional notes (R4-1, R4-2) are left for a later pass.

Round 4 reviewed commit `9023d8d451c8eee03d53d87ab762f793c07568d6`; round 4 verdict: approved for that commit (merged to `main` with the dashboard PR; superseded by section 13 for milestone 9).

---

## 13. Milestone 9: public demo and daily LLM budget (D-49, D-50)

- **Branch:** `docs/release`. **Commit reviewed:** `54d0f75` (the last `web/` change; `web/` changed in `22de1d9` and `54d0f75` since `main`).
- **Standard:** `docs/DESIGN.md` 12.1, 14.7, 14.14, 16.2, 20.3, 20.4, 21.1, 21.4 and decisions D-49 and D-50.
- **Impeccable:** Operate mode; playbooks `critique`, `audit`, `adapt` and `harden`, with `craft-floor.md` as the bar. DEGRADED single-context run, as in earlier rounds; the detector (`impeccable detect`) ran last over the changed components and returned no findings.
- **Out of scope by instruction:** the banner copy when web `DEMO_MODE` is on but the API does not confirm demo mode. D-51 (`a678e4d`) replaces it with an attention-tone warning in a later `web/` commit, which gets its own short confirmation round.

### 13.1 Setup

- Production build of `web/` at `54d0f75` (`pnpm build`, then `pnpm start`), Chromium through Playwright, axe-core 4.14.1 injected. Throwaway secrets lived in the shell only.
- **Demo and budget runs used a scratch database** (`copilot_review` on the same Postgres: migrations, ingest, `seed_demo --extra 20`, mock mode), dropped afterwards. The shared dev database was used only for the normal-mode regression run.
- Four stacks, one at a time, API on 8100:
  1. **Demo:** API `DEMO_MODE=true`, `LLM_MOCK=true`; web `DEMO_MODE=true` with the placeholder password `sample-demo-password` (every demo screenshot shows only that placeholder).
  2. **Demo with the budget reached:** as 1, plus `LLM_MOCK=false`, `LLM_DAILY_BUDGET_USD=0` and a fake key. The budget refuses every call before any network request, so no model was called. A second web server without `DEMO_MODE` showed the same state without the banner.
  3. **Normal:** API mock mode on the dev database, web without `DEMO_MODE`.
  4. **Mismatch:** web `DEMO_MODE=true` against the normal API (stack 3).

### 13.2 What was checked

**Demo banner (12.1, D-49).**
- The copy comes from the API config. At 768 px and wider: "Public demo with sample data. Replies are never emailed, and all tickets reset every day at 03:00 UTC. Anyone with the password shown on the sign-in page can make changes." Below 768 px: "Public demo: no emails, resets daily at 03:00 UTC." The 03:00 comes from `demo_reset_at` (`2026-12-13T03:00:00Z`).
- Height: 32 px at 375, 1280 and 1440. At 768 the long sentence wraps to two lines and the strip grows to 49 px; `--banner-height` follows (49px), as the spec allows.

**No page scroll at 1280 and 1440 with the banner and the budget notice both shown.**
- Page height equals the viewport (800/800, 900/900) on the inbox and on a budget-failed ticket. The wheel test left `scrollY` at 0 and there is no horizontal overflow.
- On an awaiting ticket (banner only), the decision bar ends exactly at the viewport bottom.
- Below 1280 the page scrolls as designed, with the banner sticky at the top.

**Demo approval copy (14.7, 15.6, 20.4).** All on an n8n ticket in demo mode:
- **Decision bar:** "Approve", with the helper "Demo: the reply will not be emailed." at all four widths.
- **Quick-approve dialog** (opened with `a`): title "Approve this reply?", line "Demo: nothing is emailed.", button "Approve". Focus starts on the confirm button.
- **Edit mode:** "Save edited reply".
- **Money ticket:** the bar says "Review and approve…" and the dialog's confirm button "Approve". In edit mode the bar says "Review and save…" and the confirm button "Save edited reply".
- **Toast after approving:** "Approved. Not emailed: this public demo never sends replies." Focus then moves to "Next ticket needing approval".

**Delivery (16.2).**
- Awaiting a decision in demo mode: "Not emailed", with "Demo: replies are never emailed, even after approval."
- After approval: a neutral "Not emailed" badge with the `Info` icon and "Not emailed: this public demo never sends replies.", with no retry button, at 1440 and 375.
- In normal mode the text is unchanged ("Nothing is sent until a person approves the draft."). The quick dialog there still reads "Approve and send this reply?", and the toast "Approved. The reply is queued for sending."

**Ticket not found (20.3).**
- Demo: the second sentence "The public demo resets every day at 03:00 UTC, so older ticket links stop working." appears at 375 and 1440, and the title is "Ticket not found · Support Copilot".
- Normal mode: no reset wording.

**Budget reached (20.3, D-49, D-50).**
- **API state:** `failure_reason` is `llm_budget` on both new tickets (n8n and test form).
- **Failed-ticket notice:**
  - Attention tone (amber background), h2 "Daily AI budget reached", and the body copy exactly as specified.
  - "Reprocess ticket" is disabled, and the visible reason "Available after 00:00 UTC" is wired up with `aria-describedby`.
  - The same holds for the test-form ticket.
- **Queue:**
  - The compact attention notice sits at the very top, above the orientation notice and the failed-replies notice (DOM order budget, orientation, delivery). The stacking test used one reply marked failed in the scratch database.
  - Visible text "Daily AI budget reached. New tickets fail until 00:00 UTC.", followed by the screen-reader-only continuation. It has no link.
- **Test email:** the attention notice "Daily AI budget reached" sits under the "Nothing is emailed" notice, and the submit button stays enabled.
- **Stats:** "Budget reached." in `attention-fg` (rgb(122, 78, 5)), then "Today's LLM spend: $0.00 of the $0.00 daily budget. Resets at 00:00 UTC.", under strip 2.
- **Mock mode** (normal run): no budget notice, no spend line and no budget UI anywhere.

**Sign-in (21.1, D-50).**
- Demo: "Demo access: use any name and the password sample-demo-password." at all four widths, and the page does not scroll.
- Mismatch: no demo notice and no password on the page at 375 or 1440, with no explanation, as D-50 decides.
- The web server logged exactly one warning, "DEMO_MODE is true but the sign-in page shows no demo password: API demo_mode is false." The log contains neither the placeholder nor the throwaway password.

**Regressions in normal mode** (inbox, an awaiting email ticket, test email, stats and ticket not-found at 375, 768, 1280 and 1440):
- no banner and no budget UI;
- no horizontal overflow;
- the page height equals the viewport at 1280 and 1440 on the inbox, the ticket and not-found;
- labels as before ("Approve and send").

### 13.3 axe (milestone 9)

41 scans, **0 violations of any impact**:

| Run | Scans | What was scanned |
|---|---|---|
| Demo | 12 | Sign-in, inbox, awaiting ticket and not-found at 375 and 1440; quick-approve dialog, money dialog and approved ticket at 1440; approved ticket at 375 |
| Budget | 12 | Inbox at 375, 1280 and 1440; failed n8n ticket at 375, 1280 and 1440; failed test-form ticket at 1440; test email at 375, 1280 and 1440; stats at 375 and 1440 |
| Normal and mismatch | 17 | Mismatch sign-in at 375 and 1440; five normal screens at 375, 1280 and 1440 |

Results: `axe-m9-demo.json`, `axe-m9-budget.json` and `axe-m9-normal.json` in the session scratchpad.

### 13.4 Findings

No critical or major findings.

| ID | Severity | Screen, viewport | Finding | Fix |
|---|---|---|---|---|
| M9-1 | Minor | Queue budget notice, 1280 and 375 (fits on one line at 768 and 1440) | 14.14 defines the compact variant as a one-line message with a 32 px target height. In the 384 px queue at 1280, and at 375, the visible sentence wraps to two lines, and the break falls inside the time ("…fail until / 00:00 UTC."). It wraps rather than truncates, so nothing is lost, but it is the D-45 problem again for the new notice. | Architect's call on the copy: shorten the visible part so it fits about 300 px of `text-small` (for example "AI budget used up until 00:00 UTC.") and move "New tickets fail until then" into the screen-reader continuation. Or accept two lines in D-49, and keep "00:00 UTC" together with a no-break space. |
| M9-2 | Minor | Stats, all widths, demo mode | The Approval rate caption "replies sent of decided tickets" and the chart caption "whose reply was sent" say "sent", but in demo mode no reply is ever sent. This copy is older than milestone 9; demo mode makes it untrue (the D-48 / D-49 principle: copy states only what is true). I did not check the metric's API definition. | Architect: use wording that holds on every deployment (for example "approved of decided tickets"), or a demo-aware caption. |
| M9-3 | Optional | Money dialog, demo mode, 1440 | The quick dialog says "Demo: nothing is emailed."; the money dialog only changes its button label. That meets the spec, but the two dialogs are inconsistent. | Add the same line to the money dialog in demo mode. |
| M9-4 | Optional, existing | Ticket "Policies cited", all widths | The source path repeats the document title and mixes separators: "Shipping and delivery › Shipping and delivery > Tracking your order". | Drop the repeated document title, or render the heading path with the same separator. |

R4-1 and R4-2 (optional, from round 4) are unchanged.

### 13.5 Screenshots (milestone 9)

All new, in `docs/screenshots/after/`, prefixed `m9-`; 54 files.

- **Demo:**
  - `m9-sign-in-demo-{375,768,1280,1440}`;
  - `m9-demo-inbox-{375,768,1280,1440}`;
  - `m9-demo-ticket-awaiting-{375,1280,1440}`, `m9-demo-delivery-awaiting-1440`;
  - `m9-demo-quick-approve-1440`, `m9-demo-edit-mode-1440`, `m9-demo-money-dialog-1440`, `m9-demo-money-dialog-edit-1440`;
  - `m9-demo-approved-toast-1440`, `m9-demo-ticket-approved-{375,1440}`, `m9-demo-delivery-not-emailed-1440`;
  - `m9-demo-ticket-not-found-{375,1440}`.
- **Budget reached:**
  - `m9-budget-inbox-demo-{375,768,1280,1440}`, `m9-budget-inbox-1440` (no banner), `m9-budget-queue-notices-1440-zoom2x`;
  - `m9-budget-ticket-failed-{375,768,1280,1440}`, `m9-budget-ticket-failed-testform-1440`;
  - `m9-budget-test-email-{375,768,1280,1440}`;
  - `m9-budget-stats-{375,1440}`.
- **Mismatch:** `m9-mismatch-sign-in-{375,1440}`.
- **Normal regressions:**
  - `m9-normal-inbox-{375,1280,1440}`;
  - `m9-normal-ticket-awaiting-email-{375,1280,1440}`;
  - `m9-normal-test-email-{375,1440}`;
  - `m9-normal-stats-{375,1440}`;
  - `m9-normal-ticket-not-found-{375,1440}`;
  - `m9-normal-approved-toast-1440`.
- **Folder:** about 21.1 MB in total, above the 15 MB guide. The milestone 9 set adds about 5 MB; I removed the redundant 768 px regression shots to keep it down.
- **README screenshots** (separate request, clean data, see 13.6): `docs/screenshots/readme/inbox-1440.png`, `ticket-awaiting-money-1440.png`, `ticket-citations-1440.png` and `stats-1440.png`.

### 13.6 README screenshots

- Captured from a separate scratch database (`copilot_readme`: migrations, ingest and `seed_demo --extra 20`, mock mode), with a normal-mode API and dashboard, then dropped. No random-letter test tickets appear.
- `ticket-awaiting-money-1440.png` is "Chipped mug in my order #1047".
- `ticket-citations-1440.png` shows "Where is my order #1042?", scrolled to the final reply and "Policies cited".
- `stats-1440.png` comes from mock mode, so the cost and latency tiles read "No data". Use it only if that is acceptable.

### 13.7 Not tested, and limits (milestone 9)

- Same limits as before: no real screen reader, no physical touch device, Chromium only.
- The banner copy for the mismatch case was not judged, by instruction (D-51 replaces it).
- The non-demo "not queued" toast ("…see the Delivery section.") cannot be triggered from the UI without an API in that state. It was read in the source (`approvedToast`) and matches D-50.
- I did not run 1024 px, or 200% text with the budget notice.
- **Data changes:**
  - **Dev database:** two fresh n8n tickets. One was approved in normal mode, so its reply (to `tom.vries@example.com`) is `pending` in the outbox; no sender ran.
  - **Scratch databases:** all other changes, and both scratch databases were dropped.

### 13.8 Verdict

No critical or major issues remain:
- **Demo:** the copy follows what the API reports and never says "send".
- **Delivery:** the "Not emailed" state, the toasts and the not-found reset sentence match D-49 and D-50.
- **Budget:** the budget-reached states are attention-toned and stack in the specified order, and Reprocess is disabled with a visible reason.
- **Sign-in:** the password is withheld on a mismatch.
- **Layout:** the page never scrolls at 1280 or 1440 with the banner and the budget notice both shown.
- **axe:** clean on all 41 scans.

M9-1 and M9-2 are minor copy and fit issues for the architect; M9-3 and M9-4 are optional. The coming D-51 `web/` commit needs its own confirmation round before this approval can cover it.

Milestone 9 reviewed commit `54d0f75a106edad890cb37ae9416e43c859c6d8a`; milestone 9 verdict: approved for that commit (superseded by section 14, because `web/` changed afterwards).

---

## 14. Milestone 9, round 2: confirmation of D-51 and D-52

- **Commit reviewed:** `6d90519`, the last `web/` change on `docs/release`.
- **Changes since `54d0f75`:**
  - `4c4f523` (D-51): an attention-tone warning banner when web `DEMO_MODE` is on but the API does not confirm demo mode, and budget failures recognised by `failure_reason`.
  - `c702961` (D-52, which answers M9-1 to M9-4).
  - `6d90519`: end-to-end tests only.
  - API changes `327f5a7` and `846a4d0`.
- **Setup:** as in section 13, with a production build at `6d90519`. A new scratch database (`copilot_review2`: migrations, ingest, `seed_demo --extra 20`, and a weekly report for 2026-12-07) was dropped afterwards; the dev database was not used. There were two stacks:
  1. **Mismatch:** the API in normal mock mode, one web server with `DEMO_MODE=true` and the placeholder password `sample-demo-password`, and a second web server without it.
  2. **Demo with the budget reached:** API `DEMO_MODE=true`, `LLM_MOCK=false`, `LLM_DAILY_BUDGET_USD=0` and a fake key, so the budget refused every call and no model was called.
- **Impeccable:** Operate mode; `audit`, `adapt` and `harden`, with `craft-floor.md` as the bar. DEGRADED single-context run, as before.

### 14.1 Results

**Unconfirmed-demo warning banner (D-51), at 375, 768, 1280 and 1440:**
- **Copy:** "Demo mode is not confirmed by the API, so approved replies to email tickets may be sent to customers." from 768 px up, and "Demo not confirmed: replies may be emailed." below 768 px. `data-tone="attention"`.
- **Colours:** background `attention-bg` rgb(253, 245, 227), text `attention-fg` rgb(122, 78, 5), border `attention-line`.
- **Contrast:** text 6.63:1 (AA); the 16 px Warning icon 4.61:1 (needs 3:1).
- **Icon:** `aria-hidden`, 8 px from the text. The banner is still a plain region, not a live region.
- **Height:** 32 px at every width; the long sentence now fits one line at 768.
- **No page scroll at 1280 and 1440:** on the inbox and on a money ticket, the page height equals the viewport (800/800, 900/900), the wheel test left `scrollY` at 0, and the decision bar ends exactly at the viewport bottom.
- **200% text at 1280:** the banner grows to 97 px, `--banner-height` follows, and the page still does not scroll.
- **Forced colours (emulated):** the background turns white and the text black; the icon keeps its amber token colour (the same as R4-1, still visible).
- **Sign-in on this deployment:** still no password. The server logged exactly one warning naming the cause, with no password in the log.

**Queue budget notice (D-52, answers M9-1):**
- Visible text "Daily AI budget used up until 00:00 UTC.", with a no-break space between the time and "UTC". The screen-reader continuation is " New tickets fail until then; failed tickets can be reprocessed after that."
- The notice box is 32 px high, one line, at 320, 375, 768, 1280 and 1440, so it meets the target height of the compact variant (14.14). The time no longer splits.
- With the demo banner and the budget notice both shown, the page height equals the viewport at 1280 and 1440, and `scrollY` stays 0.

**Approval-rate wording (D-52, answers M9-2):**
- **Stats KPI caption:** "approved or auto-approved, of decided tickets".
- **Stats chart summary:** "Share of each day's decided tickets that were approved or auto-approved, per day (UTC)."
- **Weekly report** (week of 7 Dec 2026): the same KPI caption.
- "replies sent" and "reply was sent" appear nowhere on either page.
- Checked at 1440 and 375.

**Money dialog (D-52, answers M9-3):**
- Demo mode, n8n ticket, at 1440 and 375: the line "Demo: nothing is emailed." and the button "Approve".
- Test-form ticket: "Test ticket: nothing is emailed."
- Email ticket in normal mode: no extra line, button "Approve and send", as before.

**Citation source path (D-52, answers M9-4):**
- "Shipping and delivery › Tracking your order" at 1440 and 375, with one separator and no repeated document title.

### 14.2 axe (round 2)

17 scans, **0 violations of any impact**:

| Screen | Widths |
|---|---|
| Mismatch inbox | 375, 1280, 1440 |
| Mismatch ticket | 1280, 1440 |
| Stats | 375, 1440 |
| Weekly report | 375, 1440 |
| Money dialog, test ticket | 1440 |
| Citations | 375, 1440 |
| Budget inbox with the demo banner | 375, 1280, 1440 |
| Money dialog, demo | 375, 1440 |

Results: `axe-m9r2-a.json` (12 scans) and `axe-m9r2-b.json` (5 scans) in the session scratchpad.

### 14.3 Findings

No critical, major or minor findings. M9-1 to M9-4 are fixed.

| ID | Severity | Screen, viewport | Finding | Fix |
|---|---|---|---|---|
| M9R2-1 | Optional | Unconfirmed-demo banner, 200% text at 1280 | When the long sentence wraps to three lines, the icon centres on the text block instead of the first line. | `items-start` on the banner, and nudge the icon down to align with the first line's cap height. |

R4-1 (icon colour in forced colours) now also applies to the warning banner icon; it is still optional.

### 14.4 Screenshots (round 2)

25 new files in `docs/screenshots/after/`, prefixed `m9-r2-`:

- **Unconfirmed-demo banner:**
  - `m9-r2-mismatch-inbox-{375,768,1280,1440}`, `m9-r2-mismatch-ticket-{1280,1440}`;
  - `m9-r2-mismatch-banner-{375,1440}-zoom2x`, `m9-r2-mismatch-banner-forced-colors-1440-zoom2x`.
- **Budget notice:** `m9-r2-budget-inbox-demo-{320,375,768,1280,1440}`, `m9-r2-budget-notice-{375,1280}-zoom2x`.
- **Approval-rate wording:** `m9-r2-stats-{375,1440}`, `m9-r2-report-week-{375,1440}`.
- **Money dialog:** `m9-r2-money-dialog-demo-{375,1440}`, `m9-r2-money-dialog-test-1440`.
- **Citations:** `m9-r2-citations-{375,1440}`.

The folder is now about 23.2 MB.

### 14.5 Not tested, and limits

- Same limits as before: no real screen reader, no physical touch device, Chromium only, forced colours emulated.
- Not re-run, because only test files changed or no visual change was expected:
  - the screens outside the list above;
  - the `failure_reason` change (the budget-failed ticket notice was checked in section 13 and the rule now only narrows);
  - `server-only` and the per-cause warning log.
- **API changes:**
  - `327f5a7` (spend fields null in mock mode): no budget UI appeared in the mock-mode run, as required.
  - `846a4d0`: the reworded API caption was read only through the weekly report page.

### 14.6 Verdict

D-51 and D-52 are built as specified, and they fix M9-1 to M9-4:
- the unconfirmed-demo warning reads clearly at every width, passes AA contrast and never causes page scroll;
- the queue budget notice is one line;
- axe is clean on all 17 scans.

No critical or major issues remain.

Milestone 9 round 2 reviewed commit `6d9051990b16ffce5b9c0c360545a48d61825d16`; its verdict: approved for that commit (superseded by section 15, because `web/` changed afterwards on `feat/modern-theme`).

---

## 15. Modern theme v2 (`feat/modern-theme`, D-53 to D-68)

- **Commit reviewed:** `eb2f4755961f9a6fb760d59da923c6220a27466d` (HEAD of `feat/modern-theme`). History under review: `a2a2f08` DESIGN.md v2, `a934f3d` implementation, `1432423` docs, `9e71477` D-66 to D-68, `eb2f475` fixes (32 px segmented tracks, pressed state for ghosts on raised surfaces). The working tree was clean apart from this review's files.
- **Owner's request:** "make the design as modern as possible and use some mute color as a secondary, I do not want only white, also to have light/system/dark mode".
- **Standard:** `docs/DESIGN.md` v2, especially identity (section 2), colour and the contrast tables (6), the theme switch (12.5), the v2 look (14.0), segmented control (14.15) and D-53 to D-68.
- **Impeccable:** Operate mode. Playbooks used: `critique` with `critique-rubric.md` (heuristics, cognitive load, personas), `audit` (five dimensions plus the detector), `adapt` (320, 375, 768, 1280, 1440), `harden` (long email, long address, missing order, low confidence, large list, validation and sign-in errors), and `craft-floor.md` as the bar. `polish` was not run: the reviewer does not fix. Where DESIGN.md pins a choice (4 px slip rule, notice rules, `line` + shadow on dialogs) DESIGN.md wins over Impeccable's general defaults; those are reported as optional at most.

DEGRADED: single-context (delegated run). Impeccable's critique wants its design review and its detector pass in two isolated sub-agents. I am already a delegated reviewer driving one shared stack, so I ran both here, and wrote the design findings from the browser before reading any detector output.

### 15.1 Setup

- **Database:** `docker compose up -d db` from the repository root, then a scratch database `copilot_theme_review`: migrations, ingest, `seed_demo --extra 30` (40 tickets, mock mode), and weekly reports for the weeks of 30 Nov and 7 Dec 2026. Dropped at the end; the dev database was not touched. The db container was stopped afterwards.
- **API:** the branch's `api/` on 127.0.0.1:8100, `LLM_MOCK=true`, throwaway secrets that lived only in a scratch file outside the repository. The same API served both dashboards. `main`'s only commit after the branch base (`b5dbf97`) changes no `web/` file, so `main`'s dashboard is the branch base `c4b526b`'s.
- **"After":** production build of HEAD (`pnpm build`, `next start` on 127.0.0.1:3400).
- **"Before":** a temporary worktree of current `main` (`b5dbf97`) outside the repository, production build on 127.0.0.1:3300, against the same API and data. I did **not** reuse the existing files in `docs/screenshots/before/` (they show milestone 8 round 1, commit `5912f0b`, not today's `main`).
- **Browser:** Playwright Chromium (from `web/node_modules`). Viewports 375x812 (touch), 768x1024, 1280x800, 1440x900, plus 320x640. Theme set through the `sc-theme` cookie exactly as the switch writes it; System checked with no cookie and `colorScheme` emulation.
- **axe-core 4.14.1**, rule sets WCAG 2.0/2.1/2.2 A and AA plus best practice, injected into the page.
- **Detector:** `impeccable detect --json` on `web/app` and `web/components`; on the live `/sign-in` at 1440x900 and 390x844; and on saved snapshots (CSS inlined) of inbox, money ticket, stats and test email in both themes, because the detector cannot sign in.

### 15.2 Does it read as modern, and is the muted secondary visible?

**Yes, with restraint, which suits an operator tool.**

- **Light, 1024 px and up.** The work now sits in one white inset panel (12 px radius, hairline border, soft shadow) on a cool sage-grey frame. The current nav item is a raised white chip, segmented controls have a raised thumb, and titles are larger and tighter. This reads as a contemporary product (the inset-panel layout of current tools) rather than v1's flat paper.
- **The muted secondary.** It is visible, but it is quiet. The frame is `#E9F1EE` against white panels (1.10:1), which most people will read as "light grey with a hint of green" rather than as a colour. It shows in:
  - the sidebar and frame;
  - segmented tracks, secondary buttons and `Kbd`;
  - the sunken email block and the orientation notice.

  Together these are enough to answer "not only white" at desktop widths, and it is pleasant: calm, cool, and in the same family as the petrol accent, while the amber, orange and red signals stay clearly separate. The weak spot is phones and tablets (T-5).
- **Dark.** This is the strongest part of the work. It is a tinted charcoal rather than black. Elevation comes from lightness steps (frame, then panel, then raised). The slip's header band becomes a deep tone (brown for money, oxblood for security) that still says "stop here". Links, focus and selection move to a lighter petrol that reads clearly. No inverted greys, no glow, no neon.
- **What keeps it from feeling generic:**
  - the approval slip with its tone band and rule;
  - evidence in mono;
  - plain-language reasons;
  - the sage-petrol pairing.

  The rounded "side-stripe" notices (T-6) and the widely used Instrument Sans (T-7) are the two most template-like elements left.

### 15.3 Theme behaviour (measured in the running app)

| Check | Result |
|---|---|
| System, no cookie, OS dark | `<html data-theme="system">`, `color-scheme: light dark`, body `rgb(19,25,23)`; the System radio is checked |
| System follows the OS live | Emulated OS flip to light: body `rgb(233,241,238)` with no reload; flip back: dark again |
| First paint, no flash | With **JavaScript disabled**, `/inbox` (OS dark, no cookie) and `/sign-in` (375, OS dark) render dark from server HTML and CSS alone (`first-paint-no-js-*`). With a dark cookie and OS light, `data-theme="dark"` is already on `<html>` at navigation commit, and the body is dark at DOMContentLoaded. The CSS is render-blocking, so nothing paints before it |
| Invalid cookie (`sc-theme=purple`) | Falls back to System |
| Keyboard | 7 Tab stops from the top of `/stats` reach the switch, landing on the checked option. Arrow keys move and select (Light → System → Dark), each press applies at once, the cookie is written (`sc-theme=…`), and the choice survives a reload |
| Focus ring on the switch | 2 px petrol ring drawn inside the track on the focused option, clearly visible in both themes (`focus-theme-switch-1440-{light,dark}`) |
| Sign-in page switch | Choosing Dark before signing in carries into the app after sign-in |
| Mobile drawer | Same switch, same order, 44 px segments on the coarse pointer (`drawer-375-*`) |
| Reduced motion | Dialog transform removed, 120 ms opacity only; button colour transitions off |
| Theme change | `data-theme-switching` suppresses transitions; the page changes in one step |
| Print | With the dark cookie, `@media print` resolves `color-scheme: light` |
| `theme-color` meta | At `eb2f475`: correct on every full load (light, dark, or both with media queries for System), but **not** updated when the switch is used, and not on later client-side navigation either (T-2). **At `a619d9c` (section 16.2): fixed.** Switching rewrites the tags at once: exactly one `#131917` tag after Dark, the light/dark media pair after System. After client navigations and a reload, the first tag in the document (the one browsers use) always carries the current theme's colour. Extra tags re-inserted by React carry the other colour but come later, so they have no effect (D-74, D-76) |
| Reflow | No horizontal page scroll at 320, 375, 768, 1280 or 1440 in either theme, including a ticket with a 3,000-character email, an 80-character URL and a 75-character address |
| Page scroll at 1280/1440 | Inbox and ticket pages do not scroll (document height = viewport) in both themes |

### 15.4 Contrast measured in the rendered app

A script walked every visible text run on nine screens per theme at 1440: sign-in, inbox, the money, security, auto-approved and failed tickets, stats, the weekly report and test email. For each run it composited the real background from the computed styles and computed the WCAG ratio. Placeholders and named non-text pairs were measured the same way.

- **Text:** 0 runs below AA in either theme (1,660 runs per theme).
  - Lowest in light: 5.65:1 (`fg-tertiary` "Theme" legend on the sidebar).
  - Lowest in dark: 5.31:1 (white on the `#147684` primary fill).
  - These match the 6.3 table (5.65 and 5.31).

| Pair (rendered) | Light | Dark | Need |
|---|---|---|---|
| Theme thumb border vs track | 3.19 | 3.11 | 3 |
| Field border vs field / surrounding | 3.41 to 3.91 | 3.60 to 3.79 | 3 |
| Nav `indicator` vs current item | 6.17 | 8.72 | 3 |
| Queue-row `indicator` vs selected row | 5.63 (`#136B78` on `#EEF6F7`) | 7.43 (`#78CDDC` on `#113339`) | 3 |
| Slip rule vs surface (money / security) | 4.65 / 5.52 | 7.59 / 7.50 | 3 |
| Primary button text vs fill | 6.17 | 5.31 | 4.5 |
| Track vs frame (decorative) | 1.07 | 1.22 | none |

All agree with DESIGN.md 6.3 to two decimals.

### 15.5 axe

**0 violations of any impact on 94 scans:**
- every route at 375, 768, 1280 and 1440 in light and dark (84 scans: sign-in, inbox, money, auto-approved and security tickets, stats, reports list, weekly report, test email, the money dialog, the drawer);
- test-email validation errors, the discard-edits dialog, the reject dialog, the approved ticket with its toast, and the sign-in error, each in both themes (10 scans).

### 15.6 Interactions exercised (both themes, 1440, plus 375 where noted)

- **Test email:** empty submit (error summary plus inline errors in the danger tone, readable in dark), then a long message. It creates the ticket and opens it with the "Test ticket created." toast.
- **Edit reply:** typing, Esc leading to the discard dialog, keep editing, cancel edit.
- **Reject:** the reject dialog, then Esc.
- **Quick approve:** `a`, the dialog, Enter, the "Approved. Test ticket, nothing was emailed." toast, and the decision record with "Next ticket needing approval".
- **Keyboard shortcuts:** the `?` dialog.
- **Money dialog:** all four widths.
- **Sign-in:** wrong password at 375.
- **Queue:** `j` selection (indicator bar plus focus ring), the All view scrolled to "Load more", a ticket with an unknown order (#9999), and low-confidence rows (amber "Low").
- **Hover:** secondary button `muted` → `muted-hover`; dialog close ghost transparent → `muted` (D-68).

### 15.7 Findings

No critical or major findings. Ranked by impact:

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| T-1 | Minor | Stats and weekly report, all widths, both themes (`stats-kpi-no-data-1440-light-zoom3x`) | "No data" in a KPI tile reads as "Nodata". The span sits inside the `text-metric` `<dd>`, so it inherits the metric's tracking as a computed length (−0.02em × 28 px = −0.56 px, which is −0.04em at 14 px) and weight 600. Its word space renders 2.2 px. In mock mode, 8 of 11 tiles show it. | In `web/components/ui/kpi-strip.tsx`, give the "No data" span `tracking-normal font-normal` (DESIGN gives it `text-body`, weight 400), or put `text-metric` on a wrapper around the value only. |
| T-2 | Minor | Any page after using the switch, 375 and 768 (mobile browser chrome), both themes | `<meta name="theme-color">` keeps the old theme's canvas colour after switching, and also after later client-side navigation. It changes only on a full reload. Example: switching to Dark in the drawer leaves `#e9f1ee` after a client navigation to `/stats`. On Android Chrome and Safari the toolbar stays light sage over a dark app. | In `applyTheme` (`web/lib/theme.ts`), also rewrite the theme-color meta tags: one tag with `THEME_COLOR.light` or `.dark`, or the two media-query tags for System. Record the step in DESIGN 12.5. |
| T-3 | Minor | Inbox and ticket, 1280, both themes (`ticket-money-1280-*`) | The queue view tabs now wrap to **three** rows (Needs approval / All / Processing, then Auto-approved / Approved / Rejected, then Failed). Section 13 specifies two rows, and `main` has two. The wider face and the thumb padding cost the third row, which pushes the queue about 26 px lower at exactly the width where vertical space is tightest. | Fit two rows in the 384 px queue: for example 10 px segment padding instead of 12 px in the queue header only, or `text-small` labels there. Confirm two rows at 1280 and 1440. |
| T-4 | Minor | Every segmented control (theme switch, view tabs, stats window, chart/table), forced colours, both themes (`theme-switch-forced-colors-1440-*`, `segmented-forced-colors-stats-1440-light`) | Unselected segments carry a 1 px transparent border, which forced colours paints as a visible border. Every segment therefore gets a box, and the selected one differs only by weight 500 vs 400. This defeats D-60's "selection shown by a 3:1 boundary". On `main`, selection was also weight-only, but without the boxes. The state is exposed to assistive technology (`checked`, `aria-pressed`, `aria-current`). | Architect to decide and record. Either: in forced colours, the selected segment uses `Highlight` / `HighlightText` and unselected segments get a `Canvas` border; or unselected segments drop the border and keep their size with padding. |
| T-5 | Minor | Inbox and ticket, 375 and 768, light (`inbox-375-light`, `ticket-money-375-light`, `inbox-768-light`) | Below 1024 px the inbox list and the ticket sit on white `surface` edge to edge, as 12.1 specifies. The muted secondary then appears only in the 56 px top bar, the control fills and the sunken email block. On a phone the light theme reads "mostly white", which the owner asked to avoid. Desktop answers the request; the phone does not yet. | Architect: give the narrow layouts a frame expression too. For example, put the inbox header block (title, view, search, filters) and the ticket header on `canvas`, with the list and reading content on `surface` below a hairline. Record it in 12.1 / 14.0. |
| T-6 | Optional | Notices (demo ticket, test email, orientation, failed processing), all widths, both themes | The 4 px left rule on a 12 px radius box bends around the corners. This is the detector's "side-tab" pattern, flagged 1 to 7 times per page. It is pinned by 14.14, so it is not a defect, but it is the most template-like element left in an otherwise modern surface. | Architect: keep the rule only on the approval slip (the signature), and give notices a full `{tone}-line` border with the icon carrying the tone. Or square the left corners where a rule is kept. |
| T-7 | Optional | All | Instrument Sans is on Impeccable's overused-font list: it is common in 2024 to 2026 templates. D-55 chose it on measured grounds (tabular figures, width, x-height), and it renders well here. | No change needed; noted so the choice stays deliberate. |
| T-8 | Optional | Sign-in, 375 to 1440, both themes | The helper "Shown on the decisions you make. Up to 80 characters." leaves "characters." alone on its second line (detector "straggler", 26% of the measure). | `text-wrap: pretty` on helper text, or shorten it to "Shown on your decisions. Up to 80 characters." |

**Seen, not counted (unchanged from `main`):** at 1280 and 1440 the stats KPI strips have ragged inner borders when the last row is not full. The cells carry their own top and left borders, so the empty slot has none. This is visible in `before/stats-1440-light` and `after/stats-1440-*`.

### 15.8 Critique and audit scores

**Design health (Nielsen, 0 to 4):**

| # | Heuristic | Score | Note |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Toasts, decision record, status badges; T-2 is a small status mismatch in browser chrome |
| 2 | Match with the real world | 3 | Plain-language reasons and copy |
| 3 | User control and freedom | 3 | Esc and Cancel everywhere; discard dialog |
| 4 | Consistency and standards | 3 | One switch in three places, same order; T-3 and T-4 → 4 |
| 5 | Error prevention | 3 | Money dialog, quick approve always confirms |
| 6 | Recognition rather than recall | 3 | Visible labels; text-only theme options |
| 7 | Flexibility and efficiency | 3 | Shortcuts, native radio keyboard model |
| 8 | Aesthetic and minimalist design | 3 | Quiet frame, one bold element; T-1 and T-6 → 4 |
| 9 | Error recovery | 3 | Inline errors and summary, readable in dark |
| 10 | Help and documentation | 3 | Orientation notice, shortcuts dialog |
| | **Total** | **30/40** | **Good** |

**Cognitive load:** 2 of 8 checklist items fail. Both predate v2: the queue header offers 7 view options plus search, category and the orientation notice at once, and the ticket's first screen asks the reader to read the slip, the email and the reasons together. Moderate.

**Personas:**
- **Alex (keyboard power user):** reaches the switch in 7 Tabs, and arrows switch instantly; no shortcut, by design (WCAG 2.1.4). No red flag.
- **Sam (accessibility):** native radios, a visible focus ring in both themes, contrast measured clean. Red flag: T-4 in Windows High Contrast.
- **Casey (mobile, one hand):** the drawer's 44 px segments are easy to hit. Red flags: T-2 (the toolbar colour does not follow the theme) and T-5 ("mostly white" on the phone).

**Audit (0 to 4):**

| Dimension | Score | Key finding |
|---|---|---|
| Accessibility | 3 | axe clean on 94 scans, rendered contrast clean; T-4 |
| Performance | 3 | Theme needs no script and no extra round trip; one variable UI font. Not profiled (no Lighthouse run) |
| Theming | 3 | Full `light-dark()` token system, System live, no flash; T-2 |
| Responsive | 3 | No reflow failures 320 to 1440; T-3, T-5 |
| Implementation integrity | 3 | Coherent token use; T-1 is an inheritance slip |
| **Total** | **15/20** | **Good** |

**Design specificity:** authored for this product, not interchangeable. The slip with its tone band, evidence in mono, the reason vocabulary, and the sage-petrol pairing are specific to it. A category-fluent operator can trust every control at once.

**Detector (Assessment B), with my verdicts:**
- **Source scan:** 1 finding, side-tab on the customer email's 2 px rule. Pinned (14.0).
- **Live `/sign-in` at 1440x900 and 390x844:** 1 finding, the straggler (T-8).
- **Signed-in snapshots (8):**
  - side-tab: nav indicator, selected row, slip, notices, email rule. All pinned; the notices are T-6.
  - cramped-padding: rows, tables and the decision bar sit flush inside the panel by design. False positives.
  - nested-cards: the orientation notice inside the inset panel, and the KPI cells inside the KPI card. The first is the notice pattern; the second is a grid, not cards.
  - gpt-thin-border-wide-shadow: the closed decision dialogs kept in the DOM. 1 px `line` plus `shadow-dialog` is pinned (14.0); the border matters in dark mode.
  - overused-font: Instrument Sans (T-7).

### 15.9 Screenshots

**Before** (`docs/screenshots/before/`, 43 new files, current `main` `b5dbf97`, light only because `main` has no dark mode):
- `{route}-{width}-light.png` for sign-in, inbox, `ticket-money`, `ticket-auto`, `ticket-security`, stats, reports, `report-week`, `test-email` and `dialog-money` at 375, 768, 1280 and 1440;
- `drawer-{375,768}-light`;
- `segmented-forced-colors-stats-1440-light`.

The older unsuffixed files in that folder are milestone 8's.

**After** (`docs/screenshots/after/`, 120 new files, HEAD `eb2f475`, named `{route}-{width}-{light|dark}.png` per D-65):
- **Every route in both themes at all four widths.** This widens D-65's minimum, which only asks for dark at 375 and 1440 on most routes. Routes: sign-in, inbox, `ticket-money` (awaiting approval, with the slip), `ticket-auto` (auto-approved), `ticket-security`, stats, reports, `report-week` and `test-email`; plus `dialog-money` (an open dialog) and `drawer-{375,768}` (the mobile drawer).
- **System and first paint:** `inbox-1440-system-osdark`, `first-paint-no-js-1440-system-osdark`, `first-paint-no-js-sign-in-375-system-osdark`.
- **Switch:** `focus-theme-switch-1440-{light,dark}`, `theme-switched-by-keyboard-1440-from-{light,dark}`, `theme-switch-forced-colors-1440-{light,dark}`, `segmented-forced-colors-stats-1440-light`.
- **Flows:**
  - forms: `test-email-errors-1440-*`, `ticket-from-test-form-1440-*`, `sign-in-error-375-*`;
  - the decision: `ticket-editing-1440-*`, `dialog-discard-edits-1440-*`, `dialog-reject-1440-*`, `dialog-quick-approve-1440-*`, `ticket-approved-toast-1440-*`;
  - other: `dialog-keyboard-shortcuts-1440-*`, `queue-selected-row-1440-*`.
- **Edge cases:** `ticket-long-email-{375-dark,1440-light}`, `ticket-order-not-found-1440-*`, `inbox-all-queue-bottom-1440-dark`.
- **Finding evidence:** `stats-kpi-no-data-1440-light-zoom3x` (T-1).

### 15.10 Not tested, and limits

- No real screen reader, no physical phone, Chromium only. Safari and Firefox were not run, so `light-dark()` and `color-scheme` behaviour there is untested; both are Baseline 2024.
- The OS theme flip and forced colours were emulated by Playwright, not taken from real OS settings.
- Loading skeletons were not captured in dark: they render while the server fetches, and I could not delay the server-side fetch from the browser. Their colours come from the `skeleton` token, which is in the contrast table.
- 1024 px (the inset-panel breakpoint with the page scroll of D-66) was not reviewed.
- No performance profiling. Only the first paint and the theme change were checked.
- The detector saw signed-in pages only as static snapshots.
- **Cleanup:**
  - stopped: the API and both web servers I started;
  - dropped: the scratch database;
  - stopped: the db container;
  - removed from git: the temporary `main` worktree (`git worktree list` no longer shows it). Its folder in the session scratchpad could not be deleted (Windows path too long, and a forced delete was not permitted). It is outside the repository.

### 15.11 Verdict

The redesign does what the owner asked:
- **Modern:** it reads as a modern, calm operator tool.
- **Muted secondary:** a sage-slate secondary that is visible and pleasant at desktop widths.
- **Themes:** a dark theme that is designed, not inverted, and a Light / System / Dark switch that follows the OS live and paints the right theme first.

Measured contrast matches DESIGN.md 6.3 in both themes, and axe is clean on 94 scans. The approval moment (slip, money dialog, decision record) is intact in both themes.

No critical or major issues remain. T-1 to T-5 are minor and should be fixed in a follow-up. T-1, T-2 and T-3 are small `web/` changes; T-4 and T-5 need a decision from the architect first. T-6 to T-8 are optional. Any later `web/` change needs a new review round.

Modern theme v2 reviewed commit `eb2f4755961f9a6fb760d59da923c6220a27466d`; its verdict: approved for that commit (superseded by section 16, because `web/` changed afterwards).

---

## 16. Modern theme v2, round 2 (fixes for T-1 to T-5 and T-8)

- **Commit reviewed:** `a619d9c`.
- **Changes since `eb2f475`:**
  - `5e17afd`: D-69 to D-72.
  - `0e1a183`: inset `surface` panel below 1024 px with the header block on `canvas`; forced-colours segments; compact queue view tabs; live theme-color rewrite; "No data" spacing; `text-wrap: pretty` on field help.
  - `a9e470f`, `32d0072`, `e47fd53`: D-73 to D-75a (header text aligned with the panel text below `lg`; the 3 px inbox row offset accepted).
  - `7de9f96`: theme-color tags never detached; a tab follows a theme changed in another tab.
  - `a619d9c`: D-76.
- **Later commit on the branch:** `b8ab668` (after this review started) changes only the wording of `docs/DESIGN.md` 12.5 and D-76. `web/` is identical between `a619d9c` and `b8ab668`, so this review also covers the frontend at `b8ab668`. The new wording matches what I measured in 16.2.
- **Setup:** as in 15.1, with these differences:
  - **Data:** a new scratch database `copilot_theme_review2` (migrations, ingest, 40 demo tickets, weekly reports for the weeks of 2026-11-30 and 2026-12-07). It was dropped afterwards.
  - **Servers:** API on 8100, a production build of `a619d9c` on 3400.
  - **Left alone:** the shared database container stayed running, because the owner's preview uses it. The preview ports 8200 and 3500 were not touched.
- **Build problem I had to work around:** my first capture ran against a broken build. `/stats` served a bare error page ("Invariant: The client reference manifest for route "/stats" does not exist"), and that page caused all 40 axe violations in that run. The `web/.next` folder also held a `.next/dev` folder from a dev server, so the build output was mixed or corrupted. I stopped my server, ran `pnpm build` again and restarted it, and the manifest was then present. Every result below comes from the rebuilt app. No `web/` code was implicated.
- **Impeccable:** Operate mode. I used `audit` (axe, rendered contrast, forced colours, the detector), `adapt` (320, 375, 768, 1280, 1440), `harden` (long email, cross-tab, theme-color across navigations) and `critique` against `craft-floor.md`.

### 16.1 Status of round 1 findings

| ID | Where I checked | Status | Evidence |
|---|---|---|---|
| T-1 | `/stats` and `/reports/2026-12-07` at 1440; the stats screens in the full matrix | **Fixed** | Details below the table |
| T-2 | Drawer switch at 375: Light, Dark and System, then client navigations and a reload | **Fixed** | See 16.2 |
| T-3 | Queue view tabs at 1280 and 1440, light and dark; 768 by screenshot | **Fixed** | The tabs now take two rows at both widths: the track is 351 × 56 px at 1280 and 387 × 56 px at 1440, with 8 px segment padding (D-71). At 768 they fit on one row. Screenshots: `queue-view-tabs-1280-light`, `queue-view-tabs-1440-light` |
| T-4 | Forced colours, both app themes, each under a light and a dark high-contrast palette | **Fixed** | Details below the table |
| T-5 | Inbox and tickets at 375 and 768 (and 320 for overflow), light and dark | **Fixed** | Details below the table |
| T-8 | Sign-in at 375, 768 and 1440 | **Fixed** | Details below the table |

**T-1 (the "No data" label):**
- **Text:** the label now computes normal letter-spacing, weight 400 and 14 px. It was weight 600 before.
- **Word space:** 2.81 px (it was 2.16 px).
- **Screenshot:** `stats-kpi-no-data-1440-light-zoom3x`.

**T-4 (forced colours):**
- **Selected segment:** filled with the system `Highlight` colour, with `HighlightText` text and a `Highlight` border.
- **Unselected segments:** the border is in the `Canvas` colour, so they show no boxes.
- **Focus:** a keyboard-focused selected segment shows a visible 2 px `HighlightText` outline.
- **Controls checked:** the theme switch, the stats period window and the chart/table toggle.
- **Screenshots:**
  - `theme-switch-forced-colors-1440-light` and `-dark`;
  - `theme-switch-forced-colors-1440-light-hc-dark` and `-dark-hc-dark`;
  - `theme-switch-forced-colors-focus-1440-light`;
  - `segmented-forced-colors-stats-1440-light`.

**T-5 (the inset panel on phones and tablets):**
- **Layout:** at 375 and 768 the inbox and the ticket show their header block on the sage `canvas`, and the content sits in an inset white `surface` panel. In dark mode it is an ink-850 panel on an ink-900 frame.
- **Effect:** the phone no longer reads as mostly white, and the layout matches the inset panel on desktop.
- **Header alignment (D-75):**
  - Inbox: the h1 starts at x = 24, and the first row's text at x = 27 (the 3 px that D-75a accepts).
  - Ticket: the h1 starts at x = 24 at 375 and x = 48 at 768.
- **Overflow:** none at 320 in dark on the inbox, ticket, stats and test email pages.
- **Screenshots:** `inbox-{375,768}-{light,dark}`, `ticket-money-`, `ticket-auto-` and `ticket-security-{375,768}-{light,dark}`, and `ticket-long-email-375-dark`.

**T-8 (sign-in helper text):**
- **Wrapping:** the helper computes `text-wrap: pretty`, and its lines are 237 px and 84 px wide at 375, 768 and 1440. No word sits alone on the last line.
- **Detector:** the live detector on `/sign-in` returns no findings at 1440x900 or 390x844.

### 16.2 Theme-color and cross-tab behaviour (`a619d9c`)

| Step | `meta[name=theme-color]` values in document order | Effective colour (the first matching tag) |
|---|---|---|
| Load with Light | `#e9f1ee` | light canvas ✔ |
| Choose Dark in the drawer | `#131917` (exactly one tag) | dark canvas ✔ |
| Choose System | the light/dark media pair | follows the OS ✔ |
| Dark, then a client navigation to `/stats` | `#131917`, `#e9f1ee` | dark ✔ (the second tag is React's re-inserted one; D-74, D-76) |
| Reload | `#131917` | dark ✔ |
| Light, then two client navigations | `#e9f1ee`, `#131917` | light ✔; no page errors |
| Dark chosen on sign-in, then signed in | `#131917`, `#131917` | dark ✔ (a harmless duplicate) |

**Cross-tab (D-76):**
- **Setup:** tab A switched to Dark while tab B stayed open.
- **Client navigation in tab B:** tab B kept its theme, as 12.5 specifies.
- **Quick approve in tab B:** after this server action, tab B adopted Dark. The checked radio, `data-theme`, the body background and the theme-color (`#131917`) all changed, with no page errors.
- **Reload in tab B:** still dark.
- **Not reproduced:** the known gap that D-76 records.

### 16.3 Regression checks on the rest of the theme

These are unchanged from 15.3:
- **System:** follows an emulated OS dark preference and a live flip.
- **No JavaScript:** the first paint is correct.
- **Invalid cookie:** falls back to System.
- **Keyboard:** 7 Tab stops reach the switch. The arrow keys switch the theme and write the cookie, and the choice persists after a reload. The theme-color now updates immediately.
- **Reduced motion and print:** reduced motion is respected, and printing resolves to light.
- **Sign-in:** a theme chosen on the sign-in page carries into the app.

**Hover states** (all rgb values, written as `start → hover`):

| Element | Light | Dark |
|---|---|---|
| Secondary button | (225, 234, 231) → (215, 225, 221) | (36, 42, 40) → (42, 49, 46) |
| Dialog close | transparent → (225, 234, 231) | transparent → (36, 42, 40) |

### 16.4 Contrast, axe and the detector (round 2)

**Rendered contrast** (the 15.4 script, with the real background composited): I checked sign-in, inbox, four tickets, stats, the weekly report and test email, in both themes, at 1440, 375 and 768.
- **Result: 0 text runs below AA.**
- **Lowest values at 1440:** 5.65:1 in light (`fg-tertiary` on `canvas` and the sidebar) and 5.31:1 in dark (white on the primary fill).
- **Lowest on the light inbox at 375 and 768:** 6.49:1.
- **Selected-row indicator:** 5.63:1 in light (`#136B78` on `#EEF6F7`) and 7.43:1 in dark (`#78CDDC` on `#113339`).

**axe-core 4.14.1: 0 violations on 94 scans.**
- **Full matrix (84 scans):** sign-in, inbox, three tickets, stats, reports, a weekly report, test email and the money dialog at 375, 768, 1280 and 1440, plus the drawer at 375 and 768, all in light and dark. No horizontal overflow on any of them.
- **Flows (10 scans):** test-email errors, the discard and reject dialogs, an approved ticket with its toast, and the sign-in error, each in both themes.

**Detector:**
- **Source scan:** the same single pinned side-tab, `customer-email.tsx:43`.
- **Inbox and money ticket at 375:** the same categories as 15.8 (side-tab, cramped-padding, nested-cards, thin-border-wide-shadow, overused-font).
- **Nested cards:** the money ticket's slip and decision record are now bordered cards inside the new inset panel. Desktop has had the same relationship since D-58, so I do not count it as a new finding.

### 16.5 New findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| R2-1 | Optional | Any page with two tabs open, both themes | Another tab's theme choice reaches this tab only on a refresh: a reload, or `router.refresh()` after a server action. A client navigation does not apply it, and D-76 records a known gap after a local switch. Both are documented, and a fix is planned. For a display preference this is acceptable. | The planned D-76 fix: compare the server value with the theme shown on the page, on every render. |

T-6 (rounded side-stripe notices) and T-7 (Instrument Sans) are unchanged and remain optional.

### 16.6 Screenshots (round 2)

`docs/screenshots/after/` was re-captured at `a619d9c` under the same names as in section 15:
- **Changed:** 110 files replaced.
- **New (5):**
  - `queue-view-tabs-1280-light` and `queue-view-tabs-1440-light` (T-3);
  - `theme-switch-forced-colors-1440-light-hc-dark` and `theme-switch-forced-colors-1440-dark-hc-dark` (T-4);
  - `theme-switch-forced-colors-focus-1440-light` (T-4).
- **Coverage:** every route in light and dark at 375, 768, 1280 and 1440, the drawer, the dialogs, the forced-colours shots, the "No data" zoom, the long-email ticket and the ticket from the test form.
- **Unchanged:** `docs/screenshots/before/` is still `main` at `b5dbf97` (section 15).

### 16.7 Not tested, and limits

- **Same as 15.10:** no real screen reader or physical phone, Chromium only, emulated OS preference and forced colours, and 1024 px not reviewed.
- **Toolbar colour:** checked only in the DOM (tag order and values). I did not see a real mobile browser toolbar.
- **D-76 known gap:** not reproduced. It is tracked as R2-1.

### 16.8 Verdict

T-1 to T-5 and T-8 are fixed as D-69 to D-76 specify, at the routes, widths and themes where I found them. Contrast is clean at 1440, 375 and 768 in both themes, and axe is clean on 94 scans. No critical or major issues remain. R2-1, T-6 and T-7 are optional.

Modern theme v2 round 2 reviewed commit `a619d9cf6aae391e3f06f7600de037c858627fa8`; its verdict: approved for that commit (superseded by section 17, because `web/` changed afterwards).

---

## 17. Theme cross-tab fix (`fix/theme-cross-tab`, D-76)

- **Commit reviewed:** `e4e23ae78d07e9c806c7f2d8db1e124a8d8d60dd`.
- **Changes since `10bf34c` (main, the approved theme):**
  - `9a51f27`: after every render the switch compares the server value with the theme it shows (`shouldFollowServerTheme`), not with its previous server value; a module flag stops the sidebar and drawer copies from rewriting the theme-color tags twice.
  - `e4e23ae`: `serverThemeStep` returns `follow`, `reassert` or `none`. `reassert` puts back the theme the radios show when a stale refresh has already written another value to `<html data-theme>`, and only when the cookie holds the radios' theme. DESIGN 12.5 and D-76 wording; unit and e2e tests.
  - `5d79927`, `d8230a0`, `af2bbe1`: README only.
- **Setup:**
  - **Data:** a throwaway database `copilot_xtab_review` (migrations, ingest, the 10 demo tickets plus `--extra 30`, mock mode). I re-created and re-seeded it before the README screenshots, and dropped it at the end. The shared `copilot` database and the db container were not touched.
  - **Servers:** API on 8100; a production build of `e4e23ae` on 3400; a production build of `10bf34c` (extracted with `git archive` into a scratch folder) on 3300 for the "before" captures. The owner's preview ports were not used.
  - **Build note:** on both rounds the first `next start` right after `next build` failed with "Could not find a production build" although `BUILD_ID` was present (probably the synced folder still writing); a plain restart served the build. I checked that the served chunks contain the new `reassert` step.
- **Impeccable:** Operate mode. `harden` (cross-tab, the stale-refresh race, missing cookie), `audit` (axe, keyboard, forced colours, first paint without JavaScript), `adapt` (the drawer at 375 and 768) and `critique` against `craft-floor.md` for the README images. `polish` not run: this round only reviews.
- **Method:** every scenario ran as the same Playwright script against both builds, in one browser context so the two tabs share the cookie. "Refresh" is a quick approve (`a`, then Approve), whose server action re-renders the layouts. Each result records `data-theme`, the checked radio in every mounted switch, the computed body colour, the effective theme-color per scheme and the cookie.

### 17.1 Cross-tab results

| Scenario (1440 unless noted) | `10bf34c` (before) | `e4e23ae` (after) |
|---|---|---|
| A. Served Light, no local switch; another tab picks Dark; this tab refreshes | Dark ✔ | Dark ✔ |
| B. Served Light, switches to Dark here; another tab picks Light; refresh | **stays Dark** (radios, canvas, toolbar), cookie Light ✘ | Light ✔ |
| B2. As B, but the other tab picks System | System ✔ | System ✔ (the light/dark theme-color pair) |
| B3. Mirror of B: served Dark, switches to Light; other tab picks Dark; refresh | **stays Light** ✘ | Dark ✔ |
| C. Another tab picks Dark; this tab makes a client navigation to Stats, then reloads | unchanged, then Dark on reload (as 12.5 specifies) | same ✔ |
| Reload after B | Light | Light |

In every "✔" row the radios of both mounted switches, `data-theme`, the canvas colour and the first matching theme-color tag agree, and the cookie is never written by the following tab. No page errors on either build.

### 17.2 The two edge cases the engineer flagged

**(a) Adopting the cookie on an unrelated re-render.** At 375: served Light, Dark chosen in the drawer, another tab picks Light, then this tab only opens the drawer again. On `e4e23ae` the whole page turns Light at that moment, with no refresh (`10bf34c` stays Dark until a reload). Screenshot: `after/theme-cross-tab-drawer-reopen-375`.
- **Is it a design problem?** No. The page moves to the cookie's value, which is the user's most recent choice in any tab, and DESIGN 12.5 now says a client re-render can apply it. It only happens when the cookie equals this tab's server value, so it never fights a local choice made after it. A theme that changes while the user opens a menu can feel unprompted, so I record it as optional X-1, with no change requested.

**(b) A stale refresh landing after a local switch.** Served Light, Dark chosen here, then a quick approve whose response I held for 2.5 s; Light chosen while it was pending; then the stale response (rendered with the Dark cookie) lands.
- **`10bf34c` and `9a51f27`:** canvas and `data-theme` go Dark while both radios, the theme-color and the cookie stay Light, until the next reload. Screenshot: `before/theme-cross-tab-stale-refresh-1440`.
- **`e4e23ae`:** fixed. A trace of `data-theme` mutations and of the body colour on each animation frame shows React's stale write and the switch undoing it: `Dark` at 44 ms, `Light` again at 82 ms. The page ends with radios, canvas, theme-color and cookie all Light. Screenshot: `after/theme-cross-tab-stale-refresh-1440`.
- **Was it a design problem?** Yes, a minor one before the fix: the control and the toolbar said Light while the page was Dark. It is closed now. The undo runs in a passive effect, so the stale theme can be painted for one to three frames (about 40 ms here) before it is undone; recorded as optional X-2.
- **How likely:** while the quick-approve dialog is open the pointer cannot reach the switch, so I chose Light from script on the radio. Through the approve flow the window is very narrow; server actions without a modal leave a wider one.

### 17.3 Regression checks (`e4e23ae`)

- **System:** with no cookie it follows an emulated OS dark preference, and a live flip to light, without a reload.
- **First paint with JavaScript off:** Dark cookie with OS light → dark; Light cookie with OS dark → light; no cookie with OS dark → `system`, dark. No flash.
- **Keyboard:** 7 Tab stops reach the switch; the focused segment shows a 2 px solid outline; ArrowRight moves Light → System → Dark, each writing the cookie and the theme-color at once; a reload keeps Dark.
- **Forced colours:** the selected segment is filled with the system Highlight colour with HighlightText text, in both app themes.
- **Sign-in:** Dark chosen at 375 before signing in carries into the inbox.
- **Drawer at 375 and 768:** Dark chosen in the drawer applies to both switches, survives a client navigation to Stats and a reload.
- **Double rewrite:** after a refresh both switches agree, and only one set of theme-color tags is written; the effective colour per scheme is right in every row above.
- **Page errors:** none in any run.

### 17.4 axe (`e4e23ae`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice: **0 violations on 12 scans** (inbox, the money ticket and sign-in, at 375 and 1440, light and dark). The change is logic only; it adds no markup or styles, so the full matrix of section 16 was not repeated.

### 17.5 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| X-1 | Optional | Any page with two tabs, both themes | Edge case (a): a tab can take the cookie's theme on an unrelated client re-render (opening the drawer), not only on a refresh. It always lands on the user's latest choice, and DESIGN 12.5 documents it. | None needed. If it ever feels abrupt, apply `follow` only when the server value changed or after a refresh. |
| X-2 | Optional | Any page, rare race, both themes | Edge case (b) after the fix: the stale theme is painted for about 40 ms before the switch undoes it, because the undo runs in `useEffect` after paint. | Run the `reassert` step in `useLayoutEffect`, so it happens before the browser paints. |
| X-3 | Minor (pre-existing, not part of this change) | Ticket, any width, both themes; also on the public demo | A seeded `demo` ticket says "Demo ticket. Replies are never emailed." in its notice, but the decision bar's helper says "Test ticket: the reply will not be emailed." and the toast says "Approved. Test ticket, nothing was emailed." `sendMode` maps every non-n8n source to `test`, as DESIGN 14.7 specifies. On the live demo every seeded ticket is a `demo` ticket. | Architect decision: name the source in the helper and toast ("Demo ticket: the reply will not be emailed.", "Approved. Demo ticket, nothing was emailed."), like the notice. |

R2-1 (section 16) is closed: the known gap is fixed, and the client-navigation behaviour is documented in 12.5. T-6 and T-7 remain optional.

### 17.6 Screenshots

- **Before (`10bf34c`):** `before/theme-cross-tab-local-switch-1440` (scenario B: the radios and canvas stay Dark after another tab chose Light and this tab refreshed) and `before/theme-cross-tab-stale-refresh-1440` (edge case b: Dark canvas under a Light switch).
- **After (`e4e23ae`):** `after/theme-cross-tab-local-switch-1440` (Light), `after/theme-cross-tab-stale-refresh-1440` (Light, consistent) and `after/theme-cross-tab-drawer-reopen-375` (edge case a: the drawer reopened on the cookie's Light).
- These captures show test tickets created for the scenarios (subjects tagged `[xr …]`); the README images below use only seeded demo tickets.
- **README (`docs/screenshots/readme/`, from the same `e4e23ae` build, on the freshly seeded database):**
  - `inbox-light-1440`: Light, 1440×900, orientation note dismissed. The "Refund for the Linen Overshirt (#1055)" ticket is selected from the queue, so the right pane shows its money slip, order facts and the customer email. The queue shows Money and Security badges, and the sidebar shows the theme switch on Light.
  - `ticket-dark-1440`: Dark, 1440×900. "Chipped mug in my order #1047" held for approval: the Money and Draft checks reasons, the order facts line, the customer email and the decision bar.
  - Both show 33 tickets needing approval and no test subjects. I chose a money ticket for the light image because a non-money ticket shows the X-3 helper text in its decision bar. The older images in `readme/` are unchanged.
  - **README alt text:** the dark image's alt text matches. The light image's alt text ("Inbox with the approval queue, reason badges and the theme switch") is true but no longer mentions the open ticket; suggested: "Inbox in the light theme: the approval queue with Money and Security badges, a refund request open beside it, and the theme switch".

### 17.7 Not tested, and limits

- Chromium only, emulated OS preference and forced colours, no real screen reader or phone, as in 16.7.
- The stale-refresh race was produced by holding the server action's response in Playwright and choosing the theme from script; I could not reach the switch with the pointer while the approve dialog was pending.
- The 40 ms stale frame was measured with `requestAnimationFrame` in headless Chromium; real timing depends on the device.
- I did not run the engineer's Playwright suite; their reported results (vitest 299, Playwright normal 63/9/0, demo 65/7/0) are theirs.

### 17.8 Verdict

The D-76 gap is fixed: a tab that switched locally now follows another tab's choice after a refresh, in both directions and for System, and a stale refresh no longer leaves the canvas disagreeing with the switch. Nothing regressed in System, first paint, keyboard, forced colours, sign-in or the drawer, and axe is clean. No critical or major issues remain. X-3 is minor and outside this change; X-1 and X-2 are optional.

Theme cross-tab fix reviewed commit `e4e23ae78d07e9c806c7f2d8db1e124a8d8d60dd`; its verdict: approved for that commit (superseded by section 18, because `web/` changed afterwards).

---

## 18. Never-emailed copy names the ticket by its source (`fix/demo-ticket-wording`, D-77)

- **Commit reviewed:** `b59cb64443a4b45ca6e3aa3cb7b5b0b4247bfddc`.
- **Change since `d9bfebf` (main):** implements follow-up X-3 (17.5) as D-77. `TEST_SOURCE_NOUN` in `web/lib/labels.ts` maps `test_form` → "Test ticket", `demo` → "Demo ticket", `eval` → "Eval ticket". `SendMode` keeps the source, so `web/lib/demo-copy.ts` builds the decision bar helper, the quick and money dialog line and the approve toast from it; `web/components/ticket/delivery.tsx` uses it for `reply_status = none`. DESIGN 14.7, 15.6, 16.2 and 20.4 updated; unit tests for all three sources. No markup, token or style changes.
- **Setup:**
  - **Data:** a throwaway database `review_x3` (migrations, ingest, the 10 demo tickets plus `--extra 10`, mock mode), dropped at the end. Two `test_form` tickets came through the signed test-form webhook and one `n8n` ticket through the signed email webhook. No code path writes `eval` tickets today, so I set `source = 'eval'` on two seeded tickets in this database to see that branch. The shared `copilot` database was not touched.
  - **Servers:** API on 8300 with throwaway secrets; production builds of `d9bfebf` (before) on 3500 and `b59cb64` (after) on 3600, each extracted with `git archive` into a scratch folder.
- **Impeccable:** Operate mode. `clarify` (terminology consistency across the notice, helper, dialogs, Delivery and toast), `audit` (axe, keyboard fast path and dialog focus, both themes), `adapt` (375, 768, 1280, 1440) and `critique` against `craft-floor.md`. `harden` limited to the source branches (demo, test_form, eval, n8n). The detector (`impeccable detect`) on the three changed source files returned no findings; it ran in this same context (see the DEGRADED note at the top), after the browser checks. `polish` not run: this round only reviews.
- **Method:** one Playwright script ran against both builds. For each width and theme it opens a seeded demo ticket awaiting approval, reads the header notice, the decision bar helper and the Delivery text, opens the quick-approve dialog with `a`, then opens the money dialog on a demo money ticket from the primary button. It then opens the `test_form` and `eval` tickets and approves fresh demo tickets with `a` then Enter to read the toast. Each approval used a different ticket on each build.

### 18.1 Copy, before and after

| Where | Source | `d9bfebf` (before) | `b59cb64` (after) |
|---|---|---|---|
| Header notice (unchanged) | demo | Demo ticket. Replies are never emailed. | same |
| Decision bar helper | demo | **Test ticket**: the reply will not be emailed. | Demo ticket: the reply will not be emailed. |
| Quick-approve dialog line | demo | **Test ticket**: nothing is emailed. | Demo ticket: nothing is emailed. |
| Money dialog line | demo | **Test ticket**: nothing is emailed. | Demo ticket: nothing is emailed. |
| Delivery (`none`) | demo | **Test ticket**: replies are never emailed. | Demo ticket: replies are never emailed. |
| Approve toast | demo | Approved. **Test ticket**, nothing was emailed. | Approved. Demo ticket, nothing was emailed. |
| Notice / helper / dialogs / Delivery / toast | eval | Eval ticket notice, everything else **Test ticket** | Eval ticket everywhere |
| All five places | test_form | Test ticket | Test ticket (unchanged) |
| Decision bar, quick dialog, Delivery | n8n (not demo mode) | — | "Approve and send", "The reply is queued and sent by the outbox.", "Nothing is sent until a person approves the draft." (unchanged) |

Every row was read from the rendered page at 375, 768, 1280 and 1440 in light, and at 375 and 1440 in dark (eval and `test_form` dialogs at 1440 in both themes). The strings match D-77 word for word, and one screen now names the ticket one way. Money tickets show "Review and approve…" with no helper, on both builds, as DESIGN 14.7 specifies. Demo mode was not run (see 18.5).

### 18.2 Layout, interaction and themes

- **Length:** "Demo ticket" and "Eval ticket" are as long as "Test ticket", so nothing reflows. The helper fits on one line under the sticky bar at 375 and 768 and under the pane's bar at 1280 and 1440. The toast wraps to two lines at 375 on both builds, as before.
- **Keyboard:** `a` opens the quick dialog with focus on Approve, and Enter approves (fast path, 15.6). The money dialog opens with focus on its title. After approval focus moves to "Next ticket needing approval" and the status badge updates in place. Same on both builds.
- **Themes:** the helper (`text-fg-tertiary`), dialog line and Delivery text keep their tokens in light and dark; no change in contrast, and axe agrees (18.3).
- **Page errors:** none on either build.

### 18.3 axe (`b59cb64`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice: **0 violations on 29 scans**. Scans: demo ticket, quick dialog open, money dialog open and `test_form` ticket at 375, 768, 1280 and 1440 light and at 375 and 1440 dark; the eval ticket at 1440 light and dark; the page with the approve toast at 1440 light, 375 light and 1440 dark.

### 18.4 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| Y-1 | Optional | Ticket after approve, any width, both themes | The toast is the only never-emailed line that joins the noun with a comma ("Approved. Demo ticket, nothing was emailed."); the helper, dialogs and Delivery use a colon. The sentence shape predates D-77 and D-77 kept it on purpose, so this is not a defect. | If the copy is touched again: "Approved. Demo ticket: nothing was emailed." (architect decision). |

X-3 (17.5) is closed. X-1, X-2, T-6 and T-7 remain optional.

### 18.5 Not tested, and limits

- Demo mode (`DEMO_MODE=true`) was not started; its `n8n` copy is unchanged by this commit and covered by the updated unit tests. In demo mode, seeded tickets are `demo` and so get the per-source wording seen here.
- `eval` tickets were made by changing `source` in the throwaway database, since no code path creates them.
- Chromium only, emulated themes, no real screen reader or phone.
- I did not run the engineer's vitest or Playwright suites.

### 18.6 Screenshots

All named `demo-ticket-wording-<screen>-<width>-<theme>.png`.
- **Before (`d9bfebf`, 16 images):** `demo-ticket`, `delivery-demo`, `dialog-quick-demo`, `dialog-money-demo`, `test-form-ticket` and `toast-demo` at 375 and 1440 light; `eval-ticket`, `dialog-money-eval`, `dialog-quick-test-form` and `dialog-money-test-form` at 1440 light. Each demo image shows "Test ticket" under a "Demo ticket" notice.
- **After (`b59cb64`, 42 images):** `demo-ticket`, `delivery-demo`, `dialog-quick-demo`, `dialog-money-demo` and `test-form-ticket` at 375, 768, 1280 and 1440 light and at 375 and 1440 dark; `eval-ticket`, `dialog-money-eval`, `dialog-quick-test-form` and `dialog-money-test-form` at 1440 light and dark; `toast-demo` at 1440 light, 375 light and 1440 dark; `toast-eval` at 1440 light.

### 18.7 Verdict

The never-emailed copy now names a demo ticket "Demo ticket" and an eval ticket "Eval ticket" in the decision bar helper, both approve dialogs, the Delivery section and the toast, matching each ticket's header notice; `test_form` and `n8n` copy is unchanged. Nothing reflowed at any width, keyboard behaviour is the same, and axe is clean on 29 scans. No critical or major issues remain; Y-1 is optional.

Never-emailed copy reviewed commit `b59cb64443a4b45ca6e3aa3cb7b5b0b4247bfddc`; its verdict: approved for that commit (superseded by section 19, because `web/` changed afterwards).

---

## 19. Review follow-ups (`fix/review-follow-ups`, D-78)

- **Commit reviewed:** `22892ccc4970400743d76c78884298aa04726096` (head of `fix/review-follow-ups`).
- **Changes since `db2ec91` (main):**
  - `8d584c4`: implements Y-1, T-6 and X-2 (sections 18, 15 and 17) and the never-emailed edit wording as D-78. `SendMode` kinds are now `email`, `public_demo` and `never_emailed`; only `email` says "send". Edit mode on `test_form`, `demo` and `eval` tickets (and on `n8n` tickets in demo mode) says "Save edited reply" / "Review and save…", the money dialog's confirm says "Save edited reply", the empty-edit error says "…before saving…", and the edited-reply helper says "before approval". The toast joins the noun with a colon. `Notice` drops the 4 px left rule for a full 1 px `{tone}-line` border (`tone.ts` loses `rule`); the approval slip keeps its rule. The theme switch's after-render check moves from `useEffect` to `useLayoutEffect`.
  - `22892cc`: the edited-reply helper says "before sending" only when the ticket is an email ticket **and** its `reply_status` is not `none` (`replyWasEmailed` in `web/lib/demo-copy.ts`), plus a D-78 note in DESIGN and `.gitignore`. No markup or style change.
- **Setup:**
  - **Data:** a throwaway database `review_d78` on 127.0.0.1:5433 (migrations, ingest, the 10 demo tickets, mock mode), dropped at the end; throwaway secrets generated in the shell and deleted at the end. 33 `test_form` tickets came through the signed test-form webhook and 5 `n8n` tickets through the signed email webhook. To see every source and state I changed rows in this database only: `source = 'demo'` on 8 and `'eval'` on 2 `test_form` tickets; one ticket set to `failed` with a hand-written `error`, one to `failed` with `failure_reason = 'llm_budget'`, one `n8n` ticket to `processing` 6 minutes old. One `n8n` ticket was approved through the API and its delivery failed through the signed outbox endpoints (the queue's "1 reply not sent." notice). The shared `copilot` database was not touched.
  - **Servers:** one API on 8300, run in three modes one after the other (normal; daily budget reached: `LLM_MOCK=false`, budget 0, an invalid key; `DEMO_MODE=true`), and stopped between them to capture the "API unreachable" sign-in notice. Production builds of `db2ec91` (before) on 3500 and `22892cc` (after) on 3600, each extracted with `git archive` into a scratch folder; both restarted with `DEMO_MODE=true` for the demo-mode pass. I first built `8d584c4`, then rebuilt the after tree from `22892cc` when the branch moved; every after capture below is from `22892cc`.
- **Impeccable:** Operate mode. `audit` (axe, forced colours, keyboard focus after the empty-edit error, both themes), `adapt` (375, 768, 1280, 1440), `clarify` (send / approve / save wording across bar, error, dialog, toast and helper for every source and for demo mode), `harden` (budget reached, API down, failed and stuck processing, failed delivery, cancelled order, the stale-refresh race) and `critique` against `craft-floor.md` and DESIGN 14.14. The detector (`impeccable detect --json`) on the seven changed `web/` source files returned no findings. `polish` not run: this round only reviews.
- **Method:** the same Playwright scripts ran against both builds. Notices: inbox (orientation, expanded at 375; delivery), a demo ticket, failed processing, budget failure, processing and "Taking longer than usual", a cancelled order, the test-email page and its error summary, a missing report, at 375, 768, 1280 and 1440 in light and dark, plus forced colours (`forcedColors: active`) at 375 and 1440 for the inbox, demo ticket and failed ticket; sign-in "expired" and "signed out" at 1440 light and 375 dark; the budget notices at 1440 light and dark, 768 light, 375 light and dark. Each notice's computed border, background and radius were recorded. Edit flows used fresh tickets per width; the money dialog was opened from edit mode and closed with Escape.

### 19.1 Copy, before and after

| Where | Ticket | `db2ec91` (before) | `22892cc` (after) |
|---|---|---|---|
| Edit-mode primary | demo, test_form, eval | **Send edited reply** | Save edited reply |
| Edit-mode primary, money | demo | **Review and send…** | Review and save… |
| Money dialog confirm (edited) | demo | **Send edited reply** | Save edited reply |
| Empty-edit error | demo, test_form | Write a reply before **sending**, or cancel the edit. | Write a reply before saving, or cancel the edit. |
| Toast after saving | demo / test_form / eval | Approved. Demo ticket**,** nothing was emailed. | Approved. Demo ticket: nothing was emailed. (Test ticket, Eval ticket alike) |
| Quick-approve toast | test_form | Approved. Test ticket**,** nothing was emailed. | Approved. Test ticket: nothing was emailed. |
| Edited-reply helper | demo, test_form, eval | Edited by Mira Reviewer before **sending**. | Edited by Mira Reviewer before approval. |
| Edit primary / error | n8n, demo mode | Save edited reply / before **sending** (mismatch) | Save edited reply / before saving |
| Edited-reply helper | n8n, demo mode | before **sending** | before approval |
| Toast, Delivery | n8n, demo mode | Approved. Not emailed: this public demo never sends replies. | same |
| Edit primary / error / toast / helper | n8n, not demo mode | — | Send edited reply / before sending / "Approved. The reply is queued for sending." / "Edited by Mira Reviewer before sending." with Delivery "Queued" (unchanged, and `22892cc` keeps "sending" because the reply is queued) |

Every after row was read from the rendered page: the demo edit bar, empty-edit error and money dialog at 375, 768, 1280 and 1440 light and 375 and 1440 dark; saves on demo (1440 light, 375 light, 1440 dark), `test_form` (768 light, 375 dark) and `eval` (1280 light) tickets. The strings match DESIGN 14.7 and 16.5 (D-78) word for word, and the demo-mode mismatch on `db2ec91` (a "Save" button whose error said "sending") is gone. In every case the error is announced through the textarea's `aria-describedby`, the textarea gets `aria-invalid="true"` and keeps focus. After saving, focus moves to "Next ticket needing approval" and the badge reads "Approved with edits", as before.

### 19.2 Notices (T-6)

- **Shape:** on `22892cc` every notice measures a 1 px border on all four sides in its `{tone}-line` colour, the same tint as before and `radius-lg` (12 px), for all tones seen: info (demo and test ticket header, test-email "Nothing is emailed", sign-in "signed out"), neutral (orientation, missing report), attention (budget failure, budget compact notice, test-email budget, taking longer, cancelled order, sign-in "expired"), danger (failed processing, delivery compact notice, error summary, API unreachable). On `db2ec91` the left side measured 4 px in the tone's icon colour. The approval slip still has its 4 px rule (`followups-demo-ticket-*`), so it is now the only element with a heavy coloured edge, which gives it the weight DESIGN 14.6 asks for.
- **Does the tone still read?** Yes. Without the rule each notice is still a tinted box with a visible edge in both themes, and the tone is carried by the icon and the title or first words. The light-theme borders are soft (DESIGN 6.3 lists 1.09 to 1.45 against the tint), but the tint itself sets the box off from the canvas and the surface; a notice is not a control, so WCAG 1.4.11 asks for no boundary. The compact queue notices (budget, delivery) now look like the full notices, which they did not quite do with the bent rule.
- **Forced colours:** the 1 px border becomes the system text colour on all four sides, so every notice keeps a complete outline; the icons and text stay legible. Before, the outline was there too, with a thick left side.
- **Layout:** no reflow at any width. The text block starts 3 px further left because the side is 1 px, not 4 px; nothing wraps differently in the captures that matter (the orientation list at 1440 gains one line of width: "A customer email arrives and becomes a ticket." fits on one line).

### 19.3 Theme switch (X-2)

The section 17 race, six runs per build at 1440: served Light, Dark chosen here, a quick approve whose server-action response is held, Light chosen while it is pending, then the stale response (rendered with the Dark cookie) released. A `MutationObserver` on `data-theme` and a `requestAnimationFrame` sampler of the body colour recorded each run.

| | `db2ec91` (before, `useEffect`) | `22892cc` (after, `useLayoutEffect`) |
|---|---|---|
| Stale `dark` write to undo | 14 to 44 ms after React's write | in the same task (both mutation records at the same millisecond) |
| Runs with a dark frame painted | 2 of 6 (one frame, 48 and 57 ms after release) | 0 of 6 |
| End state | Light everywhere | Light everywhere (radios, `data-theme`, body colour, cookie) |

No visible flash on the after build; X-2 is closed. Screenshot: `after/followups-theme-stale-refresh-1440` (end state).

### 19.4 axe (`22892cc`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice: **0 violations on 116 scans**. Scans: inbox, demo ticket and failed ticket at 375, 768, 1280 and 1440 light and dark and at 375 and 1440 forced colours; budget failure, processing, test email and its error summary at the eight width-theme pairs; sign-in "expired" and "signed out" (1440 light, 375 dark); test-email submission landing on its ticket (1440 light, 375 dark); the edit bar's empty-edit error and the money dialog from edit mode (375, 768, 1280, 1440 light; 375, 1440 dark; plus `test_form` and `n8n` at 1440 light); the save toast and the edited-reply helper for each saved ticket; the quick-approve toast; sign-in with the API stopped (2); budget mode inbox, test email and blocked ticket (15); demo mode empty-edit error and edited helper (2). No page errors on either build.

### 19.5 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| — | — | — | No new findings. | — |

Y-1 (18.4), T-6 (15.7) and X-2 (17.5) are closed by D-78, and the edit wording on never-emailed tickets now agrees with the rest of the never-emailed copy. X-1 and T-7 remain optional, with no change requested.

### 19.6 Not tested, and limits

- `eval`, `demo`, failed, budget-failed and processing states were made by changing rows in the throwaway database; the failed ticket's `error` text ("the model provider timed out") was written by me.
- The stale-refresh race was produced by holding the response in Playwright and choosing Light from script, as in 17.7; frame timing is headless Chromium's.
- Demo mode was checked once, at 1440 light, on one `n8n` ticket per build.
- Chromium only, emulated themes and forced colours, no real screen reader or phone. I did not run the engineer's vitest or Playwright suites.

### 19.7 Screenshots

All named `followups-<screen>-<width>-<theme>.png` (`forced` for forced colours).
- **Before (`db2ec91`, 124 images):** `inbox`, `demo-ticket` and `failed` at 375, 768, 1280 and 1440 light and dark plus 375 and 1440 forced; `budget-failed`, `processing`, `order-cancelled`, `test-email`, `test-email-error` and `report-missing` at the eight width-theme pairs; `sign-in-expired` and `sign-in-signed-out` (1440 light, 375 dark); `sign-in-api-down` (same pair); `budget-inbox`, `budget-test-email` and `budget-failed-blocked` (1440 light and dark, 768 light, 375 light and dark); `edit-bar-demo`, `edit-empty-error-demo`, `edit-bar-money` and `dialog-money-edit` (375 light, 1440 light, 1440 dark); `toast-edit-demo` and `edited-helper-demo` (1440 light, 375 light); `toast-edit-test-form` and `edited-helper-test-form` (1440 dark); `toast-approve-test-form` and `test-email-sent` (1440 light); `theme-stale-refresh-1440`; `demo-mode-n8n-edit-bar`, `-empty-error`, `-toast`, `-edited-helper` (1440 light).
- **After (`22892cc`, 149 images):** the same notice, budget and sign-in sets; `edit-bar-demo`, `edit-empty-error-demo`, `edit-bar-money` and `dialog-money-edit` at 375, 768, 1280 and 1440 light and 375 and 1440 dark; `edit-bar` and `edit-empty-error` for `test-form` and `n8n` (1440 light); `toast-edit` and `edited-helper` for demo (1440 light, 375 light, 1440 dark), `test-form` (768 light, 375 dark), `eval` (1280 light) and `n8n` (1440 light); `toast-approve-test-form` (1440 light); `test-email-sent` (1440 light, 375 dark); `theme-stale-refresh-1440`; the four `demo-mode-n8n-*` images.
- The demo-mode sign-in page was captured but not kept: it prints the run's (throwaway) password.

### 19.8 Verdict

D-78 is in the running app as specified. Never-emailed tickets, and `n8n` tickets in demo mode, say "save" and "approval" everywhere in the edit flow, while email tickets keep "send" and, with `22892cc`, say "before sending" only once a reply has gone to the outbox. Notices of every tone have a full 1 px tone border and no side rule in light, dark and forced colours, and the approval slip keeps its rule. The theme switch no longer paints a stale theme. No layout regression at 375, 768, 1280 or 1440, keyboard focus behaves as before, and axe is clean on 116 scans. No critical or major issues remain.

Review follow-ups reviewed commit `22892ccc4970400743d76c78884298aa04726096`; its verdict: approved for that commit (superseded by section 20, because `web/` changed afterwards).

---

## 20. Comments and docstrings removed (`chore/remove-comments`)

- **Commit reviewed:** `fd039d9bb696cbd5e82980ace55f56b72e52499b` (head of `chore/remove-comments`), against `e3c6230` (main).
- **Change in `web/`:** 149 files, 20 insertions and 1,127 deletions. I read every added line of the `web/` diff: all 20 are Biome re-formatting of lines that lost a comment (for example `} catch { // … }` becoming `} catch {}`, a trailing `// --container-split` dropped from `const SPLIT_PX = 960;`, a union type and three test strings losing their end-of-line comments). No removed line is a directive (`"use client"`, `biome-ignore`, `@ts-expect-error`, a Tailwind `@theme`/`@source`/`@import` at-rule). `docs/DESIGN.md` changed in one place, the D-78 implementation note's wording; no token, rule or spec changed. The owner's decision, so no visual or behaviour change is intended.
- **Setup:**
  - **Data:** a throwaway database `review_nocomments` on 127.0.0.1:5433 (migrations, ingest, the 10 demo tickets plus `--extra 6`, mock mode), dropped at the end; throwaway secrets generated in the shell and deleted at the end. Before capturing, one demo ticket was approved with an edit and one rejected through the API, so both builds showed the same decided tickets, and a weekly report was generated for the week of 2026-12-07. The shared `copilot` database was not touched.
  - **Servers:** one API on 8400; production builds (`next build`, `next start`) of `e3c6230` (before) on 3700 and `fd039d9` (after) on 3800, each extracted with `git archive` into a scratch folder. All stopped at the end.
- **Impeccable:** Operate mode. `audit` (axe on every after view, keyboard focus order and focus rings), `adapt` (375, 768, 1280, 1440) and `critique` against `craft-floor.md`, here as a no-regression check: an identical render inherits section 19's assessment. The detector (`impeccable detect --json`) on the 67 changed `web/app` and `web/components` files returned one finding, the known `side-tab` false positive on `customer-email.tsx` (the 2 px rule DESIGN 21.3 specifies; sections 10, 11 and 16 note it), present in the before tree too. `polish` not run: this round only reviews.
- **Method:** one Playwright script captured each view on the before build and then on the after build straight away (so relative times match), in light and dark at 375, 768, 1280 and 1440 (full page; dialogs at the viewport), with reduced motion and animations disabled, then compared the two PNGs pixel by pixel (any channel difference counts). Views: sign-in (signed out), inbox, a ticket awaiting approval, its quick-approve dialog (`a`), a money ticket, its money dialog ("Review and approve…"), the edited, rejected and auto-approved tickets, stats, the reports list, the week report, test email, and test email after an empty submit (error summary). Nothing was approved during capture, so both builds saw the same data.

### 20.1 Pixel comparison

| | Result |
|---|---|
| Views compared | 112 (14 screens x 4 widths x 2 themes) |
| Pixels compared | 139,813,850 |
| Views with identical pixels | 111 |
| Views with any difference | 1: `ticket-money-1280-light`, 13 pixels |
| Page size differences | none |

The 13 pixels sit on the rounded corners of the inbox's Category select (x 405 to 591, y 163 to 194) and each differs by 1 in one colour channel (for example `158,165,163` against `158,166,163`): anti-aliasing. It does not reproduce. I captured that view three more times on each build: before against before, after against after and before against after were all 0 pixels, and the after image from the main run equals the re-runs, so the outlier was the first before capture. I count this as rasterisation noise, not a change.

### 20.2 Keyboard and behaviour

- **Focus order:** the first 15 Tab stops on the inbox and on a ticket at 1440 light have the same element, name and focus ring (2 px solid `rgb(19, 107, 120)`) on both builds.
- **Interactions:** `a` opened the quick-approve dialog, "Review and approve…" opened the money dialog and an empty test-email submit showed the error summary on both builds at every width and theme; the dialog captures are pixel-identical.
- **Page errors:** none on either build.

### 20.3 axe (`fd039d9`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice: **0 violations on 112 scans**, one per after view in 20.1.

### 20.4 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| — | — | — | No findings. The rendered app is the same as `e3c6230`. | — |

X-1 and T-7 remain optional, with no change requested (19.5).

### 20.5 Not tested, and limits

- Demo mode, the budget-reached and API-down states, failed and processing tickets, forced colours and toasts after a decision were not captured this round; they were covered at `22892cc` (section 19), and this commit changes no markup, class, token or copy in `web/`. The removed code is comments only, so their render is expected to be the same, but I did not see it.
- Chromium only, emulated themes, no real screen reader or phone. I did not run the engineer's vitest or Playwright suites.

### 20.6 Screenshots

All named `nocomments-<screen>-<width>-<theme>.png`, the same 22 views in `before/` (`e3c6230`) and `after/` (`fd039d9`): `sign-in` (1440 light, 375 dark), `inbox` (375, 768, 1280, 1440 light; 1440 dark), `ticket-approval` (1280 light, 375 dark), `dialog-quick` (1440 light, 375 light), `dialog-money` (1440 dark, 768 light), `ticket-edited` (768 light), `ticket-rejected` (1440 dark), `ticket-auto` (1280 dark), `stats` (1440 light, 375 dark), `reports` (1440 light), `report-week` (1280 dark), `test-email` (1440 light), `test-email-error` (768 dark). Each pair is pixel-identical. The other 90 views were compared but not kept.

### 20.7 Verdict

Removing the comments changed nothing a user can see or use: 111 of 112 views are pixel-identical between `e3c6230` and `fd039d9` and the last differs by 13 anti-aliased pixels that do not reproduce; focus order, dialogs and validation behave the same, and axe is clean on 112 scans. No critical or major issues remain.

Comments removed reviewed commit `fd039d9bb696cbd5e82980ace55f56b72e52499b`; its verdict: approved for that commit (superseded by section 21, because `web/` changed afterwards).

---

## 21. Agent trace on the ticket page (`feat/ticket-trace`, D-79)

- **Commit reviewed:** `acea0fb91ec557c94f90f9d05db37a1f6f10b25f` (the web commit of `feat/ticket-trace`), against `e95b205` (main). `web/` diff: the new `components/ticket/trace.tsx` and `lib/trace.ts`, the trace schema, `getTicketTrace`, the Suspense slot on the ticket page, `usage.tsx` deleted, a `headingClassName` prop on `Disclosure`, seconds in `LocalTime`, `formatTraceDuration`, trace labels, and the `trace-*` aliases, sizes, container, two grid utilities and the forced-colours rule in `globals.css`. Spec: DESIGN 14.17 and D-79.
- **Branch moved during the review:** `2dffc28` (API and docs only, no `web/` change) landed on the branch while I was capturing. It changes the trace contract (steps can be `running` with `duration_ms` null). The captures in 21.1 to 21.6 ran against the API as it was when I started (the `acea0fb` tree); I then checked the `acea0fb` web build against the `2dffc28` API separately (21.7, finding TR-1).
- **Setup:**
  - **Data:** a throwaway database `review_trace` on 127.0.0.1:5433 (migrations including 0010, ingest, the 10 demo tickets plus `--extra 4`, mock mode), dropped at the end; for 21.7 a second throwaway database `review_trace2` (migrated from `2dffc28`, 10 demo tickets), dropped at the end. Throwaway secrets generated in the shell and deleted at the end. The shared `copilot` database and the leftover `e2e_trace` database were not touched.
  - **Real failures:** three `test_form` tickets came in through the signed webhook while the API ran with `LLM_MOCK=false`, `OPENROUTER_API_BASE` and the HTTP(S) proxy pointed at a closed local port (nothing left the machine), one retry and a fallback model configured. Each failed at Classify with three real `APIConnectionError` attempts (attempt 1, 2 and the fallback). One stayed failed (one run); one was reprocessed twice more against the dead endpoint, then once in mock mode and approved (five runs: 3 failed processing runs, a reprocessing run, an "After the decision" run); one was reprocessed once in mock mode (two runs). A demo ticket was approved through the API (two runs).
  - **States made in SQL** (throwaway database only): a ticket whose Classify step timed out once then succeeded, whose Draft step was rate-limited then answered by a fallback model with no known price, with a failed `lookup_order` tool call inside an ok step, and with realistic timings (9.9 s run); a ticket where every price is unknown with a 76-character model id; an old ticket (runs deleted, `llm_calls.step` set to null); a processing ticket with a `running` run and three finished steps; an earlier run left `running` on a ticket that is not working ("Did not finish"); an earlier `cancelled` run.
  - **Servers:** API on 8500; a 30-line local proxy on 8502 in front of it that can fail only `GET /tickets/{id}/trace` (503 "database unavailable", dropped connection, or a delay); production builds (`next build`, `next start`) of `e95b205` (before) on 3900 and `acea0fb` (after) on 4000 through the proxy, each extracted with `git archive`. All stopped at the end.
- **Impeccable:** Operate mode. `critique` (heuristics and the craft floor against 14.17, the engineer's open decisions), `audit` (axe, forced colours, keyboard, focus, screen-reader text from the accessibility tree), `adapt` (375, 768, 1280, 1440; no sideways scroll), `harden` (retries, fallback, unknown prices, failed run, old ticket, processing refresh, did not finish, cancelled, trace error and timeout, skeleton, five runs). The detector (`impeccable detect --json`) on the six changed `web/` source files returned no findings. `polish` not run: this round only reviews. DEGRADED as before: single context; I wrote the findings from the browser before reading detector output.
- **Method:** one Playwright script opened each of 12 tickets on each build at 375, 768, 1280 and 1440 in light and dark (plus forced colours at 375 and 1440 for four of them), with reduced motion. On the after build it recorded the default state, then opened the section, every step, the earlier runs and "What the agent looked up", grew the viewport to the content, and recorded: sideways scroll of the page, any element sticking out of the section by more than 5 px, for every step row whether its text holds the duration, the start offset and (for failed or paused steps) the status words, the narrowest bar, and axe. A second script covered the keyboard, the trace error and timeout, the skeleton, the processing refresh and an approval from the dashboard.

### 21.1 Before and after

| | `e95b205` (before) | `acea0fb` (after) |
|---|---|---|
| Sections | "Cost and usage" (totals from `llm_usage`) and "Agent steps" (tool inputs and results), at the end of the main column at 1440 (ticket container under 960 px) | One "Agent trace" section in the same place: totals, runs with step bars and text, calls per step, "What the agent looked up" (the old Agent steps content, unchanged) |
| Retry ticket header | "5 LLM calls · at least $0.0006 · 9.3 s" | "1 run · 5 LLM calls · at least $0.0006 · 9.9 s agent time · 2 failed attempts" |
| Every price unknown | "at least $0.00" with "3 calls had no known price" (misleading) | Header "cost unknown"; total "Unknown" with "3 calls had no known price" |
| Failed ticket | Collapsed; "Errors 3"; no way to see which step failed or that a fallback was tried | Opens by default with the failed Classify step expanded: "Failed: LLMError", "1 LLM call · 3 attempts · fallback model", each attempt with its error, latency and requested model |
| Models listed | `model_requested` | `model_used` (none on the failed ticket, where no model answered; the "Fallback model used" tag remains) |

The numbers agree between the builds where they measure the same thing (calls, tokens, LLM time, known cost). The trace answers the questions 14.17 sets: the slowest step is in the run summary and the longest bar; the failing step is open, red, and named in words; retries and fallbacks are in the step meta; the highest known cost is in the summary.

### 21.2 States (after)

| State | Ticket | Seen |
|---|---|---|
| Auto-approved | demo | 1 run, 7 steps, "Auto-approved" badge, no paused step |
| Awaiting approval | demo | Human approval step `interrupted`: grey (`trace-bar-paused`) tick, "Waiting for a person" with `HandPalm`, summary "Paused at Human approval for a person's decision." |
| Approved after decision | demo, approved through the API and through the dashboard | "Run 2 · After the decision", Approved, Human approval and Finalize steps. From the dashboard (quick approve, `a`): the new run appeared without a reload and the open section stayed open |
| Reprocessed | `test_form` | "Run 1 · Processing" Failed `LLMError` 12.3 s; "Run 2 · Reprocessing" Needs approval 92 ms; the failed step of run 1 open by default |
| Five runs | `test_form` | "Show 2 earlier runs" above runs 3 to 5; activating it keeps focus and becomes "Hide 2 earlier runs" (`aria-expanded`); all five runs then listed oldest first |
| Failed | `test_form` | Section open on load at every width and theme; failed step open; meta "1 run · 3 LLM calls · $0.00 · 13.9 s agent time · 3 failed attempts" |
| Retried and fallback | demo (SQL) | Classify "1 LLM call · $0.0006 · 2 attempts · 1 failed"; Draft "1 LLM call · 2 attempts · 1 failed · fallback model"; the fallback attempt "unknown price", "asked for openrouter/review/fallback-model"; totals "at least $0.0006", "1 call had no known price", "Fallback model used" |
| Every price unknown | demo (SQL) | "cost unknown" / "Unknown"; the 76-character model id wraps (`wrap-anywhere`) at 375 without sideways scroll |
| Old ticket | demo (SQL) | Meta "3 LLM calls · $0.00 · no timeline"; the no-timeline intro; Runs 0, Agent time "No data"; "Calls without a step" grouped by purpose; "Lookups: Search policies (`search_policies`)" |
| Processing | demo (SQL) | Meta "Running · 2 LLM calls so far"; "Running" badge (static `CircleNotch`, info tone like Processing), no duration; "3 steps so far."; nothing animates |
| Did not finish | demo (SQL) | Earlier run: "Did not finish" (attention, `Warning`), "No end recorded" (see TR-4) |
| Cancelled | demo (SQL) | Earlier run: "Stopped before it finished", 2.3 s, its two steps |
| Trace error | proxy 503 / dropped connection | Static heading and a compact danger notice: "The agent trace could not be loaded. The database is unavailable." / "… The API can't be reached." + "Try again"; no `role="alert"`; the rest of the ticket loads. "Try again" with the trace back loads it (TR-7 for focus) |
| Skeleton | proxy delay 3 s | The ticket renders at once; the section shows the static heading and a 160 x 12 px bar with `aria-busy="true"` and a status "Loading the agent trace"; the trace replaces it after 3.06 s. A delay over 5 s ends in the error notice (TR-10) |

### 21.3 Layout, themes and forced colours

- **No sideways scroll:** 0 of 208 page states (104 default, 104 fully open) had page overflow, and no element left the section by more than 5 px (the step toggles' -4 px hover inset is by design).
- **375:** rows stack as specified (label and duration, track, meta); totals in two columns; toggles measure 44 px with a coarse pointer. **768 and up:** one grid line per row (176 px label, track, 72 px duration), totals in four columns.
- **Dark:** tracks and bars read clearly (6.3's 3:1 holds by eye; the values are tokens). The failed bar is the danger icon colour in both themes.
- **Forced colours:** bars become solid `CanvasText` and tracks get a 1 px `CanvasText` outline, so every bar is still visible; failed and paused bars look like ok bars there, and the words ("Failed: …", "Waiting for a person") carry the status, as 14.17 says.
- **Bars:** the narrowest bar measured 2 px (the `<1 ms` steps), so every step has a visible tick.

### 21.4 Keyboard and screen-reader text

- **Tab order (retry ticket, 1440):** "Agent trace" → Classify → Look up order → Search policies → Draft reply (only steps with calls) → "What the agent looked up" → the decision bar. On the five-run ticket "Show 2 earlier runs" comes right after the section toggle, because it sits above the latest runs (TR-11). Enter and Space toggle every disclosure; each focus shows the 2 px `rgb(19, 107, 120)` ring.
- **Processing refresh:** with the section open, Classify expanded and focused, I added a step in SQL. The poll brought it in place within the 2 s interval; the section and Classify stayed open and focus stayed on Classify. When the run finished in SQL the header changed to "1 run · 2 LLM calls · $0.00 · 1.5 s agent time" with nothing moving.
- **Text equivalence:** in all 104 fully open states every step row's text holds its duration and "started +{offset} after the run began" (visually hidden), and every failed or paused row holds its status in words; the run summary is the list's description. The accessibility tree reads, for example: "Classify, 3.4 s, started +5 ms after the run began, 1 LLM call $0.0006 2 attempts 1 failed". Nothing the bars show is missing from the text. The meta items are read without separators (TR-5).

### 21.5 The engineer's open decisions

| Decision | Judgement |
|---|---|
| Step meta counts first attempts ("1 LLM call") and adds "{n} attempts" when retried | Right for the row: "1 LLM call · 2 attempts · 1 failed" says one call needed two tries. But the header and the totals count every attempt as an "LLM call" (retry ticket: header 5, step metas 1 + 1 + 1), so the same words mean two things in one section: TR-2 |
| Header says "cost unknown" when no price is known | Agree: lower case fits the meta line, and it fixes the old "at least $0.00". The totals say "Unknown" |
| A running run shows no duration and "{n} steps so far." | Agree while the ticket is working. Wrong for a run that did not finish, which gets the same "so far": TR-4 |
| "Hide {n} earlier runs" once shown | Agree: the button keeps focus and tells what it will do next; `aria-expanded` carries the state |

### 21.6 axe (`acea0fb`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice: **0 violations on 116 scans**: the 12 tickets fully open at 375, 768, 1280 and 1440 in light and dark plus forced colours at 375 and 1440 for four of them (104); the trace error "unavailable" and "unreachable" at 375 and 1440 light and dark (8); the skeleton at 1440 light and 375 dark (2); the processing ticket while running (1); the ticket after approval from the dashboard (1). No page errors on either build.

### 21.7 The `acea0fb` web against the `2dffc28` API

`2dffc28` writes steps as they start, so a processing ticket's trace now contains a step with `"status": "running", "duration_ms": null`. The web schema has `duration_ms: z.number()` for steps. With the `acea0fb` build against the `2dffc28` API, a processing ticket with a running Search policies step showed "The agent trace could not be loaded." and "Try again" instead of the trace, and the web log said "API response for GET /tickets/…/trace did not match the schema". The live progress `2dffc28` was written for is never shown; every ticket shows the error for as long as a step is running. Screenshot: `after/trace-running-step-2dffc28-api-1440-light`. DESIGN 14.17 also has no row treatment for a running step (no duration, bar end, status words).

### 21.8 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| TR-1 | **Major** | Ticket page, every processing ticket, all widths and themes | With the branch head's API (`2dffc28`) a running step (`duration_ms` null, status `running`) fails the trace schema, so the section shows the error notice during processing (21.7). | Architect: add a running-step row to 14.17 (for example status line "Running" with static `CircleNotch`, duration text "Running", bar from its offset to the run's current end, left out of "Slowest step"). Engineer: `duration_ms` nullable and `running` in the step status enum, geometry, summary and meta for it, a unit test with a running step and a Playwright check of a processing ticket against the new API. |
| TR-2 | Minor | Header, Totals and step meta, all widths | "LLM calls" counts attempts in the header and totals (5) but logical calls in the step meta (3 on the retry ticket). | Keep the step meta; label the total so it says attempts, for example caption "Every attempt, retries included" under LLM calls, or "LLM attempts" in header and totals. Record the wording in 14.17. |
| TR-3 | Minor | Failed ticket, step detail and Totals | Each failed attempt with no answer shows "unknown price" while the total says "$0.00" with no caption (the API counts unanswered failed attempts as costless). The two disagree. | Per attempt, when `cost_usd` is null, the status is not ok and there is no token count, say "no charge recorded" (or show $0.00), matching the API's rule; spec it in 14.17 number formats. |
| TR-4 | Minor | Run summary of a run that did not finish (ticket not working) | "1 step so far." next to "Did not finish · No end recorded": "so far" says it is still running. | When the run is `running` and the ticket is not working: "{n} steps recorded before it stopped." |
| TR-5 | Minor | Step meta at 768, 1280 and 1440 (176 px label column); screen readers | The meta wraps inside the label column and the "·" separators start the new lines ("· 2 attempts", "· $0.0000", "· fallback model"); screen readers get the items with no separator ("1 LLM call $0.0006 2 attempts 1 failed"). | Let the meta span the label and track columns at `@trace` (`@trace:col-span-2`), keep each separator with the item before it, and give the items a spoken separator (a visually hidden comma). |
| TR-6 | Minor | Step row with a failed tool call in an ok step | The retry ticket's Look up order row says only "1 tool call"; "Failed: OrdersApiTimeout" is visible only after expanding, unlike recovered LLM attempts, which show "1 failed" in the row. | Add the same "{n} failed" (`Warning`, attention) to the step meta for failed tool calls; spec it in 14.17. |
| TR-7 | Minor | Trace error, "Try again", keyboard | After a successful retry the button disappears and focus falls to `body`, so the next Tab starts at "Skip to main content". | After the trace loads from a retry, move focus to the "Agent trace" toggle (or keep a stable focus target in both states). |
| TR-8 | Optional | Step meta and attempt detail | A positive cost under $0.00005 shows "$0.0000" (embedding call, $0.0000011), which reads as zero although it counts as above $0. App-wide `formatUsd`. | Show "<$0.0001" for 0 < cost < $0.00005. |
| TR-9 | Optional | Old ticket, Calls without a step | Group labels repeat words: "Classify · Classify", "Draft · Draft reply" (the 14.17 wording). | Name the group by the step only when it differs from the purpose, or use "Classify step". |
| TR-10 | Optional | Trace error after a 5 s timeout | A slow API is reported as "The API can't be reached." (timeouts map to `unreachable`). | For the trace, "The API took too long to answer." on timeout. |
| TR-11 | Optional | Five-run ticket, Tab order | "Show {n} earlier runs" comes before the step toggles, not after them as 14.17's Tab list says. DOM order matches the visual order, which is correct. | Update the Tab order sentence in 14.17; no code change. |

### 21.9 Not tested, and limits

- Retries with a recovery, the fallback answer, unknown prices, the tool failure, the old ticket, processing, did not finish and cancelled were made by changing rows in the throwaway database; the failed runs, reprocessing and the approvals are real. The API had no reachable model, so no real provider answered.
- 21.1 to 21.6 used the API as it was before `2dffc28`; only 21.7 used `2dffc28`, on one processing ticket at 1440 light.
- Chromium only, emulated themes and forced colours, no real screen reader or phone (the accessibility tree stands in for screen-reader output). I did not run the engineer's vitest or Playwright suites.

### 21.10 Screenshots

All named `trace-<state>-<width>-<theme>.png` (`forced` for forced colours). Before: the full ticket page; after: the Agent trace section, fully open.
- **Before (`e95b205`, 55 images):** `retry`, `failed`, `manyruns`, `awaiting`, `old`, `reprocessed` and `processing` at 375, 768, 1280 and 1440 light and 375 and 1440 dark; the four forced-colour tickets at 375 and 1440; `approved`, `auto`, `unknown`, `notfinished` and `cancelled` at 1440 light.
- **After (`acea0fb`, 74 images):** the same set; `collapsed-*` (the default header: awaiting 1440 light, retry 375 light, unknown 1440 dark, old 375 dark, manyruns 768 light); `error-unavailable` and `error-unreachable` at 375 and 1440 light and dark; `skeleton` (1440 light, 375 dark); `processing-running-1440-light`; `after-decision-1440-light`; `keyboard-focus-1440-light`; `running-step-2dffc28-api-1440-light` (TR-1).

### 21.11 Verdict

At `acea0fb` the Agent trace does what D-79 asks: one section replaces two, the numbers match the old ones, a failed ticket opens on the failing step, retries, fallbacks and unknown prices are named in words, every bar has a text equivalent, nothing scrolls sideways, forced colours keep the bars, keyboard and refresh keep state and focus, and axe is clean on 116 scans. The branch head, though, ships an API (`2dffc28`) whose running steps this web cannot read, so every processing ticket would show the trace error (TR-1, major). TR-1 needs a web change, a 14.17 addition and a new review; TR-2 to TR-7 should be fixed with it.

Agent trace reviewed commit `acea0fb91ec557c94f90f9d05db37a1f6f10b25f`; its verdict: changes requested (superseded by section 22, because `web/` changed afterwards).

---

## 22. Agent trace follow-ups (`feat/ticket-trace`, D-80)

- **Commit reviewed:** `fd9d4ebbfc2af7fea07466c2bf5260eb8382654a` (head of `feat/ticket-trace`), against `acea0fb` (section 21). `web/` diff: `components/ticket/trace.tsx` and `lib/trace.ts` (running and unfinished steps, calls vs attempts, meta items with spoken separators, failed tool calls, attempt cost wording, Did not finish, group labels, focus after "Try again", `TraceErrorBoundary`), `lib/format.ts` (`<$0.0001`, `formatUsdLowerBound`), the trace schema (step `running`, nullable `duration_ms`), the `timeout` failure kind in `lib/server/api.ts`, `lib/error-copy.ts`, `lib/action-result.ts` and the test-email action, `renderedAt` in the ticket page's trace loader, and `.trace-bar-running` in `globals.css`. Spec: DESIGN 14.17 as updated for D-80.
- **Setup:**
  - **Data:** a throwaway database `e2e_review22` on 127.0.0.1:5433 (migrations, ingest, the 10 demo tickets plus `--extra 4`, mock mode), dropped at the end; throwaway secrets generated in the shell and deleted at the end. The shared `copilot` database was not touched.
  - **States made in SQL** (throwaway database only, following `web/tests/e2e/trace.spec.ts`): a finished ticket with realistic timings (9.9 s run), Classify timed out once then answered, Draft rate-limited then answered by a fallback model with no known price, a failed `lookup_order` call inside an ok step, and an embedding call costing $0.0000011; two processing tickets with a `running` reprocessing run, one whose Draft reply step is running with one failed and one answered attempt, one whose Search policies step is running with no calls yet (re-stamped to 2 to 6 s old before each capture); a ticket with an earlier run left `running` while the ticket is not working and a `failed` / `Abandoned` run written as the API's `CLOSE_ABANDONED_SQL` writes it (step `error` `Abandoned` with 0 ms, run duration up to its last LLM call); a five-run ticket (failed, cancelled, rejected, failed, latest); a failed ticket whose three Classify attempts got no answer; an old ticket (runs deleted, plus an eval-judge call outside the agent).
  - **Servers:** API on 8110 (normal mode, then restarted with `DEMO_MODE=true`); a small local proxy on 8112 in front of it that can return 503, drop the connection or delay `GET /tickets/{id}/trace` (or every request); a production build (`next build`, `next start`) of `fd9d4eb` on 3410 through the proxy (normal, then `DEMO_MODE=true`); for one comparison a build of `acea0fb` on 3411. Each tree extracted with `git archive`. All stopped at the end.
- **Impeccable:** Operate mode. `critique` (14.17 and D-80 against the render, the craft floor, the engineer's two questions), `audit` (axe, keyboard, focus after retry, forced colours, accessible text of the meta lines), `adapt` (320, 375, 768, 1280, 1440; sideways scroll and clipped elements), `harden` (running steps, did not finish, abandoned, five runs, failed attempts with no answer, unknown and tiny prices, trace 503 / dropped / timeout / schema mismatch, skeleton, slow API on other screens, demo mode). The detector (`impeccable detect --json`) on `trace.tsx`, `lib/trace.ts`, `lib/format.ts`, `globals.css` and the ticket page returned no findings. `polish` not run: this round only reviews. DEGRADED as before: single context; I wrote the findings from the browser before reading detector output.
- **Method:** one Playwright script opened 8 tickets at 375, 768, 1280 and 1440 in light and dark with reduced motion (64 views), opened the section, every step, the earlier runs and "What the agent looked up", recorded page sideways scroll, elements sticking out of the section, meta items broken across lines, each step row's text and bar geometry, running animations, and axe, then grew the viewport to the content and captured the section. A second script covered the trace errors, "Try again" focus, the skeleton, Tab order, forced colours and the processing refresh; a third the other screens under a slow API; the main set was repeated for 4 tickets at 375 and 1440 in demo mode.

### 22.1 TR-1 to TR-11

| ID | D-80 asks | Seen at `fd9d4eb` | Status |
|---|---|---|---|
| TR-1 | Running step: static `CircleNotch` + "Running", hollow bar from its offset to the end as of the last refresh, no animation, out of slowest and highest cost; summary "{n} steps finished so far. {label} is running." | Both processing tickets render the trace with no error notice. Draft reply row: "Running" with the static icon, hollow 1 px bar from 0.43 to the track end, 0 animations on bars; summary "3 steps finished so far. Draft reply is running. Slowest step: Classify, 1.8 s. Highest cost: Classify, $0.0006." (the running Draft step's $0.0021 is left out as specified). Header "Running · 6 LLM calls so far". With the 2 s poll the bar moved from 37 % to 20 % start as the run aged, a step finished in SQL turned into a solid bar and the next running row appeared in place; the section and the expanded step stayed open and focus stayed on the step toggle. Forced colours: hollow bar Canvas fill with a 1 px CanvasText border, ok bars solid CanvasText | Resolved |
| TR-2 | "LLM call" = a request, "attempt" = every try; totals caption | Header "1 run · 3 LLM calls · … · 2 failed attempts"; totals "LLM calls 3" with "5 attempts, retries included", "Failed attempts 2"; step meta "1 LLM call · 2 attempts · 1 failed attempt"; detail list "LLM attempts" | Resolved |
| TR-3 | "no charge recorded" vs "unknown price" | Unanswered failed attempts: "no token count · no charge recorded"; the fallback answer with tokens and no price: "unknown price"; totals "at least $0.0006", "1 call had no known price" | Resolved |
| TR-4 | Did not finish for a left-running run and for `Abandoned` | Both runs: "Did not finish" (attention, `Warning`), "No end recorded", summaries "2 steps recorded before it stopped." and "4 steps recorded before it stopped."; the `Abandoned` step reads "Did not finish", not "Failed at" | Resolved |
| TR-5 | No-wrap items, `aria-hidden` "·", spoken ",", meta spanning label and track at `@trace` | No item breaks across lines in 0 of 64 views; at 768 and up the meta sits under label and track in one line; the accessible text reads "1 LLM call so far, 2 attempts, 1 failed attempt, $0.0021". **But** an item can now be wider than the line at narrow widths: TR-12 | Resolved, with a regression (TR-12) |
| TR-6 | "{n} failed tool calls" in the step meta | Look up order: "2 tool calls · ⚠ 1 failed tool call" in `attention-fg` | Resolved |
| TR-7 | Focus after "Try again" | Keyboard and mouse, 1440 light and 375 dark: a retry that fails again keeps focus on the new "Try again"; a retry that succeeds focuses the "Agent trace" toggle (next Tab goes to the decision bar), never `body` | Resolved |
| TR-8 | `<$0.0001` app-wide, "more than $0" as a lower bound | Embedding step and attempt "<$0.0001" (was "$0.0000"); the Stats model table shows "<$0.0001" for the embedding model. I did not produce a case for "more than $0" | Resolved (lower bound not seen) |
| TR-9 | "{Step} step" / "{Purpose} · outside the agent" | "Classify step", "Search policies step", "Draft reply step", "Eval judge · outside the agent" | Resolved |
| TR-10 | Trace timeout copy; other screens keep their unreachable copy | Trace delayed 6.5 s: "The agent trace could not be loaded. The API took too long to answer." With every request delayed 11 s: Stats, Reports and the ticket page say "Can't reach the Support Copilot API / Check that the API is running, then try again."; nothing else changed | Resolved |
| TR-11 | Tab order sentence | 14.17 now matches the DOM: "Agent trace" → "Show 2 earlier runs" → Classify → Look up order → Search policies → Draft reply → "What the agent looked up" → the decision bar. Space on "Show 2 earlier runs" keeps focus, label "Hide 2 earlier runs", `aria-expanded` true | Resolved |

Also checked: the trace errors 503 ("The database is unavailable."), dropped connection ("The API can't be reached.") and a schema mismatch (no cause) keep the static heading and a compact notice, no `role="alert"`, the rest of the ticket loads; the skeleton shows "Loading the agent trace" with `aria-busy="true"`; a failed ticket opens the section with the failed step expanded. Demo mode (API and web `DEMO_MODE=true`): the trace renders the same at 375 and 1440 light and dark; sign-in shows the demo password line as before; no page errors in either mode.

### 22.2 The engineer's two questions

| Question | Judgement |
|---|---|
| (a) A running step adds "so far" only to its first count ("1 LLM call so far · 2 attempts · ⚠ 1 failed attempt · $0.0021") | **Agree.** One "so far" per line is enough to mark the whole line provisional, the header already uses the same pattern ("Running · 6 LLM calls so far"), and the duration cell ("Running") and the hollow bar say the same thing in the row. Repeating it on every item would be noise. The cost at the end is also provisional and is covered by the same qualifier. The architect should record the wording in 14.17 ("the first count ends with 'so far'"), because "counts end with 'so far'" can be read either way. |
| (b) A step that did not finish gets its paused tick at the run's last known time, which can be near the end of the track | **Agree.** The tick sits where the data puts it: the left-running run's Look up order started after the last recorded end, so it is clamped to the track's end (0.987); the `Abandoned` Draft reply sits at 0.893 because the API ends that run at its last LLM call. A grey 2 px tick at the end does not read as a finished bar, and the row says "Did not finish" and "No end recorded" in words. Drawing it anywhere else would invent time. |

### 22.3 Layout and reflow

- **375 to 1440:** 0 of 64 fully open views scroll sideways. At 375, 4 views (the finished and processing tickets, light and dark) have a meta item that sticks out of the section: "asked for openrouter/openai/text-embedding-3-small ·" is 14 px wider than the column and its end is clipped by the ticket column's `overflow-clip` ("…text-embedding-3-sma"). See TR-12.
- **320 px (WCAG 1.4.10 reflow; 1280 px at 400 % zoom):** with the steps expanded the page scrolls sideways by 27 px on an ordinary demo ticket ("1,111 prompt + 106 completion tokens (estimated) ·" does not fit) and 44 px on the retry ticket, and the ends of 7 items are clipped. On `acea0fb` the same two tickets at 320 px scroll 0 px and clip nothing (`before/trace22-reflow-*-320-light`), so this comes from the TR-5 change.
- **Did not finish:** "No end recorded" wraps to two lines in the 72 px duration column at 768 and up (TR-15).
- **Dark and forced colours:** the hollow running bar reads clearly on the dark track; in forced colours it stays an outline and ok bars stay solid.

### 22.4 axe (`fd9d4eb`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice: **0 violations on 109 scans**: the 8 tickets fully open at 375, 768, 1280 and 1440 in light and dark (64); the trace errors unavailable, unreachable and timeout at 375 and 1440 light and dark plus the schema mismatch (13); the skeleton at 1440 light and 375 dark (2); forced colours on the processing ticket at 375 and 1440, the did-not-finish ticket at 1440 and the finished ticket at 375 (4); demo mode, 4 tickets at 375 and 1440 light and dark (16); Stats, Inbox, a ticket and Test email in normal and demo mode (8); the two 320 px views (2). axe does not test reflow, so TR-12 does not show here.

### 22.5 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| TR-12 | **Major** | Ticket page, Agent trace with a step expanded; 320 px (and 1280 px at 400 % zoom) in every theme; 375 px for long model ids | The TR-5 meta items are `whitespace-nowrap` as a whole, so an item longer than the line cannot wrap. Attempt line 2 items such as "1,111 prompt + 106 completion tokens (estimated)" and "asked for openrouter/openai/text-embedding-3-small" overflow: at 320 px the page scrolls sideways (27 px on a demo ticket, 44 px on the retry ticket) and the item ends are clipped; at 375 px the "asked for" item loses its last 14 px. WCAG 1.4.10 Reflow; a regression from `acea0fb`, which reflowed at 320 px. | Keep the rule that a "·" never starts a line, but let an item wrap inside itself when it is wider than the line: for example drop `whitespace-nowrap` from the item, join the item's last word, the separator and the hidden comma with a no-break space inside a small `whitespace-nowrap` span, and give model ids `wrap-anywhere`. Record it in 14.17 "Meta lines", and add a Playwright check that an expanded retry step at 320 px has no sideways scroll and no item wider than the section. |
| TR-13 | Minor (pre-existing, outside the diff) | Ticket page while a failed ticket is reprocessed, all widths | "Taking longer than usual" and the 30 s poll are measured from the ticket's `created_at` (D-34). Reprocessing a ticket older than 2 minutes therefore shows at once "The agent has not finished after {age}. It may not be running." and refreshes the live trace only every 30 s, while the trace says the run started seconds ago (seen on an SQL-made reprocessing run at 1440 light: "The agent has not finished after 11 min" above an Agent trace whose running run had started 2 s earlier; the bar refreshed every 2 s only after I set the ticket's `created_at` to now). Not caused by `fd9d4eb`, but the live trace (D-80) now makes the contradiction visible. | Architect: measure "taking longer" and the poll schedule from the start of the latest run (the trace has `started_at`; the API could also expose a processing start). Does not block this branch. |
| TR-14 | Minor (D-79 copy, outside the D-80 diff) | Agent trace, "What the agent looked up" during a running reprocess | The meta says "2 tool calls · latest run" while the latest run is the running one, which has made no lookups yet; the list is the previous run's. | While a run is live, say "previous run" (or "last finished run"); record it in 14.17 item 5. |
| TR-15 | Optional | Did not finish rows, 768 px and up | "No end recorded" is the only duration that wraps to two lines in the 72 px column, so those rows are taller than the rest. | Either accept it, or show "No end" in the duration cell (the status line already says "Did not finish") and keep "No end recorded" in the visually hidden text. |

### 22.6 Not tested, and limits

- The running, abandoned, retried, fallback, tiny-cost and failed states were made in SQL on the throwaway database; no real provider answered. The `TraceErrorBoundary` path ("Part of the trace could not be shown.") and the "more than $0" lower bound were not produced in the running app.
- The demo-mode API's startup recovery did not touch the `processing` tickets, so I saw no `Abandoned` rows written by the API itself; they were written in SQL exactly as `CLOSE_ABANDONED_SQL` writes them.
- Chromium only, emulated themes and forced colours, no real screen reader or phone (the accessibility tree stands in for screen-reader output). I did not run the engineer's vitest or Playwright suites.

### 22.7 Screenshots

All named `trace22-<state>-<width>-<theme>.png` (`forced` for forced colours); the section fully open unless the name says otherwise.
- **Before (`acea0fb`, 13 images):** section 21's captures copied under the new prefix: `retry` (375, 768, 1440 light), `processing-running-1440-light`, `running-step-2dffc28-api-1440-light` (TR-1), `notfinished`, `failed`, `old`, `manyruns`, `error-unreachable` and `keyboard-focus` at 1440 light; and two new 320 px captures of the `acea0fb` build against the same database, `reflow-auto-320-light` and `reflow-finished-320-light`.
- **After (`fd9d4eb`, 49 images):** `finished` (375, 768, 1280, 1440 light; 375 and 1440 dark; 375 forced), `processing` (375, 768, 1280, 1440 light; 375 and 1440 dark; 375 and 1440 forced), `processing2` (768 dark, 1440 light), `notfinished` (375 and 1440 light, 1440 dark, 1440 forced), `manyruns` (1280 light, 375 dark), `failed` (768 light, 1440 dark), `old` (375 dark, 1440 light), `auto-1440-light`, `error-unavailable`, `error-unreachable` and `error-timeout` (375 light, 1440 dark), `error-schema-1440-light`, `retry-focus` (1440 light, 375 dark), `skeleton` (1440 light, 375 dark), `keyboard-focus-1440-light`, `reflow-auto-320-light` and `reflow-finished-320-light` (TR-12), `normal-stats-1440-light` ("<$0.0001"), `normal-slowapi-stats`, `normal-slowapi-ticket` and `normal-slowapi-test-email` at 1440 light (timeout copy elsewhere), and demo mode `demo-processing-1440-dark`, `demo-finished-375-light`, `demo-notfinished-1440-light`. The demo sign-in capture was not kept because it shows the run's throwaway password.

### 22.8 Verdict

`fd9d4eb` resolves TR-1 to TR-11 as D-80 specifies: processing tickets show their running step as a still, hollow bar that moves only with the page's refresh; calls and attempts mean one thing each; unanswered attempts say "no charge recorded"; runs that stopped say "Did not finish"; failed tool calls show in the row; "Try again" returns focus to the trace or to itself; tiny costs read "<$0.0001"; timeouts have their own trace copy while other screens keep theirs. Keyboard, refresh, forced colours, dark theme and demo mode behave, and axe is clean on 109 scans. I agree with both of the engineer's choices. One new major remains: the TR-5 no-wrap items break reflow at 320 px and clip text, which `acea0fb` did not do (TR-12). It needs a small web change, a 14.17 note and a re-check; TR-13 and TR-14 are pre-existing copy and timing issues for the architect and do not block.

Agent trace follow-ups reviewed commit `fd9d4ebbfc2af7fea07466c2bf5260eb8382654a`; its verdict: changes requested (superseded by section 23, because `web/` changed afterwards).

---

## 23. Agent trace fix round 2 (`feat/ticket-trace`, D-81)

- **Commit reviewed:** `89cdf5e585e2c52c1819f0ab9bb10b80299b5c55` (head of `feat/ticket-trace`), against `fd9d4eb` (section 22). `web/` diff: `components/ticket/trace.tsx` (meta items without `whitespace-nowrap`, separator U+00A0 + "·", `wrap-anywhere min-w-0` on the meta lines, "No end" + hidden " recorded", "earlier run", `TraceErrorBoundary` reset by `getDerivedStateFromProps` on the new `renderedAt`, focus hand-over from the unmounting "Try again"), `lib/trace.ts` ("so far" on the first count, Did-not-finish geometry on the last known scale), the new `lib/trace-load.ts` (`settleTrace`: one re-read when a trace has a `running` run and the ticket is not working), `lib/processing.ts` and `ticket-workspace.tsx` (processing start = later of `created_at` and `reprocessed_at`), `formatUsdMaybeLowerBound` on Stats, the models table and the weekly report, `min-w-0` on the `Disclosure` meta, and the timeout read in `lib/server/api.ts`. Spec: DESIGN 14.17, 14.9, 20.1 and D-81.
- **Setup:**
  - **Data:** a throwaway database `e2e_review23` on 127.0.0.1:5433 (migrations, ingest, the 10 demo tickets plus `--extra 4`, `LLM_MOCK=true`), dropped at the end; throwaway secrets generated in the shell and deleted at the end. The shared `copilot` database and the leftover `e2e_trace` database were not touched.
  - **States made in SQL** (throwaway database only): `finished` (realistic 9.9 s run; Classify timed out once then answered; Draft rate-limited, then answered by a fallback model with no known price and a 75-character requested model id; a failed `lookup_order` tool call inside an ok step; an embedding call at $0.0000011); `tinycost` (only real costs $0.0000011 plus one unpriced call, so every lower bound is below $0.00005); `processing` (an 11-minute-old ticket reprocessed 5 s ago, its Draft reply step running with one failed and one answered attempt; re-stamped before every capture); `stuck` (a 25-minute-old ticket reprocessed 3 minutes ago, still running); `notfinished` (an `Abandoned` run, then a run left `running` while the ticket waits for approval, then the finished run); `manyruns` (five runs: failed, cancelled, rejected, failed, latest); `failed` (three unanswered Classify attempts); `old` (runs deleted, plus an eval-judge call); two ordinary demo tickets (`auto`, `ordinary`). For "more than $0" on Stats and Reports, real calls whose known cost totals $0.0000031 with unpriced calls beside them, two of them on a ticket moved into the week of 30 Nov, and `weekly_report --week 2026-11-30`.
  - **Servers:** API on 8120 (normal mode, then `DEMO_MODE=true`, then normal again); a small local proxy on 8122 in front of it that can return 503, drop the connection, delay `GET /tickets/{id}/trace`, rewrite one trace response to look older than the ticket (the latest run and its last step turned back to `running`), and count trace reads; a production build (`next build`, `next start`) of `89cdf5e`, extracted with `git archive` into a scratch folder, on 3420 through the proxy (normal) and 3421 (`DEMO_MODE=true`). All stopped at the end.
- **Impeccable:** Operate mode. `critique` (D-81, 14.17, 14.9 and 20.1 against the render; the craft floor), `audit` (axe, keyboard and focus after "Try again" for API and render errors, forced colours, accessible text of the meta lines and "No end"), `adapt` (320, 375, 768, 1280 and 1440 in light and dark; sideways scroll, text outside the section, separators that start a line), `harden` (running, did not finish, abandoned, five runs, unanswered attempts, unknown and tiny prices, stale trace reads, render errors, 503 / dropped / timeout, reprocess timing, demo mode, duplicate ticket content). `impeccable detect --json` on the ten changed web files returned no findings. `polish` not run: this round only reviews. The context loader reported no PRODUCT.md; a scoped review needs none. Single context, no delegated assessment; I wrote the findings from the browser before reading the detector output.
- **Method:** one Playwright script opened the 10 tickets at 320, 375, 768, 1280 and 1440 in light and dark with reduced motion (100 views), opened the section, every run, every step and "What the agent looked up", then recorded page sideways scroll, every visible text run outside the section's box, every "·" separator that sits on a different line from the character before it, the "No end" cells' line count and width, the header and looked-up meta text, the processing notice, the number of `#ticket-subject` elements and trace sections in the DOM, page errors, and axe; then it grew the viewport to the content and captured the section. A second script covered the trace errors, focus after "Try again" (sampled every animation frame), the render-error boundary, the stale-read rule and the reprocess timing; a third the other screens; a fourth hunted duplicated ticket content; the 4 key tickets were repeated at 320, 375 and 1440 in demo mode, and 3 tickets at 320 and 1440 in forced colours (scanned on the demo-mode servers; the two forced-colour captures were retaken in normal mode).

### 23.1 TR-12 to TR-15

| ID | D-81 asks | Seen at `89cdf5e` | Status |
|---|---|---|---|
| TR-12 | Items wrap inside themselves; "·" (after a no-break space) never starts a line; `wrap-anywhere` on the meta lines; no sideways scroll and no clipped text at 320 px with everything expanded | **0 of 100** fully expanded views scroll sideways, including all 20 at 320 px. **0 of 1,880** visible separators start a line, at every width. No visible text sits outside the section in any view (the only text runs past its edge are a trailing space that hangs at the end of a wrapped line in the `pre-wrap` tool result, 1 to 2 px, not visible). At 320 px "1,111 prompt + 106 completion tokens (estimated) ·" now takes two lines, and the 75-character "asked for openrouter/anthropic/claude-haiku-5.5-with-a-long-preview-suffix-2026-12-01" breaks inside the id at every width (also at 1440, where it is longer than the line); the running step's "⚠ 1 failed attempt" keeps its icon with its first word. The two section 22 tickets that scrolled 27 and 44 px at 320 px now scroll 0 px | **Resolved** |
| TR-13 | "Taking longer than usual", its elapsed time and the slow poll timed from the later of `created_at` and `reprocessed_at` | `processing` (created 11 min ago, reprocessed 5 s ago): the ordinary "The agent is working on this ticket…" notice, and 5 trace reads in 8.5 s (the 2 s poll). `stuck` (created 25 min ago, reprocessed 3 min ago): "Taking longer than usual / The agent has not finished after 3 min." (not 25 min), and 1 read in 8.5 s (the 30 s poll). A ticket reprocessed 110 s before load switched to "Taking longer than usual" once the page's 60 s clock ticked past 2 minutes, and the status region announced "Taking longer than usual: the agent has not finished this ticket." once | **Resolved** |
| TR-14 | "{n} tool calls · earlier run" while the ticket is working, else "latest run" | Both working tickets, all 20 views each: "2 tool calls · earlier run"; every other ticket: "… · latest run" | **Resolved** |
| TR-15 | Duration cell "No end" + hidden " recorded" on one line; run line keeps "No end recorded" | Both unfinished steps of `notfinished`, at all 10 width and theme pairs: one line, 43 px wide in the 72 px column; accessible text "No end recorded"; the run lines still say "Did not finish · No end recorded" | **Resolved** |

### 23.2 The other D-81 items

| Item | Seen at `89cdf5e` | Status |
|---|---|---|
| (2a) Running step: "so far" on the first count only | "1 LLM call so far · 2 attempts · ⚠ 1 failed attempt · $0.0021"; header "Running · 6 LLM calls so far" | As specified |
| (2b) Did-not-finish tick on the last known scale | The left-running run's Look up order sits at the end of its track (it started after the last recorded end); the `Abandoned` Draft reply sits where the run ended (its last LLM call). | As specified |
| (6) One re-read when the trace is older than the ticket | Proxy rewrites only the first trace response of an awaiting-approval ticket: **2** trace reads, the run shows "Needs approval" with its real steps, no "Did not finish". Proxy rewrites every response: **2** reads (bounded, no loop), and then "Did not finish · No end recorded" as the rule says. A working ticket does not re-read | As specified |
| (7) Render-error boundary | Triggered in the browser by a fault injected into the page (the `Intl.DateTimeFormat` instance used for second-precision times, which only the trace's run line uses, made to throw): the static heading and "The agent trace could not be loaded. Part of the trace could not be shown. Try again"; the ticket subject, the draft and the decision bar stay usable; the route's error page never appears; the error is logged to the console. "Try again" with the fault still present: the notice stays and the new "Try again" has focus. With the fault removed: the trace renders and the "Agent trace" toggle has focus; the next Tab goes to "Review and approve…". With the fault present and the trace API then failing (503): the API notice's "Try again" has focus. At 1440 light, 375 dark and 320 light | As specified (see TR-17 for a one-frame gap) |
| API errors (D-80, recheck) | 503 "The database is unavailable.", dropped connection "The API can't be reached.", 6.5 s delay "The API took too long to answer." at 1440 light, 375 dark and 320 dark, no sideways scroll; a retry that fails again keeps focus on "Try again"; a retry that succeeds focuses the "Agent trace" toggle | Unchanged |
| (8) "more than $0" for lower bounds below $0.00005 | Trace header and Cost total on `tinycost`: "more than $0" with "1 call had no known price". Stats (7 days): KPI "LLM cost: more than $0 / 2 calls had no known price", "Cost per ticket: more than $0"; models table, embedding row "more than $0" (two lines in the 104 px cost cell, like "at least $0.00"). Weekly report for 30 Nov: KPI "more than $0", "more than $0 per ticket", model row "more than $0". "at least <$0.0001" appears nowhere. A model whose only real call has no price still reads "at least $0.00", as 14.17 keeps it (TR-19) | Resolved |

### 23.3 Duplicated ticket content (the engineer's 320 px dark flake)

Not reproduced. At 320 px dark, on an auto-approved ticket and on the polling `processing` ticket: first load, 8 reloads with short and long waits, 6 theme switches through the menu (Light, Dark, System, Dark, Light, Dark) each followed by a reload, 4 theme switches in a second tab of the same session, and 6 s of 2 s polls: **80 checks, always exactly one `#ticket-subject`, visible, one `h1` and one trace section**. The 100 matrix views, the 24 demo views and the 6 forced-colour views also each had exactly one. Nothing duplicated showed in any screenshot. (The second tab's theme reached the first tab only on its next reload, which is the documented D-76 behaviour.)

### 23.4 Regressions on other screens

Inbox, Stats, Reports, the 30 Nov report and Test email at 320, 375, 768, 1280 and 1440, light and dark (normal mode), and Inbox, Stats and Test email at 320 and 1440 (demo mode): no sideways scroll, no page errors. The queue renders and opens tickets as before (filters not retested); the ticket page's other sections are unchanged. Demo mode: the banner and "Demo ticket" notices show, the sign-in page shows the demo password line (not captured), and no signed-in page contains the password.

### 23.5 axe (`89cdf5e`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice, **235 scans**: the 10 tickets fully expanded at 5 widths and 2 themes (100); demo mode, 4 tickets at 320, 375 and 1440 in both themes (24); forced colours, 3 tickets at 320 and 1440 (6); trace errors (9); render error (3); reprocess notices (4); Stats and the 30 Nov report for "more than $0" (14); Inbox, Stats, Reports, the report and Test email in normal mode (50) and a repeat of Inbox at 320 px (12); demo Inbox, Stats and Test email (12); demo sign-in (1). **No serious or critical violation that holds up:**
- 1 moderate best-practice `page-has-heading-one` on the very first Inbox scan at 320 px light, taken while the route was still on its first load; not reproduced in the 15 later Inbox scans at 320 px (normal and demo mode), all of which find the "Inbox" `h1`.
- 3 serious `color-contrast` results on the demo banner, only with forced colours emulated in demo mode: a false positive. Under forced colours the banner's text computes to black on a white background (21:1) and is clearly readable in the captures; axe does not evaluate forced-colour rendering. The banner is outside this diff. Outside forced colours the banner passes in every demo scan.

### 23.6 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| TR-16 | Minor (from D-80, outside the D-81 diff) | Stats, "LLM cost per day (USD)" chart, all widths and themes, when every day's known cost is below $0.0001 | The y-axis labels go through the app-wide `formatUsd`, so the three non-zero ticks all read "<$0.0001" above "$0.00": an axis whose labels are identical says nothing about the bars. Rare in practice (the whole window must cost less than a hundredth of a cent), but it is the case the D-80 change created. | Format the cost chart's axis ticks with enough precision to tell them apart (for example the tick step's own number of decimals, or a "$0.00001" style below $0.0001), or show only the zero and top ticks when they would repeat. The summary sentence and the table can keep "<$0.0001". |
| TR-17 | Optional | Ticket page, Agent trace, "Try again" (API error retry that succeeds, render error retried with or without success), 375 and 1440 | When the notice is replaced, focus sits on `body` for one frame (2 to 12 ms, sampled every animation frame in 5 of 6 replacements) before the new toggle or "Try again" takes it. The end state is always right; I did not test whether a screen reader reacts to the gap. | None required. If wanted: run the focus hand-over in a layout effect of the newly mounted target (as the theme switch's D-78 check does), so focus moves before paint. |
| TR-18 | Optional (D-80 copy) | Agent trace header while a run is live | "Running · {n} LLM calls so far" counts every run's calls: on `stuck`, "Running · 3 LLM calls so far" although the running run has made none (the 3 belong to the first run). Read quickly, "so far" suggests the current run. | Architect: either count only the live run's calls in this case, or drop "so far" ("Running · 3 LLM calls"). |
| TR-19 | Optional (D-81 wording, as specified) | Stats models table and weekly report, a model whose only real calls have no known price | The row reads "at least $0.00", which is true but looks like an amount; the trace says "cost unknown" for the same fact. | Architect: consider "price unknown" for a lower bound whose known part is exactly 0, as the trace already does. |

### 23.7 Not tested, and limits

- The render-error boundary was triggered by a fault injected into the page in the browser, not by real data (I found no API value the schema accepts that makes the trace throw). The stale read was made by the proxy rewriting the first trace response, not by a real race.
- The running, abandoned, retried, fallback, tiny-cost and failed states were made in SQL on the throwaway database; no real provider answered.
- Chromium only, emulated themes and forced colours, no real screen reader or phone. I did not run the engineer's vitest or Playwright suites.

### 23.8 Screenshots

All named `trace23-<state>-<width>-<theme>.png` (`forced` for forced colours); trace captures show the section fully expanded.
- **Before (`fd9d4eb`, 6 images, copied from section 22's after set):** `reflow-auto-320-light` and `reflow-finished-320-light` (TR-12), `notfinished-1440-light` (TR-15), `processing2-1440-light` (TR-14), `finished-375-light`, `normal-stats-1440-light`.
- **After (`89cdf5e`, 57 images):** `finished` (320 light and dark, 375, 768, 1280, 1440 light, 1440 dark), `processing` (320 light and dark, 375 dark, 768 light, 1440 light and dark, 320 forced), `stuck` (320 dark, 1440 light), `notfinished` (320 light, 768 light, 1280 dark, 1440 light, 1440 forced), `tinycost` (320 dark, 1440 light), `manyruns-375-dark`, `failed-320-light`, `old-320-dark`, `auto-320-light`, `ordinary-320-dark`; demo mode `demo-processing-1440-dark`, `demo-finished-320-light`, `demo-notfinished-375-dark`; `error-unavailable` (1440 light, 320 dark), `error-unreachable-320-dark`, `error-timeout` (320 and 375 dark); `render-error` (1440 light, 375 dark, 320 light) and `render-error-retry-focus-1440-light`; `reprocess-fresh` (1440 light, 375 dark), `reprocess-3min` (1440 light, 375 dark), `reprocess-crossed-1440-light`; `reread-staleonce-finished-1440-light`, `reread-stale-always-finished-1440-light`; `lowerbound-stats` (1440 light, 320 dark), `lowerbound-report` (1440 light, 320 dark), `lowerbound-models-scrolled-1440-light`; `normal-inbox` (320 dark, 1440 light), `normal-reports-1440-light`, `normal-test-email-320-dark`; `dup-check-57c6f996-320-dark`. No capture shows a password.

### 23.9 Verdict

`89cdf5e` fixes what section 22 asked for, as D-81 specifies. The trace reflows at 320 px in both themes with every run and step open: no sideways scroll, no clipped text, long model ids break, and no "·" starts a line at any width (TR-12). A reprocessed old ticket is timed from its reprocess (TR-13), the looked-up list says "earlier run" while a run is live (TR-14), and "No end" fits on one line (TR-15). A trace read that is older than the ticket is read once more, so a finished run no longer shows as "Did not finish". The render-error boundary keeps the rest of the ticket usable and puts focus back on the toggle or on "Try again". Lower bounds below a hundredth of a cent read "more than $0" on the trace, Stats, the models table and the weekly report. I found no duplicated ticket content. axe finds no real serious or critical violation in 235 scans. What remains is one minor item (TR-16, the cost chart's repeated "<$0.0001" axis labels, from D-80) and three optional notes; none blocks the merge.

Agent trace fix round 2 reviewed commit `89cdf5e585e2c52c1819f0ab9bb10b80299b5c55`; its verdict: approved (superseded by section 24, because `web/` changed afterwards on `fix/trace-followups`).

---

## 24. Trace follow-ups and exact cost-axis ticks (`fix/trace-followups`, D-82)

- **Commit reviewed:** `af95a45f066695752f50fb64bd1e5fda7ec956f8` (head of `fix/trace-followups`), against `fe2b84c` (`main`, which contains the `89cdf5e` approved in section 23). `web/` diff outside the tests: `components/charts/charts.tsx` (`axisGutter`: the y-axis gutter is max(44, 6 + 7 px per character of the longest tick label); `YAxis` takes ready-made labels; bars, hit areas, x labels and the x-label thinning start after that gutter), `components/stats/stats-charts.tsx` (the cost chart passes `tickLabels={formatUsdTicks}`), `lib/format.ts` (`formatUsdTicks`: zero is "$0.00", every other tick uses one precision, max(4 below a cent else 2, the step's own decimals)), `lib/trace-focus.ts` (the focus request after "Try again" carries its time and expires after 10 s) and `components/ticket/trace.tsx` (the focus hand-over runs in `useLayoutEffect` instead of `useEffect`). The rest of the diff is unit and Playwright tests. Spec: DESIGN 19.2 (D-82) and section 23's TR-16 and TR-17.
- **Setup:**
  - **Data:** a throwaway database `e2e_review24` on 127.0.0.1:5433 (migrations, ingest, the 10 demo tickets plus `--extra 30`, `LLM_MOCK=true`), dropped at the end with one `dropdb`; throwaway secrets generated in the shell. The `copilot` and `e2e_trace` databases were not touched.
  - **Cost scenarios made in SQL** (throwaway database only): real-model rows (`is_mock = false`, no ticket, model `openrouter/review24/scenario`) in `llm_calls`, one per day, replaced before each scenario. Daily maxima: `micro` $0.00000095 (the smallest step the `numeric(14,8)` column can hold, 8 decimals), `tiny` $0.0000031, `subcent` $0.0021, `subcent95` $0.0095, `cent2` $0.02, `cent10` $0.10, `dollar` $2.00, `dollar12` $12.40, `large` $1,234, plus 90-day series `tiny90` (up to $0.000003) and `large90` (up to $1,210) for the 14, 30 and 90 day windows, and `zero` (no real calls). The model row appears in the Stats models table in the full-page captures. For Reports, 14 tickets were moved into the week of 30 Nov and `weekly_report` was run for 30 Nov and 7 Dec.
  - **Servers:** API on 8124 (normal) and 8125 (`DEMO_MODE=true`); a small local proxy on 8126 in front of 8124 that can return 503 or delay `GET /tickets/{id}/trace`; production builds (`next build`, `next start`), each extracted with `git archive` into a scratch folder: `af95a45` on 3424 (direct), 3427 (through the proxy) and 3429 (demo mode), `fe2b84c` on 3425 (direct) and 3428 (through the proxy). The branch's working tree was not used for the builds. All stopped at the end.
- **Impeccable:** Operate mode. `critique` (D-82 and 19.2 against the render; the craft floor for chart axes), `audit` (axe, focus timing after "Try again", the stale focus request, forced colours on the charts and the trace), `adapt` (320, 375, 768, 1280 and 1440 in light and dark; label position against the panel, plot width, bar width, x-label thinning and overlap) and `harden` (tiny, cent-level, dollar-level and four-digit costs, the 8-decimal limit, zero cost, 14 / 30 / 90 day windows, trace 503 and slow retries, navigating away mid-retry, demo mode). `impeccable detect --json` on the five changed web files returned no findings. `polish` not run: this round only reviews. The context loader reported no PRODUCT.md; a scoped review needs none. Single context, no delegated assessment; findings written from the browser before reading the detector output.
- **Method:** one Playwright script set each cost scenario in SQL, opened Stats and measured every chart's SVG: gutter (first gridline's x), plot width, each y label's box against the panel's content edge and border, the spread of the labels' right edges, the gap from labels to the plot, x labels (count, overlap, last label against the right edge), the narrowest bar and the first bar's x; then it hovered three bars for the tooltip, switched the cost panel to Table and read the cells, ran axe and captured the cost panel. The same ran on `fe2b84c` for 7 scenarios at 320 and 1440 (28 views) and for the 90-day window at 320 and 375. A second script measured Reports on both builds; a third opened three tickets with the trace fully expanded on both builds; a fourth sampled the focused element every animation frame across 48 "Try again" replacements and tested the stale request; demo mode repeated Stats and the trace.

### 24.1 TR-16 and TR-17

| ID | Section 23 asked | Seen at `af95a45` | Status |
|---|---|---|---|
| TR-16 | Cost-axis ticks that tell days apart when every day costs less than $0.0001 | Before (`fe2b84c`), `tiny` and `micro`: "$0.00, <$0.0001, <$0.0001, <$0.0001, <$0.0001", and the labels start 15.6 px left of the panel's content edge, so at 320 px the "<" is cut off by the panel (`before/followup24-cost-tiny-320-light`). After: `tiny` "$0.00, $0.000001, $0.000002, $0.000003, $0.000004" (69 px gutter), `micro` "$0.00, $0.00000025, $0.00000050, $0.00000075, $0.00000100" (83 px). Every D-82 example renders as written: $2 "$0.50 … $2.00"; $0.0021 "$0.0010, $0.0020, $0.0030"; $0.0095 "$0.0025, $0.0050, $0.0075, $0.0100" (was "… $0.0075, $0.01"); $0.10 "$0.025, $0.050, $0.075, $0.100" (was "$0.03, $0.05, $0.08, $0.10", so the $0.025 gridline read $0.03); $0.02 "$0.0050 … $0.0200"; $12.40 "$5.00, $10.00, $15.00"; $1,234 "$500.00, $1,000.00, $1,500.00". In all 100 views of the matrix the summary, the tooltips and the table keep the value format ("<$0.0001", "$0.10", "$1,234.00"); no tick reads "<$0.0001" | **Resolved** |
| TR-17 | Focus on `body` for one frame when the "Try again" notice is replaced | Before (`fe2b84c`), 12 replacements: 7 pass through `body` for 2 to 13 ms (same as section 23). After, 36 replacements (API error then success, API error again, render error then success, render error again; 1440 light, 375 dark, 320 light; 3 runs each): **0** frames on `body`; focus goes straight from "Try again" to the "Agent trace" toggle (success) or stays on the new "Try again" (failure), and every end state is right | **Resolved** |

The 10 s expiry (`lib/trace-focus.ts`), tested in the running app: with the trace failing, I pressed "Try again", left for the Inbox before the slow retry finished (trace delayed 4 s), and opened the same ticket again from the queue. On `fe2b84c` the stale request still pulled focus to "Agent trace" after 11 s (1440 light and 375 dark). On `af95a45` it does not: after 11 s focus stays on the queue link that opened the ticket (1440) or on `body` after the page change (375). Coming back after 3 s still moves focus to the toggle, as the 10 s window intends.

### 24.2 The gutter: regressions on other charts and at 320 px

| Check | Result |
|---|---|
| Labels inside the panel | At `af95a45` every cost-axis label starts inside the panel's content box at every width: 1.8 px in (`micro`, 11 characters), 2.2 px (9-character `tiny`), 2.6 px (7 characters), 2.8 px (6), 6.4 px ("$1,500.00"). At `fe2b84c` the same labels started 8.4 px ("$0.0030"), 15.6 px ("<$0.0001") and 18.6 px ("$1,500.00") outside it, and "$1,500.00" lost its "$" to the panel edge at 320 px (`before/followup24-cost-large-320-light`). The 7 px per character estimate holds at 12 px in Chromium. |
| Label alignment | Right edges of one axis line up within 0.8 px (glyph bounds of tabular figures; not visible); the gap from labels to the plot is 5.2 px on every chart, as before. Zero keeps "$0.00" while the other ticks show 4 to 8 decimals, as D-82 specifies. |
| Plot width at 320 px | Panel SVG 254 px. Plot 202 px with a 44 px gutter, 198 px (48), 191 px (55), 177 px (69), 163 px (83, the 8-decimal extreme). 7-day bars stay 15 to 19 px wide; on 90 days the narrowest bar goes from 1.5 px to 1.3 px (69 px gutter), on 30 days 3.8 px. |
| X labels | Thinning uses the remaining width: 0 overlaps on the cost chart in all 160 Stats views (7, 14, 30, 90 days); the last label stays inside the SVG. |
| Other charts unchanged | Tickets per day and Approval rate keep a 44 px gutter in every Stats view. Reports (list, 30 Nov and 7 Dec reports, 5 widths, 2 themes): the chart geometry is **identical** on both builds in all 30 views. The trace (3 tickets, 5 widths, 2 themes, fully expanded): page sideways scroll, text outside the section, separators and meta text identical on both builds in all 30 views. |
| Dark and forced colours | Dark: labels and bars as in light. Forced colours (Chromium emulation, `tiny`, `cent10`, `large` at 320 and 1440, light and dark): the longer labels stay inside the panel and readable, the segmented control shows its system colours; bars keep their token fill as before this branch. |
| Demo mode | Stats (`tiny`, `cent10`, `large` at 320, 375, 1440, both themes) and the trace (30 views): the same labels and gutters as normal mode, banner shown, no password in any signed-in page. |

### 24.3 axe (`af95a45`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice, **313 scans**: Stats with 10 cost scenarios at 5 widths and 2 themes (100); Stats 14, 30 and 90 days with `tiny90` and `large90` (60); Stats in forced colours (12, plus 3 re-runs); Reports (30); the trace fully expanded, 3 tickets at 5 widths and 2 themes (30) and the same in forced colours (30); demo mode Stats (18) and trace (30). **No serious or critical violation that holds up.** One scan (Stats, `cent10`, 1440 light, forced colours) reported a serious `color-contrast` on the theme switch's labels (6 nodes); three re-runs of the same view, the other 11 forced-colour Stats scans and the 30 forced-colour trace scans did not, and the `fe2b84c` build's same view was clean. Like the forced-colour demo banner in 23.5 it is a transient result under emulated forced colours, outside this diff.

### 24.4 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| FU-1 | Minor (pre-existing, outside the diff) | Weekly report and Stats, "Tickets per day", every width and theme, when the busiest day has 2 to 4 tickets | The count axis gets fractional ticks: the 30 Nov report reads "0, 0.5, 1, 1.5, 2" tickets (`after/followup24-report-1130-320-light`). Half a ticket is not a value the data can take, so two of the five gridlines mean nothing. Same chart code on both builds. | Count charts should use an integer step: give `niceTicks` a minimum step of 1 for counts (for example a `whole` option used by both "Tickets per day" charts), so a max of 2 gives "0, 1, 2". Record it in 19.2. |
| FU-2 | Minor (pre-existing, outside the diff) | Stats, 90 days, "Tickets per day" and "Approval rate per day", 375 px | X labels nearly touch: "Wed 30" ends 1 px before "Thu 15", so they read as one run of text (`after/followup24-tickets-90d-375-light`; same on `fe2b84c`). Over 90 days "Wed 30" also does not say which month. The cost chart, whose wider gutter thins the labels one step more, has no overlap. | Make `labelStep` assume a wider label (about 52 px for "Wed 30") or measure the label, and on 30 and 90 day windows label by month or by "30 Nov". |
| FU-3 | Optional (as D-82 specifies) | Stats, cost per day, every day below $0.0001 | The axis now shows "$0.000001 … $0.000004", but the tooltip and the Table view read "<$0.0001" for every day, so the text equivalent cannot tell the days apart while the picture can. Harmless at this scale. | Architect: accept, or let the table show the exact value below $0.0001 (it is the chart's text equivalent). |
| FU-4 | Optional | Stats trends grid, every width | The cost chart's plot now starts 4 to 39 px to the right of the tickets chart above it (44 px gutter against 48 to 83 px), so the day columns of the two charts no longer line up vertically. D-82 accepts this. | If wanted: give the charts of one grid the same gutter (the widest of them). |
| FU-5 | Optional | Stats cost axis, dollar amounts of $100 and more | "$500.00, $1,000.00, $1,500.00": the cents add three characters (and 21 px of gutter at 320 px) without telling anything, since every tick is a whole dollar. | Architect: consider dropping the decimals when the step is a whole number of dollars of at least $10. |

TR-18 and TR-19 (section 23, optional) are outside this diff and unchanged.

### 24.5 Not tested, and limits

- Costs were written in SQL on the throwaway database; no real provider answered. The trace's error states were produced through the local proxy, the render error by a fault injected into the page (as in section 23).
- The gutter estimate was checked at the default text size only; text-only zoom can still outgrow it (D-82 known limit).
- Chromium only, emulated themes and forced colours, no real screen reader or phone. I did not run the engineer's vitest or Playwright suites.

### 24.6 Screenshots

All named `followup24-<view>-<state>-<width>-<theme>.png` (`forced` for forced colours, `14d` / `30d` / `90d` for longer windows); `cost-` captures show the "LLM cost per day (USD)" panel, `stats-` and `report-` the whole page. The seeded `failed` ticket has no runs, so its `trace-failed` captures show the "No runs yet" state.
- **Before (`fe2b84c`, 13 images):** `cost-tiny` (320, 1440 light), `cost-micro-320-light`, `cost-subcent-320-light`, `cost-subcent95-1440-dark`, `cost-cent10` (320 dark, 1440 light), `cost-dollar-1440-light`, `cost-large-320-light`, `stats-cent10-320-light`, `stats-large90-90d-375-light`, `trace-awaiting-320-light`, `trace-failed-375-dark`.
- **After (`af95a45`, 51 images):** `cost-zero-1440-light`, `cost-micro` (320 light, 1440 dark), `cost-tiny` (320 light, 375 dark, 1440 light, 320 light forced), `cost-subcent` (320, 768 light), `cost-subcent95-1280-dark`, `cost-cent2-375-light`, `cost-cent10` (320 dark, 1440 light, 1440 dark forced), `cost-dollar` (320 dark, 1440 light), `cost-dollar12-768-dark`, `cost-large` (320 light, 1440 dark, 320 dark forced), `cost-tiny90` and `cost-large90` for 14, 30 and 90 days (320 and 768 or 1440), `stats-tiny` (320 dark, 1440 light), `stats-cent10` (320 light, 768 dark, 1440 light forced), `stats-dollar-1280-light`, `tickets-90d-375-light` (FU-2), `report-1130` (320 light, 1440 dark; FU-1), `reports-375-light`, `trace-awaiting` (320 light, 1440 dark, 320 light forced), `trace-failed` (375 dark, 1440 dark forced), `trace-auto-768-light`, demo mode `demo-cost-cent10-320-dark`, `demo-stats-tiny-1440-light`, `demo-trace-awaiting-375-dark`. No capture shows a password or the sign-in page.

### 24.7 Verdict

`af95a45` does what D-82 and section 23 asked. Cost-axis ticks now read exactly their gridline values with one precision per axis: a window below a hundredth of a cent reads "$0.000001 … $0.000004" instead of "<$0.0001" four times, "$0.03" no longer labels the $0.025 gridline, and "$0.0075" no longer sits above "$0.01" (TR-16). The wider gutter fixes something the old build also got wrong: long labels ("$0.0030", "<$0.0001", "$1,500.00") used to start in the panel's padding or past its edge, and now start inside it at every width. At 320 px the plot keeps 163 to 202 px, x labels never overlap on the cost chart, and the Tickets, Approval rate, Reports and trace views are unchanged. Focus after "Try again" no longer passes through `body` (TR-17), and a stale request no longer pulls focus when the ticket is opened again later. axe finds no real serious or critical violation in 313 scans. What remains are two minor issues that were already there and are outside this diff (FU-1 fractional ticket counts, FU-2 crowded 90-day labels at 375 px) and three optional notes. None blocks the merge.

Trace follow-ups reviewed commit `af95a45f066695752f50fb64bd1e5fda7ec956f8`; its verdict: approved (superseded by section 25, because `web/` changed afterwards on `feat/document-extraction`).

---

## 25. Documents section, blocked approval and sample picker (`feat/document-extraction`, D-83)

- **Commit reviewed:** `8e02ae14f62db96525f41c57a4bd94efc4e5cc7c` (the web commit of `feat/document-extraction`), against `00e9936` (`main`). `web/` diff: the new `components/ticket/documents.tsx`, `lib/documents.ts`, `lib/document-errors.ts`, `components/test-email/attachment-picker.tsx`, `lib/attachments.ts`, `components/ui/meta-items.tsx`; changes to the decision bar (blocked state), `DiscardEditsDialog` (body and confirm label), `Dialog` (focus return), `Button` (`primary-blocked`), the order section ("found through" line), the trace labels, the ticket workspace, the test form and its actions, `globals.css` (`--size-field-label`, `--container-fields`, `grid-cols-fields`, `grid-cols-fields-narrow`, `scroll-padding-bottom` on the detail pane) and `next.config.ts`. Spec: DESIGN 14.18, 14.7, 16.3, 20.1, 20.3, 21.3, 21.7, 22.4, section 8 and D-83 revisions 1 to 3.
- **The branch moved during the review:** `c72aa87` (API) and `7ae7b78` (web: "Documents review fixes and a session-checked upload route", which reworks `documents.tsx` into several files and moves uploads to `POST /api/test-email`) landed after `8e02ae1`. As asked, everything below is about `8e02ae1`; `7ae7b78` was not built or reviewed and needs its own review (rule 6). From the source only: `confirmAccessibleName` for the money pair is unchanged at `7ae7b78`, so DOC-1 is still present there.
- **Setup:**
  - **Data:** a throwaway database `e2e_review25` on 127.0.0.1:5433 (migrations 0001 to 0011, ingest, `seed_demo --extra 12`: 13 demo tickets, three with sample documents, plus 12 extra; `LLM_MOCK=true`), dropped at the end with one `dropdb`; throwaway secrets generated in the shell and deleted at the end. The `copilot` and `e2e_trace` databases were not touched.
  - **Tickets made through the test form** (normal mode, every built-in sample): clean invoice, scanned receipt, blurry photo, amount mismatch (three times, for confirm, correct and edit mode), another customer's order, hidden instruction, four-page PDF + plain-text notes + clean invoice on one ticket, and four more for SQL states. One **real upload**: a one-page text-layer PDF made in Chromium with a 120-character file name without spaces, 22 line items, a 103-character seller and a total in USD against a EUR order (money pair, `date_out_of_range`). In demo mode one ticket with two samples.
  - **States made in SQL** (throwaway database only): a field with source `model` and reason `not_in_document_text`; two fields removed ("Not found on the document"); a failed document with `model_error`; a too-large PNG; a document with no fields; a `pending` document on a `processing` ticket. The DB's CHECK constraints forbid unknown `status`, `error_type` and verdict values, so those paths were not rendered (the engineer's fixtures cover them).
  - **Servers:** API on 8525 (normal) and 8526 (`DEMO_MODE=true`); production builds (`next build`, `next start`) extracted with `git archive`: `8e02ae1` on 3525 (normal) and 3526 (demo), `00e9936` on 3527 (normal). The branch's working tree was not used. All stopped at the end.
- **Impeccable:** Operate mode. `critique` (D-83 against the render: hierarchy, copy, the money pair, focus, the blocked bar; craft floor), `audit` (axe, keyboard, focus, the status region, forced colours, reduced motion), `adapt` (320, 375, 768, 1280 and 1440 in light and dark; reflow, the `@fields` switch, badge alignment) and `harden` (every document status and verdict the API can produce, validation errors, Esc, edit mode, reprocessing, decided tickets, the decision 409, test-form limits and errors, demo mode). `impeccable detect --json` on the 14 changed component and page files returned no findings. `polish` not run: this round only reviews. The context loader reported no PRODUCT.md; a scoped review needs none. DEGRADED: single context, no delegated assessment; findings written from the browser before reading the detector output.
- **Method:** a measurement script opened 12 document tickets at 5 widths in 2 themes (120 views) and, with "Show more line items" and "Check history" opened and the money-pair correction form open with two errors on the upload ticket, recorded sideways scroll of the page and of any element, every element more than 5 px outside the Documents section, clipped text, the field grid's columns, each verdict badge's left and right edge, targets under 24 px and axe; then repeated 5 tickets in forced colours at 320 and 1440 (20 views). Interaction scripts drove the confirm, correct, Change, pair, "Confirm anyway", edit-mode, blocked-bar, 409, found-through, trace and reject flows while recording the status region's text and the focused element. A test-form script covered 9 widths and themes in each mode, the limit, removal focus and the picker errors. A regression script compared the quick, money, reject, discard and shortcuts dialogs and the bar's scroll padding on both builds.

### 25.1 Before and after

`main`'s dashboard cannot show this data at all: its closed approval-reason enum rejects `has_document`, so the queue and every ticket page with a document reason show "The API answered in a format the dashboard does not understand" (`before/docs25-three-1440-light`, `before/docs25-three-375-light`). That is expected version skew, not a defect of this branch, but it means the web and the API must ship together (docker compose builds both). The before test form has no attachment section (`before/docs25-testform-*`).

### 25.2 What works (checked in the running app)

| Area | Result |
|---|---|
| Placement and structure | Documents sits after the customer email in the main column in both layouts, h2 then an h3 per file, a `<dl>` per list with `aria-label` / `aria-labelledby`. Field rows switch from two columns (label and badge, then everything) below 512 px to the 144 px / value / badge grid above it: two columns at 320 and 375, three at 768, 1280 (309 px value column with the queue open) and 1440 |
| Reflow (14.18) | 0 of 140 views scroll sideways; nothing sticks out of the section (only the "Show fewer line items" and "Check history" buttons start 4 px into the padding, their hover box, by design); no clipped text. The spec's worst case held at 320 in both themes: three attachments, the 120-character name (wraps; the badge drops under it as a whole), 20 line items open, history open, the pair form open with both errors |
| Statuses | "Read", "Reading failed" (cause sentences for `no_fields_read` and `model_error`), "Not supported", "Too large" for a 4-page PDF ("This PDF has 4 pages; only PDFs of up to 3 pages are read.") and a PNG ("over 40 megapixels"), "Not read yet" on a processing ticket; summary lines for every case including " 2 could not be read." and the decided "1 field was not checked by a person." |
| Fields | Verdicts in icon and words, sources ("Text, page 1", "Image", "From the AI only, not found in the document's text"), reason copy with `expected` (order total "€98.10", currency "EUR", the date window, the email's "#1041"), "Not found on the document: Document date, Seller.", "No fields could be read from this document.", the not-checked group with its one label line, "Show 15 more line items". No document text, preview or link anywhere; file names and values are plain text |
| Confirm (single) | Name "Confirm total €109.00", described by its reasons. Saving without reprocess: "Corrected"/"Confirmed" badge and by-line, focus to "Change total", status "Total confirmed. All document fields are checked. You can now approve the reply.", the bar unblocks in place |
| Correct | The form opens with the value selected; empty and invalid values give the 14.18 copy under the input with `aria-invalid` and focus on the input; it re-validates on blur; Esc closes it and returns focus to "Correct" without leaving the ticket at 1280 and at 375 (a second Esc then goes back to the inbox, as 22.4 says); Tab runs input → Save correction → Cancel |
| Reprocessing | "Total corrected. The ticket is being processed again with the new values." then "Ticket processed: needs approval."; focus on the field's `dt` throughout (never `body`); the processing summary line; no controls while it runs; the draft, analysis and order become skeletons; no animation |
| Money pair | One unit with "Total and currency are checked together.", one fieldset, both errors and focus on the first invalid input, "Total and currency confirmed. 1 document field still needs checking.", "Change total and currency" filled with "178.00" / "USD", saving unchanged values gives "Nothing changed." with focus back on "Change" |
| Another customer's order | "Confirm anyway" with its sentence and the reprocess line; after the reprocess Total and Currency come back as a pair and Document date alone with the another-customer `order_unknown` copy, and the summary and bar say 3 fields |
| Edit mode | A reprocessing save opens "Discard your edits?" with the 14.18 body, focus on "Keep editing"; Esc keeps the edited text; "Discard edits and save" leaves edit mode, clears the session draft and reprocesses |
| Blocked bar | At 320, 375, 768 and 1280: the blocked line, "Review and approve…" with `aria-disabled="true"`, `aria-describedby="approval-blocked"`, still tabbable, no key cap; click, Enter, Space and `a` open nothing and announce "Approval is blocked: 2 document fields need checking."; "Check the first field" focuses "Confirm anyway order number #1042" and the bar never covers it (16 px clear at 375 and 320) |
| Decision 409 | With a field made unsure in SQL after the page loaded: the money dialog closes, "Approval was refused because 1 document field still needs checking. Nothing was sent." + "Reload", focus on "Reload"; in edit mode the edited text survives |
| Order section | "Found through the order number on invoice-INV-1042.pdf." on seeded tickets and "Found through the order number on receipt-1043.jpg, confirmed by Reviewer." after confirming a vision-only number |
| Trace | "Read documents" step first, with its "Document extraction" attempt, and "Slowest step: Read documents" in the run summary |
| Decided ticket | Read-only: no buttons in the section, "Not checked by a person." under the unconfirmed field |
| Test form | Limits before any control; 8 samples with title, description (`aria-describedby`) and kind line; at 3 the other 5 checkboxes and the file input are disabled with the reason line; removal focus goes to the next "Remove", the previous one, then the file input (demo: the first sample); picker errors "empty.pdf is empty…", "big-photo.png is 5.8 MB…", "You chose 3 files, but only 2 more fit…" and the not-read hint for a `.docx`. Demo mode: the demo helper and **no** file input in the DOM, at every width |
| Demo mode | A demo ticket with samples renders, blocks, confirms and reprocesses like normal mode; no signed-in page contains the password; no capture shows the sign-in page |
| Shared components | The quick, money, reject, discard and shortcuts dialogs have identical geometry, initial focus and focus return on both builds at 1440 light and 375 dark. With the new `scroll-padding-bottom` on the detail pane, 0 of 57 focused elements on a money ticket at 1440 sit under the bar (1 on `main`) |
| Reduced motion | Emulated throughout; the correction form, reprocess and badges appear without movement |

### 25.3 axe (`8e02ae1`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice, **178 scans** on the `8e02ae1` build: 12 document tickets at 5 widths and 2 themes (120), 5 tickets in forced colours at 320 and 1440 in both themes (20), the test form in normal mode (16, including the limit and error states) and demo mode (11), a demo-mode document ticket (1), and the five dialogs (10). **One serious violation, no critical:** `label-content-name-mismatch` in 24 scans, always the same single node, the "Confirm total and currency" button on the two tickets that had an actionable money pair at the time of the scan (DOC-1). Nothing else.

### 25.4 Findings

| ID | Severity | Screen, width, theme | Finding | Fix |
|---|---|---|---|---|
| DOC-1 | **Major** | Ticket, Documents, money pair, every width and theme (axe on every scan of such a ticket) | The pair button reads "Confirm total and currency" but its accessible name is "Confirm total €178.00 and currency EUR" (`lib/documents.ts`, `confirmAccessibleName`, as 14.18 prescribes). The visible label is not contained in the name, so it fails WCAG 2.5.3 Label in Name (level A): a speech-input user who says "click Confirm total and currency" may not reach it. This is the control that confirms a money value, so it is on the main path of a blocked ticket. The single-field names ("Confirm total €109.00", "Confirm anyway order number #1050") and "Correct/Change total and currency" are fine. | Start the name with the visible text: "Confirm total and currency, €178.00 EUR" (or keep the visible text as the name and put the values in `aria-describedby` next to the reasons). Architect: change the pair's name in 14.18 accordingly. |
| DOC-2 | Minor | Ticket, Order number with `order_email_mismatch`, every width | The "Confirm anyway" sentence says "…and the ticket keeps its security reason." On the four-file ticket (the email names #1041, the invoice says #1042) the ticket has no Security reason before or after confirming (checked after a reload: no "Order belongs to another email", no untrusted-content caption); on the another-customer sample it has none before confirming and only gets one after the reprocess. The copy promises a safeguard the operator cannot see at the moment of the decision. | Architect with the backend owner: either the API adds `order_email_mismatch` to the ticket whenever a document's order number carries it, or the sentence only mentions the security reason when the ticket has it ("…and the ticket keeps its security reason." vs. "…out of the reply."). |
| DOC-3 | Minor | Ticket, decision 409 notice, 1280 light | After "Reload" the notice and its button unmount and focus falls to `body` (status region then says nothing about the new blocked state). Keyboard and screen-reader users lose their place right after a refused approval. | Move focus after the refetch to "Check the first field" in the bar (or the blocked line), and record it in 14.7. |
| DOC-4 | Minor | Ticket, blocked decision bar, forced colours, light and dark | In forced colours the blocked "Review and approve…" renders exactly like an enabled primary (ButtonText, no boundary), so nothing on the button shows it is blocked; the blocked line above says it in words. Primary buttons have no boundary in forced colours at all (pre-existing: the variant has no border), which makes the blocked one look like plain text (`after/docs25-blocked-bar-1440-dark-forced`). | Add `forced-colors:border forced-colors:border-[ButtonText]` to `primary` and `forced-colors:text-[GrayText] forced-colors:border-[GrayText]` to `primary-blocked`, as native `disabled` would get. |
| DOC-5 | Minor | Test email, attachments at the limit, 375 and 1280 light | With 3 chosen, the 5 other samples are disabled but only the checkbox greys; their titles and descriptions stay full strength, and the reason ("You have chosen 3 attachments. Remove one to add another.") sits under the chosen list, about 900 px below the first disabled sample at 375 (`after/docs25-testform-limit-after-375-light`). People will try to tick a sample that looks available. | Dim the labels of disabled samples (`fg-tertiary`, `cursor-not-allowed`) and repeat the limit line directly under the "Sample documents" legend while at the limit. |
| DOC-6 | Optional | Ticket, after "Confirm anyway", 1280 | Once (1 of 5 reprocesses) the status region also said "1 new ticket in the queue." right after the reprocess started: the reprocessed ticket left and re-entered Needs approval and was counted as new. | Don't count a ticket already in the queue (same id) as new after it reprocesses. |
| DOC-7 | Optional | Ticket, "Check the first field" with the pointer, every width | With the keyboard the target gets the focus ring; with a mouse or touch, `:focus-visible` is false, so the field scrolls into view but nothing shows which control is "the first field". | `focus({ focusVisible: true })` where supported, or a brief highlight of the unit. |
| DOC-8 | Optional | Ticket, field rows at and above 512 px | Verdict badges are right-aligned in their column: right edges line up, left edges differ by up to 29 px ("Needs checking" against "Confirmed"). Section 8 says every badge "starts at the same x". Both read fine. | Architect: accept the right edge and update section 8, or `justify-self: start`. |
| DOC-9 | Optional | Test email, chosen attachments and sample kind line | "Remove" sits about 4 px below its item's name line; the kind line shows a wider gap before "·" after the mono file name than after it. | Align the row on the first line's centre; trim the space before the separator. |

### 25.5 Impeccable scores

Audit health: Accessibility 3 (DOC-1, DOC-3, DOC-4), Performance 3 (not profiled; nothing animates, no layout work on scroll), Theming 4 (tokens only, light and dark correct), Responsive 4 (no reflow failure in 140 views, targets at least 24 px), Implementation integrity 4 (the detector found nothing; the section reads as this product's own: field rows, verdict words and the blocked bar follow the existing badge, disclosure and bar system without new decoration). 18 of 20. Critique: the composition is right for an operator: what needs a person is said three times in one vocabulary (summary line, "Needs checking" badges, the bar), every claim has a reason in plain words, and focus never jumps. The weak points are the ones in 25.4: one control whose spoken name differs from its label, one sentence that promises more than the ticket shows, and blocked states that rely on words alone in forced colours and on the test form.

### 25.6 Not tested, and limits

- The daily-budget path (the budget never applies in mock mode), the confirm endpoint's 404, 409 `ticket_processing` / `ticket_not_awaiting_approval`, 429 and 503 rows, an API 422 `invalid_value`, the demo-mode 413 for uploads, and the "could not be shown" notice for an unparseable document were not produced; unknown statuses, verdicts and error types cannot be stored in the database.
- The first test-form submission once appeared to do nothing; the screenshot showed the web's own rate-limit notice ("Wait 8 seconds"), so it was my script submitting too fast, not a defect.
- Chromium only, emulated themes, forced colours and reduced motion; no real screen reader, phone or touch input. I did not run the engineer's vitest or Playwright suites.

### 25.7 Screenshots

All named `docs25-<view>-<width>-<theme>.png` (`-forced` for forced colours). Section captures show the Documents section only, at a viewport tall enough to hold it.
- **Before (`00e9936`, 7 images):** `three` (375 light, 1440 light: the "format the dashboard does not understand" error, 25.1), `testform` (320 dark, 375 light, 1440 light), `dialog-money-375-dark`, `dialog-discard-1440-light`.
- **After (`8e02ae1`, 54 images):** `three` (320, 375, 768, 1280, 1440 light; 375 and 1440 dark; 320 light forced), `upload-form` (320 light and dark, 1440 light: the reflow case), `scan` (375 light, 1440 dark, 1440 dark forced; DOC-1's pair), `sqlstates` (768 light, 320 dark), `pending-375-light`, `other-375-dark`, `edit-1440-dark`, `single-unconfirmed` and `single-confirmed` (1280), `correct-open`, `correct-error`, `reprocessing-page`, `corrected-history`, `pair-error`, `confirm-anyway`, `after-confirm-anyway-docs`, `discard-dialog` (all 1280 light), `blocked-bar` (320, 375, 768, 1280 light; 1440 dark forced, DOC-4), `check-first-field` (320, 375), `409-refused-1280-light`, `409-edit-mode-1280-light`, `order-found-through-1280-light`, `order-found-confirmed-1280-light`, `trace-read-documents-1280-light`, `decided-readonly-1280-light`, `testform-after` (320 dark, 375 and 1440 light), `testform-limit-after-375-light` (DOC-5), `testform-errors-1280-light`, `testform-demo` (375, 1440 light), `testform-limit-demo-1280-light`, `demo-docs-1440-light`, `demo-ticket-375-light`, `dialog-money-375-dark`, `dialog-discard-1440-light`. No capture shows a password or the sign-in page.

### 25.8 Verdict

`8e02ae1` builds the Documents section close to D-83 as revised: every status and verdict the API can produce reads in plain words, no document text leaks, the layout holds from 320 to 1440 px in both themes with the spec's worst case open, focus stays where the person is through confirms, corrections and reprocesses, the blocked bar explains itself and refuses safely, the 409 keeps edited text, and the sample picker and demo rules work. The shared dialog, button and scroll-padding changes cause no regression on other screens. One issue blocks approval: the money pair's "Confirm total and currency" button has an accessible name that does not contain its visible label (DOC-1, WCAG 2.5.3, axe serious), and it is still in the source at `7ae7b78`. Four minor issues (DOC-2 to DOC-5) should be fixed in the same pass; DOC-2 needs the architect and the backend owner. The fix commit then needs a new review.

Documents review reviewed commit `8e02ae14f62db96525f41c57a4bd94efc4e5cc7c`; its verdict: changes requested (answered by `df9af1f`, section 26).

## 26. Documents fixes (`feat/document-extraction`, D-83 revisions 4 and 5)

- **Commit reviewed:** `df9af1f7e109f8bcc79eab07dd608f568106b6e5`, against `8e02ae1` (section 25). It answers DOC-1 to DOC-9 as D-83 revisions 4 and 5 specify, and it contains `7ae7b78` (the code-review fixes section 25 did not review): uploads through the session-checked `POST /api/test-email`, Confirm sends `expected` and handles `field_changed`, Confirm hidden for `invalid_format`, the blocked-line copy for an unparseable attachment, the 409 copy without a count. `web/` diff: `documents.tsx` split into `document-correction-form.tsx`, `document-check-history.tsx`, `document-line-items.tsx` and `document-copy.tsx`; `button.tsx` (a transparent 1 px border on primary and danger, `ButtonText` / `GrayText` in forced colours); `meta-items.tsx` (separator in the sans font); `queue-context.tsx` and the new `lib/queue-news.ts` (tickets the page itself updated are no longer announced); `decision-bar.tsx`, `ticket-workspace.tsx` (focus and status after the 409 Reload); `attachment-picker.tsx`, `test-email-form.tsx`, `app/api/test-email/route.ts`, `lib/server/test-email.ts`.
- **Setup:**
  - **Builds:** `git archive df9af1f` and `git archive 8e02ae1` into scratch folders, production builds (`next build`, `next start`); the API from the `df9af1f` copy. The branch's working tree was not used (other agents were editing `api/`).
  - **Data:** a throwaway database `e2e_review26` on 127.0.0.1:5433 (migrations, ingest, demo seed, `LLM_MOCK=true`), dropped at the end with one `dropdb`; throwaway secrets generated in the shell and deleted at the end. The `copilot` and `e2e_trace` databases were not touched. 54 tickets by the end, 21 of them document fixtures: every built-in sample through the test form, one real upload through the new route (a one-page Chromium PDF with a 120-character file name), and SQL-made states (model source, removed fields, failed and pending documents, `invalid_format`, a pair whose currency someone else changes, a stale 409, a ticket rejected elsewhere). A second actor ("Second reviewer") changed fields through the API while a page was open, to produce `field_changed` and the split pair.
  - **Servers:** API on 8625 (normal) and 8626 (`DEMO_MODE=true`); `df9af1f` web on 3625 (normal) and 3626 (demo); `8e02ae1` web on 3627 against the normal API. All stopped at the end.
- **Impeccable:** Operate mode. `critique` (the rev 4/5 copy against the render, the engineer's three open choices, craft floor), `audit` (axe, keyboard, focus after every refusal, the status region, forced colours, reduced motion), `adapt` (320, 375, 768, 1280, 1440, light and dark, badge alignment, the wider buttons), `harden` (409 Reload in three outcomes, `field_changed`, the split pair, `invalid_format`, test-form limits and errors in both modes, queue announcements over several minutes) and `impeccable detect --json` on the 12 changed components (run after the browser findings were written): `[]`, nothing found. DEGRADED as in section 25: one context, findings written from the browser before the detector ran.
- **Method:** the section 25 measurement script on 14 document tickets at 5 widths and 2 themes (140 views: sideways scroll, elements outside the section, clipped text, grid columns, every verdict badge's left and right edge, targets under 24 px, axe), 5 tickets in forced colours at 320 and 1440 in both themes (20), the test form in both modes at 5 widths and 2 themes with the limit and error states, the shared dialogs and decision bar on both builds at 320, 375 and 1440, a button-geometry script on both builds, and scripted flows that log the status region (a MutationObserver on `[data-testid="status-region"]`) and `document.activeElement` after each step.

### 26.1 DOC-1 to DOC-9

| ID | Was | Now (checked in the running app) |
|---|---|---|
| DOC-1 | Major | **Fixed.** The pair reads "Confirm total and currency" with the name "Confirm total and currency, €178.00 EUR" (US$178.00 USD on the upload); every button name in the section starts with its visible text (scripted check of all buttons on 14 tickets). axe clean. |
| DOC-2 | Minor | **Fixed.** The consequence line above the Order number buttons follows the rev 5 table on all five fixtures: `other` (row 1, "…gets the security reason "Order belongs to another email"…", Confirm anyway), `three` (row 2, "This number belongs to another customer, and the email names a different order, #1041. Confirming only records…", Confirm anyway; confirming it records the number, adds no Security reason and does not reprocess, as the copy says), `same` (row 3), `conflictonly` (row 4, "The email names order #1031…", plain Confirm), `scan` (row 5, only the line under the buttons). On `other`, Confirm anyway reprocessed and the ticket then held `order_email_mismatch`, as promised. |
| DOC-3 | Minor | **Fixed.** After the 409 notice's Reload: still blocked, focus on "Check the first field" and the status says "Approval is blocked: 1 document field needs checking."; cleared elsewhere, focus on the primary and "Nothing blocks approval any more."; rejected elsewhere, focus on the h1 and "Ticket processed: rejected." (wording: DOC-13). Focus never fell to `body`. |
| DOC-4 | Minor | **Fixed.** In forced colours the blocked "Review and approve…" has a `GrayText` border and text (light #600000, dark #3FF23F), the enabled buttons a `ButtonText` border; the blocked one now reads as unavailable (`after/docs26-blocked-bar-1440-*-forced`). |
| DOC-5 | Minor | **Fixed.** At the limit the unchosen samples are dimmed as a whole (`fg-disabled`, `cursor: not-allowed`), and the limit sentence sits under the "Sample documents" legend and in the fieldset's `aria-describedby`, at 320, 375, 1280 and 1440 in both themes and in demo mode. axe clean. |
| DOC-6 | Optional | **Partly fixed.** A reprocessed ticket is no longer counted as new itself (reprocess of a ticket at queue position 39: nothing announced in 75 s). It still happens when the reprocessed ticket sits on the first page: see DOC-14. |
| DOC-7 | Optional | **Fixed.** A mouse click on "Check the first field" focuses "Confirm total €109.00" with `:focus-visible` true and the ring drawn; same by keyboard. |
| DOC-8 | Optional | **Fixed.** Every verdict badge in a ticket starts at the same x at every width (for example 1253 px at 1440 for "Needs checking", "Checks passed" and "Corrected"; 174 px at 320); right edges now differ instead, as section 8 intends. |
| DOC-9 | Optional | **Fixed.** "Remove" is centred on the first line of the name (offset 0.0 px, also when the name wraps); the gap before the sample kind's "·" is 2.4 px, the same as the meta lines. |

### 26.2 The `7ae7b78` changes and the rev 4/5 copy

- **Uploads through `POST /api/test-email`:** the real upload created its ticket through the new route; the file reached the API and the Documents section read it (6 fields, 22 line items). Client-side errors read as specified at 375 and 1280: "empty.pdf is empty, so it was not added.", "big-photo.png is 5.8 MB. Each file can be at most 5 MB.", "You chose 3 files, but only 2 more fit. Choose fewer files." (focus back on the file input), and the non-PDF hint. Demo mode has no file input and says why.
- **`expected` and `field_changed`:** with another person's correction saved first, Confirm on the stale row showed "Someone else changed the total on this attachment while you were checking it. Nothing was saved. Reload to see the new value, then check it again." with focus on its Reload; nothing was saved. What follows Reload is DOC-11.
- **Confirm hidden for `invalid_format`:** only "Correct order number" is offered, described by "Does not look like an order number of this store."; "Check the first field" lands on it.
- **Choice (2), the pair splits after `field_changed`:** DOC-12.
- **Not produced:** the blocked line for an unparseable attachment and the 409 copy without a count (the API and the database cannot be made to send an unparseable document or an empty `fields` list), and the upload route's server-side errors (413, 415, expired session). Source only: both strings match 14.7 and 22.4 word for word.

### 26.3 Regressions on other screens

- **Buttons (2 px wider):** primary and danger are 2 px wider on both sides of the comparison (Approve 88 to 90 px, "Review and approve…" 170.9 to 172.9, the reject dialog's danger 99.8 to 101.8, "Create test ticket" 160.1 to 162.1); heights are unchanged, so the decision bar is the same height at 320, 375 and 1440 (137, 89, 81 px), nothing wraps or scrolls sideways, and the full-width sign-in button is unchanged. The five shared dialogs have identical geometry, initial focus, focus return and axe results on both builds at 1440 and 375 (`before/` and `after/docs26-reg-*`).
- **MetaItems separator:** trace meta lines and document meta lines render the same separator, font and gaps on both builds. No change visible.
- **Queue announcements:** your own test ticket is no longer announced, but it also never enters the queue list: DOC-10.

### 26.4 axe (`df9af1f`)

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice, **202 scans** on `df9af1f`: 14 document tickets at 5 widths and 2 themes (140), 5 tickets in forced colours at 320 and 1440 in both themes (20), the test form in normal mode (16, with the limit and error states) and demo mode (11), the limit state at 4 widths (4), the five shared dialogs at 1440 and 375 (10) and the demo ticket (1); plus the same 10 dialog scans on `8e02ae1`. **0 violations** of any impact.

### 26.5 Findings

| ID | Severity | Screen and viewport | Finding | Fix |
|---|---|---|---|---|
| DOC-10 | Major | Queue beside a ticket, all widths with the queue pane (seen at 1440, light) | A ticket whose page you have open while it finishes processing never enters the queue list. `ticket-workspace.tsx` calls `queue.updateItem` when the status changes, and `updateItem` now adds the id to `seenRef` even when the ticket is not in the list; the poll then ignores it as already seen, and `updateItem` only patches items that are listed. Steps: create a test ticket (the form lands on its page while it is processing), with a queue that fits on one page (reproduced with a search for the sender's address). On `df9af1f` the pane says "No tickets match "ownprobeafter…" in Needs approval." next to that ticket, which needs approval, after two polls (75 s), in 2 of 2 runs, and j/k cannot reach it; only a reload or a filter change shows it. On `8e02ae1` the same steps show it in the list (`before/` and `after/docs26-own-short-queue-1440-light`). The public demo's Needs approval queue normally fits on one page, so by the same path a visitor's own test ticket would be missing there too (not reproduced unfiltered, 26.8). | Keep not announcing the page's own tickets, but still list them: in `updateItem`, add to `seenRef` only ids already in `items`, and keep the others in a separate "own" set that the poll merges into the list silently (no "new tickets" sentence, no Show button). Add a test: a ticket updated by its page while absent from the list appears after the next poll without an announcement. |
| DOC-11 | Minor | Ticket, a field row's `field_changed` notice, 1280 light | After the row notice's "Reload", focus falls to `body` and the status region says nothing, so a keyboard or screen-reader user loses their place in a long section; section 25's DOC-3 rule ("Focus never falls to `body`") covers only the 409 notice. In the run the row had already rerendered with the other person's value while the notice still said "Reload to see the new value" (`after/docs26-field-changed-1280-light`). | After that Reload, focus the row's label (`tabindex="-1"`, as the split pair does) or its first control, and announce the row's new state ("Total: €98.10, corrected by Second reviewer."). If the row already shows the new value, the notice can say "The total was changed by someone else. Check the new value." without a Reload. |
| DOC-12 | Minor | Ticket, money pair, 1280 light (choice 2) | When the pair save is refused because someone else changed the currency, the pair splits into two rows, the notice disappears and focus moves to the Currency label, but nothing is announced: the person is not told that their confirmation was not saved or why the button they pressed is gone; the Total still says "Needs checking" (`after/docs26-pair-split2-*`). Moving focus is right; the silence is not. | Keep the focus move and announce one sentence, for example "Nothing was saved: someone else changed the currency. Check the total on its own." (architect to word it in 14.18). |
| DOC-13 | Optional | Ticket, after the 409 Reload when someone else decided, 1280 (choice 1) | The status says "Ticket processed: rejected." The 20.1 sentence was written for the agent finishing; here a person rejected the ticket elsewhere, and "processed" reads as if the agent did it. "The agent is working on this ticket." is right for a reprocess. | For decided statuses after a Reload say "This ticket was rejected." / "…approved." (or "…was decided by {actor}." when the actor is known). |
| DOC-14 | Optional | Queue, after Confirm anyway on a ticket at position 25 of 46, 1280 | "1 new ticket in the queue." was announced within a second of the reprocess: the ticket left Needs approval, so ticket 26 moved onto the first page and counted as new. Nothing new arrived. (DOC-6's remainder.) | Count as new only tickets received after the list loaded (`received_at` later than the load), not tickets that move into the first page's window. |
| DOC-15 | Optional | Ticket, Order number on `three`, 1280 light | Row 2's consequence repeats both reason lines just above it ("This order belongs to a different email address…", "The email names a different order number, #1041." then "This number belongs to another customer, and the email names a different order, #1041. Confirming only records…"). Three sentences say two facts before the one new fact. | Architect: start row 2 at "Confirming only records that the document shows this number…", since the reasons above already say why. |

### 26.6 The engineer's open choices

1. **Status sentence after Reload on a ticket no longer awaiting approval:** focus on the h1 is right; the sentence reads wrongly for a ticket someone else decided (DOC-13, optional). "The agent is working on this ticket." is right.
2. **The pair splits after `field_changed`:** splitting and moving focus to the label is right; dropping the notice without any announcement is not (DOC-12, minor).
3. **Your own test tickets are no longer announced as new:** right in intent (you know you created it), but the implementation also keeps them out of the list (DOC-10, major).

### 26.7 Impeccable scores

Audit health: Accessibility 3 (DOC-11, DOC-12: two silent focus changes after refusals), Performance 3 (not profiled; nothing animates), Theming 4 (tokens only; forced colours now correct for blocked buttons), Responsive 4 (160 views, no reflow failure, badges aligned, targets at least 24 px), Implementation integrity 3 (DOC-10: a queue regression from a change meant only to silence an announcement). 17 of 20. Critique: the copy now says what each action will do in the API's own terms, and the refusal paths put focus somewhere useful in every case but two; the section still reads as this product's own. The weak point moved from the Documents section to the queue's bookkeeping.

### 26.8 Not tested, and limits

- Not produced: the unparseable-attachment blocked line, the 409 without a field list, the upload route's 413, 415 and expired-session paths, the budget path (mock mode), and DOC-10 in the unfiltered demo queue (reproduced with a search filter, which uses the same code path; the demo database shared the 46-ticket queue, which does not fit on one page).
- The test form's own rate limit ("Wait N seconds") slowed scripted submissions; waits were added. Not a defect.
- Two older flow scripts stopped on fixtures already used by earlier steps (a total already confirmed, an order number already confirmed); those states were covered by other steps.
- Chromium only, emulated themes, forced colours and reduced motion; no real screen reader, phone or touch input. I did not run the engineer's vitest or Playwright suites.

### 26.9 Screenshots

All named `docs26-<view>-<width>-<theme>.png` (`-forced` for forced colours; `-before` / `-after` for the shared-screen comparisons). Section captures show the Documents section only.
- **Before (`8e02ae1`, 10 images):** `own-short-queue-before-1440-light` and `own-ticket-before-1440-light` (DOC-10's comparison), `reg-bar` (320, 375, 1440), `reg-reject` (320, 375, 1440), `reg-dialog-money-375-dark`, `reg-dialog-discard-1440-light`.
- **After (`df9af1f`, 50 images):** `three` (320, 375, 768, 1280, 1440 light; 1440 dark; 320 dark forced; 1440 light forced), `scan` (375 light, 1440 dark, 1440 dark forced), `upload-form` (320 light, 1440 dark), `invalidfmt` (1280 light, 375 dark), `sqlstates-768-light`, `same-1280-light`, `order-number-*` (other, three, same, conflictonly, scan; DOC-2), `blocked-bar` (1440 light and dark forced: DOC-4; 375 light), `check-first-mouse-focus-1280-light` (DOC-7), `409-reload-blocked` and `409-reload-rejected` (DOC-3), `field-changed-1280-light` (DOC-11), `pair-split2-notice` and `pair-split2-after` (DOC-12), `testform-limit` (375 light, 1440 dark, 320 dark; DOC-5, DOC-9), `testform-demo-375-light`, `testform-errors-375-light`, `demo-ticket-375-light`, `own-short-queue-after-1440-light` and `own-ticket-after-1440-light` (DOC-10), `reg-bar`, `reg-reject` and two dialogs (the button-width comparison), `trace-read-documents`, `order-found-confirmed`, `decided-readonly` (1280 light). No screenshot shows a password.

### 26.10 Verdict

`df9af1f` fixes everything section 25 asked for except a remainder of the optional DOC-6: the money pair's name now starts with its label, the Order number copy says exactly what the API will do in all five cases, the 409 Reload puts focus and a sentence where they belong, blocked buttons read as unavailable in forced colours, the picker's limit is visible where it matters, and badges line up. The `7ae7b78` changes work as described, and the wider buttons and the separator font change nothing elsewhere. One new issue blocks approval: the change that stops announcing your own tickets also keeps a ticket you watched finish processing out of the queue list, with an empty state that contradicts it (DOC-10, major). DOC-11 and DOC-12 (minor) should be fixed in the same pass; DOC-13 to DOC-15 are optional.

Documents fixes review reviewed commit `df9af1f7e109f8bcc79eab07dd608f568106b6e5`; its verdict: changes requested (answered by `bf22e73` and `9955664`, section 27).

## 27. Queue fix and reload announcements (`feat/document-extraction`, D-83 revisions 6 and 7)

- **Commit reviewed:** `9955664a74f2403ee956d346cc760e7a2f5c2d6d`, against `df9af1f` (section 26). The branch moved during the review: I started on `bf22e73` (revision 6: DOC-10 to DOC-15), then the coordinator moved it to `9955664` (revision 7, commit `5cb7eef`: a simpler queue rule after the code review). `9955664` changes only `web/lib/queue-news.ts`, `web/components/queue/queue-context.tsx` and their unit test since `bf22e73`, so the Documents section, test form, decision bar and dialogs render from identical code in both. I ran every queue check on `9955664`, and the Documents flows, the test form, the dialogs, the demo ticket and the forced-colours bar on `9955664` too. Only the 160-view measurement matrix ran on `bf22e73`; the diff cannot affect it.
- **Setup:**
  - **Builds:** `git archive` of `bf22e73`, `9955664` and (from section 26) `df9af1f`, production builds (`next build`, `next start`); the API from the `df9af1f` copy, since no commit after it touches `api/`. The branch's working tree was not used.
  - **Data:** a throwaway database `e2e_review27` on 127.0.0.1:5433 (migrations, ingest, `seed_demo --extra 12`, `LLM_MOCK=true`), dropped at the end with one `dropdb`; throwaway secrets generated in the shell and deleted at the end. The `copilot` and `e2e_trace` databases were not touched. 24 document fixtures through the test form: every sample, one real upload, three extra "someone else's order" tickets for DOC-14. SQL states as in section 26. A second actor changed fields and decided tickets through the API.
  - **Servers:** API on 8725 (normal) and 8726 (`DEMO_MODE=true`); `9955664` web on 3725 (normal) and 3726 (demo); `bf22e73` on 3728 and `df9af1f` on 3727 (normal), for comparison. All stopped at the end.
- **Impeccable:** Operate mode. `critique` (the revision 6 and 7 copy and queue rule against the render), `audit` (axe, focus after refusals, the status region, forced colours), `adapt` (320 to 1440, light and dark), `harden` (the queue through polls with tickets that finish processing, are decided elsewhere, slide into the first page, or vanish in a demo reset), and `impeccable detect --json` on `documents.tsx`, `queue-context.tsx` and `queue-pane.tsx` (run after the browser findings were written): `[]`. DEGRADED as in sections 25 and 26: one context.
- **Method:** the scripts from section 26. The queue probe opens a view at 1440 px, makes the change, then logs the list ("Showing n tickets", empty state, the ticket's row), the "n new tickets · Show" button and every status-region message at 0, 35 and 70 s (two 30-second polls). For a deterministic DOC-10 case the probe creates a test ticket, sets it back to `processing` in SQL, opens its page with a search filter that leaves the list empty, then sets it to `awaiting_approval`, so the page sees it finish.

### 27.1 DOC-10 to DOC-15

| ID | Was | Now (checked in the running app) |
|---|---|---|
| DOC-10 | Major | **Fixed.** Deterministic case: on `df9af1f` the list stays at "Showing 0 tickets" through both polls after the page announces "Ticket processed: needs approval." On `9955664` (and `bf22e73`) the ticket is in the list at the next poll, at its sorted position, with no announcement and no Show button. Natural case (test form, page opened while processing): the same on `bf22e73`; on `9955664` processing finished before the page loaded, so the ticket was listed from the start (`after/docs27-queue-ownsql-after`, `before/docs27-queue-ownsql-before`). |
| DOC-11 | Minor | **Fixed.** After the `field_changed` Reload, focus moves to the Total label (`dt`, `tabindex="-1"`) and the status says "Reloaded. Check the new value of the total." |
| DOC-12 | Minor | **Fixed.** When the pair splits, focus moves to the Currency label and the status says "Nothing was saved: someone else changed the currency. Check the new value." The Total row shows its own Confirm and Correct. |
| DOC-13 | Optional | **Fixed.** After the 409 Reload on a ticket rejected elsewhere: focus on the h1, status "This ticket was rejected." The other two outcomes are unchanged and correct. |
| DOC-14 | Optional | **Accepted as a known limit (revision 7).** "Confirm anyway" on the ticket at position 25 of 48 still offers "1 new ticket · Show" and announces it, because ticket 26 slides onto the first page. Nothing moves under the cursor. Revision 7 documents it in 15.2; I agree. Avoiding it would mean not offering tickets that really are new to the list. |
| DOC-15 | Optional | **Fixed.** The Order number sentences start at "Confirming…" in all five rows (`other`, `three`, `same`, `conflictonly`, `scan`). On `three` the reasons and the consequence are three short lines with no repetition (`after/docs27-order-number-three`). |

### 27.2 The queue rule: revision 6 (`bf22e73`) and revision 7 (`9955664`)

Revision 6 counted as new only tickets received after the list loaded. On `bf22e73` I reproduced the hole the code review found, independently, before the branch moved:
- a ticket that was `processing` when the inbox loaded and entered Needs approval later never appeared: no row, no Show button, no announcement through two polls (`df9af1f` offers "1 new ticket · Show" here);
- a ticket approved in another tab never reached an open Approved view (`before/docs27-queue-decided-bf22`).

On `9955664` all of these work as revision 7 specifies:

| Case | `9955664` |
|---|---|
| Your own ticket finishes processing while its page is open (DOC-10) | Inserted quietly at the next poll |
| A webhook-style ticket finishes processing after the inbox loaded | "1 new ticket · Show" plus "1 new ticket in the queue." at the first poll (`after/docs27-queue-mid-after`) |
| A ticket approved in another tab, Approved view open | "1 new ticket · Show" plus the announcement (`after/docs27-queue-decided-after`) |
| Demo reset (`app.demo.reset`: 61 deleted, 13 seeded) with the Needs approval list open on the demo build | "11 new tickets · Show" plus "11 new tickets in the queue." at the first poll; Show replaces the list with the 11 seeded tickets (`after/docs27-queue-demo-reset-*`) |
| Reprocess that slides ticket 26 onto the first page | Offered (DOC-14, accepted) |
| Tickets already listed | Never announced; rows update in place in every run |

### 27.3 No regressions from rounds 25 and 26

- **DOC-1 to DOC-9 still hold:**
  - DOC-1: the pair's name is "Confirm total and currency, €178.00 EUR", and no button name in the section fails to start with its visible text.
  - DOC-3: the 409 Reload's blocked and cleared outcomes are unchanged.
  - DOC-4: the blocked button is GrayText in forced light and dark.
  - DOC-5: the limit sentence is under the "Sample documents" legend in both modes.
  - DOC-7: the focus ring shows after a mouse click.
  - DOC-8: every verdict badge starts at the same x in all 160 views; a script checked every view.
  - DOC-9: unchanged.
- **The 7ae7b78 behaviour:** `invalid_format` offers only "Correct order number", and "Check the first field" lands on it. The upload errors read as in section 26. The demo ticket blocks, confirms and reprocesses. Found-through and the trace's read-documents step render as before.
- **The 409 in edit mode:** it keeps the edited reply.
- **Shared screens:** the five shared dialogs have identical geometry, focus and axe results on `df9af1f` and `9955664` at 1440 and 375 px.
- **Measurement matrix (160 views):** 140 views plus 20 in forced colours, from 320 to 1440 px in light and dark. Nothing overflows sideways, nothing is clipped and no target is under 24 px.

### 27.4 axe

axe-core 4.14.1, WCAG 2.0/2.1/2.2 A and AA plus best practice, **0 violations** of any impact:
- **`9955664`, 39 scans:** the test form in both modes with the limit and error states (27), the five shared dialogs at 1440 and 375 (10), the demo ticket (1) and the scan ticket's Documents section (1).
- **`bf22e73`, 160 scans:** the measurement matrix (140 views plus 20 in forced colours). Its Documents code is identical to `9955664`.
- **`df9af1f`:** the same 10 dialog scans, for comparison.

### 27.5 Findings

| ID | Severity | Screen and viewport | Finding | Fix |
|---|---|---|---|---|
| Q-1 | Minor (pre-existing, outside this diff) | Queue, "n new tickets · Show", 1440 | Activating Show unmounts the button, so focus falls to `body`, and nothing confirms that the list changed. Seen after the demo reset. `queue-pane.tsx` is unchanged from `main` (`00e9936`), so the cause is not this branch. | After Show, move focus to the first new row (or to the list, `tabindex="-1"`) and announce "{n} tickets shown." Fix it in a later queue change; it does not block this branch. |
| Q-2 | Optional (pre-existing behaviour) | Queue after a demo reset, 1440 | Until Show is pressed, the 25 rows of deleted tickets stay listed under the "11 new tickets · Show" button, by the "never reorder under the cursor" rule. Opening one goes to a ticket that no longer exists. | Architect: when a poll detects the reset case (no listed id on the first page), replace the list at once and say "The demo was reset. The list was reloaded." |

### 27.6 Impeccable scores

Audit health: 18 of 20.
- **Accessibility 4:** every refusal and reload now puts focus somewhere and says why. Q-1 is pre-existing.
- **Performance 3:** not profiled.
- **Theming 4.**
- **Responsive 4:** 160 views, no failure.
- **Implementation integrity 3:** revision 6 needed a second pass; revision 7 is simpler and matches the behaviour on `main` except for DOC-10.

Critique: the queue now has one rule an operator can predict. Your own work appears where it belongs, everything else waits behind one button, and nothing moves under the cursor. The Documents copy is shorter and still exact.

### 27.7 Not tested, and limits

- **Not produced:** the unparseable-attachment blocked line, the 409 without a field list, and the upload route's server-side errors (as in section 26). DOC-10's natural path (the test form) on `9955664`: processing finished before the page loaded in that run. The deterministic SQL case exercises the same code path.
- **Overwritten captures:** probes that ran on both `bf22e73` and `9955664` reused screenshot names, so the `bf22e73` captures of the processing case and DOC-14 were overwritten; their results are in the text above.
- **Scope:** Chromium only, emulated themes, forced colours and reduced motion; no real screen reader or touch device. I did not run the engineer's vitest or Playwright suites.

### 27.8 Screenshots

All named `docs27-<view>-<width>-<theme>.png`.
- **Before (7 images):**
  - `queue-ownsql-before` and `queue-mid-before` (`df9af1f`);
  - `queue-ownsql-bf22` and `queue-decided-bf22` (`bf22e73`);
  - `queue-d14-before` (`df9af1f`);
  - two shared dialogs (`df9af1f`).
- **After (41 images):**
  - On `9955664`: `queue-ownsql-after`, `queue-own-after`, `queue-mid-after`, `queue-decided-after`, `queue-d14-after`, `queue-demo-reset-banner` and `queue-demo-reset-shown` (all 1440 light); `field-changed`, `pair-split2-notice`, `pair-split2-after`, `409-reload-rejected`, `409-reload-blocked`, `order-number-*` (5), `check-first-mouse-focus`, `invalid-format`, `trace-read-documents`, `decided-readonly` (1280 light); `blocked-bar-1440` light and dark forced; the test form (limit, demo, errors at 375); `demo-ticket-375-light`; two shared dialogs.
  - On `bf22e73`, from the matrix: `three` (320, 375, 768, 1280, 1440 light; 1440 dark; 320 dark forced), `scan` (375 light; 1440 dark forced), `upload-form` (320 light; 1440 dark), `same-1280-light`.
- No screenshot shows a password.

### 27.9 Verdict

`9955664` closes everything section 26 asked for. Tickets the page itself updated enter the queue quietly (DOC-10). Every other ticket that enters a view is offered behind "n new tickets · Show", including tickets decided elsewhere, tickets that finish processing after load and a demo reset, which revision 6 had dropped. The two silent refusals now say what happened (DOC-11, DOC-12). The reload sentence names the decision (DOC-13). The Order number copy no longer repeats itself (DOC-15). DOC-14 is a documented, harmless limit. Rounds 25 and 26 show no regression. No critical or major issue remains. Q-1 (minor, pre-existing, outside the diff) and Q-2 (optional) can follow in a later queue change.

Reviewed commit: 9955664a74f2403ee956d346cc760e7a2f5c2d6d

Verdict: APPROVED
