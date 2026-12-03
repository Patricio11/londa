import { Skeleton } from "@/components/ui/State";

/** A skeleton that matches the Desk: one strip, then two trays. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <Skeleton className="h-[72px] w-full" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(440px,100%),1fr))] gap-6">
        <Skeleton className="h-[160px]" />
        <Skeleton className="h-[160px]" />
      </div>
    </div>
  );
}
