import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../store.ts';

export default function Panel({ title, subtitle, actions, children, testId, wide, onBack }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; testId: string; wide?: boolean; onBack?: ReactNode }) {
  const setPanel = useStore((s) => s.setPanel);
  return (
    <section className={`panel${wide ? ' panel--wide' : ''}`} data-testid={testId}>
      <header className="panel__header">
        {onBack}
        <div className="panel__heading">
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="panel__actions">
          {actions}
          <button className="icon-btn" onClick={() => setPanel(null)} aria-label="Fermer le panneau"><X size={18} /></button>
        </div>
      </header>
      <div className="panel__body">{children}</div>
    </section>
  );
}
