"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, type SelectOption } from "@/components/ui/Select";

export interface FilterSpec {
  /** The name in the address: ?level=concern */
  name: string;
  label: string;
  /** The first option is "all of them" and clears the filter. */
  options: readonly SelectOption[];
}

/** Filters live in the address, so a filtered list can be shared and the back button undoes one. */
export function FilterBar({ filters }: { filters: readonly FilterSpec[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const set = (name: string, value: string, clears: string) => {
    const next = new URLSearchParams(params);
    if (value === clears) next.delete(name);
    else next.set(name, value);
    next.delete("page");
    const text = next.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  };
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-3 print:hidden" data-testid="filters">
      {filters.map((f) => {
        const all = f.options[0]!.value;
        return (
          <Select
            key={f.name}
            label={f.label}
            options={f.options}
            value={params.get(f.name) ?? all}
            onValueChange={(value) => set(f.name, value, all)}
            testId={`filter-${f.name}`}
          />
        );
      })}
    </div>
  );
}
