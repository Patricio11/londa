import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import type { ReactNode } from "react";
import { SaveAiForm, SaveEmailForm, SwitchButton, TestButton } from "@/components/admin/IntegrationCards";
import { MakeBoxKeyButton, SaveBoxForm, SwitchBoxButton, TestBoxButton } from "@/components/admin/ConnectorSetup";
import { Disclosure } from "@/components/ui/Disclosure";
import { getBoxRow } from "@/lib/connectors/box";
import { db } from "@/db/client";
import { emailLog } from "@/db/schema";
import { DEFAULT_MODEL, envAiConfig } from "@/lib/ai/config";
import { formatDateTime } from "@/lib/format";
import { DEFAULT_FROM, getIntegration, type IntegrationRow } from "@/lib/integrations/store";
import { platformPage } from "@/lib/platform/page-guard";
import { secretsKeySet } from "@/lib/secrets";

export const metadata: Metadata = { title: "Integrations" };

const PANEL = "rounded-panel border border-rule bg-sheet";
const PROVIDER: Record<string, string> = { openai: "OpenAI", anthropic: "Anthropic (Claude)", resend: "Resend" };
const STATUS: Record<string, string> = { kept: "Kept, not sent", sent: "Sent", failed: "Failed" };

function Card({ title, testId, state, children }: { title: string; testId: string; state: ReactNode; children: ReactNode }) {
  return (
    <section className={`${PANEL} flex flex-col gap-4 px-5 py-4`} data-testid={testId}>
      <div className="flex flex-col gap-1">
        <h2 className="text-[17px] font-semibold">{title}</h2>
        <div className="text-[14px]" data-testid={`${testId}-state`}>{state}</div>
      </div>
      {children}
    </section>
  );
}

function Saved({ row }: { row: IntegrationRow }) {
  return (
    <ul className="flex flex-col gap-0.5 text-[13px] text-ink-2">
      <li>
        {PROVIDER[row.provider] ?? row.provider}, key ending <span className="font-mono text-ink">{row.secretHint}</span>. Saved by {row.updatedByLabel},{" "}
        {formatDateTime(row.updatedAt)}.
      </li>
      <li data-testid="last-test">
        {row.lastTestAt ? (
          <>
            Last test, {formatDateTime(row.lastTestAt)}: <span className={row.lastTestOk ? "text-ink" : "font-medium text-clay"}>{row.lastTestOk ? "worked" : "failed"}</span>. {row.lastTestMessage}
          </>
        ) : (
          "Not tested yet."
        )}
      </li>
    </ul>
  );
}

export default async function IntegrationsPage() {
  const page = await platformPage("platform.integrations", "Integrations");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const [ai, email, files, kept] = await Promise.all([
    getIntegration("ai"),
    getIntegration("email"),
    getBoxRow(),
    db.select().from(emailLog).orderBy(desc(emailLog.id)).limit(20),
  ]);
  const env = envAiConfig();
  const owner = page.session.user!.email;

  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        The services Londa calls. Each is set up here, tested with a real call, and switched on only after a test has worked. A
        key is kept encrypted and never shown again. Every change and every test is written to Londa&apos;s audit log, never the key.
      </p>
      {!secretsKeySet() ? (
        <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium">
          LONDA_SECRETS_KEY is not set in this environment, so no key can be saved. Set it to 32 random bytes in base64, then reload.
        </p>
      ) : null}

      <Card
        title="AI: plain-language filters"
        testId="card-ai"
        state={
          ai ? (
            ai.on ? `On. ${PROVIDER[ai.provider]} answers, with ${ai.settings.model}.` : "Off. No model answers, whatever an operator admin has switched on."
          ) : env && env.source === "environment" ? (
            `Not set up here. The key in the environment is used meanwhile: ${PROVIDER[env.provider]}, ${env.model}. Saving a key here replaces it.`
          ) : env?.source === "fake" ? (
            "Not set up here. This environment answers with the tests' stand-in."
          ) : (
            "Not set up. Plain-language filters are off for every operator."
          )
        }
      >
        <p className="max-w-[640px] text-[13px] text-ink-2">
          One model at a time. It is given a question and the list builder&apos;s fixed choices, never a player. An operator admin
          still switches the assistant on for their own operator, under Rules.
        </p>
        {ai ? <Saved row={ai} /> : null}
        <SaveAiForm provider={ai?.provider ?? "openai"} model={ai?.settings.model ?? DEFAULT_MODEL.openai} hasKey={Boolean(ai?.secretCipher)} />
        {ai?.secretCipher ? (
          <div className="flex flex-wrap items-start gap-3">
            <TestButton id="ai" label="Test" />
            <SwitchButton id="ai" on={ai.on} />
          </div>
        ) : null}
      </Card>

      <Card
        title="Email: Resend"
        testId="card-email"
        state={email?.on ? `On. Email is sent from ${email.settings.from}.` : "Off. Invitations and password links are kept below, not sent. Pass a link on yourself."}
      >
        <p className="max-w-[640px] text-[13px] text-ink-2">
          Sends invitations and password links. The Monday email arrives in Phase 14. Test sends one message to you, at {owner}.
        </p>
        {email ? <Saved row={email} /> : null}
        <SaveEmailForm from={email?.settings.from ?? DEFAULT_FROM} hasKey={Boolean(email?.secretCipher)} />
        {email?.secretCipher ? (
          <div className="flex flex-wrap items-start gap-3">
            <TestButton id="email" label={`Send a test to ${owner}`} />
            <SwitchButton id="email" on={email.on} />
          </div>
        ) : null}
      </Card>

      <Card
        title="Files box: where operators drop their files"
        testId="card-files"
        state={!files?.secretCipher ? "Not set up. No operator can be given a drop folder." : !files.settings.host ? "Londa's key is made. Start the box with it, then save where the box is." : files.on ? `On. Londa collects from ${files.settings.host}, port ${files.settings.port}.` : "Off. No drop folder is looked in, and none can be made."}
      >
        <p className="max-w-[640px] text-[13px] text-ink-2">
          A machine of Londa&apos;s own that runs nothing but SFTP (infra/files). Each operator&apos;s system signs in with its own key and sees one folder.
          Londa signs in with the key below to collect what was dropped and to make or remove an operator&apos;s folder. There is no password on it.
        </p>
        {files?.settings.publicKey ? (
          <div className="flex flex-col gap-1">
            <p className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase">Londa&apos;s public key, for the box&apos;s LONDA_PUBLIC_KEY</p>
            <p className="rounded-tag border border-rule bg-sheet-2 px-3 py-2 font-mono text-[13px] break-all" data-testid="box-public-key">{files.settings.publicKey}</p>
            <p className="text-[13px] text-ink-2">Public: it opens nothing by itself. The private half is kept encrypted here and never shown.</p>
          </div>
        ) : (
          <MakeBoxKeyButton />
        )}
        {files?.secretCipher ? (
          <>
            {files.settings.host ? (
              <ul className="flex flex-col gap-0.5 text-[13px] text-ink-2">
                <li>Saved by {files.updatedByLabel}, {formatDateTime(files.updatedAt)}.</li>
                <li data-testid="box-last-test">
                  {files.lastTestAt ? (
                    <>
                      Last test, {formatDateTime(files.lastTestAt)}: <span className={files.lastTestOk ? "text-ink" : "font-medium text-clay"}>{files.lastTestOk ? "worked" : "failed"}</span>. {files.lastTestMessage}
                    </>
                  ) : (
                    "Not tested yet."
                  )}
                </li>
              </ul>
            ) : null}
            <SaveBoxForm host={files.settings.host ?? ""} port={files.settings.port ?? "2222"} hostKey={files.settings.hostKey ?? ""} />
            {files.settings.host ? (
              <div className="flex flex-wrap items-start gap-3">
                <TestBoxButton />
                <SwitchBoxButton on={files.on} />
              </div>
            ) : null}
          </>
        ) : null}
      </Card>

      <section className={`${PANEL} overflow-hidden`} aria-label="Email written">
        <div className="border-b border-rule px-5 pt-4 pb-3.5">
          <h2 className="text-[15px] font-semibold">Email written</h2>
          <p className="text-[13px] text-ink-2">
            The newest twenty. A message kept and not sent can be opened here, so its link can be passed on by hand. A sent one cannot.
          </p>
        </div>
        {kept.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">No email has been written yet.</p>
        ) : (
          <ul className="flex flex-col" data-testid="email-log">
            {kept.map((m) => (
              <li key={m.id} className="flex flex-col gap-1 border-b border-rule px-5 py-3 last:border-b-0" data-email={m.to} data-status={m.status}>
                <p>
                  <span className="font-medium">{m.subject}</span> <span className="text-ink-2">to {m.to}</span>
                </p>
                <p className="text-[13px] text-ink-3">
                  {formatDateTime(m.createdAt)}. {STATUS[m.status] ?? m.status}
                  {m.error ? `: ${m.error}` : "."}
                </p>
                {m.status === "kept" ? (
                  <Disclosure summary="Open the message">
                    <pre className="font-mono text-[13px] break-words whitespace-pre-wrap" data-testid="kept-body">{m.body}</pre>
                  </Disclosure>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
