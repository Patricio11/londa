import type { ReactNode } from "react";

/**
 * Holds back every control inside it: buttons, fields and switches are switched off by the
 * browser itself, so none can be used, and links still work. For a screen a read-only operator
 * may read and not change. The banner at the top of every screen says why.
 */
export function Hold({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <fieldset disabled className="contents" data-testid="held" aria-label="Read-only">
      {children}
    </fieldset>
  );
}
