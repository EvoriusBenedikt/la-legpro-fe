import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useSlidingIndicator } from '../../hooks/useSlidingIndicator';
import type { LandingContent, TeaserTab } from '../../data/landingContent';

interface ProductTeaserTabsProps {
  content: LandingContent['teaser'];
}

export function ProductTeaserTabs({ content }: ProductTeaserTabsProps) {
  const [activeTab, setActiveTab] = useState<TeaserTab['id']>('workspace');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const { indicator, registerRef } = useSlidingIndicator<TeaserTab['id']>(activeTab, [content]);

  const current = content.tabs.find((tab) => tab.id === activeTab) ?? content.tabs[0];

  // Preload inactive tab images after initial mount so switching feels instant
  useEffect(() => {
    const preload = () => {
      content.tabs.forEach((tab) => {
        if (tab.id === activeTab) return;
        const img = new Image();
        img.src = tab.imageSrc;
      });
    };
    const timer = window.setTimeout(preload, 600);
    return () => window.clearTimeout(timer);
  }, [content.tabs, activeTab]);

  return (
    <section className="lp-section alt scroll-mt-20" id="product">
      <div className="lp-inner">
        <div className="lp-section-head">
          <span className="lp-eyebrow">{content.eyebrow}</span>
          <h2>{content.title}</h2>
          <p className="lp-sub">{content.body}</p>
        </div>

        <div className="lp-teaser-tabs" role="tablist" aria-label={content.title}>
          <span
            className="lp-teaser-slider"
            style={{
              transform: `translateX(${indicator.left}px)`,
              width: indicator.width,
              opacity: indicator.ready ? 1 : 0,
            }}
            aria-hidden="true"
          />
          {content.tabs.map((tab) => (
            <button
              key={tab.id}
              ref={registerRef(tab.id)}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`lp-teaser-tab${activeTab === tab.id ? ' is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div key={current.id} className="lp-teaser-frame animate-preview-fade" role="tabpanel">
          <div className="lp-teaser-info">
            <p className="lp-teaser-caption">{current.caption}</p>
            <ul className="lp-teaser-bullets">
              {current.bullets.map((b) => (
                <li key={b}>
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lp-teaser-media">
            {!imgErrors[current.id] ? (
              <img
                src={current.imageSrc}
                alt={current.imageAlt}
                width={1024}
                height={460}
                loading="lazy"
                onError={() => setImgErrors((prev) => ({ ...prev, [current.id]: true }))}
              />
            ) : (
              <div className="lp-teaser-fallback" aria-label={current.imageAlt}>
                <div className="lp-fallback-bar">
                  <span className="lp-dot" />
                  <span className="lp-dot" />
                  <span className="lp-dot" />
                  <span>{current.label}</span>
                </div>
                <p className="lp-fallback-sub">{current.caption}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
