import { Building2, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import type { LandingContent } from '../../data/landingContent';

interface ImpactComparisonProps {
  content: LandingContent['impact'];
}

const IMPACT_ICONS = {
  vendor: Building2,
  policy: ShieldCheck,
  audit: CheckCircle2,
} as const;

export function ImpactComparison({ content }: ImpactComparisonProps) {
  return (
    <section className="lp-section alt scroll-mt-20" id="results">
      <div className="lp-inner">
        <div className="lp-section-head">
          <span className="lp-eyebrow">{content.eyebrow}</span>
          <h2>{content.title}</h2>
          <p className="lp-sub">{content.body}</p>
        </div>

        <div className="lp-compare-grid">
          <div className="lp-compare-col lp-compare-col--manual">
            <div className="lp-compare-head">
              <XCircle size={16} aria-hidden="true" />
              <span>{content.manualHeader}</span>
            </div>
            {content.rows.map((row) => (
              <div className="lp-compare-row" key={row.aspect}>
                <b>{row.aspect}</b>
                <span>{row.manual}</span>
              </div>
            ))}
          </div>

          <div className="lp-compare-col lp-compare-col--app">
            <div className="lp-compare-head">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{content.appHeader}</span>
            </div>
            {content.rows.map((row) => (
              <div className="lp-compare-row" key={row.aspect}>
                <b>{row.aspect}</b>
                <span>{row.withApp}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lp-bento-3 lp-impact-cards">
          {content.cards.map((card) => {
            const Icon = IMPACT_ICONS[card.id];
            return (
              <article className="lp-card" key={card.id}>
                <div className="lp-card-head">
                  <span className="lp-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="lp-card-badge">{card.metric}</span>
                </div>
                <h3>{card.title}</h3>
                <p>{card.body}</p>
              </article>
            );
          })}
        </div>

        <p className="lp-fineprint">{content.fineprint}</p>
      </div>
    </section>
  );
}
