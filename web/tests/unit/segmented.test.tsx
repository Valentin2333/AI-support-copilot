import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeSwitch } from "@/components/shell/theme-switch";
import { KpiStrip } from "@/components/ui/kpi-strip";
import { SegmentedButtons, SegmentedLinks, segmentClasses } from "@/components/ui/segmented";

const classes = (value: string) => value.split(" ");

// Design review of eb2f475 (docs/DESIGN.md D-70, D-71, T-1).
describe("segmentClasses", () => {
  it("marks every segment with the forced-colours `segment` class (D-70)", () => {
    for (const selected of [true, false]) {
      expect(classes(segmentClasses(selected))).toContain("segment");
      expect(classes(segmentClasses(selected, { fill: true }))).toContain("segment");
      expect(classes(segmentClasses(selected, { compact: true }))).toContain("segment");
    }
  });

  it("uses 12 px side padding by default and 8 px when compact or filling (D-71)", () => {
    expect(classes(segmentClasses(false))).toContain("px-3");
    expect(classes(segmentClasses(false, { compact: true }))).toContain("px-2");
    expect(classes(segmentClasses(false, { compact: true }))).not.toContain("px-3");
    expect(classes(segmentClasses(false, { fill: true }))).toContain("px-2");
  });

  it("puts the class on the links, the toggle buttons and the theme switch labels", () => {
    const links = renderToStaticMarkup(
      <SegmentedLinks
        label="Time window"
        items={[
          { href: "/stats?days=7", label: "7 days", current: true },
          { href: "/stats?days=30", label: "30 days", current: false },
        ]}
      />,
    );
    expect(links.match(/<a [^>]*class="segment /g)).toHaveLength(2);
    expect(links).toMatch(/<a [^>]*aria-current="page"[^>]*class="segment /);

    const buttons = renderToStaticMarkup(
      <SegmentedButtons
        legend="Show cost as"
        options={[
          { value: "chart", label: "Chart" },
          { value: "table", label: "Table" },
        ]}
        value="chart"
        onChange={() => {}}
      />,
    );
    expect(buttons.match(/<button [^>]*class="segment /g)).toHaveLength(2);
    expect(buttons).toMatch(/aria-pressed="true"/);

    const theme = renderToStaticMarkup(<ThemeSwitch initial="dark" />);
    expect(theme.match(/<label class="segment /g)).toHaveLength(3);
  });
});

describe("KpiStrip", () => {
  it("sets “No data” in normal weight and tracking, not the metric's (T-1)", () => {
    const html = renderToStaticMarkup(
      <KpiStrip title="Costs" items={[{ label: "Cost", value: null }]} />,
    );
    const span = html.match(/<span class="([^"]*)">No data<\/span>/)?.[1] ?? "";
    expect(classes(span)).toEqual(expect.arrayContaining(["font-normal", "tracking-normal"]));
  });
});
