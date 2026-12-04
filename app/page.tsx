import { redirect } from "next/navigation";
import { can } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";

// The landing page is built last, from real screens (Phase 9). Until then the Desk is home, and
// for the platform owner, who reads no operator's lists, the requests waiting for them.
export default async function Home() {
  const session = await getSession();
  redirect(session && can(session.member.roles, "platform.requests") && !can(session.member.roles, "desk.see") ? "/requests" : "/desk");
}
