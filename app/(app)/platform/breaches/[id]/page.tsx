import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AddStepButton } from "@/components/admin/BreachControls";
import { BlockedState } from "@/components/ui/State";
import { getBreach, STATUS_LABEL, STEP_KINDS, STEP_LABEL, stepsOf } from "@/lib/breach/breaches";
import { noticeForRegulator, noticeToOperator } from "@/lib/breach/notice";
import { getClock } from "@/lib/clock";
import { formatDateTime } from "@/lib/format";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Breach" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[200px_minmax(0,1fr)] rail:gap-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd className="whitespace-pre-wrap">{children}</dd>
    </div>
  );
}

export default async function BreachPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await platformPage("platform.breaches", "The breach register");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const breach = await getBreach((await params).id);
  const all = <Link href="/platform/breaches" className="self-start text-[13px] text-blue underline underline-offset-2">The breach register</Link>;
  if (!breach) return <BlockedState title="No such entry" action={all}>Nothing in the register has that address.</BlockedState>;
  const steps = await stepsOf(breach.id);
  const told = new Set(steps.map((s) => s.kind));
  const now = new Date(getClock().now().getTime() + 2 * 3600_000).toISOString().slice(0, 16);
  const names = breach.operators.length > 0 ? breach.operators.map((o) => o.name) : ["[the bookmaker]"];
  return (
    <>
      <div className="flex flex-col gap-1">
        {all}
        <h2 className="text-[22px] font-semibold tracking-[-0.01em]" data-testid="breach-title">
          <span className="font-mono text-[18px]">{breach.ref}</span> {breach.title}
        </h2>
        <p className="font-medium" data-testid="breach-status" data-status={breach.status}>
          {STATUS_LABEL[breach.status]}
          {breach.status !== "closed" && breach.operators.length > 0 && !told.has("operators_told") ? (
            <span className="font-normal text-ink-2">. The operators have not been told yet: they must be, at once.</span>
          ) : null}
        </p>
      </div>

      <section className={PANEL} aria-label="What happened">
        <h3 className={`${HEAD} text-[15px] font-semibold`}>What happened</h3>
        <dl>
          <Row label="What happened">{breach.what}</Row>
          <Row label="Information reached">{breach.dataKinds}</Row>
          <Row label="Found">{formatDateTime(breach.foundAt)}. {breach.foundHow}</Row>
          <Row label="Operators">{breach.operators.map((o) => o.name).join(", ") || "None named"}</Row>
          <Row label="People">{breach.people}</Row>
          <Row label="Recorded">{formatDateTime(breach.recordedAt)}, by {breach.recordedBy}</Row>
        </dl>
      </section>

      <section className={PANEL} aria-label="What was done" data-testid="breach-steps">
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <h3 className="text-[15px] font-semibold">What was done</h3>
          {breach.status === "closed" ? null : <AddStepButton id={breach.id} now={now} steps={STEP_KINDS.map((k) => ({ value: k, label: STEP_LABEL[k] }))} />}
        </div>
        {steps.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">Nothing recorded yet.</p>
        ) : (
          <ol>
            {steps.map((s) => (
              <li key={s.id} className="border-b border-rule px-5 py-3 last:border-b-0" data-step={s.kind}>
                <p className="font-medium">{STEP_LABEL[s.kind]}</p>
                <p className="whitespace-pre-wrap">{s.note}</p>
                <p className="text-[13px] text-ink-3">Done {formatDateTime(s.doneAt)}. Recorded {formatDateTime(s.recordedAt)} by {s.by}.</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className={PANEL} aria-label="Notices" data-testid="breach-notices">
        <div className={HEAD}>
          <h3 className="text-[15px] font-semibold">The notices, drafted</h3>
          <p className="max-w-[720px] text-[13px] text-ink-2">
            Filled in from this entry. Drafts for the attorney to check: a person sends them, Londa does not. The first is
            Londa&apos;s to each bookmaker. The second is for the bookmaker to send to the Information Regulator and the people concerned.
          </p>
        </div>
        {names.map((name) => (
          <div key={name} className="flex flex-col gap-3 border-b border-rule px-5 py-4 last:border-b-0">
            <h4 className="text-[14px] font-semibold">Londa to {name}</h4>
            <pre className="overflow-x-auto rounded-tag border border-rule bg-sheet-2 p-4 font-mono text-[12.5px] leading-[1.55] whitespace-pre-wrap" data-testid="notice-operator">{noticeToOperator(breach, steps, name)}</pre>
            <h4 className="text-[14px] font-semibold">For {name} to send</h4>
            <pre className="overflow-x-auto rounded-tag border border-rule bg-sheet-2 p-4 font-mono text-[12.5px] leading-[1.55] whitespace-pre-wrap" data-testid="notice-regulator">{noticeForRegulator(breach, steps, name)}</pre>
          </div>
        ))}
      </section>
    </>
  );
}
