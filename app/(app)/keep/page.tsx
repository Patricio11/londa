import type { Metadata } from "next";
import { ListScreen, type ListQuery } from "@/components/work/ListScreen";

export const metadata: Metadata = { title: "Keep" };

export default async function KeepPage({ searchParams }: { searchParams: Promise<ListQuery> }) {
  return <ListScreen list="keep" query={await searchParams} />;
}
