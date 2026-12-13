import { describe, expect, it } from "vitest";
import { axisGutter, niceTicks } from "@/components/charts/charts";
import { formatUsdTicks } from "@/lib/format";

const distinct = (labels: string[]) => new Set(labels).size === labels.length;
const parse = (label: string) => Number(label.replace(/[$,]/g, ""));
const decimals = (label: string) => label.split(".")[1]?.length ?? 0;

describe("cost chart axis ticks (TR-16)", () => {
  it("keeps the ordinary labels where they are already exact", () => {
    expect(formatUsdTicks(niceTicks(2))).toEqual(["$0.00", "$0.50", "$1.00", "$1.50", "$2.00"]);
    expect(formatUsdTicks(niceTicks(0.0021))).toEqual(["$0.00", "$0.0010", "$0.0020", "$0.0030"]);
  });

  it("labels ticks below $0.0001 with their own precision instead of <$0.0001", () => {
    const ticks = niceTicks(0.0000022);
    expect(ticks).toHaveLength(4);
    const labels = formatUsdTicks(ticks);
    expect(labels).toEqual(["$0.00", "$0.000001", "$0.000002", "$0.000003"]);
    expect(labels.some((label) => label.includes("<"))).toBe(false);
  });

  it("uses one precision for every non-zero tick, with a half step", () => {
    expect(formatUsdTicks(niceTicks(0.0000095))).toEqual([
      "$0.00",
      "$0.0000025",
      "$0.0000050",
      "$0.0000075",
      "$0.0000100",
    ]);
  });

  it("tells apart ticks that two decimals would merge", () => {
    const labels = formatUsdTicks(niceTicks(0.02));
    expect(labels).toEqual(["$0.00", "$0.0050", "$0.0100", "$0.0150", "$0.0200"]);
  });

  it("labels a half-step axis exactly instead of rounding to the cent (D-82)", () => {
    expect(formatUsdTicks(niceTicks(0.1))).toEqual([
      "$0.00",
      "$0.025",
      "$0.050",
      "$0.075",
      "$0.100",
    ]);
  });

  it("keeps one precision across the cent (D-82)", () => {
    expect(formatUsdTicks(niceTicks(0.0095))).toEqual([
      "$0.00",
      "$0.0025",
      "$0.0050",
      "$0.0075",
      "$0.0100",
    ]);
  });

  it("gives exact, distinct labels with one precision across many magnitudes", () => {
    for (let exponent = -9; exponent <= 3; exponent += 1)
      for (const mantissa of [1, 1.3, 2.2, 3.7, 4.9, 7.1, 9.6]) {
        const max = mantissa * 10 ** exponent;
        const ticks = niceTicks(max);
        const labels = formatUsdTicks(ticks);
        const context = `${max}: ${labels.join(" ")}`;
        expect(distinct(labels), context).toBe(true);
        expect(
          labels.some((label) => label.includes("<")),
          context,
        ).toBe(false);
        ticks.forEach((tick, index) => {
          const parsed = parse(labels[index] ?? "");
          expect(Math.abs(parsed - tick), context).toBeLessThanOrEqual(Math.abs(tick) * 1e-9);
        });
        const nonZero = labels.filter((_, index) => ticks[index] !== 0);
        expect(new Set(nonZero.map(decimals)).size, context).toBe(1);
      }
  });

  it("keeps a zero-cost window as before", () => {
    expect(formatUsdTicks(niceTicks(0))).toEqual(["$0.00", "$1.00"]);
  });
});

describe("y-axis gutter", () => {
  it("stays at the usual width for short labels", () => {
    expect(axisGutter(["$0.00", "$1.00"])).toBe(44);
    expect(axisGutter(["0", "25", "50"])).toBe(44);
  });

  it("grows with the longest tick label so labels stay inside the chart", () => {
    expect(axisGutter(["$0.00", "$0.0030"])).toBe(55);
    expect(axisGutter(["$0.00", "$0.000003"])).toBe(69);
    expect(axisGutter(["$0.00", "$0.0000075"])).toBe(76);
  });
});
