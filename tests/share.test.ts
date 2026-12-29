import { expect, it } from "vitest";
import { decode, encode, MAX_PEOPLE } from "../src/share.ts";
import { SCENARIOS } from "../src/sim/scenarios.ts";

it("round-trips every scenario through a link", () => { for (const s of SCENARIOS) expect(decode(encode(s.plan))).toEqual(s.plan); });
it("keeps names in any script", () => { const p = { ...SCENARIOS[0]!.plan, name: "मंदिर" }; expect(decode(encode(p))!.name).toBe("मंदिर"); });
it("rejects junk and caps oversized plans", () => {
  expect(decode("%%%")).toBeNull();
  expect(decode(btoa("{}"))).toBeNull();
  const p = structuredClone(SCENARIOS[0]!.plan); p.zones.forEach((z) => { z.count = 1e9; });
  expect(decode(encode(p))!.zones.reduce((a, z) => a + z.count, 0)).toBeLessThanOrEqual(MAX_PEOPLE);
});
