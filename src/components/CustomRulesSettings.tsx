import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, Upload, Trash2, Pencil, History, Check, X, ShieldAlert, AlertTriangle,
  Globe, FolderKanban, FileText, Loader2, ChevronDown, ChevronUp, FolderPlus, FolderOpen,
} from 'lucide-react';
import api from '../services/api';
import './CustomRulesSettings.css';

export interface CustomRule {
  id: string;
  scope: 'global' | 'workspace' | 'document';
  scope_id: string | null;
  title: string;
  category: string;
  rule_text: string;
  severity: 'FATAL' | 'BERESIKO';
  preferred_fallback?: string | null;
  is_active: boolean;
  created_by?: string | null;
  created_by_name?: string | null;
  updated_by?: string | null;
  updated_by_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface RuleHistoryEntry {
  id: string;
  action: string;
  actor_name?: string | null;
  created_at?: string;
}

interface ScopeWorkspace {
  id: string;
  name: string;
}

interface ScopeDocument {
  id: string;
  filename: string;
  workspace_id?: string | null;
}

interface CandidateRule {
  selected: boolean;
  title: string;
  category: string;
  rule_text: string;
  severity: 'FATAL' | 'BERESIKO';
  preferred_fallback: string;
}

const DEFAULT_CATEGORIES = [
  'General',
  'Payment & Fees',
  'Liability & Indemnification',
  'SLA & Deliverables',
  'IP & Confidentiality',
  'Termination & Renewal',
  'Data Privacy & Security',
  'Governing Law & Dispute',
];

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
}

export default function CustomRulesSettings() {
  const [scope, setScope] = useState<'global' | 'workspace' | 'document'>('global');
  const [scopeId, setScopeId] = useState<string>('');
  const [workspaces, setWorkspaces] = useState<ScopeWorkspace[]>([]);
  const [documents, setDocuments] = useState<ScopeDocument[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [customCategories, setCustomCategories] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('la_custom_rule_categories');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [formCategoryTarget, setFormCategoryTarget] = useState<string | null>(null);

  const [rules, setRules] = useState<CustomRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General');
  const [ruleText, setRuleText] = useState('');
  const [severity, setSeverity] = useState<'FATAL' | 'BERESIKO'>('FATAL');
  const [preferredFallback, setPreferredFallback] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // History drawer state per rule
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<Record<string, RuleHistoryEntry[]>>({});

  // Document import modal state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [importCandidates, setImportCandidates] = useState<CandidateRule[] | null>(null);
  const [savingImport, setSavingImport] = useState(false);

  useEffect(() => {
    api.get('/api/custom-rules/scopes')
      .then((res) => {
        setWorkspaces(res.data?.workspaces || []);
        setDocuments(res.data?.documents || []);
      })
      .catch(() => { /* noop */ });
  }, []);

  const loadRules = useCallback(async () => {
    if ((scope === 'workspace' || scope === 'document') && !scopeId) {
      setRules([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { scope };
      if (scope !== 'global' && scopeId) params.scope_id = scopeId;
      const res = await api.get('/api/custom-rules', { params });
      setRules(res.data?.rules || []);
      if (Array.isArray(res.data?.categories) && res.data.categories.length > 0) {
        setCategories(res.data.categories);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load custom rules');
    } finally {
      setLoading(false);
    }
  }, [scope, scopeId]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const handleScopeChange = (next: 'global' | 'workspace' | 'document') => {
    setScope(next);
    setFormOpen(false);
    setEditingId(null);
    if (next === 'global') {
      setScopeId('');
    } else if (next === 'workspace') {
      setScopeId(workspaces[0]?.id || '');
    } else {
      setScopeId(documents[0]?.id || '');
    }
  };

  const openCreateForm = (presetCategory?: string) => {
    const targetCat = presetCategory || 'General';
    setEditingId(null);
    setTitle('');
    setCategory(targetCat);
    setRuleText('');
    setSeverity('FATAL');
    setPreferredFallback('');
    setIsActive(true);
    setFormCategoryTarget(targetCat);
    setExpandedCategories((prev) => ({ ...prev, [targetCat]: true }));
    setFormOpen(true);
  };

  const openEditForm = (r: CustomRule) => {
    const targetCat = r.category || 'General';
    setEditingId(r.id);
    setTitle(r.title);
    setCategory(targetCat);
    setRuleText(r.rule_text);
    setSeverity(r.severity);
    setPreferredFallback(r.preferred_fallback || '');
    setIsActive(r.is_active);
    setFormCategoryTarget(targetCat);
    setExpandedCategories((prev) => ({ ...prev, [targetCat]: true }));
    setFormOpen(true);
  };

  const handleAddCategory = () => {
    const name = newCategoryName.trim();
    if (!name) return;
    if (!allCategories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      const next = [...customCategories, name];
      setCustomCategories(next);
      try {
        localStorage.setItem('la_custom_rule_categories', JSON.stringify(next));
      } catch {
        /* noop */
      }
    }
    setExpandedCategories((prev) => ({ ...prev, [name]: true }));
    setNewCategoryName('');
    setAddingCategory(false);
    openCreateForm(name);
  };

  const handleSaveRule = async (e: React.FormEvent, keepAdding = false) => {
    e.preventDefault();
    if (!title.trim() || !ruleText.trim()) return;
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await api.put(`/api/custom-rules/${editingId}`, {
          title: title.trim(),
          category,
          rule_text: ruleText.trim(),
          severity,
          preferred_fallback: preferredFallback.trim() || null,
          is_active: isActive,
        });
      } else {
        await api.post('/api/custom-rules', {
          scope,
          scope_id: scope === 'global' ? null : scopeId,
          title: title.trim(),
          category,
          rule_text: ruleText.trim(),
          severity,
          preferred_fallback: preferredFallback.trim() || null,
          is_active: isActive,
        });
      }
      setExpandedCategories((prev) => ({ ...prev, [category]: true }));
      if (keepAdding && !editingId) {
        setTitle('');
        setRuleText('');
        setPreferredFallback('');
      } else {
        setFormOpen(false);
        setEditingId(null);
        setFormCategoryTarget(null);
      }
      await loadRules();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save rule');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (r: CustomRule) => {
    try {
      const res = await api.put(`/api/custom-rules/${r.id}`, { is_active: !r.is_active });
      const updated = res.data?.rule;
      if (updated) {
        setRules((prev) => prev.map((item) => (item.id === r.id ? updated : item)));
      }
    } catch {
      /* noop */
    }
  };

  const handleDeleteRule = async (r: CustomRule) => {
    try {
      await api.delete(`/api/custom-rules/${r.id}`);
      setRules((prev) => prev.filter((item) => item.id !== r.id));
    } catch {
      /* noop */
    }
  };

  const handleToggleHistory = async (ruleId: string) => {
    if (expandedHistoryId === ruleId) {
      setExpandedHistoryId(null);
      return;
    }
    setExpandedHistoryId(ruleId);
    try {
      const res = await api.get(`/api/custom-rules/${ruleId}/history`);
      setHistoryMap((prev) => ({ ...prev, [ruleId]: res.data?.history || [] }));
    } catch {
      /* noop */
    }
  };

  const handleImportFile = async (file: File) => {
    setImporting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/api/custom-rules/import-extract', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const raw = res.data?.candidates || [];
      setImportCandidates(
        raw.map((c: Omit<CandidateRule, 'selected'>) => ({
          selected: true,
          title: c.title || '',
          category: c.category || 'General',
          rule_text: c.rule_text || '',
          severity: c.severity === 'FATAL' ? 'FATAL' : 'BERESIKO',
          preferred_fallback: c.preferred_fallback || '',
        }))
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to extract rules from document');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveImported = async () => {
    if (!importCandidates) return;
    const selected = importCandidates.filter((c) => c.selected && c.title.trim() && c.rule_text.trim());
    if (selected.length === 0) {
      setImportCandidates(null);
      return;
    }
    setSavingImport(true);
    try {
      await api.post('/api/custom-rules/bulk', {
        scope,
        scope_id: scope === 'global' ? null : scopeId,
        rules: selected.map((c) => ({
          scope,
          scope_id: scope === 'global' ? null : scopeId,
          title: c.title.trim(),
          category: c.category,
          rule_text: c.rule_text.trim(),
          severity: c.severity,
          preferred_fallback: c.preferred_fallback.trim() || null,
          is_active: true,
        })),
      });
      setImportCandidates(null);
      await loadRules();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save imported rules');
    } finally {
      setSavingImport(false);
    }
  };

  const canAddInScope = scope === 'global' || Boolean(scopeId);

  const allCategories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (name?: string) => {
      const clean = (name || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    };
    categories.forEach(push);
    customCategories.forEach(push);
    rules.forEach((r) => push(r.category || 'General'));
    return out;
  }, [categories, customCategories, rules]);

  const rulesByCategory = useMemo(() => {
    const map: Record<string, CustomRule[]> = {};
    allCategories.forEach((c) => { map[c] = []; });
    rules.forEach((r) => {
      const cat = allCategories.find((c) => c.toLowerCase() === (r.category || 'General').toLowerCase()) || 'General';
      if (!map[cat]) map[cat] = [];
      map[cat].push(r);
    });
    return map;
  }, [allCategories, rules]);

  const toggleCategoryOpen = (cat: string, defaultOpen: boolean) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: prev[cat] === undefined ? !defaultOpen : !prev[cat],
    }));
  };

  const renderRuleForm = () => (
    <form className="cr-form" onSubmit={(e) => void handleSaveRule(e, false)}>
      <div className="cr-form-header">
        <strong>{editingId ? 'Edit Custom Rule' : `New Rule in ${category}`}</strong>
        <button
          type="button"
          className="cr-icon-btn"
          onClick={() => { setFormOpen(false); setFormCategoryTarget(null); }}
          aria-label="Close form"
        >
          <X size={15} />
        </button>
      </div>
      <label className="cr-field">
        <span>Rule Title *</span>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g., Payment Terms Cap (NET 30)"
        />
      </label>
      <label className="cr-field">
        <span>Rule / Boundary Description *</span>
        <textarea
          required
          rows={3}
          value={ruleText}
          onChange={(e) => setRuleText(e.target.value)}
          placeholder="Describe the exact policy boundary or requirement..."
        />
      </label>
      <label className="cr-field">
        <span>Preferred Fallback Language (Optional)</span>
        <textarea
          rows={2}
          value={preferredFallback}
          onChange={(e) => setPreferredFallback(e.target.value)}
          placeholder="Standard clause wording the AI should propose in the Document Editor..."
        />
      </label>
      <div className="cr-form-footer">
        <label className="cr-checkbox">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          <span>Active immediately</span>
        </label>
        <div className="cr-form-actions">
          <button
            type="button"
            className="cr-btn cr-btn--secondary"
            onClick={() => { setFormOpen(false); setFormCategoryTarget(null); }}
          >
            Cancel
          </button>
          {!editingId && (
            <button
              type="button"
              className="cr-btn cr-btn--secondary"
              disabled={saving || !title.trim() || !ruleText.trim()}
              onClick={(e) => void handleSaveRule(e, true)}
            >
              <Plus size={14} />
              <span>Save &amp; Add Another</span>
            </button>
          )}
          <button type="submit" className="cr-btn cr-btn--primary" disabled={saving}>
            {saving ? <Loader2 size={14} className="cr-spin" /> : <Check size={14} />}
            <span>{editingId ? 'Save Changes' : 'Create Rule'}</span>
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="cr-root">
      <div className="cr-header">
        <div>
          <h3 className="cr-title">Legal Playbook &amp; Custom Rules</h3>
          <p className="cr-subtitle">
            Define internal legal boundaries enforced across Compliance Analysis, Missing Clauses, Document Editor, and Legal Opinion Chatbot. Scopes are strictly additive (Global + Workspace + Document).
          </p>
        </div>
        <div className="cr-header-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportFile(f);
            }}
          />
          <button
            type="button"
            className="cr-btn cr-btn--secondary"
            disabled={!canAddInScope || importing}
            onClick={() => fileInputRef.current?.click()}
          >
            {importing ? <Loader2 size={14} className="cr-spin" /> : <Upload size={14} />}
            <span>{importing ? 'Extracting...' : 'Import from Doc'}</span>
          </button>
          <button
            type="button"
            className="cr-btn cr-btn--secondary"
            disabled={!canAddInScope}
            onClick={() => setAddingCategory((v) => !v)}
          >
            <FolderPlus size={14} />
            <span>New Category</span>
          </button>
          <button
            type="button"
            className="cr-btn cr-btn--primary"
            disabled={!canAddInScope}
            onClick={() => openCreateForm()}
          >
            <Plus size={14} />
            <span>Add Rule</span>
          </button>
        </div>
      </div>

      {/* Scope Switcher */}
      <div className="cr-scope-bar">
        <div className="cr-scope-tabs" role="tablist" aria-label="Rule scope">
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'global'}
            className={`cr-scope-tab${scope === 'global' ? ' is-active' : ''}`}
            onClick={() => handleScopeChange('global')}
          >
            <Globe size={14} />
            <span>Global</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'workspace'}
            className={`cr-scope-tab${scope === 'workspace' ? ' is-active' : ''}`}
            onClick={() => handleScopeChange('workspace')}
          >
            <FolderKanban size={14} />
            <span>Workspace</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'document'}
            className={`cr-scope-tab${scope === 'document' ? ' is-active' : ''}`}
            onClick={() => handleScopeChange('document')}
          >
            <FileText size={14} />
            <span>Document</span>
          </button>
        </div>

        {scope === 'workspace' && (
          <select
            className="cr-scope-select"
            value={scopeId}
            onChange={(e) => setScopeId(e.target.value)}
            aria-label="Select workspace"
          >
            {workspaces.length === 0 && <option value="">No workspaces found</option>}
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        )}

        {scope === 'document' && (
          <select
            className="cr-scope-select"
            value={scopeId}
            onChange={(e) => setScopeId(e.target.value)}
            aria-label="Select document"
          >
            {documents.length === 0 && <option value="">No documents found</option>}
            {documents.map((d) => (
              <option key={d.id} value={d.id}>{d.filename}</option>
            ))}
          </select>
        )}
      </div>

      {error && <div className="cr-error">{error}</div>}

      {/* Inline New Category Bar */}
      {addingCategory && (
        <div className="cr-new-cat-bar">
          <input
            type="text"
            className="cr-new-cat-input"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCategory();
              } else if (e.key === 'Escape') {
                setAddingCategory(false);
              }
            }}
            placeholder="Enter new category name (e.g., Force Majeure, Vendor SLA)..."
            autoFocus
          />
          <button
            type="button"
            className="cr-btn cr-btn--primary"
            disabled={!newCategoryName.trim()}
            onClick={handleAddCategory}
          >
            <Check size={14} />
            <span>Create &amp; Add Rule</span>
          </button>
          <button
            type="button"
            className="cr-btn cr-btn--secondary"
            onClick={() => { setAddingCategory(false); setNewCategoryName(''); }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Category-Grouped Rules List */}
      {loading ? (
        <div className="cr-empty">
          <Loader2 size={18} className="cr-spin" />
          <span>Loading rules...</span>
        </div>
      ) : !canAddInScope ? (
        <div className="cr-empty">
          <p>Select a {scope} above to view or add rules.</p>
        </div>
      ) : (
        <div className="cr-categories-list">
          {allCategories.map((cat) => {
            const catRules = rulesByCategory[cat] || [];
            const defaultOpen = catRules.length > 0;
            const isOpen = expandedCategories[cat] !== undefined ? expandedCategories[cat] : defaultOpen;
            const isFormHere = formOpen && formCategoryTarget === cat;

            return (
              <div key={cat} className={`cr-cat-section${catRules.length === 0 ? ' is-empty' : ''}`}>
                <div className="cr-cat-header">
                  <button
                    type="button"
                    className="cr-cat-toggle"
                    onClick={() => toggleCategoryOpen(cat, defaultOpen)}
                    aria-expanded={isOpen}
                  >
                    <FolderOpen size={15} className="cr-cat-icon" />
                    <span className="cr-cat-name">{cat}</span>
                    <span className="cr-cat-count">
                      {catRules.length} {catRules.length === 1 ? 'rule' : 'rules'}
                    </span>
                    {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                  <button
                    type="button"
                    className="cr-cat-add-btn"
                    onClick={() => openCreateForm(cat)}
                  >
                    <Plus size={13} />
                    <span>Add Rule</span>
                  </button>
                </div>

                {isOpen && (
                  <div className="cr-cat-body">
                    {isFormHere && renderRuleForm()}

                    {catRules.length === 0 && !isFormHere ? (
                      <div className="cr-cat-empty">
                        <span>No rules in {cat} yet.</span>
                        <button
                          type="button"
                          className="cr-cat-empty-link"
                          onClick={() => openCreateForm(cat)}
                        >
                          + Insert rule into {cat}
                        </button>
                      </div>
                    ) : (
                      <div className="cr-list">
                        {catRules.map((r) => (
                          <div key={r.id} className={`cr-card${r.is_active ? '' : ' is-inactive'}`}>
                            <div className="cr-card-top">
                              <div className="cr-card-badges">
                                <span className={`cr-pill cr-pill--${r.severity.toLowerCase()}`}>
                                  {r.severity === 'FATAL' ? <ShieldAlert size={11} /> : <AlertTriangle size={11} />}
                                  {r.severity}
                                </span>
                                <span className="cr-pill cr-pill--cat">{r.category}</span>
                              </div>
                              <div className="cr-card-controls">
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={r.is_active}
                                  className={`settings-switch${r.is_active ? ' on' : ''}`}
                                  onClick={() => void handleToggleActive(r)}
                                  title={r.is_active ? 'Disable rule' : 'Enable rule'}
                                >
                                  <span className="settings-switch-knob" />
                                </button>
                                <button type="button" className="cr-icon-btn" onClick={() => openEditForm(r)} title="Edit rule">
                                  <Pencil size={14} />
                                </button>
                                <button type="button" className="cr-icon-btn cr-icon-btn--danger" onClick={() => void handleDeleteRule(r)} title="Delete rule">
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>

                            <h4 className="cr-card-title">{r.title}</h4>
                            <p className="cr-card-text">{r.rule_text}</p>

                            {r.preferred_fallback && (
                              <div className="cr-card-fallback">
                                <strong>Preferred Fallback:</strong> {r.preferred_fallback}
                              </div>
                            )}

                            <div className="cr-card-meta">
                              <span>
                                Last edited by <strong>{r.updated_by_name || r.created_by_name || 'Legal Team'}</strong>
                                {r.updated_at ? ` · ${formatShortDate(r.updated_at)}` : ''}
                              </span>
                              <button
                                type="button"
                                className="cr-history-btn"
                                onClick={() => void handleToggleHistory(r.id)}
                              >
                                <History size={12} />
                                <span>History</span>
                                {expandedHistoryId === r.id ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              </button>
                            </div>

                            {expandedHistoryId === r.id && (
                              <div className="cr-history-list">
                                {(historyMap[r.id] || []).length === 0 ? (
                                  <div className="cr-history-empty">No history entries yet.</div>
                                ) : (
                                  (historyMap[r.id] || []).map((h) => (
                                    <div key={h.id} className="cr-history-item">
                                      <span className="cr-history-action">{h.action}</span>
                                      <span>by {h.actor_name || 'User'}</span>
                                      <span className="cr-history-time">{formatShortDate(h.created_at)}</span>
                                    </div>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Document Import Review-Before-Save Modal */}
      {importCandidates !== null && (
        <div className="cr-import-backdrop" role="dialog" aria-modal="true" aria-label="Review extracted rules">
          <div className="cr-import-modal">
            <div className="cr-import-header">
              <div>
                <h4>Review Extracted Rules ({importCandidates.filter((c) => c.selected).length} selected)</h4>
                <p>Edit or uncheck any candidate rules before saving them to the {scope} scope.</p>
              </div>
              <button type="button" className="cr-icon-btn" onClick={() => setImportCandidates(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="cr-import-body">
              {importCandidates.length === 0 ? (
                <div className="cr-empty">No enforceable rules were detected in this document.</div>
              ) : (
                importCandidates.map((cand, idx) => (
                  <div key={idx} className={`cr-cand-card${cand.selected ? '' : ' is-unchecked'}`}>
                    <div className="cr-cand-top">
                      <label className="cr-checkbox">
                        <input
                          type="checkbox"
                          checked={cand.selected}
                          onChange={(e) =>
                            setImportCandidates((prev) =>
                              prev ? prev.map((item, i) => (i === idx ? { ...item, selected: e.target.checked } : item)) : null
                            )
                          }
                        />
                        <span>Include</span>
                      </label>
                      <select
                        value={cand.severity}
                        onChange={(e) =>
                          setImportCandidates((prev) =>
                            prev ? prev.map((item, i) => (i === idx ? { ...item, severity: e.target.value as 'FATAL' | 'BERESIKO' } : item)) : null
                          )
                        }
                      >
                        <option value="FATAL">FATAL</option>
                        <option value="BERESIKO">BERESIKO</option>
                      </select>
                      <select
                        value={cand.category}
                        onChange={(e) =>
                          setImportCandidates((prev) =>
                            prev ? prev.map((item, i) => (i === idx ? { ...item, category: e.target.value } : item)) : null
                          )
                        }
                      >
                        {categories.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      className="cr-cand-input"
                      value={cand.title}
                      onChange={(e) =>
                        setImportCandidates((prev) =>
                          prev ? prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item)) : null
                        )
                      }
                      placeholder="Rule title"
                    />
                    <textarea
                      rows={2}
                      className="cr-cand-textarea"
                      value={cand.rule_text}
                      onChange={(e) =>
                        setImportCandidates((prev) =>
                          prev ? prev.map((item, i) => (i === idx ? { ...item, rule_text: e.target.value } : item)) : null
                        )
                      }
                      placeholder="Rule boundary text"
                    />
                  </div>
                ))
              )}
            </div>
            <div className="cr-import-footer">
              <button type="button" className="cr-btn cr-btn--secondary" onClick={() => setImportCandidates(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="cr-btn cr-btn--primary"
                disabled={savingImport || importCandidates.filter((c) => c.selected).length === 0}
                onClick={() => void handleSaveImported()}
              >
                {savingImport ? <Loader2 size={14} className="cr-spin" /> : <Check size={14} />}
                <span>Save Selected Rules</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
