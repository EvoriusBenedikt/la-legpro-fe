export interface SavedSsoAccount {
  email: string;
  display_name: string;
  role?: string;
  provider?: string;
  last_used_at: number;
}

const STORAGE_KEY = 'la_sso_recent_accounts';
const MAX_SAVED_ACCOUNTS = 5;

export function loadSavedSsoAccounts(): SavedSsoAccount[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((a): a is SavedSsoAccount => Boolean(a && typeof a.email === 'string' && a.email.trim()))
      .sort((a, b) => (b.last_used_at || 0) - (a.last_used_at || 0))
      .slice(0, MAX_SAVED_ACCOUNTS);
  } catch {
    return [];
  }
}

export function saveSsoAccount(acct: Omit<SavedSsoAccount, 'last_used_at'>): SavedSsoAccount[] {
  const email = (acct.email || '').trim().toLowerCase();
  if (!email) return loadSavedSsoAccounts();
  const current = loadSavedSsoAccounts().filter((a) => a.email.toLowerCase() !== email);
  const next: SavedSsoAccount[] = [
    {
      email,
      display_name: (acct.display_name || email.split('@')[0]).trim(),
      role: acct.role,
      provider: acct.provider,
      last_used_at: Date.now(),
    },
    ...current,
  ].slice(0, MAX_SAVED_ACCOUNTS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage quota errors */
  }
  return next;
}

export function removeSavedSsoAccount(email: string): SavedSsoAccount[] {
  const target = (email || '').trim().toLowerCase();
  const next = loadSavedSsoAccounts().filter((a) => a.email.toLowerCase() !== target);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
