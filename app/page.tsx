import { redirect } from "next/navigation";

// The landing page is built last, from real screens (Phase 9). Until then the Desk is home.
export default function Home() {
  redirect("/desk");
}
