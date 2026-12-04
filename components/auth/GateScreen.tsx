import { switchOrgAction } from "@/app/(auth)/actions";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { Button } from "@/components/ui/Button";
import { Mark } from "@/components/ui/Mark";
import { BlockedState } from "@/components/ui/State";
import { membershipsOf } from "@/db/queries/orgs";
import type { Gate } from "@/lib/session";

type Held = Extract<Gate, { kind: "no_operator" | "pending" | "suspended" }>;

/** Signed in, but held before the operator's screens: says why, and what the person can do. */
export async function GateScreen({ gate }: { gate: Held }) {
  const others = (await membershipsOf(gate.user.id)).filter((m) => m.org.status === "active" && ("org" in gate ? m.org.id !== gate.org.id : true));
  const [title, words] =
    gate.kind === "no_operator"
      ? ["You are not staff at any operator", "Your account has no operator, or you were removed from the last one. If that is a mistake, ask the operator admin who invited you to invite you again."]
      : gate.kind === "pending"
        ? [`${gate.org.name} is waiting for its licence check`, "Londa opens for an operator once the platform owner has checked its provincial licence and recorded the check. Nothing can be imported or seen until then."]
        : [`${gate.org.name} is suspended`, "The platform owner has suspended this operator's use of Londa. Its records are kept as they were. Ask your operator admin why."];
  return (
    <main id="main" className="mx-auto flex w-full max-w-[560px] flex-col gap-6 px-5 pt-10 pb-16" data-testid="gate" data-gate={gate.kind}>
      <div className="flex items-center gap-2.5">
        <Mark />
        <span className="text-[18px] font-semibold">Londa</span>
      </div>
      <BlockedState title={title}>{words}</BlockedState>
      {others.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-semibold">You are also staff at</h2>
          <div className="flex flex-wrap gap-2">
            {others.map((m) => (
              <form key={m.org.id} action={switchOrgAction.bind(null, m.org.id)}>
                <Button type="submit" size="sm">
                  {m.org.name}
                </Button>
              </form>
            ))}
          </div>
        </section>
      ) : null}
      <p className="text-[13px] text-ink-3">Signed in as {gate.user.email}.</p>
      <SignOutButton />
    </main>
  );
}
