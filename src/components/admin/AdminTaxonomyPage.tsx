import { useEffect, useState } from 'react';
import { AlertTriangle, Ban, FolderTree, Plus, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { apiErrorMsg } from '../../apiErrors';
import { useAdminHeaderAction } from '../../context/AdminHeaderContext';
import { useAdminContext } from './AdminLayout';
import TaxonomyManager from '../TaxonomyManager';
import { AdminEmptyState, CopyIdButton, RelativeTime } from './AdminPrimitives';

export default function AdminTaxonomyPage() {
  const { exclusions, exclusionsError, setExclusions, pushToast, requestConfirm } = useAdminContext();
  const { setHeaderAction } = useAdminHeaderAction();

  const [tab, setTab] = useState<'taxonomy' | 'kg'>('taxonomy');
  const [entityName, setEntityName] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    setHeaderAction(null);
    return () => setHeaderAction(null);
  }, [setHeaderAction]);

  const handleAddExclusion = () => {
    const clean = entityName.trim();
    if (!clean) return;
    requestConfirm({
      title: { text: 'Exclude Entity & Delete KG Nodes' },
      body: { text: `Are you sure you want to exclude "${clean}"? This will permanently delete matching Knowledge Graph nodes and relations.` },
      confirmLabel: { text: 'Confirm & Delete Nodes' },
      confirmTone: 'danger',
      onConfirm: async () => {
        setAdding(true);
        try {
          const res = await api.post('/api/admin/kg-exclusions', {
            entity_name: clean,
            reason: 'Admin exclusion rule',
          });
          if (res.data?.exclusion) {
            setExclusions(prev => [res.data.exclusion, ...prev]);
          }
          setEntityName('');
          pushToast('success', `Excluded "${clean}" and removed matching KG nodes`);
        } catch (err) {
          pushToast('error', apiErrorMsg(err, 'errUnexpected'));
        } finally {
          setAdding(false);
        }
      },
    });
  };

  const handleDeleteExclusion = (id: number, name: string) => {
    requestConfirm({
      title: { text: 'Remove Entity Exclusion' },
      body: { text: `Remove "${name}" from the Knowledge Graph exclusion list?` },
      confirmLabel: { text: 'Remove' },
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          await api.delete(`/api/admin/kg-exclusions/${id}`);
          setExclusions(prev => prev.filter(e => e.id !== id));
          pushToast('success', `Removed exclusion "${name}"`);
        } catch (err) {
          pushToast('error', apiErrorMsg(err, 'errUnexpected'));
        }
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="adm-card">
        <div className="adm-card-head">
          <div className="adm-card-title-group">
            <h2 className="adm-card-title">
              <FolderTree size={17} color="#2563eb" aria-hidden="true" />
              Taxonomy &amp; Knowledge Graph Rules
            </h2>
            <p className="adm-card-subtitle">
              Manage document categories and Knowledge Graph entity exclusions
            </p>
          </div>
          <div className="adm-segmented" role="tablist" aria-label="Taxonomy sections">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'taxonomy'}
              className={`adm-seg-btn ${tab === 'taxonomy' ? 'adm-seg-btn--active' : ''}`}
              onClick={() => setTab('taxonomy')}
            >
              Document Taxonomy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'kg'}
              className={`adm-seg-btn ${tab === 'kg' ? 'adm-seg-btn--active' : ''}`}
              onClick={() => setTab('kg')}
            >
              KG Entity Exclusions ({exclusions.length})
            </button>
          </div>
        </div>

        {tab === 'taxonomy' ? (
          <div style={{ padding: 20 }}>
            <TaxonomyManager />
          </div>
        ) : (
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Irreversible Action Guard (Phase 4.2) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 12,
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                fontSize: 13,
              }}
            >
              <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <div>
                <strong>Irreversible operation:</strong> Adding an entity exclusion immediately deletes all
                matching Knowledge Graph nodes and relations from the corpus graph.
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <input
                type="text"
                className="adm-input adm-input--search"
                placeholder="Entity name to exclude (e.g., PT Contoh)..."
                value={entityName}
                onChange={e => setEntityName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleAddExclusion(); }}
                aria-label="Entity name to exclude"
              />
              <button
                type="button"
                className="adm-btn adm-btn--danger"
                disabled={!entityName.trim() || adding}
                onClick={handleAddExclusion}
              >
                <Plus size={14} aria-hidden="true" />
                Add Exclusion
              </button>
            </div>

            {exclusionsError ? (
              <AdminEmptyState
                icon={<Ban size={20} />}
                title="Unable to load exclusions"
                guidance="Failed to fetch Knowledge Graph exclusion rules."
              />
            ) : exclusions.length === 0 ? (
              <AdminEmptyState
                icon={<Ban size={20} />}
                title="No entity exclusions"
                guidance="Entities added here will be purged from the Knowledge Graph and ignored in future rebuilds."
              />
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Entity</th>
                      <th>Created By</th>
                      <th>Created</th>
                      <th style={{ textAlign: 'right' }}>Remove</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exclusions.map(exc => (
                      <tr key={exc.id}>
                        <td style={{ fontWeight: 600, color: '#0f172a' }}>{exc.entity_name}</td>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <code>{exc.created_by}</code>
                            <CopyIdButton value={exc.created_by} label="Copy creator ID" />
                          </span>
                        </td>
                        <td><RelativeTime iso={exc.created_at} /></td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="adm-icon-btn adm-icon-btn--danger"
                            onClick={() => handleDeleteExclusion(exc.id, exc.entity_name)}
                            title="Remove exclusion"
                            aria-label={`Remove ${exc.entity_name}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
