import { AlertTriangle, CheckCircle2, FileText, Scale } from 'lucide-react';
import type { LandingContent } from '../../data/landingContent';

interface CapabilitiesBentoProps {
  content: LandingContent['capabilities'];
}

const ICONS = {
  compliance: Scale,
  risk: AlertTriangle,
  audit: FileText,
} as const;

export function CapabilitiesBento({ content }: CapabilitiesBentoProps) {
  return (
    <section className="lp-section scroll-mt-20" id="capabilities">
      <div className="lp-inner">
        <div className="lp-section-head">
          <span className="lp-eyebrow">{content.eyebrow}</span>
          <h2>{content.title}</h2>
          <p className="lp-sub">{content.body}</p>
        </div>

        <div className="lp-bento-3">
          {content.cards.map((card) => {
            const Icon = ICONS[card.id];
            return (
              <article className="lp-card" key={card.id}>
                <div className={`lp-card-mini lp-card-mini--${card.id}`} aria-hidden="true">
                  <span className="lp-mini-tag">{card.previewTag}</span>
                  <span className="lp-mini-meta">{card.previewMeta}</span>
                </div>
                <div className="lp-card-head">
                  <span className="lp-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="lp-card-badge">{card.badge}</span>
                </div>
                <h3>{card.title}</h3>
                <p>{card.body}</p>
                <ul className="lp-card-list">
                  {card.items.map((item) => (
                    <li key={item}>
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
