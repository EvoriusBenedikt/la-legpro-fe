import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';

export type DocNotificationEventType =
  | 'document_edited'
  | 'comment_added'
  | 'comment_reply'
  | 'comment_resolved';

export interface DocNotificationState {
  has_unread_edits: boolean;
  event_type?: DocNotificationEventType;
  reference_id?: string | null;
  unread_editor_count: number;
  other_editors_count?: number;
  latest_editor: {
    id: string;
    name: string;
  };
  latest_editor_name?: string;
  last_edited_at: string;
  notebook_id?: string;
}

export interface NotebookUnreadSummary {
  unread_doc_count: number;
  latest_editor_name: string;
  last_edited_at: string;
}

interface UnreadDocumentsResponse {
  unread_by_document: Record<string, DocNotificationState>;
  unread_by_notebook: Record<string, NotebookUnreadSummary>;
  mutes?: {
    notebooks: string[];
    documents: string[];
  };
}

const POLL_INTERVAL_MS = 30_000;

export function useDocumentNotifications() {
  const [unreadByDoc, setUnreadByDoc] = useState<Record<string, DocNotificationState>>({});
  const [unreadByNotebook, setUnreadByNotebook] = useState<Record<string, NotebookUnreadSummary>>({});
  const [mutedNotebooks, setMutedNotebooks] = useState<Set<string>>(new Set());
  const [mutedDocuments, setMutedDocuments] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    try {
      const res = await api.get<UnreadDocumentsResponse>('/api/notifications/unread-documents');
      setUnreadByDoc(res.data?.unread_by_document ?? {});
      setUnreadByNotebook(res.data?.unread_by_notebook ?? {});
      setMutedNotebooks(new Set(res.data?.mutes?.notebooks ?? []));
      setMutedDocuments(new Set(res.data?.mutes?.documents ?? []));
    } catch {
      /* Transient network / unauthenticated */
    }
  }, []);

  useEffect(() => {
    void refresh();

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    }, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh]);

  const markDocumentRead = useCallback(async (reportId: string) => {
    if (!reportId) return;
    // Optimistically clear local document badge and recompute its notebook count
    setUnreadByDoc((prev) => {
      const target = prev[reportId];
      if (!target) return prev;
      const next = { ...prev };
      delete next[reportId];
      if (target.notebook_id) {
        setUnreadByNotebook((nbPrev) => {
          const nbEntry = nbPrev[target.notebook_id!];
          if (!nbEntry) return nbPrev;
          const nbNext = { ...nbPrev };
          if (nbEntry.unread_doc_count <= 1) {
            delete nbNext[target.notebook_id!];
          } else {
            nbNext[target.notebook_id!] = {
              ...nbEntry,
              unread_doc_count: nbEntry.unread_doc_count - 1,
            };
          }
          return nbNext;
        });
      }
      return next;
    });

    try {
      await api.post(`/api/contracts/${reportId}/mark-read`);
    } catch {
      /* Non-blocking */
    }
  }, []);

  const toggleMute = useCallback(
    async (targetType: 'notebook' | 'document', targetId: string, muted: boolean) => {
      if (targetType === 'notebook') {
        setMutedNotebooks((prev) => {
          const next = new Set(prev);
          if (muted) next.add(targetId);
          else next.delete(targetId);
          return next;
        });
      } else {
        setMutedDocuments((prev) => {
          const next = new Set(prev);
          if (muted) next.add(targetId);
          else next.delete(targetId);
          return next;
        });
      }
      try {
        await api.put('/api/notifications/mute', {
          target_type: targetType,
          target_id: targetId,
          muted,
        });
        await refresh();
      } catch {
        await refresh();
      }
    },
    [refresh],
  );

  return {
    unreadByDoc,
    unreadByNotebook,
    mutedNotebooks,
    mutedDocuments,
    refresh,
    markDocumentRead,
    toggleMute,
  };
}
