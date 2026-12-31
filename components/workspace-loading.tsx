import { Layers } from "lucide-react";

export function WorkspaceLoading() {
  return <div className="workspace-loading" role="status" aria-label="Opening your workspace">
    <div className="loading-brand"><span className="brand-mark"><Layers size={27} /></span><strong>tallyday</strong></div>
    <p>Opening your workspace…</p>
    <div className="loading-preview" aria-hidden="true"><div /><div /><div /></div>
  </div>;
}
