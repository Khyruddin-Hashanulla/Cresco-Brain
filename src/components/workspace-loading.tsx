import BrandLogo from "@/components/brand-logo";

type WorkspaceLoadingProps = {
  message?: string;
};

export function WorkspaceLoading({ message = "Connecting to your ledger" }: WorkspaceLoadingProps) {
  return (
    <main className="workspace-loading" role="status" aria-live="polite" aria-label={message}>
      <div className="workspace-loading-glow workspace-loading-glow-one" aria-hidden="true" />
      <div className="workspace-loading-glow workspace-loading-glow-two" aria-hidden="true" />
      <section className="workspace-loading-card">
        <div className="workspace-loading-brand">
          <span className="workspace-loading-logo"><BrandLogo variant="dark" compact height={60} /></span>
          <span><strong>Cresco Brain</strong><small>BUSINESS WORKSPACE</small></span>
        </div>
        <div className="workspace-loading-divider" />
        <div className="workspace-loading-progress" aria-hidden="true"><span /></div>
        <p className="workspace-loading-eyebrow"><i /> WORKSPACE CONNECTION</p>
        <h1>Getting your workspace ready</h1>
        <p className="workspace-loading-message">{message}…</p>
        <p className="workspace-loading-footnote">Preparing your business records and dashboard</p>
      </section>
      <div className="workspace-loading-footer"><span className="workspace-loading-footer-dot" /> SECURE BUSINESS WORKSPACE</div>
    </main>
  );
}
