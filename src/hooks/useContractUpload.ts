import { createContext, useContext } from 'react';
import type { Msg } from '../i18n';
import type { ToastItem, ToastKind } from '../components/notifications/types';
import type { InboxNotification } from './useInboxNotifications';

/* Context object, types and consumer hook split out of
   context/ContractUploadContext.tsx (2026-10-06):
   react-refresh/only-export-components requires component files to export
   only components, so the provider file now keeps just UploadProvider and
   imports the context from here. */

/** Whose side the analysis scores (2026-11-11). The modal asks for a
    POSITION, not a name: the literal party names only exist after the
    backend's metadata pass. */
export type PihakKita = 'pertama' | 'kedua';

export interface PartyChoice {
  pihak: PihakKita;
  /** One of the fixed role labels (Penyedia, Pelanggan, Pemberi Kerja,
      Penerima Kerja) or null when the user skips it. */
  peran?: string | null;
  /** Selected Legal Playbook categories to enforce for this analysis. */
  playbookCategories?: string[] | null;
}

export interface UploadJob {
  id: string;
  filename: string;
  /** Epoch ms at queue time; used by retention pruning (Settings ›
      Advanced › Analysis history). Optional: records persisted before
      it existed are stamped at load time, so they are never pruned
      earlier than promised. */
  createdAt?: number;
  /** 'interrupted': the job was in flight when the page reloaded. Records
      persist in localStorage, the File itself cannot — so an interrupted
      job is honest history, not a resumable transfer (critique P1 #1). */
  status: 'processing' | 'done' | 'error' | 'interrupted';
  /** Failure reason. Stored as a Msg (key + params) so it re-renders in the
      active language; records persisted before 2026-10-14 hold a plain
      string, which msg() shows as-is. */
  error?: Msg | string;
  /** Backend report id of a finished job (FEAT phase-2c fix 2026-10-24:
      lets open pages react to the NEW analysis — the pengguna notebook
      navigates to the new document instead of re-fetching the old one;
      persisted records before this field simply lack it). */
  reportId?: string;
}

export interface ContractUploadContextType {
  jobs: UploadJob[];
  /** Queue an analyze → save-to-history job that keeps running across route changes */
  startUpload: (file: File, useOCR: boolean, notebookId?: string, party?: PartyChoice) => void;
  /** Queue multiple files as background analyze → save-to-history jobs */
  startBatchUpload: (files: File[], useOCR: boolean, notebookId?: string, party?: PartyChoice) => void;
  /** Queue multiple files as background internal reference-base uploads (/api/upload-internal) */
  startReferenceUpload: (files: File[], reportId: string, onSuccess?: () => void, replace?: boolean) => void;
  /** Re-run a failed job whose File is still held in memory (same session).
      Jobs restored from storage have no file left — the provider says so
      via toast instead of failing silently. */
  retryJob: (id: string) => void;
  /** Drop finished records (done/error/interrupted) from the panel + storage */
  clearJobs: () => void;
  /** Push a message onto the shared toast deck; ttl defaults per kind
      (errors stay longer). Optional anchorEl overrides the default
      NotificationTrigger anchor for button-morph transitions. */
  notify: (kind: ToastKind, message: Msg | string, ttl?: number, anchorEl?: HTMLElement | null, description?: string) => void;
  /** Recent toast history for the NotificationDock Toasts tab */
  recentToasts?: ToastItem[];
  clearRecentToasts?: () => void;
  /** Persisted server inbox notifications (invites, access requests, grants) */
  inboxNotifications?: InboxNotification[];
  inboxUnreadCount?: number;
  markInboxRead?: (notificationId?: string) => Promise<void>;
  deleteInboxItem?: (notificationId: string) => Promise<void>;
  clearInbox?: () => Promise<void>;
  approveAccessRequest?: (requestId: string, role?: 'editor' | 'viewer') => Promise<void>;
  denyAccessRequest?: (requestId: string) => Promise<void>;
  /** Register the live NotificationTrigger anchor element for button-morphs */
  registerNotificationAnchor?: (el: HTMLElement | null) => void;
  /** Listen for finished jobs (done or error); returns an unsubscribe function */
  subscribe: (listener: (job: UploadJob) => void) => () => void;
}

export const ContractUploadContext = createContext<ContractUploadContextType | undefined>(undefined);

export const useContractUpload = () => {
  const context = useContext(ContractUploadContext);
  if (context === undefined) {
    throw new Error('useContractUpload must be used within an UploadProvider');
  }
  return context;
};
