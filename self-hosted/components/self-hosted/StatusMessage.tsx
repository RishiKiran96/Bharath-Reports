// Shared status/error line for the self-hosted app slice.
// Keeps role/status + styling consistent across screens.
export function StatusMessage({ kind, children }: { kind: "status" | "alert"; children: React.ReactNode }) {
  const isError = kind === "alert";
  return (
    <p className={`field__hint${isError ? " field__hint--error" : ""}`} role={kind}>
      {children}
    </p>
  );
}
