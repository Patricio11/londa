import { signOutAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/Button";

/** A form, so it works before any script has loaded. */
export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <Button type="submit" variant="secondary" size="sm" data-testid="sign-out">
        Sign out
      </Button>
    </form>
  );
}
