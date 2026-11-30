import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pageViewFromConfig } from "@/lib/schemas/to-v2";
import { templateIds } from "@/templates";
import { TEMPLATE_SAMPLES } from "./template-samples";

/** The last `default_config` each template gets across all migrations ("where key = …" or "where t.key = …"). */
function latestStarters() {
  const sql = readdirSync("supabase/migrations")
    .sort()
    .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"))
    .join("\n");
  const out = new Map<string, unknown>();
  for (const [, json, key] of sql.matchAll(
    /'(\{.*?\})'::jsonb(?:, schema_version = \d+)? where (?:t\.)?key = '([\w-]+)'/g,
  ))
    out.set(key, JSON.parse(json.replaceAll("''", "'")));
  return out;
}

describe("template picker samples", () => {
  it("match the latest starter of every template in the migrations, and render as v2 pages", () => {
    const latest = latestStarters();
    for (const id of templateIds) {
      expect(TEMPLATE_SAMPLES[id], id).toEqual(latest.get(id));
      expect(
        pageViewFromConfig(TEMPLATE_SAMPLES[id], "mau").elements.length,
        id,
      ).toBeGreaterThan(2);
    }
  });
});
