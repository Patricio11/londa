/** The first stop for a keyboard: past the rail and the top bar, straight to the screen. */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="no-print fixed top-2 left-2 z-50 -translate-y-[200%] rounded-panel border border-rule-strong bg-sheet px-4 py-2.5 font-medium text-ink focus:translate-y-0"
    >
      Skip to the screen
    </a>
  );
}
