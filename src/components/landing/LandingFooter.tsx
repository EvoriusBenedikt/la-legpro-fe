import { Link } from 'react-router-dom';
import type { LandingContent } from '../../data/landingContent';

interface LandingFooterProps {
  nav: LandingContent['nav'];
  footer: LandingContent['footer'];
}

export function LandingFooter({ nav, footer }: LandingFooterProps) {
  return (
    <footer className="lp-footer">
      <div className="lp-inner lp-footer-row">
        <Link to="/" className="lp-brand" aria-label="Legal Analyzer">
          <img src="/LegalAnalyzerLogo.png" alt="" className="lp-brand-logo" width={30} height={30} />
          <span className="la-wordmark">
            <span className="la-wordmark-top">LEGAL</span>
            <span className="la-wordmark-bottom">ANALYZER</span>
          </span>
        </Link>

        <div className="lp-footer-meta">
          <span>{footer.tagline}</span>
          <small>{footer.copyright}</small>
        </div>

        <nav aria-label="Footer">
          <a href="#capabilities">{nav.capabilities}</a>
          <a href="#product">{nav.product}</a>
          <a href="#security">{nav.security}</a>
          <a href="#faq">{nav.faq}</a>
          <a href="#demo">{nav.requestDemo}</a>
          <Link to="/login">{nav.signIn}</Link>
        </nav>
      </div>
    </footer>
  );
}
