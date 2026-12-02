import { useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import api from '../../services/api';
import { TEAM_SIZES, type LandingContent } from '../../data/landingContent';

interface DemoRequestSectionProps {
  content: LandingContent['demo'];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function DemoRequestSection({ content }: DemoRequestSectionProps) {
  const [name, setName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [company, setCompany] = useState('');
  const [teamSize, setTeamSize] = useState<string>(TEAM_SIZES[1]);
  const [website, setWebsite] = useState(''); // hidden honeypot
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitFailed, setSubmitFailed] = useState(false);
  const [submitted, setSubmitted] = useState<{ company: string; email: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setErrorMsg('');
    setSubmitFailed(false);

    const trimmedName = name.trim();
    const trimmedEmail = workEmail.trim();
    const trimmedCompany = company.trim();

    if (!trimmedName || !trimmedEmail || !trimmedCompany) {
      setErrorMsg(content.errRequired);
      return;
    }
    if (!EMAIL_RE.test(trimmedEmail)) {
      setErrorMsg(content.errInvalidEmail);
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/api/public/demo-request', {
        full_name: trimmedName,
        work_email: trimmedEmail,
        company: trimmedCompany,
        team_size: teamSize,
        website,
      });
      setSubmitted({ company: trimmedCompany, email: trimmedEmail });
    } catch {
      setSubmitFailed(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="lp-section scroll-mt-20" id="demo">
      <div className="lp-inner lp-demo-grid">
        <div>
          <span className="lp-eyebrow">{content.eyebrow}</span>
          <h2>{content.title}</h2>
          <p className="lp-sub">{content.body}</p>
          <ul className="lp-demo-checks">
            {content.highlights.map((item) => (
              <li key={item}>
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lp-form">
          {submitted ? (
            <div className="lp-form-ok" role="status">
              <CheckCircle2 size={22} aria-hidden="true" />
              <div>
                <b>{content.successTitle}</b>
                <p>
                  {content.successBody
                    .replace('{company}', submitted.company)
                    .replace('{email}', submitted.email)}
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              {/* Hidden honeypot for bot spam */}
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="lp-honeypot"
              />

              <div className="lp-field">
                <label htmlFor="lp-name">{content.fullNameLabel}</label>
                <input
                  id="lp-name"
                  type="text"
                  required
                  placeholder={content.fullNamePlaceholder}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="lp-field">
                <label htmlFor="lp-email">{content.workEmailLabel}</label>
                <input
                  id="lp-email"
                  type="email"
                  required
                  placeholder={content.workEmailPlaceholder}
                  value={workEmail}
                  onChange={(e) => setWorkEmail(e.target.value)}
                />
              </div>

              <div className="lp-field">
                <label htmlFor="lp-company">{content.companyLabel}</label>
                <input
                  id="lp-company"
                  type="text"
                  required
                  placeholder={content.companyPlaceholder}
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </div>

              <div className="lp-field">
                <label htmlFor="lp-size">{content.teamSizeLabel}</label>
                <select
                  id="lp-size"
                  value={teamSize}
                  onChange={(e) => setTeamSize(e.target.value)}
                >
                  {TEAM_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size} {content.peopleUnit}
                    </option>
                  ))}
                </select>
              </div>

              {errorMsg && (
                <div className="lp-form-err" role="alert">
                  {errorMsg}
                </div>
              )}

              {submitFailed && (
                <div className="lp-form-err" role="alert">
                  {content.errSubmitFailed}{' '}
                  <a href={`mailto:${content.fallbackEmail}`}>{content.fallbackEmail}</a>.
                </div>
              )}

              <button
                type="submit"
                className="lp-btn lp-btn-primary lp-submit-btn"
                disabled={submitting}
              >
                <span>{submitting ? content.submittingLabel : content.submitLabel}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
