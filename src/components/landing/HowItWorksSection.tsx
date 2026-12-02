import { ArrowRight, Download, Eye, Search, Upload } from 'lucide-react';
import type { LandingContent } from '../../data/landingContent';

interface HowItWorksSectionProps {
  content: LandingContent['how'];
}

const STEP_ICONS = [Upload, Search, Eye, Download] as const;

export function HowItWorksSection({ content }: HowItWorksSectionProps) {
  return (
    <section className="lp-section scroll-mt-20" id="how">
      <div className="lp-inner">
        <div className="lp-section-head">
          <span className="lp-eyebrow">{content.eyebrow}</span>
          <h2>{content.title}</h2>
          <p className="lp-sub">{content.body}</p>
        </div>

        <div className="lp-steps">
          {content.steps.map((step, idx) => {
            const Icon = STEP_ICONS[idx] ?? Upload;
            return (
              <div className="lp-step" key={step.num}>
                <div className="lp-step-top">
                  <span className="lp-step-num">{step.num}</span>
                  {idx < content.steps.length - 1 && (
                    <ArrowRight size={15} className="lp-step-arrow" aria-hidden="true" />
                  )}
                </div>
                <h3>
                  <Icon size={16} aria-hidden="true" />
                  <span>{step.title}</span>
                </h3>
                <p>{step.body}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
