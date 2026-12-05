// The notices a breach calls for, drafted from the register entry. Drafts: the attorney checks
// the wording before the first is ever sent, and a person sends it, not Londa.
//
// Two notices, because Londa works on a bookmaker's records on its behalf:
//   1. Londa to the bookmaker, at once (POPIA section 21(2));
//   2. the bookmaker to the Information Regulator and to the people concerned (section 22), which
//      Londa drafts for it, with the four things section 22(5) asks a notice to carry.

import type { Breach, Step } from "@/lib/breach/breaches";
import { formatDateTime } from "@/lib/format";

const last = (steps: Step[], kind: Step["kind"]) => steps.filter((s) => s.kind === kind).at(-1);

export function noticeToOperator(b: Breach, steps: Step[], operatorName: string): string {
  const contained = last(steps, "contained");
  return `To: the information officer of ${operatorName}
From: Londa
Reference: ${b.ref}

We are writing to tell you, as we must under section 21(2) of the Protection of Personal Information Act, that we have reasonable grounds to believe that personal information we process for ${operatorName} was accessed or acquired by a person who was not authorised to.

What happened
${b.what}

When and how we found it
${formatDateTime(b.foundAt)}. ${b.foundHow}

What information was reached
${b.dataKinds}

How many people
${b.people}

What we have done
${contained ? `${formatDateTime(contained.doneAt)}: ${contained.note}` : "The way in is not yet confirmed shut. We will write again the moment it is."}

What you need to do
As the responsible party, ${operatorName} decides whether to notify the Information Regulator and the people concerned under section 22. A draft of that notice is attached for you to change as you see fit. We will give you whatever else you need to make it.

Londa holds players only under the codes your own files use. Matching a code to a person is done on your side.

Who to speak to at Londa
[name, telephone, email]
`;
}

export function noticeForRegulator(b: Breach, steps: Step[], operatorName: string): string {
  const contained = last(steps, "contained");
  return `DRAFT for ${operatorName} to send. Not sent by Londa.
Reference: ${b.ref}

Notification of a security compromise under section 22 of the Protection of Personal Information Act

Responsible party: ${operatorName}
Operator who processed the information on its behalf: Londa

What happened
${b.what}

When it was found
${formatDateTime(b.foundAt)}. ${b.foundHow}

The personal information involved
${b.dataKinds}

The number of people concerned
${b.people}

1. The possible consequences of the compromise (section 22(5)(a))
[to be written by ${operatorName} with Londa: what someone holding this information could do with it]

2. What has been done, and what will be done, about it (section 22(5)(b))
${contained ? contained.note : "[to be written once the way in is confirmed shut]"}

3. What the people concerned can do to protect themselves (section 22(5)(c))
[to be written by ${operatorName}]

4. Who accessed or acquired the information, if known (section 22(5)(d))
[the identity if it is known, or "not known"]

Contact at ${operatorName}
[the information officer's name, telephone, email]
`;
}
