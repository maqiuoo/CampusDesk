import { ensure } from "./rules";
export function validateSlot(
  start: Date,
  end: Date,
  minutes: number,
  now: Date,
) {
  ensure(
    +start % 900000 === 0 && +end % 900000 === 0 && start < end && end > now,
    "time",
    400,
  );
  ensure(+end - +start <= minutes * 60000, "duration", 400);
}
export const expired = (
  b: { start: Date; end: Date },
  grace: number,
  now: Date,
) => +now > +b.start + grace * 60000 || now >= b.end;
export function checkWindow(
  b: { start: Date; end: Date },
  early: number,
  grace: number,
  now: Date,
) {
  ensure(
    +now >= +b.start - early * 60000 && !expired(b, grace, now),
    "window",
    409,
  );
}
