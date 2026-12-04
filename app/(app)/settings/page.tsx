import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";
import { formatDateTime } from "@/lib/format";
import { can, ROLE_LABEL, TWO_FACTOR_ROLES } from "@/lib/guard/roles";
import { getOrg, STATUS_WORDS } from "@/lib/platform/operators";
import { askForRole, signedInWords } from "@/lib/role-words";
import { getSession } from "@/lib/session";
import { AskPromoteButton } from "@/components/requests/RequestButtons";
import { PromoSwitch } from "@/components/settings/PromoSwitch";
import { GROUP_LABEL, GROUP_OF, PRODUCT_LABEL } from "@/lib/engine/products";
import { getPromo } from "@/lib/guard/promo-store";
import { needsGrant, PROMO_PRODUCTS } from "@/lib/guard/promoted";
import { latestRequestFor } from "@/lib/platform/requests";

export const metadata: Metadata = { title: "Settings" };

const COUNTRY: Record<string, string> = { ZA: "South Africa" };
const CURRENCY: Record<string, string> = { ZAR: "South African rand (R)" };

function Row({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="grid gap-1 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[220px_minmax(0,1fr)] rail:gap-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd data-testid={testId}>{children}</dd>
    </div>
  );
}

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) return null;
  if (!can(session.member.roles, "team_and_settings.manage")) {
    return (
      <BlockedState title="Settings are not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not manage the settings. {askForRole(session)}
      </BlockedState>
    );
  }
  const org = (await getOrg(session.org.id))!;
  const promo = await getPromo(session.org.id);
  const asked = new Map(await Promise.all(PROMO_PRODUCTS.filter(needsGrant).map(async (p) => [p, await latestRequestFor(session.org.id, "promote_product", p)] as const)));
  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        The operator as Londa holds it. The licence details are what the platform owner checked before {org.name} could use Londa,
        so only the platform owner changes them, and checks them again when they do. The assistant is switched on or off under
        Rules.
      </p>
      <section className="rounded-panel border border-rule bg-sheet" aria-label="Operator">
        <h2 className="border-b border-rule px-5 pt-4 pb-3.5 text-[15px] font-semibold">Operator</h2>
        <dl>
          <Row label="Name" testId="setting-name">{org.name}</Row>
          <Row label="Status">{STATUS_WORDS[org.status] ?? org.status}</Row>
          <Row label="Country">{COUNTRY[org.country] ?? org.country}</Row>
          <Row label="Province">{org.province ?? <span className="text-ink-3">Not recorded</span>}</Row>
          <Row label="Licensing board">{org.licensingBoard ?? <span className="text-ink-3">Not recorded</span>}</Row>
          <Row label="Licence number" testId="setting-licence"><span className="font-mono">{org.licenceNumber ?? ""}</span></Row>
          <Row label="Licence checked">
            {org.licenceCheckedAt ? (
              <>
                {formatDateTime(org.licenceCheckedAt)}, by {org.licenceCheckedBy}.
                <span className="mt-0.5 block text-[13px] text-ink-2">{org.licenceCheckNote}</span>
              </>
            ) : (
              <span className="font-medium">Not yet</span>
            )}
          </Row>
          <Row label="Time zone">{org.timezone}</Row>
          <Row label="Currency">{CURRENCY[org.currency] ?? org.currency}</Row>
        </dl>
      </section>
      <section className="rounded-panel border border-rule bg-sheet" aria-labelledby="promo-title" data-testid="promo-settings">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 id="promo-title" className="text-[15px] font-semibold">What {org.name} promotes</h2>
          <p className="max-w-[720px] text-[13px] text-ink-2">
            A promotional list can be built only for a product switched on here, and a player who plays nothing switched on is
            held back from every list. Protection covers every product, whatever is switched on. Casino products and virtual
            sports need the platform owner&apos;s grant first, which waits on the attorney&apos;s answer on casino games.
          </p>
        </div>
        <ul>
          {PROMO_PRODUCTS.map((p) => {
            const on = promo.on.includes(p);
            const granted = promo.granted.includes(p);
            const request = asked.get(p) ?? null;
            const state = !needsGrant(p)
              ? on ? "Promoted" : "Not promoted"
              : granted
                ? on ? "Promoted. Granted by the platform owner" : "Granted by the platform owner. Not switched on"
                : request?.status === "pending"
                  ? `Asked by ${request.askedBy} on ${formatDateTime(request.askedAt)}. Waiting for the platform owner`
                  : request?.status === "declined"
                    ? `Declined by ${request.decidedBy}: ${request.decisionNote}`
                    : "Not promoted. Needs the platform owner's grant";
            return (
              <li key={p} className="grid gap-2 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[220px_minmax(0,1fr)_auto] rail:items-center rail:gap-4" data-testid="promo-product" data-product={p} data-on={on ? "true" : "false"}>
                <span className="font-medium">
                  {PRODUCT_LABEL[p]}
                  <span className="ml-2 text-[12px] font-normal text-ink-3">{GROUP_LABEL[GROUP_OF[p]]}</span>
                </span>
                <span className="text-[14px] text-ink-2" data-testid="promo-state">{state}</span>
                {!needsGrant(p) || granted ? (
                  <PromoSwitch product={p} label={PRODUCT_LABEL[p]} on={on} />
                ) : request?.status === "pending" ? (
                  <span className="text-[13px] text-ink-3">Asked</span>
                ) : (
                  <AskPromoteButton product={p} label={PRODUCT_LABEL[p]} />
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="rounded-panel border border-rule bg-sheet" aria-label="Signing in">
        <h2 className="border-b border-rule px-5 pt-4 pb-3.5 text-[15px] font-semibold">Signing in</h2>
        <dl>
          <Row label="Who may join">Only someone an operator admin invites, from Team.</Row>
          <Row label="Authenticator app">
            Asked of every {TWO_FACTOR_ROLES.filter((r) => r !== "platform_admin").map((r) => ROLE_LABEL[r].toLowerCase()).join(" and ")}, as well as a password.
          </Row>
          <Row label="Password">At least 12 characters. A forgotten password is reset from an emailed link that works once, for one hour.</Row>
        </dl>
      </section>
    </>
  );
}
