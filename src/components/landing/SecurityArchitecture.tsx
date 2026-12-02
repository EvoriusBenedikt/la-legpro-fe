import { Eye, FileText, Lock, ShieldCheck, Upload } from 'lucide-react';
import type { LandingContent } from '../../data/landingContent';

interface SecurityArchitectureProps {
  content: LandingContent['security'];
}

const CONTROL_ICONS = [Lock, ShieldCheck, Eye, Upload, FileText] as const;

export function SecurityArchitecture({ content }: SecurityArchitectureProps) {
  return (
    <section className="lp-section scroll-mt-20" id="security">
      <div className="lp-inner">
        <div className="lp-section-head">
          <span className="lp-eyebrow">{content.eyebrow}</span>
          <h2>{content.title}</h2>
          <p className="lp-sub">{content.body}</p>
        </div>

        <div className="lp-sec-grid">
          <div className="lp-card lp-sec-controls">
            {content.controls.map((copy, idx) => {
              const Icon = CONTROL_ICONS[idx] ?? ShieldCheck;
              return (
                <div className="lp-check" key={copy}>
                  <Icon size={16} aria-hidden="true" />
                  <span>{copy}</span>
                </div>
              );
            })}
          </div>

          <div className="lp-perimeter">
            <h3>{content.perimeterTitle}</h3>
            <p>{content.perimeterBody}</p>

            <svg
              className="lp-vpc-svg"
              viewBox="0 0 440 210"
              role="img"
              aria-label={content.diagramVpcLabel}
            >
              {/* Outer VPC boundary */}
              <rect
                x="10"
                y="12"
                width="420"
                height="148"
                rx="14"
                fill="rgba(30, 58, 138, 0.25)"
                stroke="#3b82f6"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />
              <text x="24" y="34" fill="#93c5fd" fontSize="11" fontWeight="700">
                {content.diagramVpcLabel}
              </text>

              {/* Internal nodes */}
              <g transform="translate(22, 52)">
                <rect width="78" height="44" rx="8" fill="#1e293b" stroke="#475569" />
                <text x="39" y="26" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="600">
                  Web + API
                </text>
              </g>
              <g transform="translate(108, 52)">
                <rect width="84" height="44" rx="8" fill="#1e293b" stroke="#475569" />
                <text x="42" y="26" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="600">
                  RAG Engine
                </text>
              </g>
              <g transform="translate(200, 52)">
                <rect width="140" height="44" rx="8" fill="#1e293b" stroke="#475569" />
                <text x="70" y="26" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="600">
                  PostgreSQL + pgvector
                </text>
              </g>
              <g transform="translate(348, 52)">
                <rect width="68" height="44" rx="8" fill="#1e293b" stroke="#475569" />
                <text x="34" y="26" textAnchor="middle" fill="#f8fafc" fontSize="10.5" fontWeight="600">
                  MinIO
                </text>
              </g>

              {/* Audit Logs row */}
              <rect x="24" y="108" width="392" height="34" rx="8" fill="#0f172a" stroke="#334155" />
              <text x="220" y="129" textAnchor="middle" fill="#cbd5e1" fontSize="11" fontWeight="600">
                Audit Logs · RBAC · Access Grants (Zero External Egress)
              </text>

              {/* Hard boundary line */}
              <line x1="20" y1="176" x2="420" y2="176" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="4 4" />
              <text x="220" y="196" textAnchor="middle" fill="#fca5a5" fontSize="10.5" fontWeight="600">
                {content.diagramBoundaryLabel} — {content.diagramExternalLabel}
              </text>
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}
