import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { useAuth } from './useAuth';
import type { ToastKind } from '../components/notifications/types';

export interface InboxNotification {
  id: string;
  recipient_id: string;
  actor_id?: string | null;
  actor_name?: string | null;
  kind: ToastKind;
  event_type: string;
  title: string;
  description?: string | null;
  target_type?: 'workspace' | 'document' | string | null;
  target_id?: string | null;
  request_id?: string | null;
  request_status?: 'pending' | 'approved' | 'denied' | null;
  request_reason?: string | null;
  requested_role?: 'editor' | 'viewer' | null;
  granted_role?: 'editor' | 'viewer' | null;
  metadata?: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

export function useInboxNotifications(onLiveNotification?: (notif: InboxNotification) => void) {
  const { user, token } = useAuth();
  const [items, setItems] = useState<InboxNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const onLiveRef = useRef(onLiveNotification);

  useEffect(() => {
    onLiveRef.current = onLiveNotification;
  }, [onLiveNotification]);

  const refresh = useCallback(async () => {
    if (!user?.id || !token) return;
    try {
      const res = await api.get<{ notifications: InboxNotification[]; unread_count: number }>('/api/notifications/inbox');
      setItems(res.data?.notifications ?? []);
      setUnreadCount(res.data?.unread_count ?? 0);
    } catch {
      /* ignore transient fetch errors */
    }
  }, [user?.id, token]);

  useEffect(() => {
    if (!user?.id || !token) {
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let activeController: AbortController | null = null;
    let backoffMs = 1500;

    const connectSse = async () => {
      if (cancelled) return;
      await refresh();
      if (cancelled) return;

      activeController = new AbortController();
      const base = (api.defaults.baseURL || '').replace(/\/+$/, '');
      const url = `${base}/api/notifications/${encodeURIComponent(user.id)}`;

      try {
        const resp = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          signal: activeController.signal,
        });

        if (!resp.ok || !resp.body) {
          throw new Error(`SSE HTTP ${resp.status}`);
        }

        backoffMs = 1500;
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';

          for (const block of blocks) {
            const lines = block.split('\n');
            let eventName = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataStr += line.slice(5).trim();
              }
            }
            if (eventName === 'notification' && dataStr) {
              try {
                const notif = JSON.parse(dataStr) as InboxNotification;
                setItems((prev) => {
                  if (prev.some((existing) => existing.id === notif.id)) return prev;
                  return [notif, ...prev];
                });
                setUnreadCount((c) => c + 1);
                onLiveRef.current?.(notif);
              } catch {
                /* ignore malformed JSON */
              }
            }
          }
        }
      } catch {
        /* reconnect below unless cancelled */
      }

      if (!cancelled) {
        reconnectTimer = window.setTimeout(connectSse, backoffMs);
        backoffMs = Math.min(15000, backoffMs * 2);
      }
    };

    void connectSse();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      activeController?.abort();
    };
  }, [user?.id, token, refresh]);

  const markRead = useCallback(async (notificationId?: string) => {
    setItems((prev) =>
      prev.map((item) => (!notificationId || item.id === notificationId ? { ...item, is_read: true } : item)),
    );
    if (!notificationId) {
      setUnreadCount(0);
    } else {
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      await api.post('/api/notifications/inbox/read', { notification_id: notificationId ?? null });
    } catch {
      /* ignore */
    }
  }, []);

  const deleteItem = useCallback(async (notificationId: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === notificationId);
      if (target && !target.is_read) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      return prev.filter((i) => i.id !== notificationId);
    });
    try {
      await api.delete(`/api/notifications/inbox/${encodeURIComponent(notificationId)}`);
    } catch {
      /* ignore */
    }
  }, []);

  const clearInbox = useCallback(async () => {
    setItems([]);
    setUnreadCount(0);
    try {
      await api.delete('/api/notifications/inbox');
    } catch {
      /* ignore */
    }
  }, []);

  const approveAccessRequest = useCallback(async (requestId: string, role?: 'editor' | 'viewer') => {
    await api.post(`/api/notifications/access-requests/${encodeURIComponent(requestId)}/approve`, {
      role: role ?? null,
    });
    setItems((prev) =>
      prev.map((item) =>
        item.request_id === requestId
          ? { ...item, request_status: 'approved', granted_role: role ?? item.requested_role ?? 'editor', is_read: true }
          : item,
      ),
    );
  }, []);

  const denyAccessRequest = useCallback(async (requestId: string) => {
    await api.post(`/api/notifications/access-requests/${encodeURIComponent(requestId)}/deny`);
    setItems((prev) =>
      prev.map((item) =>
        item.request_id === requestId
          ? { ...item, request_status: 'denied', is_read: true }
          : item,
      ),
    );
  }, []);

  return {
    items: user?.id ? items : [],
    unreadCount: user?.id ? unreadCount : 0,
    refresh,
    markRead,
    deleteItem,
    clearInbox,
    approveAccessRequest,
    denyAccessRequest,
  };
}
