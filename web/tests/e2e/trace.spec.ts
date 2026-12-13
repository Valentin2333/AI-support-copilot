import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import {
  createTestFormTicket,
  EMAILS,
  getTicket,
  openTicket,
  rowsFrom,
  runSql,
  saveRows,
  ticketHeading,
  waitUntilProcessed,
} from "./support";

async function processedTicket(tag: string) {
  const created = await createTestFormTicket(EMAILS.refund, tag);
  await waitUntilProcessed(created.id);
  return created.id;
}

const LONG_MODEL = "openrouter/openai/text-embedding-3-small-with-a-long-preview-suffix";

function traceSection(page: Page) {
  return page.getByTestId("agent-trace");
}

function traceToggle(page: Page) {
  return page.getByRole("heading", { level: 2, name: "Agent trace" }).getByRole("button");
}

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
}

test.describe("agent trace", () => {
  test("replaces the old cost and steps sections", async ({ page }) => {
    const id = await processedTicket("trace-replaces");
    await openTicket(page, id);
    await expect(traceSection(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cost and usage" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Agent steps" })).toHaveCount(0);
    await expect(
      page.getByRole("complementary", { name: "Evidence" }).getByTestId("agent-trace"),
    ).toHaveCount(0);
  });

  for (const width of [375, 1440]) {
    test(`shows runs and steps with bars and text at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const id = await processedTicket(`trace-${width}`);
      await openTicket(page, id);

      const section = traceSection(page);
      await section.scrollIntoViewIfNeeded();
      await expect(traceToggle(page)).toHaveAttribute("aria-expanded", "false");
      await expect(section).toContainText(
        /1 run\u00a0·, \d+ LLM calls?\u00a0·, \$\d+\.\d+\u00a0·, [\d.]+ (ms|s) agent time/,
      );

      await traceToggle(page).click();
      await expect(traceToggle(page)).toHaveAttribute("aria-expanded", "true");
      await expect(
        section.getByRole("heading", { level: 3, name: "Run 1 · Processing" }),
      ).toBeVisible();
      await expect(section.getByTestId("run-summary")).toContainText(
        /^\d+ steps in .+\. Slowest step: /,
      );
      await expect(section.getByTestId("trace-totals")).toContainText("Agent time");

      const steps = section.getByRole("list", { name: "Steps of run 1" }).getByTestId("trace-step");
      expect(await steps.count()).toBeGreaterThan(1);
      const first = steps.first();
      await expect(first).toContainText("Classify");
      await expect(first).toContainText(/started \+.+ after the run began/);
      const bar = first.getByTestId("trace-bar");
      const barBox = await bar.boundingBox();
      expect(barBox?.width ?? 0).toBeGreaterThanOrEqual(2);

      const label = first.getByRole("button", { name: "Classify" });
      const labelBox = await label.boundingBox();
      const trackBox = await first.getByTestId("trace-track").boundingBox();
      if (!labelBox || !trackBox) throw new Error("step row not laid out");
      if (width >= 768) {
        expect(trackBox.x).toBeGreaterThan(labelBox.x + labelBox.width - 1);
        expect(
          Math.abs(trackBox.y + trackBox.height / 2 - (labelBox.y + labelBox.height / 2)),
        ).toBeLessThanOrEqual(4);
      } else {
        expect(trackBox.y).toBeGreaterThanOrEqual(labelBox.y + labelBox.height - 1);
      }

      await label.click();
      const detail = first.getByTestId("trace-step-detail");
      await expect(detail).toBeVisible();
      await expect(detail).toContainText("Started +");
      await expect(detail.getByRole("list", { name: "LLM attempts" })).toBeVisible();

      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test("toggles with the keyboard", async ({ page }) => {
    const id = await processedTicket("trace-keys");
    await openTicket(page, id);
    const toggle = traceToggle(page);
    await toggle.focus();
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    await page.keyboard.press("Tab");
    const stepToggle = traceSection(page).getByRole("button", { name: "Classify" });
    await expect(stepToggle).toBeFocused();
    await expect(stepToggle).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Space");
    await expect(stepToggle).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Space");
    await expect(stepToggle).toHaveAttribute("aria-expanded", "false");

    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("opens on a failed ticket with the failed step expanded", async ({ page }) => {
    const id = await processedTicket("trace-failed");
    const { status } = await getTicket(id);
    try {
      runSql(
        `UPDATE tickets SET status = 'failed', error = 'TimeoutError' WHERE id = '${id}';` +
          ` UPDATE agent_runs SET status = 'failed', error_type = 'TimeoutError' WHERE ticket_id = '${id}';` +
          ` UPDATE agent_steps SET status = 'error', error_type = 'TimeoutError' WHERE step = 'classify' AND run_id IN (SELECT id FROM agent_runs WHERE ticket_id = '${id}');`,
      );
      await openTicket(page, id);

      const section = traceSection(page);
      await expect(traceToggle(page)).toHaveAttribute("aria-expanded", "true");
      await expect(section.getByTestId("run-summary")).toContainText(
        "Failed at Classify: TimeoutError.",
      );
      const failedStep = section.locator('[data-testid="trace-step"][data-status="error"]');
      await expect(failedStep).toContainText("Failed: TimeoutError");
      await expect(failedStep.getByRole("button", { name: "Classify" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      await expect(failedStep.getByTestId("trace-step-detail")).toBeVisible();
    } finally {
      runSql(
        `UPDATE agent_steps SET status = 'ok', error_type = NULL WHERE step = 'classify' AND run_id IN (SELECT id FROM agent_runs WHERE ticket_id = '${id}');` +
          ` UPDATE agent_runs SET status = '${status}', error_type = NULL WHERE ticket_id = '${id}';` +
          ` UPDATE tickets SET status = '${status}', error = NULL WHERE id = '${id}';`,
      );
    }
  });

  test("bars stay visible in forced colours", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    const id = await processedTicket("trace-forced");
    await openTicket(page, id);
    await traceToggle(page).click();
    const firstStep = traceSection(page).getByTestId("trace-step").first();
    const styles = await firstStep.evaluate((row) => {
      const bar = row.querySelector('[data-testid="trace-bar"]');
      const track = row.querySelector('[data-testid="trace-track"]');
      if (!bar || !track) return null;
      const barStyle = getComputedStyle(bar);
      const trackStyle = getComputedStyle(track);
      return {
        bar: barStyle.backgroundColor,
        canvas: getComputedStyle(document.body).backgroundColor,
        trackBorder: trackStyle.borderTopStyle,
        trackBorderColor: trackStyle.borderTopColor,
      };
    });
    expect(styles).not.toBeNull();
    expect(styles?.bar).not.toBe("rgba(0, 0, 0, 0)");
    expect(styles?.bar).not.toBe(styles?.canvas);
    expect(styles?.trackBorder).toBe("solid");
    expect(styles?.trackBorderColor).not.toBe("rgba(0, 0, 0, 0)");
  });

  test("falls back to a call list for a ticket processed before step timings", async ({ page }) => {
    const id = await processedTicket("trace-old");
    const runsOfTicket = `ticket_id = '${id}'`;
    const stepsOfTicket = `run_id IN (SELECT id FROM agent_runs WHERE ticket_id = '${id}')`;
    const runs = saveRows("agent_runs", runsOfTicket);
    const steps = saveRows("agent_steps", stepsOfTicket);
    const calls = saveRows("llm_calls", runsOfTicket);
    try {
      runSql(
        `UPDATE llm_calls SET step = NULL WHERE ticket_id = '${id}'; DELETE FROM agent_runs WHERE ticket_id = '${id}';`,
      );
      await openTicket(page, id);
      const section = traceSection(page);
      await expect(section).toContainText(/\d+ LLM calls?\u00a0·, .+\u00a0·, no timeline/);
      await traceToggle(page).click();
      await expect(section).toContainText(
        "This ticket was processed before the agent recorded its steps",
      );
      await expect(
        section.getByRole("heading", { level: 3, name: "Calls without a step" }),
      ).toBeVisible();
      await expect(section).toContainText("Classify step");
      await expect(section.getByTestId("trace-run")).toHaveCount(0);
      await expect(
        section.getByRole("heading", { level: 3, name: "What the agent looked up" }),
      ).toBeVisible();
    } finally {
      runSql(
        `INSERT INTO agent_runs SELECT * FROM ${rowsFrom("agent_runs", runs)} ON CONFLICT (id) DO NOTHING;` +
          ` INSERT INTO agent_steps SELECT * FROM ${rowsFrom("agent_steps", steps)} ON CONFLICT (run_id, seq) DO NOTHING;` +
          ` UPDATE llm_calls SET run_id = saved.run_id, step = saved.step FROM ${rowsFrom("llm_calls", calls)} AS saved WHERE llm_calls.id = saved.id;`,
      );
    }
    expect(saveRows("agent_runs", runsOfTicket)).toBe(runs);
    expect(saveRows("agent_steps", stepsOfTicket)).toBe(steps);
    expect(saveRows("llm_calls", runsOfTicket)).toBe(calls);
  });

  test("shows an error notice when the trace fails while the ticket still renders", async ({
    page,
  }) => {
    const id = await processedTicket("trace-broken");
    try {
      breakTrace(id);
      await openTicket(page, id);
      await expect(ticketHeading(page)).toBeVisible();
      await expect(page.getByTestId("trace-error")).toHaveText(
        "The agent trace could not be loaded.",
      );
      await expect(traceSection(page).getByRole("alert")).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 2, name: "Agent trace" })).toBeVisible();
    } finally {
      repairTrace(id);
    }
  });

  test("moves focus to the trace after Try again, or back to Try again if it fails", async ({
    page,
  }) => {
    const id = await processedTicket("trace-retry");
    try {
      breakTrace(id);
      await openTicket(page, id);
      const retry = traceSection(page).getByRole("button", { name: "Try again" });
      await retry.focus();
      await sampleFocusEachFrame(page);
      await page.keyboard.press("Enter");
      await page.waitForLoadState("networkidle");
      await expect(retry).not.toHaveAttribute("aria-disabled", "true");
      await expect(page.getByTestId("trace-error")).toBeVisible();
      await expect(retry).toBeFocused();

      repairTrace(id);
      await page.keyboard.press("Enter");
      await expect(traceToggle(page)).toBeFocused();
      await expect(page.getByTestId("trace-error")).toHaveCount(0);
      const frames = await stopSamplingFocus(page);
      expect(frames.length).toBeGreaterThan(10);
      expect(frames.filter((tag) => tag === "BODY")).toEqual([]);
    } finally {
      repairTrace(id);
    }
  });

  test("a processing ticket shows its running step without an error notice", async ({ page }) => {
    const id = await processedTicket("trace-running");
    const { status } = await getTicket(id);
    const runId = randomUUID();
    try {
      runSql(
        `UPDATE tickets SET status = 'processing' WHERE id = '${id}';` +
          ` INSERT INTO agent_runs (id, ticket_id, kind, status, started_at) VALUES ('${runId}', '${id}', 'reprocess', 'running', now() + interval '1 second');` +
          ` INSERT INTO agent_steps (run_id, seq, step, started_at, duration_ms, status) VALUES ('${runId}', 0, 'classify', now() + interval '1 second', 300, 'ok'), ('${runId}', 1, 'lookup_order', now() + interval '1500 milliseconds', NULL, 'running');`,
      );
      await openTicket(page, id);
      const section = traceSection(page);
      await expect(section).toContainText("Running\u00a0·, ");
      await expect(page.getByTestId("trace-error")).toHaveCount(0);
      await traceToggle(page).click();
      await expect(
        section.getByRole("heading", { level: 3, name: "What the agent looked up" }),
      ).toBeVisible();
      await expect(section).toContainText(/\d+ tool calls?\u00a0·, earlier run/);
      const latest = section.getByTestId("trace-run").last();
      await expect(latest.getByTestId("run-summary")).toHaveText(
        "1 step finished so far. Look up order is running. Slowest step: Classify, 300 ms.",
      );
      const running = latest.locator('[data-testid="trace-step"][data-state="running"]');
      await expect(running).toContainText("Running");
      const bar = running.getByTestId("trace-bar");
      await expect(bar).toHaveAttribute("data-kind", "running");
      const box = await bar.boundingBox();
      const track = await running.getByTestId("trace-track").boundingBox();
      if (!box || !track) throw new Error("running bar not laid out");
      expect(box.x + box.width).toBeGreaterThanOrEqual(track.x + track.width - 2);
      expect(await bar.evaluate((node) => getComputedStyle(node).borderTopStyle)).toBe("solid");
    } finally {
      runSql(
        `DELETE FROM agent_runs WHERE id = '${runId}';` +
          ` UPDATE tickets SET status = '${status}' WHERE id = '${id}';`,
      );
    }
  });

  test("shows earlier runs on request", async ({ page }) => {
    const id = await processedTicket("trace-many-runs");
    const added = [randomUUID(), randomUUID(), randomUUID()];
    const ids = added.map((runId) => `'${runId}'`).join(", ");
    try {
      runSql(
        `INSERT INTO agent_runs (id, ticket_id, kind, status, started_at, duration_ms) SELECT (ARRAY[${ids}]::uuid[])[n], '${id}', 'reprocess', 'rejected', now() - make_interval(mins => 10 + n), 100 FROM generate_series(1, 3) AS n;`,
      );
      await openTicket(page, id);
      await traceToggle(page).click();
      const section = traceSection(page);
      const more = section.getByRole("button", { name: "Show 1 earlier run" });
      await expect(more).toHaveAttribute("aria-expanded", "false");
      await expect(section.getByTestId("trace-run").filter({ visible: true })).toHaveCount(3);
      await more.click();
      const less = section.getByRole("button", { name: "Hide 1 earlier run" });
      await expect(less).toHaveAttribute("aria-expanded", "true");
      await expect(section.getByTestId("trace-run").filter({ visible: true })).toHaveCount(4);
      await expect(
        section.getByRole("heading", { level: 3, name: "Run 1 · Reprocessing" }),
      ).toBeVisible();
      await expect(
        section.getByRole("heading", { level: 3, name: "Run 4 · Processing" }),
      ).toBeVisible();
    } finally {
      runSql(`DELETE FROM agent_runs WHERE id IN (${ids});`);
    }
  });

  test("meta lines wrap between items and span the row at 768 px", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    const id = await processedTicket("trace-768");
    const lookupSteps = `step = 'lookup_order' AND run_id IN (SELECT id FROM agent_runs WHERE ticket_id = '${id}')`;
    const saved = saveRows("agent_steps", lookupSteps);
    try {
      runSql(
        `UPDATE agent_steps SET tool_calls = '[{"tool": "lookup_order", "started_at": "2026-12-13T10:00:00Z", "duration_ms": 12, "status": "error", "error_type": "OrdersApiTimeout"}, {"tool": "find_orders_by_email", "started_at": "2026-12-13T10:00:01Z", "duration_ms": 9, "status": "ok", "error_type": null}]'::jsonb WHERE ${lookupSteps};`,
      );
      await openTicket(page, id);
      await traceToggle(page).click();
      const lookup = traceSection(page)
        .getByTestId("trace-step")
        .filter({ hasText: "Look up order" })
        .first();
      await expect(lookup).toContainText("2 tool calls");
      await expect(lookup).toContainText("1 failed tool call");

      await expandEverything(page);
      expect(await separatorsStartingALine(page)).toEqual({
        checked: expect.any(Number),
        starting: 0,
      });
      expect((await separatorsStartingALine(page)).checked).toBeGreaterThan(3);
      const layout = await traceSection(page).evaluate((section) => {
        const row = section.querySelector('[data-testid="trace-step"]');
        const meta = row?.querySelector('[data-testid="meta-items"]')?.closest("div");
        const label = row?.firstElementChild;
        return {
          metaWidth: meta?.getBoundingClientRect().width ?? 0,
          labelWidth: label?.getBoundingClientRect().width ?? 0,
        };
      });
      expect(layout.metaWidth).toBeGreaterThan(layout.labelWidth + 100);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    } finally {
      runSql(
        `UPDATE agent_steps SET tool_calls = saved.tool_calls FROM ${rowsFrom("agent_steps", saved)} AS saved WHERE agent_steps.run_id = saved.run_id AND agent_steps.seq = saved.seq;`,
      );
    }
    expect(saveRows("agent_steps", lookupSteps)).toBe(saved);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`reflows at 320 px with every step expanded (${theme})`, async ({ page }) => {
      const ordinary = await processedTicket(`trace-320-${theme}`);
      const retried = await processedTicket(`trace-320-retry-${theme}`);
      await applyTheme(page, theme);
      await page.setViewportSize({ width: 320, height: 800 });
      try {
        addRetryWithFallback(retried);
        for (const id of [ordinary, retried]) {
          await openTicket(page, id);
          expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
          await expandEverything(page);
          if (id === retried) {
            await expect(traceSection(page)).toContainText(`asked for ${LONG_MODEL}`);
            await expect(traceSection(page)).toContainText("(estimated)");
            await expect(traceSection(page)).toContainText("fallback model");
          }
          await expectNoReflowOverflow(page);
        }
      } finally {
        removeRetryWithFallback(retried);
      }
    });
  }
});

async function applyTheme(page: Page, theme: "light" | "dark") {
  const url = new URL(test.info().project.use.baseURL ?? "http://127.0.0.1:3000");
  await page
    .context()
    .addCookies([{ name: "sc-theme", value: theme, domain: url.hostname, path: "/" }]);
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
}

async function expectNoReflowOverflow(page: Page) {
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const outside = await traceSection(page).evaluate((section) => {
    const box = section.getBoundingClientRect();
    const lines = section.querySelectorAll(
      '[data-testid="meta-item"], [data-testid="attempt-detail"], [data-testid="trace-llm-call"] > p',
    );
    return [...lines]
      .filter((line) => line.getClientRects().length > 0)
      .filter((line) => {
        const rect = line.getBoundingClientRect();
        return rect.left < box.left - 0.5 || rect.right > box.right + 0.5;
      })
      .map((line) => line.textContent);
  });
  expect(outside).toEqual([]);
  const sectionBox = await traceSection(page).boundingBox();
  expect((sectionBox?.x ?? 0) + (sectionBox?.width ?? 0)).toBeLessThanOrEqual(320);
}

async function sampleFocusEachFrame(page: Page) {
  await page.evaluate(() => {
    const frames: string[] = [];
    const record = () => {
      frames.push(document.activeElement?.tagName ?? "NONE");
      if ((window as unknown as { focusFrames?: string[] }).focusFrames === frames)
        window.requestAnimationFrame(record);
    };
    (window as unknown as { focusFrames?: string[] }).focusFrames = frames;
    window.requestAnimationFrame(record);
  });
}

async function stopSamplingFocus(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const holder = window as unknown as { focusFrames?: string[] };
    const frames = holder.focusFrames ?? [];
    holder.focusFrames = undefined;
    return frames;
  });
}

async function expandEverything(page: Page) {
  const section = traceSection(page);
  for (let round = 0; round < 50; round += 1) {
    const closed = section.locator('button[aria-expanded="false"]');
    if ((await closed.count()) === 0) return;
    await closed.first().click();
  }
  throw new Error("the trace kept closed toggles after 50 clicks");
}

async function separatorsStartingALine(page: Page) {
  return traceSection(page).evaluate((section) => {
    const lastText = (node: Node | null): Text | null => {
      if (!node) return null;
      if (node.nodeType === Node.TEXT_NODE)
        return (node.textContent ?? "").trim() ? (node as Text) : lastText(node.previousSibling);
      const inner = lastText(node.lastChild);
      return inner ?? lastText(node.previousSibling);
    };
    const separators = [...section.querySelectorAll('[data-testid="meta-separator"]')].filter(
      (separator) => separator.getClientRects().length > 0,
    );
    let starting = 0;
    for (const separator of separators) {
      const text = lastText(separator.previousSibling);
      if (!text) continue;
      const range = document.createRange();
      const length = (text.textContent ?? "").trimEnd().length;
      range.setStart(text, length - 1);
      range.setEnd(text, length);
      const before = range.getBoundingClientRect();
      const dot = separator.getClientRects()[0];
      if (!dot) continue;
      const middle = (rect: DOMRect) => rect.top + rect.height / 2;
      if (Math.abs(middle(before) - middle(dot)) > 4) starting += 1;
    }
    return { checked: separators.length, starting };
  });
}

function addRetryWithFallback(id: string) {
  const draftStep = `FROM agent_runs r JOIN agent_steps s ON s.run_id = r.id AND s.step = 'draft_reply' WHERE r.ticket_id = '${id}'`;
  runSql(
    `INSERT INTO llm_calls (ticket_id, run_id, step, purpose, model_requested, model_used, provider, latency_ms, status, error_type, attempt, fallback_used, is_mock, created_at) SELECT '${id}', r.id, 'draft_reply', 'draft', '${LONG_MODEL}', NULL, NULL, 30000, 'timeout', 'Timeout', 2, false, false, s.started_at + interval '2 ms' ${draftStep};` +
      ` INSERT INTO llm_calls (ticket_id, run_id, step, purpose, model_requested, model_used, provider, prompt_tokens, completion_tokens, total_tokens, tokens_estimated, latency_ms, status, attempt, fallback_used, is_mock, created_at) SELECT '${id}', r.id, 'draft_reply', 'draft', '${LONG_MODEL}', 'openrouter/anthropic/claude-haiku-4.5-fallback', 'openrouter', 1111, 106, 1217, true, 2400, 'ok', 3, true, false, s.started_at + interval '3 ms' ${draftStep};`,
  );
}

function removeRetryWithFallback(id: string) {
  runSql(`DELETE FROM llm_calls WHERE ticket_id = '${id}' AND model_requested = '${LONG_MODEL}';`);
}

function breakTrace(id: string) {
  runSql(
    `UPDATE agent_steps SET tool_calls = '[{"broken": true}]'::jsonb WHERE step = 'classify' AND run_id IN (SELECT id FROM agent_runs WHERE ticket_id = '${id}');`,
  );
}

function repairTrace(id: string) {
  runSql(
    `UPDATE agent_steps SET tool_calls = '[]'::jsonb WHERE step = 'classify' AND run_id IN (SELECT id FROM agent_runs WHERE ticket_id = '${id}');`,
  );
}
