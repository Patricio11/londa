import { Segmented } from "@/components/ui/Segmented";

/** The three parts of the platform owner's pilots: each operator's pilot, the mappings kept as templates, and wording in more languages. */
export function PilotTabs({ current }: { current: "pilots" | "templates" | "wording" }) {
  return (
    <Segmented
      label="Pilots"
      testId="pilot-tabs"
      segments={[
        { label: "Pilots", href: "/platform/pilots", current: current === "pilots" },
        { label: "Mapping templates", href: "/platform/pilots/templates", current: current === "templates" },
        { label: "Message wording", href: "/platform/pilots/wording", current: current === "wording" },
      ]}
    />
  );
}
