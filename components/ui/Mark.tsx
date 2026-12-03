/** The mark: a ruled square, one line struck through, a dot in the margin. Ink on paper. */
export function Mark({ size = 26, label = "Londa" }: { size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={label} className="shrink-0">
      <rect x="1.5" y="1.5" width="29" height="29" rx="3" fill="var(--sheet)" stroke="var(--ink)" strokeWidth="1.5" />
      <line x1="10" y1="2" x2="10" y2="30" stroke="var(--ink)" strokeWidth="1" />
      <line x1="14" y1="9.5" x2="26" y2="9.5" stroke="var(--ink)" strokeWidth="3" />
      <line x1="14" y1="16" x2="24" y2="16" stroke="var(--rule-strong)" strokeWidth="3" />
      <line x1="12.5" y1="16" x2="27" y2="16" stroke="var(--ink)" strokeWidth="1.25" />
      <line x1="14" y1="22.5" x2="22" y2="22.5" stroke="var(--ink)" strokeWidth="3" />
      <circle cx="5.8" cy="16" r="2" fill="var(--lock)" />
    </svg>
  );
}
