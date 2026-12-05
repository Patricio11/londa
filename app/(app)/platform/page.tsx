import { redirect } from "next/navigation";

export default function PlatformHome(): never {
  redirect("/platform/overview");
}
