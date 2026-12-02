import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { LandingContent } from '../../data/landingContent';

interface FaqAccordionProps {
  content: LandingContent['faq'];
}

export function FaqAccordion({ content }: FaqAccordionProps) {
  const [openId, setOpenId] = useState<string | null>(content.items[0]?.id ?? null);

  return (
    <section className="lp-section alt scroll-mt-20" id="faq">
      <div className="lp-inner lp-faq-wrap">
        <div className="lp-section-head lp-section-head--center">
          <span className="lp-eyebrow">{content.eyebrow}</span>
          <h2>{content.title}</h2>
          <p className="lp-sub">{content.body}</p>
        </div>

        <div className="lp-faq-list">
          {content.items.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div className={`lp-faq-item${isOpen ? ' is-open' : ''}`} key={item.id}>
                <button
                  type="button"
                  className="lp-faq-q"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                >
                  <span>{item.question}</span>
                  <Plus size={17} className="lp-faq-icon" aria-hidden="true" />
                </button>
                <div className="lp-faq-a-wrap">
                  <div className="lp-faq-a-inner">
                    <p>{item.answer}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
