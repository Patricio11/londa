// The sign-in limits (lib/auth/hold.ts): five wrong passwords in fifteen minutes hold an address,
// a right one starts the count again, and a hold ends fifteen minutes after the last wrong try.

import { describe, expect, it } from "vitest";
import { heldUntil, LIMITS } from "@/lib/auth/hold";

const T0 = Date.UTC(2026, 11, 4, 10, 0, 0);
const at = (minutes: number) => new Date(T0 + minutes * 60_000);
const wrong = (minutes: number) => ({ at: at(minutes), ok: false });
const right = (minutes: number) => ({ at: at(minutes), ok: true });
const { perEmail, perIp } = LIMITS.password;

describe("sign-in limits", () => {
  it("four wrong passwords hold nothing; the fifth holds the address", () => {
    const four = [0, 1, 2, 3].map(wrong);
    expect(heldUntil(four, perEmail, at(4))).toBeNull();
    expect(heldUntil([...four, wrong(4)], perEmail, at(4))?.getTime()).toBe(at(19).getTime());
  });

  it("the hold ends fifteen minutes after the last wrong password", () => {
    const five = [0, 1, 2, 3, 4].map(wrong);
    expect(heldUntil(five, perEmail, at(18))).not.toBeNull();
    // Held until 19 minutes in, fifteen after the fifth; free just after.
    expect(heldUntil(five, perEmail, at(19.1))).toBeNull();
  });

  it("wrong passwords spread over more than fifteen minutes never hold", () => {
    const slow = [0, 4, 8, 12, 16, 20, 24].map(wrong);
    expect(heldUntil(slow, perEmail, at(25))).toBeNull();
  });

  it("a right password starts the count again", () => {
    const tries = [wrong(0), wrong(1), wrong(2), wrong(3), right(4), wrong(5)];
    expect(heldUntil(tries, perEmail, at(6))).toBeNull();
  });

  it("a network address is held only after twenty wrong passwords", () => {
    const nineteen = Array.from({ length: 19 }, (_, i) => wrong(i * 0.5));
    expect(heldUntil(nineteen, perIp, at(10))).toBeNull();
    expect(heldUntil([...nineteen, wrong(10)], perIp, at(10))).not.toBeNull();
  });

  it("forgotten-password links: every request counts, three in an hour hold the address", () => {
    const { perEmail: reset } = LIMITS.reset;
    expect(heldUntil([right(0), right(10)], reset, at(20))).toBeNull();
    expect(heldUntil([right(0), right(10), right(20)], reset, at(20))?.getTime()).toBe(at(80).getTime());
  });
});
