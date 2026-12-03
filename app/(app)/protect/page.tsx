import type { Metadata } from "next";
import { ListScreen, type ListQuery } from "@/components/work/ListScreen";

export const metadata: Metadata = { title: "Protect" };

export default async function ProtectPage({ searchParams }: { searchParams: Promise<ListQuery> }) {
  return <ListScreen list="protect" query={await searchParams} />;
}
