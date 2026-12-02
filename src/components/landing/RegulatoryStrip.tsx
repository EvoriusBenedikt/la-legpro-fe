import { Scale } from 'lucide-react';
import type { LandingContent } from '../../data/landingContent';

interface RegulatoryStripProps {
  content: LandingContent['regulatory'];
}

export function RegulatoryStrip({ content }: RegulatoryStripProps) {
  return (
    <section className="lp-reg-strip" aria-label={content.label}>
      <div className="lp-inner lp-reg-strip-inner">
        <span className="lp-reg-strip-label">
          <Scale size={14} aria-hidden="true" />
          {content.label}
        </span>
        <div className="lp-reg-tags">
          {content.tags.map((tag) => (
            <span className="lp-reg-tag" key={tag}>
              {tag}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
