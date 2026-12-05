import { Segmented } from "@/components/ui/Segmented";

/** The three parts of the platform owner's billing: who owes what, the plans, and Londa's own details. */
export function BillingTabs({ current }: { current: "operators" | "plans" | "londa" }) {
  return (
    <Segmented
      label="Billing"
      testId="billing-tabs"
      segments={[
        { label: "Operators and invoices", href: "/platform/billing", current: current === "operators" },
        { label: "Plans", href: "/platform/billing/plans", current: current === "plans" },
        { label: "Londa's details", href: "/platform/billing/londa", current: current === "londa" },
      ]}
    />
  );
}
