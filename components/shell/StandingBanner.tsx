import Link from "next/link";

/**
 * Shown on every screen of an operator that is read-only: why, and what still works. It cannot be
 * dismissed. Only the platform owner ends it.
 */
export function ReadOnlyBanner({ reason, admin }: { reason: string; admin: boolean }) {
  return (
    <div role="note" aria-label="Read-only" data-testid="read-only-banner" className="border-b border-rule-strong bg-ochre-soft px-4 py-2.5 desk:px-6 print:hidden">
      <p className="text-[13px]">
        <span className="font-semibold">Londa is read-only.</span> {reason}
        <span className="block text-ink-2">
          Everything here can still be read and downloaded, and nothing is deleted. Nothing new can be imported, built, recorded or changed.{" "}
          {admin ? (
            <Link href="/billing" className="text-blue underline underline-offset-2">
              Where you stand
            </Link>
          ) : (
            "Your operator admin knows more."
          )}
        </span>
      </p>
    </div>
  );
}

/** For an operator's admins, through the last two weeks of a pilot: when it ends, on every screen, so nobody is surprised. */
export function PilotBanner({ words }: { words: string }) {
  return (
    <div role="note" aria-label="Pilot" data-testid="pilot-banner" className="border-b border-rule bg-sheet-2 px-4 py-2 desk:px-6 print:hidden">
      <p className="text-[13px]">
        {words}{" "}
        <Link href="/billing" className="text-blue underline underline-offset-2">
          What happens then
        </Link>
      </p>
    </div>
  );
}
