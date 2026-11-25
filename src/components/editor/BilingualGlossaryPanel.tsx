import { useState, useEffect } from 'react';
import { BookOpen, Plus, Trash2, RefreshCw, Save, X, AlertTriangle, CheckCircle2, ArrowRight, Crosshair } from 'lucide-react';
import api from '../../services/api';
import type { BilingualGlossaryEntry, TerminologyMismatch } from '../ComplianceResultsViewer';

interface BilingualGlossaryPanelProps {
  isOpen: boolean;
  onClose: () => void;
  reportId: string;
  getEditorHtml: () => string;
  onJumpToRow?: (segmentIndex: number, enSnippet: string, idSnippet: string) => void;
}

export default function BilingualGlossaryPanel({
  isOpen,
  onClose,
  reportId,
  getEditorHtml,
  onJumpToRow,
}: BilingualGlossaryPanelProps) {
  const [glossary, setGlossary] = useState<BilingualGlossaryEntry[]>([]);
  const [mismatches, setMismatches] = useState<TerminologyMismatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [newEn, setNewEn] = useState('');
  const [newId, setNewId] = useState('');

  useEffect(() => {
    if (!isOpen || !reportId) return;
    let cancelled = false;
    setLoading(true);
    setStatusMsg(null);
    api.get(`/api/contracts/${reportId}/editor/glossary`)
      .then((res) => {
        if (cancelled) return;
        setGlossary(Array.isArray(res.data?.glossary) ? res.data.glossary : []);
        setMismatches(Array.isArray(res.data?.mismatches) ? res.data.mismatches : []);
        setDirty(false);
      })
      .catch(() => {
        if (!cancelled) setStatusMsg('Failed to load glossary.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [isOpen, reportId]);

  if (!isOpen) return null;

  const handleAddTerm = () => {
    const en = newEn.trim();
    const idTerm = newId.trim();
    if (!en || !idTerm) return;
    setGlossary((prev) => [
      ...prev,
      { id: `manual-${Date.now()}`, en, id_term: idTerm, source: 'manual' },
    ]);
    setNewEn('');
    setNewId('');
    setDirty(true);
    setStatusMsg(null);
  };

  const handleUpdateTerm = (idx: number, field: 'en' | 'id_term', value: string) => {
    setGlossary((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value, source: 'manual' } : item))
    );
    setDirty(true);
    setStatusMsg(null);
  };

  const handleDeleteTerm = (idx: number) => {
    setGlossary((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
    setStatusMsg(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await api.put(`/api/contracts/${reportId}/editor/glossary`, { glossary });
      setGlossary(Array.isArray(res.data?.glossary) ? res.data.glossary : glossary);
      setDirty(false);
      setStatusMsg('Glossary saved. Click "Re-check Terms" to scan the draft.');
    } catch {
      setStatusMsg('Failed to save glossary.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecheck = async () => {
    setRechecking(true);
    setStatusMsg(null);
    try {
      if (dirty) {
        await api.put(`/api/contracts/${reportId}/editor/glossary`, { glossary });
        setDirty(false);
      }
      const res = await api.post(`/api/contracts/${reportId}/editor/glossary/recheck`, {
        content_html: getEditorHtml(),
      });
      const found = Array.isArray(res.data?.mismatches) ? res.data.mismatches : [];
      setMismatches(found);
      setStatusMsg(
        found.length === 0
          ? 'All locked terms are consistent across the current draft.'
          : `Found ${found.length} terminology mismatch${found.length === 1 ? '' : 'es'}.`
      );
    } catch {
      setStatusMsg('Failed to re-check terminology.');
    } finally {
      setRechecking(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        width: '440px',
        maxWidth: '94vw',
        zIndex: 1200,
        background: 'var(--bg-surface, #ffffff)',
        borderLeft: '1px solid var(--border-subtle, rgba(148,163,184,0.28))',
        boxShadow: '-8px 0 28px rgba(15, 23, 42, 0.14)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '14px 16px',
          borderBottom: '1px solid var(--border-subtle, rgba(148,163,184,0.22))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <BookOpen size={18} style={{ color: 'var(--accent-primary, #2563eb)' }} />
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>Bilingual Glossary</div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary, #64748b)' }}>
              Locks defined terms for AI edits &amp; draft checks
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close"
          style={{
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            padding: '4px',
            color: 'var(--text-secondary, #64748b)',
          }}
        >
          <X size={18} />
        </button>
      </div>

      {/* Action Bar */}
      <div
        style={{
          padding: '10px 16px',
          borderBottom: '1px solid var(--border-subtle, rgba(148,163,184,0.18))',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !dirty}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle, #cbd5e1)',
            background: dirty ? 'var(--accent-primary, #2563eb)' : 'transparent',
            color: dirty ? '#fff' : 'var(--text-secondary, #64748b)',
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: dirty ? 'pointer' : 'not-allowed',
            opacity: saving ? 0.7 : 1,
          }}
        >
          <Save size={14} />
          {saving ? 'Saving...' : 'Save Glossary'}
        </button>

        <button
          type="button"
          onClick={handleRecheck}
          disabled={rechecking || glossary.length === 0}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 12px',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle, #cbd5e1)',
            background: 'var(--bg-subtle, rgba(37,99,235,0.08))',
            color: 'var(--accent-primary, #2563eb)',
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: glossary.length === 0 ? 'not-allowed' : 'pointer',
            opacity: rechecking ? 0.7 : 1,
          }}
        >
          <RefreshCw size={14} className={rechecking ? 'spin' : undefined} />
          {rechecking ? 'Scanning...' : 'Re-check Terms'}
        </button>
      </div>

      {statusMsg && (
        <div
          style={{
            padding: '8px 16px',
            fontSize: '0.78rem',
            background: 'rgba(37, 99, 235, 0.07)',
            color: 'var(--text-primary, #1e293b)',
            borderBottom: '1px solid var(--border-subtle, rgba(148,163,184,0.18))',
          }}
        >
          {statusMsg}
        </div>
      )}

      {/* Scrollable Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {loading ? (
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary, #64748b)' }}>Loading glossary...</div>
        ) : (
          <>
            {/* Add Term Form */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary, #475569)' }}>
                Add Locked Term Pair
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '6px' }}>
                <input
                  type="text"
                  placeholder="English (e.g. Business Day)"
                  value={newEn}
                  onChange={(e) => setNewEn(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddTerm()}
                  style={{
                    padding: '6px 8px',
                    fontSize: '0.8rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border-subtle, #cbd5e1)',
                    background: 'transparent',
                    color: 'inherit',
                  }}
                />
                <input
                  type="text"
                  placeholder="Indonesian (e.g. Hari Kerja)"
                  value={newId}
                  onChange={(e) => setNewId(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddTerm()}
                  style={{
                    padding: '6px 8px',
                    fontSize: '0.8rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border-subtle, #cbd5e1)',
                    background: 'transparent',
                    color: 'inherit',
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddTerm}
                  title="Add term pair"
                  style={{
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: 'none',
                    background: 'var(--accent-primary, #2563eb)',
                    color: '#fff',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>

            {/* Locked Terms List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary, #475569)' }}>
                Defined Terms ({glossary.length})
              </div>
              {glossary.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary, #64748b)' }}>
                  No defined terms extracted yet. Add pairs above to lock terminology.
                </div>
              ) : (
                glossary.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr auto 1fr auto',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <input
                      type="text"
                      value={item.en}
                      onChange={(e) => handleUpdateTerm(idx, 'en', e.target.value)}
                      style={{
                        padding: '5px 8px',
                        fontSize: '0.8rem',
                        borderRadius: '6px',
                        border: '1px solid var(--border-subtle, #cbd5e1)',
                        background: 'transparent',
                        color: 'inherit',
                      }}
                    />
                    <ArrowRight size={13} style={{ color: 'var(--text-secondary, #94a3b8)' }} />
                    <input
                      type="text"
                      value={item.id_term}
                      onChange={(e) => handleUpdateTerm(idx, 'id_term', e.target.value)}
                      style={{
                        padding: '5px 8px',
                        fontSize: '0.8rem',
                        borderRadius: '6px',
                        border: '1px solid var(--border-subtle, #cbd5e1)',
                        background: 'transparent',
                        color: 'inherit',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteTerm(idx)}
                      title="Remove pair"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '4px',
                        color: '#ef4444',
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Live Mismatches Section */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', fontWeight: 600 }}>
                {mismatches.length > 0 ? (
                  <>
                    <AlertTriangle size={14} style={{ color: '#d97706' }} />
                    <span style={{ color: '#d97706' }}>Mismatches ({mismatches.length})</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} style={{ color: '#059669' }} />
                    <span style={{ color: '#059669' }}>No Mismatches Found</span>
                  </>
                )}
              </div>

              {mismatches.map((m, idx) => (
                <div
                  key={`${m.segment_id}-${m.source_term}-${idx}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    background: 'rgba(245, 158, 11, 0.05)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    fontSize: '0.78rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <strong>{m.clause_label}</strong>
                    {onJumpToRow && (
                      <button
                        type="button"
                        onClick={() => onJumpToRow(m.segment_index, m.en_snippet, m.id_snippet)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '2px 8px',
                          borderRadius: '5px',
                          border: '1px solid rgba(37,99,235,0.3)',
                          background: 'rgba(37,99,235,0.08)',
                          color: 'var(--accent-primary, #2563eb)',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Crosshair size={12} />
                        Jump
                      </button>
                    )}
                  </div>
                  <div style={{ color: '#b45309' }}>
                    Found <strong>{m.matched_text || m.source_term}</strong> → expected <strong>{m.expected_term}</strong>
                  </div>
                  {m.reason && (
                    <div style={{ color: 'var(--text-primary, #334155)', fontSize: '0.75rem', fontStyle: 'italic' }}>
                      {m.reason}
                    </div>
                  )}
                  <div style={{ color: 'var(--text-secondary, #475569)', fontSize: '0.75rem' }}>
                    <div><strong>EN:</strong> {m.en_snippet}</div>
                    <div><strong>ID:</strong> {m.id_snippet}</div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
