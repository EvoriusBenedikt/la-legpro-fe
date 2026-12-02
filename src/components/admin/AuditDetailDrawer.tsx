import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import {
  ActionBadge, CopyIdButton, formatExactDateTime, parseAuditDetails, parseUserAgentSummary,
} from './AdminPrimitives';
import type { QaAuditRow } from '../AdminQaAuditLog';

export interface SystemAuditRow {
  id: number;
  timestamp: string;
  user_id: string;
  username?: string | null;
  action_type: string;
  resource_id?: string | null;
  details?: string | null;
}

export type DrawerPayload =
  | { kind: 'system'; row: SystemAuditRow }
  | { kind: 'qa'; row: QaAuditRow };

export default function AuditDetailDrawer({
  item,
  onClose,
}: {
  item: DrawerPayload | null;
  onClose: () => void;
}) {
  const [rawOpen, setRawOpen] = useState(false);

  useEffect(() => {
    setRawOpen(false);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  return (
    <div
      className="adm-drawer-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Audit entry details"
    >
      <aside className="adm-drawer" onClick={e => e.stopPropagation()}>
        <div className="adm-drawer-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#0f172a' }}>
              {item.kind === 'system' ? 'System Audit Event' : 'AI Q&A Audit Record'}
            </h3>
            <span className="adm-badge adm-badge--slate adm-tabular">#{item.row.id}</span>
          </div>
          <button
            type="button"
            className="adm-icon-btn adm-stroke-morph"
            onClick={onClose}
            aria-label="Close detail drawer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="adm-drawer-body">
          {item.kind === 'system' ? (
            <SystemDrawerBody row={item.row} rawOpen={rawOpen} setRawOpen={setRawOpen} />
          ) : (
            <QaDrawerBody row={item.row} rawOpen={rawOpen} setRawOpen={setRawOpen} />
          )}
        </div>
      </aside>
    </div>
  );
}

function SystemDrawerBody({
  row,
  rawOpen,
  setRawOpen,
}: {
  row: SystemAuditRow;
  rawOpen: boolean;
  setRawOpen: (v: boolean) => void;
}) {
  const parsed = parseAuditDetails(row.details || '');
  return (
    <>
      <div>
        <div className="adm-drawer-field-label">Action</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ActionBadge action={row.action_type} />
          <code style={{ fontSize: 12, color: '#64748b' }}>{row.action_type}</code>
        </div>
      </div>

      <div>
        <div className="adm-drawer-field-label">Timestamp</div>
        <div className="adm-tabular" style={{ fontSize: 13.5, color: '#0f172a' }}>
          {formatExactDateTime(row.timestamp)}
        </div>
      </div>

      <div>
        <div className="adm-drawer-field-label">Actor</div>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#0f172a' }}>
          {row.username || 'Deleted User'}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
          <code style={{ fontSize: 12, color: '#64748b' }}>{row.user_id || '—'}</code>
          {row.user_id && <CopyIdButton value={row.user_id} label="Copy user ID" />}
        </div>
      </div>

      <div>
        <div className="adm-drawer-field-label">Resource ID</div>
        {row.resource_id ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <code style={{ fontSize: 12.5, color: '#0f172a', wordBreak: 'break-all' }}>
              {row.resource_id}
            </code>
            <CopyIdButton value={row.resource_id} label="Copy resource ID" />
          </div>
        ) : (
          <span style={{ fontSize: 13, color: '#94a3b8' }}>—</span>
        )}
      </div>

      {Object.keys(parsed.pairs).length > 0 && (
        <div style={{ display: 'grid', gap: 10, padding: 12, background: '#f8fafc', borderRadius: 12, border: '1px solid #e2e8f0' }}>
          {parsed.pairs.ip && (
            <div>
              <div className="adm-drawer-field-label">IP Address</div>
              <code style={{ fontSize: 12.5 }}>{parsed.pairs.ip}</code>
            </div>
          )}
          {parsed.pairs.ua && (
            <div>
              <div className="adm-drawer-field-label">Client / User-Agent</div>
              <div style={{ fontSize: 13, fontWeight: 500, color: '#0f172a' }}>
                {parseUserAgentSummary(parsed.pairs.ua)}
              </div>
              <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2, wordBreak: 'break-word' }}>
                {parsed.pairs.ua}
              </div>
            </div>
          )}
          {parsed.pairs.provider && (
            <div>
              <div className="adm-drawer-field-label">Provider</div>
              <span className="adm-badge adm-badge--slate">{parsed.pairs.provider}</span>
            </div>
          )}
          {parsed.pairs.upload_id && (
            <div>
              <div className="adm-drawer-field-label">Upload ID</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <code style={{ fontSize: 12 }}>{parsed.pairs.upload_id}</code>
                <CopyIdButton value={parsed.pairs.upload_id} label="Copy upload ID" />
              </div>
            </div>
          )}
          {parsed.pairs.status && (
            <div>
              <div className="adm-drawer-field-label">Status</div>
              <span className="adm-badge adm-badge--indigo">{parsed.pairs.status}</span>
            </div>
          )}
          {parsed.pairs.error && (
            <div>
              <div className="adm-drawer-field-label">Error</div>
              <div style={{ fontSize: 12.5, color: '#be123c' }}>{parsed.pairs.error}</div>
            </div>
          )}
        </div>
      )}

      <div>
        <button
          type="button"
          className="adm-btn adm-btn--ghost"
          style={{ padding: '0 6px', height: 28, fontSize: 12 }}
          onClick={() => setRawOpen(!rawOpen)}
        >
          {rawOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {rawOpen ? 'Hide raw details' : 'Show raw details'}
        </button>
        {rawOpen && (
          <pre
            style={{
              marginTop: 8,
              padding: 12,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              fontSize: 12,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              color: '#334155',
            }}
          >
            {parsed.raw || '—'}
          </pre>
        )}
      </div>
    </>
  );
}

function QaDrawerBody({
  row,
  rawOpen,
  setRawOpen,
}: {
  row: QaAuditRow;
  rawOpen: boolean;
  setRawOpen: (v: boolean) => void;
}) {
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {row.primary_topic && (
            <span className="adm-badge adm-badge--blue">{row.primary_topic}</span>
          )}
          <span className="adm-badge adm-badge--slate">{row.flow_type}</span>
          {row.topic_source && (
            <span style={{ fontSize: 11.5, color: '#64748b' }}>via {row.topic_source}</span>
          )}
        </div>
        {row.feedback === 'up' && (
          <span className="adm-badge adm-badge--emerald">
            <ThumbsUp size={12} /> Helpful
          </span>
        )}
        {row.feedback === 'down' && (
          <span className="adm-badge adm-badge--rose">
            <ThumbsDown size={12} /> Not helpful
          </span>
        )}
        {!row.feedback && <span className="adm-badge adm-badge--slate">No feedback</span>}
      </div>

      {Array.isArray(row.secondary_topics) && row.secondary_topics.length > 0 && (
        <div>
          <div className="adm-drawer-field-label">Secondary Topics &amp; Relevance</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {row.secondary_topics.map((st, idx) => (
              <span key={idx} className="adm-badge adm-badge--slate adm-tabular">
                {st.topic} · {st.relevance_pct}%
              </span>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="adm-drawer-field-label">User &amp; Timestamp</div>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#0f172a' }}>
          {row.username || row.user_id}
        </div>
        <div className="adm-tabular" style={{ fontSize: 12.5, color: '#64748b' }}>
          {formatExactDateTime(row.created_at)}
        </div>
      </div>

      {row.feedback_note && (
        <div>
          <div className="adm-drawer-field-label">Feedback Note</div>
          <div
            style={{
              padding: 10,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              fontSize: 13,
              color: '#0f172a',
              whiteSpace: 'pre-wrap',
            }}
          >
            {row.feedback_note}
          </div>
        </div>
      )}

      <div>
        <div className="adm-drawer-field-label">Question / Input</div>
        <pre
          style={{
            margin: 0,
            padding: 12,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
            fontSize: 13,
            fontFamily: 'inherit',
            whiteSpace: 'pre-wrap',
          }}
        >
          {row.question_text || '—'}
        </pre>
      </div>

      <div>
        <div className="adm-drawer-field-label">Answer / Output</div>
        <pre
          style={{
            margin: 0,
            padding: 12,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
            fontSize: 13,
            fontFamily: 'inherit',
            whiteSpace: 'pre-wrap',
            maxHeight: 280,
            overflowY: 'auto',
          }}
        >
          {row.answer_text || '—'}
        </pre>
      </div>

      {row.sources_json != null && (
        <div>
          <div className="adm-drawer-field-label">Citations / Sources</div>
          <pre
            style={{
              margin: 0,
              padding: 10,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              fontSize: 11.5,
              whiteSpace: 'pre-wrap',
              maxHeight: 160,
              overflowY: 'auto',
            }}
          >
            {typeof row.sources_json === 'string'
              ? row.sources_json
              : JSON.stringify(row.sources_json, null, 2)}
          </pre>
        </div>
      )}

      <div>
        <button
          type="button"
          className="adm-btn adm-btn--ghost"
          style={{ padding: '0 6px', height: 28, fontSize: 12 }}
          onClick={() => setRawOpen(!rawOpen)}
        >
          {rawOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {rawOpen ? 'Hide telemetry metadata' : 'Show telemetry metadata'}
        </button>
        {rawOpen && (
          <div
            style={{
              marginTop: 8,
              padding: 12,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              fontSize: 12,
              display: 'grid',
              gap: 6,
            }}
          >
            <div><strong>Model:</strong> {row.model_name || '—'}</div>
            <div><strong>Tokens:</strong> <span className="adm-tabular">{row.tokens_used ?? '—'}</span></div>
            <div><strong>Latency:</strong> <span className="adm-tabular">{row.latency_ms != null ? `${row.latency_ms} ms` : '—'}</span></div>
            <div><strong>Session ID:</strong> <code>{row.session_id || '—'}</code></div>
            <div><strong>Report / Workspace:</strong> <code>{row.report_id || row.workspace_id || '—'}</code></div>
            <div><strong>Doc ID:</strong> <code>{row.doc_id || '—'}</code></div>
            <div><strong>Feedback At:</strong> <span className="adm-tabular">{formatExactDateTime(row.feedback_at)}</span></div>
          </div>
        )}
      </div>
    </>
  );
}
