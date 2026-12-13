import { expect, type Page, test } from "@playwright/test";
import { createTestFormTicket, EMAILS, openTicket, runSql, waitUntilProcessed } from "./support";

async function processedTicket(tag: string) {
  const created = await createTestFormTicket(EMAILS.refund, tag);
  await waitUntilProcessed(created.id);
  return created.id;
}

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
        /1 run · \d+ LLM calls? · \$\d+\.\d+ · [\d.]+ (ms|s) agent time/,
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
      await expect(detail.getByRole("list", { name: "LLM calls" })).toBeVisible();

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
    runSql(
      `UPDATE llm_calls SET step = NULL WHERE ticket_id = '${id}'; DELETE FROM agent_runs WHERE ticket_id = '${id}';`,
    );
    await openTicket(page, id);
    const section = traceSection(page);
    await expect(section).toContainText(/\d+ LLM calls? · .+ · no timeline/);
    await traceToggle(page).click();
    await expect(section).toContainText(
      "This ticket was processed before the agent recorded its steps",
    );
    await expect(
      section.getByRole("heading", { level: 3, name: "Calls without a step" }),
    ).toBeVisible();
    await expect(section).toContainText("Classify · Classify");
    await expect(section.getByTestId("trace-run")).toHaveCount(0);
    await expect(
      section.getByRole("heading", { level: 3, name: "What the agent looked up" }),
    ).toBeVisible();
  });
});
