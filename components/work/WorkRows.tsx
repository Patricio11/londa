import { PlayerRow, RowList } from "@/components/work/PlayerRow";
import { MarkContactedButton, OwnerControl, RecordActionButton, type OwnerOption } from "@/components/work/RowActions";
import { CONTACT_CHANNEL_LABEL, PROTECT_STATUS_LABEL, type ContactChannel } from "@/lib/work/kinds";
import type { RowView } from "@/lib/work/view";

export interface RowPowers {
  /** May open a player page. A viewer may not, so rows are plain text. */
  openPlayers: boolean;
  workKeep: boolean;
  workProtect: boolean;
  /** People who can own a Keep row and a Protect row. */
  keepOwners: readonly OwnerOption[];
  protectOwners: readonly OwnerOption[];
  /** True when the week shown is the newest one. Work is recorded on the newest week only. */
  current: boolean;
}

/** Rows of one list, each with the one thing that can be done about it. */
export function WorkRows({ rows, weekId, weekQuery, powers, label }: { rows: readonly RowView[]; weekId: string; weekQuery: string; powers: RowPowers; label: string }) {
  return (
    <RowList label={label}>
      {rows.map((row) => {
        const mayWork = powers.current && (row.list === "keep" ? powers.workKeep : powers.workProtect);
        const owners = mayWork ? (row.list === "keep" ? powers.keepOwners : powers.protectOwners) : [];
        let action = null;
        if (row.list === "keep") {
          if (row.notPromoted) action = <span className="text-[13px] font-medium" data-testid="not-promoted" title="This player plays only products the operator does not promote, such as casino games.">Plays nothing promoted</span>;
          else if (row.comparison) action = <span className="text-[13px] text-ink-2" data-testid="comparison">Comparison group</span>;
          else if (row.noConsent) action = <span className="text-[13px] font-medium" data-testid="no-consent">No marketing consent</span>;
          else if (row.contacted) {
            action = (
              <span className="text-[13px] text-ink-2" data-testid="contacted">
                Contacted by {CONTACT_CHANNEL_LABEL[row.contacted.channel as ContactChannel] ?? row.contacted.channel}
              </span>
            );
          } else if (mayWork) action = <MarkContactedButton weekId={weekId} code={row.code} />;
        } else {
          const status = <span className="text-[13px] text-ink-2" data-testid="status">{PROTECT_STATUS_LABEL[row.status]}</span>;
          action = mayWork ? (
            <span className="flex items-center gap-3">
              {row.actionCount > 0 ? status : null}
              <RecordActionButton weekId={weekId} code={row.code} />
            </span>
          ) : (
            status
          );
        }
        return (
          <PlayerRow
            key={`${row.list}-${row.code}`}
            row={row}
            href={powers.openPlayers ? `/players/${encodeURIComponent(row.code)}${weekQuery}` : null}
            owner={<OwnerControl weekId={weekId} code={row.code} list={row.list} owner={row.owner} options={owners} />}
            action={action}
          />
        );
      })}
    </RowList>
  );
}
