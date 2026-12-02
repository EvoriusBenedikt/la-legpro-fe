import { Link } from 'react-router-dom';
import type { LandingContent, LandingLocale } from '../../data/landingContent';

interface LandingNavbarProps {
  content: LandingContent['nav'];
  locale: LandingLocale;
  onLocaleChange: (next: LandingLocale) => void;
}

export function LandingNavbar({ content, locale, onLocaleChange }: LandingNavbarProps) {
  return (
    <header className="lp-nav">
      <div className="lp-inner lp-nav-row">
        <Link to="/" className="lp-brand" aria-label="Legal Analyzer">
          <img src="/LegalAnalyzerLogo.png" alt="" className="lp-brand-logo" width={40} height={40} />
          <span className="la-wordmark">
            <span className="la-wordmark-top">LEGAL</span>
            <span className="la-wordmark-bottom">ANALYZER</span>
          </span>
        </Link>

        <nav className="lp-links" aria-label="Primary">
          <a href="#capabilities">{content.capabilities}</a>
          <a href="#product">{content.product}</a>
          <a href="#how">{content.how}</a>
          <a href="#security">{content.security}</a>
          <a href="#faq">{content.faq}</a>
        </nav>

        <div className="lp-nav-actions">
          <div className="lp-lang-pill" role="group" aria-label={content.langAria}>
            <span
              className="lp-lang-thumb"
              style={{ transform: locale === 'en' ? 'translateX(100%)' : 'translateX(0)' }}
              aria-hidden="true"
            />
            <button
              type="button"
              className={`lp-lang-opt${locale === 'id' ? ' is-active' : ''}`}
              aria-pressed={locale === 'id'}
              onClick={() => onLocaleChange('id')}
            >
              ID
            </button>
            <button
              type="button"
              className={`lp-lang-opt${locale === 'en' ? ' is-active' : ''}`}
              aria-pressed={locale === 'en'}
              onClick={() => onLocaleChange('en')}
            >
              EN
            </button>
          </div>

          <Link to="/login" className="lp-btn lp-btn-ghost lp-btn-sm">
            {content.signIn}
          </Link>
          <a href="#demo" className="lp-btn lp-btn-primary lp-btn-sm">
            {content.requestDemo}
          </a>
        </div>
      </div>
    </header>
  );
}
