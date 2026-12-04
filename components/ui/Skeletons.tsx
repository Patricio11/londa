import { Skeleton } from "@/components/ui/State";

// Loading: a skeleton that matches the screen it stands in for (DESIGN.md 9), so nothing jumps
// when the figures arrive. Each is announced once as loading and is otherwise hidden from readers.

function Busy({ children }: { children: React.ReactNode }) {
  return (
    <div aria-busy="true" aria-label="Loading" role="status" className="flex flex-col gap-6" data-testid="skeleton">
      {children}
    </div>
  );
}

/** The Desk: the ledger strip, then two trays side by side. */
export function DeskSkeleton() {
  return (
    <Busy>
      <Skeleton className="h-[72px] w-full" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(440px,100%),1fr))] gap-6">
        <Skeleton className="h-[160px]" />
        <Skeleton className="h-[160px]" />
      </div>
    </Busy>
  );
}

/** A list screen: a line of words, the filters, then rows. */
export function ListSkeleton() {
  return (
    <Busy>
      <Skeleton className="h-10 w-[180px]" />
      <Skeleton className="h-5 w-full max-w-[640px]" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-3">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[62px]" />)}
      </div>
      <div className="flex flex-col gap-px overflow-hidden rounded-panel border border-rule">
        {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[76px] rounded-none" />)}
      </div>
    </Busy>
  );
}

/** A player's page: the head, the reasons, then the trace. */
export function PlayerSkeleton() {
  return (
    <Busy>
      <Skeleton className="h-[120px] w-full" />
      <Skeleton className="h-[96px] w-full" />
      <Skeleton className="h-[420px] w-full" />
    </Busy>
  );
}

/** A document: the controls above it, then the sheet. */
export function DocumentSkeleton() {
  return (
    <Busy>
      <Skeleton className="h-10 w-[240px]" />
      <Skeleton className="mx-auto aspect-[210/297] w-full max-w-[794px]" />
    </Busy>
  );
}
