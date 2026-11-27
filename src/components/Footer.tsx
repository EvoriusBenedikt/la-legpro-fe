import { Mail } from 'lucide-react';
import { useStrings } from '../i18n';

/* Compact legal-app utility footer (distilled 2026-11-26): replaces the
   corporate marketing placeholder grid with a single scannable bar carrying
   copyright and direct support contact. */
export default function Footer() {
  const t = useStrings();

  return (
    <footer className="app-footer">
      <div className="footer-copyright-bar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <span className="app-footer-copyright">
          Copyright &copy; {new Date().getFullYear()} PT Aplikanusa Lintasarta
        </span>
        <span className="app-footer-copyright" style={{ display: 'inline-flex', alignItems: 'center', gap: '16px' }}>
          <span>{t.homeFooterRight}</span>
          <a
            href="mailto:support@lintasarta.co.id"
            className="footer-link"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', margin: 0 }}
          >
            <Mail size={14} aria-hidden="true" />
            support@lintasarta.co.id
          </a>
        </span>
      </div>
    </footer>
  );
}
