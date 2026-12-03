import { LinkButton } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-[720px] p-6">
      <BlockedState title="There is no page at this address" action={<LinkButton href="/desk">Go to the Desk</LinkButton>}>
        The link may be out of date, or the address may have been typed wrongly.
      </BlockedState>
    </main>
  );
}
