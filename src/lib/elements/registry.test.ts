import { describe, expect, it } from "vitest";
import { ELEMENT_TYPES } from "@/lib/schemas/page-v2";
import { ELEMENTS } from "./registry";

describe("element registry (V2-54)", () => {
  it("lists the 14 library types and never legacy", () => {
    expect(Object.keys(ELEMENTS)).toEqual(ELEMENT_TYPES);
    expect(ELEMENT_TYPES).toHaveLength(14);
    expect(ELEMENTS).not.toHaveProperty("legacy");
  });

  it("creates valid elements whose fields are real props", () => {
    for (const type of ELEMENT_TYPES) {
      const spec = ELEMENTS[type];
      const parsed = spec.schema.parse({ id: "x", type, props: spec.create() });
      expect(parsed.visible).toBe(true);
      const keys = Object.keys(spec.schema.shape.props.unwrap().shape);
      for (const f of spec.fields) expect(keys).toContain(f.key);
    }
  });
});
