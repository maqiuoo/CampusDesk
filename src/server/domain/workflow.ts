import { ensure, found } from "./rules";
import type { Steps } from "@/shared/schema";
export function resolve(
  route: string[],
  extra: string | null,
  amount: number,
  threshold: number,
  applicant: string,
  holders: { memberId: string; position: string }[],
  owners: string[],
): Steps {
  return [...route, ...(extra && amount >= threshold ? [extra] : [])].map(
    (position) => {
      const eligible = holders
        .filter((h) => h.position === position && h.memberId !== applicant)
        .map((h) => h.memberId);
      const people = [
        ...new Set(
          eligible.length ? eligible : owners.filter((id) => id !== applicant),
        ),
      ];
      ensure(people.length, "noApprover", 409);
      return { position, people, escalated: !eligible.length };
    },
  );
}
type State = { status: string; step: number; memberId: string };
export function transition(
  r: State,
  steps: Steps,
  action: string,
  actor: string,
  inspector: boolean,
  admin: boolean,
  note: string,
) {
  const own = actor === r.memberId;
  if (action === "withdraw") {
    ensure(own && ["in_review", "returned", "draft"].includes(r.status));
    return "withdrawn";
  }
  if (action === "cancel") {
    ensure((own || admin) && r.status === "approved");
    return "withdrawn";
  }
  if (["approve", "reject", "return"].includes(action)) {
    ensure(
      !own &&
        r.status === "in_review" &&
        found(steps[r.step]).people.includes(actor),
    );
    if (action !== "approve") {
      ensure(note, "reason", 400);
      return action === "reject" ? "rejected" : "returned";
    }
    return r.step + 1 === steps.length ? "approved" : "in_review";
  }
  if (action === "inspect") {
    ensure(inspector && r.status === "delivered");
    return "inspected";
  }
  ensure(own || admin);
  if (action === "order" && r.status === "approved") return "ordered";
  if (action === "deliver" && r.status === "ordered") return "delivered";
  if (action === "close" && r.status === "inspected") return "closed";
  ensure(false, "state", 409);
}
export function balance(
  total: number,
  items: { kind: string; amount: number }[],
) {
  let planned = 0,
    actual = 0;
  for (const e of items) {
    if (e.kind === "actual") actual += e.amount;
    else planned += e.kind === "commit" ? e.amount : -e.amount;
  }
  return { planned, actual, left: total - planned - actual };
}
