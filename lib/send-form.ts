import { startTransition, type FormEvent } from "react";

/**
 * Sends a form to a server action from onSubmit, so the page keeps what the person typed when the
 * answer is a problem to fix. Given as the form's action instead, React clears every field.
 */
export function sendWith(submit: (form: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => submit(form));
  };
}
