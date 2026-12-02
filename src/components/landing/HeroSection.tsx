import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, FileText, Sparkles } from 'lucide-react';
import type { LandingContent } from '../../data/landingContent';

interface HeroSectionProps {
  content: LandingContent['hero'];
}

export function HeroSection({ content }: HeroSectionProps) {
  return (
    <section className="lp-hero">
      <div className="lp-inner">
        <div className="lp-hero-grid">
          <div>
            <span className="lp-eyebrow">
              <Sparkles size={13} aria-hidden="true" />
              {content.eyebrow}
            </span>
            <h1>
              {content.title} <span className="lp-accent">{content.titleAccent}</span>.
            </h1>
            <p className="lp-lede">{content.lede}</p>
            <div className="lp-cta-row">
              <a href="#demo" className="lp-btn lp-btn-primary">
                {content.ctaPrimary} <ArrowRight size={16} aria-hidden="true" />
              </a>
              <Link to="/login" className="lp-btn lp-btn-ghost">
                {content.ctaSecondary}
              </Link>
            </div>
            <p className="lp-trustline">{content.trustline}</p>
          </div>

          <div className="lp-hero-frame-wrap">
            <div className="lp-callout lp-callout--top" aria-hidden="true">
              <CheckCircle2 size={13} />
              <span>{content.calloutRefs}</span>
            </div>

            <div className="lp-hero-frame" aria-hidden="true">
              <div className="lp-browser-bar">
                <span className="lp-dot" />
                <span className="lp-dot" />
                <span className="lp-dot" />
              </div>

              <div className="lp-preview-3pane">
                <div className="lp-pane-refs">
                  <div className="lp-pane-title">References</div>
                  <div className="lp-ref-row is-on">
                    <span className="lp-ref-dot" />
                    <span className="lp-ref-text">UU PDP 27/2022</span>
                  </div>
                  <div className="lp-ref-row is-on">
                    <span className="lp-ref-dot" />
                    <span className="lp-ref-text">POJK 10/2022</span>
                  </div>
                  <div className="lp-ref-row is-on">
                    <span className="lp-ref-dot" />
                    <span className="lp-ref-text">SOP_Pengadaan_v4</span>
                  </div>
                  <div className="lp-ref-row">
                    <span className="lp-ref-dot" />
                    <span className="lp-ref-text">SE_Internal_IT</span>
                  </div>
                </div>

                <div className="lp-pane-doc">
                  <div className="lp-pane-doc-head">
                    <FileText size={13} />
                    <span>PKS_Cloud_Nusantara_2026.pdf</span>
                  </div>
                  <div className="lp-doc-clause lp-doc-clause--ok">
                    <span className="lp-badge lp-badge--ok">Compliant</span>
                    <p>Clause 8.2 — Data processing consent & retention window</p>
                  </div>
                  <div className="lp-doc-clause lp-doc-clause--warn">
                    <span className="lp-badge lp-badge--warn">At Risk</span>
                    <p>Clause 11.4 — Uncapped SLA penalty without force majeure</p>
                  </div>
                  <div className="lp-doc-clause lp-doc-clause--bad">
                    <span className="lp-badge lp-badge--bad">Fatal</span>
                    <p>Missing mandatory cross-border transfer safeguard</p>
                  </div>
                </div>

                <div className="lp-pane-drawer">
                  <div className="lp-pane-title">Analysis Result</div>
                  <div className="lp-cite-box">
                    <b>UU PDP Art. 20 & 56</b>
                    <span>Transfer luar negeri wajib memiliki tingkat pelindungan setara.</span>
                  </div>
                  <div className="lp-cite-box">
                    <b>SOP Pengadaan §4.3</b>
                    <span>Batas tanggung jawab maksimal 12 bulan nilai kontrak.</span>
                  </div>
                </div>
              </div>

            </div>

            <div className="lp-callout lp-callout--bottom" aria-hidden="true">
              <Sparkles size={13} />
              <span>{content.calloutPasal}</span>
            </div>
          </div>
        </div>

        <div className="lp-stats-bar">
          {content.stats.map((stat) => (
            <div className="lp-stat-item" key={stat.label}>
              <b>{stat.value}</b>
              <span>{stat.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
