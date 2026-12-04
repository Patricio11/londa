import { ListSkeleton } from "@/components/ui/Skeletons";

/** Most screens are lists. The Desk, the player page and the documents have their own. */
export default function Loading() {
  return <ListSkeleton />;
}
