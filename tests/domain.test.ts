import { test, expect } from "vitest";
import fc from "fast-check";
import { balance, resolve, transition } from "../src/server/domain/workflow";
import {
  deadline,
  monday,
  midnight,
  authorize,
  manager,
} from "../src/server/domain/rules";
import {
  expired,
  checkWindow,
  validateSlot,
} from "../src/server/domain/booking";
import { fields, dynamicSchema } from "../src/shared/schema";
test("approval resolution excludes applicant even on escalation", () => {
  fc.assert(
    fc.property(fc.array(fc.string()), (ids) => {
      const holders = ids.map((memberId) => ({ position: "A", memberId }));
      const steps = resolve(
        ["A"],
        "B",
        500000,
        500000,
        "me",
        [...holders, { memberId: "me", position: "A" }],
        ["me", "owner"],
      );
      expect(steps).toHaveLength(2);
      for (const step of steps) expect(step.people).not.toContain("me");
    }),
  );
  expect(() => resolve(["A"], null, 0, 10, "me", [], ["me"])).toThrow(
    "noApprover",
  );
});
test("conditional steps and decisions", () => {
  const steps = resolve(
    ["A"],
    "B",
    1,
    1,
    "me",
    [{ memberId: "a", position: "A" }],
    ["b"],
  );
  const go = (
    status: string,
    action: string,
    actor = "me",
    step = 0,
    note = "",
  ) =>
    transition(
      { status, memberId: "me", step },
      steps,
      action,
      actor,
      actor === "inspector",
      false,
      note,
    );
  expect(go("in_review", "approve", "a")).toBe("in_review");
  expect(go("in_review", "approve", "b", 1)).toBe("approved");
  expect(go("in_review", "return", "a", 0, "fix")).toBe("returned");
  expect(go("in_review", "reject", "a", 0, "no")).toBe("rejected");
  expect(go("in_review", "withdraw")).toBe("withdrawn");
  expect(go("approved", "cancel")).toBe("withdrawn");
  expect(() => go("in_review", "approve")).toThrow();
  expect(() => go("in_review", "reject", "a")).toThrow("reason");
  expect(() => go("delivered", "inspect")).toThrow();
  expect(() => go("delivered", "close")).toThrow();
  expect(go("approved", "order")).toBe("ordered");
  expect(go("ordered", "deliver")).toBe("delivered");
  expect(go("delivered", "inspect", "inspector")).toBe("inspected");
  expect(go("inspected", "close")).toBe("closed");
});
test("ledger conservation", () =>
  fc.assert(
    fc.property(fc.array(fc.nat(100000)), (amounts) => {
      const entries = amounts.flatMap((amount) =>
        ["commit", "release", "actual"].map((kind) => ({ kind, amount })),
      );
      const a = balance(1000000, entries);
      expect(a.planned).toBe(0);
      expect(a.left).toBe(1000000 - amounts.reduce((x, y) => x + y, 0));
    }),
  ));
test("Tokyo week, clamp leap day, retreat over weekends", () => {
  expect(deadline("2024-01-31", 1, "months", [])).toBe("2024-02-29");
  expect(deadline("2025-01-31", 1, "months", [])).toBe("2025-02-28");
  expect(deadline("2026-12-14", -1, "days", ["2026-12-11"])).toBe("2026-12-10");
  expect(monday(midnight("2026-12-20"))).toBe("2026-12-14");
});
test("check-in window closes at booking end", () => {
  const start = midnight("2026-12-14"),
    end = new Date(+start + 3600000);
  validateSlot(start, end, 60, start);
  expect(() => validateSlot(start, end, 15, start)).toThrow("duration");
  expect(() => validateSlot(start, new Date(+end + 1), 65, start)).toThrow(
    "time",
  );
  checkWindow({ start, end }, 5, 10, new Date(+start - 300000));
  expect(() => checkWindow({ start, end }, 5, 10, end)).toThrow("window");
  expect(expired({ start, end }, 10, new Date(+start + 600001))).toBe(true);
});
test("RBAC matrix and dynamic fields", () => {
  for (const role of ["Owner", "Admin"]) {
    expect(manager(role)).toBe(true);
    authorize(role, true);
  }
  authorize("Member");
  expect(() => authorize("Member", true)).toThrow();
  for (const role of ["Viewer", "OB"]) expect(() => authorize(role)).toThrow();
  const schema = dynamicSchema(
    fields.parse([{ key: "qty", type: "number", required: true }]),
  );
  expect(schema.parse({ qty: "3" })).toEqual({ qty: 3 });
  expect(() => schema.parse({ qty: "" })).toThrow();
});
