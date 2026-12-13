import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ModelsTable } from "@/components/stats/models-table";
import { formatUsdLowerBound, formatUsdMaybeLowerBound } from "@/lib/format";
import type { ModelStats } from "@/lib/schemas";

const WEB = join(import.meta.dirname, "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

function model(overrides: Partial<ModelStats>): ModelStats {
  return {
    model: "openai/text-embedding-3-small",
    provider: "openrouter",
    is_mock: false,
    calls: 3,
    errors: 0,
    timeouts: 0,
    fallbacks: 0,
    prompt_tokens: 30,
    completion_tokens: 0,
    total_tokens: 30,
    cost_usd: 0.0000011,
    calls_without_cost: 1,
    latency_p50_ms: 120,
    latency_p95_ms: 300,
    ...overrides,
  };
}

describe("lower-bound costs", () => {
  it("say more than $0 for a tiny known amount and at least otherwise", () => {
    expect(formatUsdMaybeLowerBound(0.0000011, true)).toBe("more than $0");
    expect(formatUsdMaybeLowerBound(0.0021, true)).toBe("at least $0.0021");
    expect(formatUsdMaybeLowerBound(0, true)).toBe("at least $0.00");
    expect(formatUsdMaybeLowerBound(0.0000011, false)).toBe("<$0.0001");
    expect(formatUsdMaybeLowerBound(1.2, false)).toBe("$1.20");
    expect(formatUsdMaybeLowerBound(0.0021, true)).toBe(formatUsdLowerBound(0.0021));
  });

  it("are used by the Stats models table", () => {
    const html = renderToStaticMarkup(
      <ModelsTable
        models={[
          model({}),
          model({ model: "openai/gpt-4o-mini", cost_usd: 0.0042, calls_without_cost: 2 }),
          model({ model: "openai/gpt-4o", cost_usd: 0.0042, calls_without_cost: 0 }),
        ]}
      />,
    );
    expect(html).toContain("more than $0");
    expect(html).toContain("at least $0.0042");
    expect(html).toContain(">$0.0042<");
    expect(html).not.toContain("at least &lt;$0.0001");
  });

  it("are never built by hand on a screen", () => {
    const files = ["app", "components", "lib"].flatMap((dir) => sourceFiles(join(WEB, dir)));
    const handBuilt = files.filter((file) => {
      if (file.endsWith(join("lib", "format.ts"))) return false;
      return /["`]at least ["`$]|at least \$\{/.test(readFileSync(file, "utf-8"));
    });
    expect(handBuilt).toEqual([]);
  });
});
