import api from './api';

const STORAGE_KEY = 'la_recent_workspaces';
const MAX_RECENT = 20;

export function getRecentWorkspaceIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === 'string' && Boolean(id.trim()));
    }
  } catch {
    // Ignore JSON parse errors
  }
  return [];
}

export function recordWorkspaceAccess(id: string): void {
  if (!id) return;
  try {
    const existing = getRecentWorkspaceIds().filter((existingId) => existingId !== id);
    const updated = [id, ...existing].slice(0, MAX_RECENT);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('recent-workspaces-updated', { detail: { id } }));
  } catch {
    // Ignore localStorage quota or private-browsing errors
  }

  // Touch backend asynchronously to keep database last_accessed_at in sync
  api.post(`/api/compliance-history/notebooks/${id}/touch`).catch(() => {
    // Silent fallback
  });
}

