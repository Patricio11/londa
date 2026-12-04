import { redirect } from "next/navigation";
import { homeFor } from "@/lib/home";
import { getGate } from "@/lib/session";

// After signing in, accepting an invitation or moving operator: sends the person to the right place.
export default async function Go() {
  const gate = await getGate();
  if (gate.kind === "signed_out") redirect("/sign-in");
  if (gate.kind === "needs_two_factor") redirect("/account/security");
  if (gate.kind !== "ok") redirect("/desk");
  redirect(homeFor(gate.session));
}
