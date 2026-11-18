import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle, RefreshCw, X } from 'lucide-react';
import api, { isHttpError, isAbortError } from '../services/api';
import { getSettings, subscribeSettings } from '../settings';
import { useStrings, msg, LocalizedError, type Msg } from '../i18n';
import { apiErrorMsg } from '../apiErrors';
import { ContractUploadContext, type UploadJob, type PartyChoice } from '../hooks/useContractUpload';
import { MAX_JOBS, loadPersistedJobs, persistJobs, pruneByRetention } from '../uploadJobs';
import { useJobStatus } from './JobStatusContext';
import FloatingUploadInspector from '../components/FloatingUploadInspector';

interface UploadToast {
  id: number;
  kind: 'info' | 'success' | 'error';
  /* A Msg, not text: toasts re-render in the active language. */
  message: Msg;
}

/* Lives above the router so contract-analysis uploads survive navigation:
   the modal only hands the file over, the provider runs the pipeline,
   notifies via toasts, and tells subscribers (Contracts page) when done. */
export const UploadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [jobs, setJobs] = useState<UploadJob[]>(() =>
    pruneByRetention(loadPersistedJobs(), getSettings().jobRetentionDays)
  );
  const t = useStrings();
  const [toasts, setToasts] = useState<UploadToast[]>([]);
  const listenersRef = useRef<Set<(job: UploadJob) => void>>(new Set());
  const toastIdRef = useRef(0);
  const fileRefs = useRef<Map<string, { file: File; useOCR: boolean; notebookId?: string; party?: PartyChoice }>>(new Map());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  const { addJob, updateJob, updateProgress, registerCancelHandler } = useJobStatus();
  const queueRef = useRef<Array<{ id: string; filename: string; file: File; useOCR: boolean; notebookId?: string; party?: PartyChoice }>>([]);
  const activeCountRef = useRef(0);
  const MAX_CONCURRENT = 1;
  const refQueueRef = useRef<Array<{ id: string; filename: string; file: File; reportId: string; onSuccess?: () => void; replace?: boolean }>>([]);
  const refActiveRef = useRef(0);

  useEffect(() => {
    persistJobs(jobs);
  }, [jobs]);

  // Retention changes apply immediately: the moment a window is picked in
  // Settings › Advanced, older finished records are pruned. Identity is
  // preserved when nothing qualifies, so the persistence effect does not
  // re-fire pointlessly.
  useEffect(
    () =>
      subscribeSettings(() => {
        const days = getSettings().jobRetentionDays;
        setJobs(prev => {
          const next = pruneByRetention(prev, days);
          return next.length === prev.length ? prev : next;
        });
      }),
    []
  );

  const dismissToast = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const pushToast = useCallback((kind: UploadToast['kind'], message: Msg, ttl: number) => {
    const id = ++toastIdRef.current;
    setToasts(prev => [...prev, { id, kind, message }]);
    window.setTimeout(() => dismissToast(id), ttl);
  }, [dismissToast]);

  /** Shared toast entry point for pages (delete/save/load failures) so the
      whole app speaks through one notification system. */
  const notify = useCallback((kind: UploadToast['kind'], message: Msg | string, ttl?: number) => {
    const msgObj: Msg = typeof message === 'string' ? { text: message } : message;
    pushToast(kind, msgObj, ttl ?? (kind === 'error' ? 12000 : 6000));
  }, [pushToast]);

  const subscribe = useCallback((listener: (job: UploadJob) => void) => {
    listenersRef.current.add(listener);
    return () => { listenersRef.current.delete(listener); };
  }, []);

  const processNextInQueue = () => {
    if (activeCountRef.current >= MAX_CONCURRENT || queueRef.current.length === 0) {
      return;
    }
    const next = queueRef.current.shift();
    if (!next) return;

    activeCountRef.current++;
    runJob(next.id, next.filename, next.file, next.useOCR, next.notebookId, next.party, () => {
      activeCountRef.current--;
      window.setTimeout(processNextInQueue, 500);
    });
  };

  /** The analyze → save pipeline for one job id. The job record must already
      exist in state (startUpload/retryJob put it there as 'processing').
      notebookId: set when the upload was started inside a notebook so the
      new document JOINS that notebook's document list (grouped notebooks).
      party: whose side the plus/minus scoring is for; defaults to the first
      party so an upload from an older caller still works. */
  const runJob = (
    id: string,
    filename: string,
    file: File,
    useOCR: boolean,
    notebookId?: string,
    party?: PartyChoice,
    onFinished?: () => void
  ) => {
    (async () => {
      const controller = new AbortController();
      abortControllersRef.current.set(id, controller);
      let progressTimer: number | null = null;

      try {
        // Register cancellation callback in JobStatusContext
        registerCancelHandler?.(id, () => {
          controller.abort();
          queueRef.current = queueRef.current.filter(item => item.id !== id);
          fileRefs.current.delete(id);
          setJobs(prev => prev.map(j => (j.id === id ? { ...j, status: 'error', error: { key: 'pqToastCancelled' } } : j)));
        });

        let currentProgress = 15;
        updateProgress?.(id, currentProgress, 'Mengunggah & memproses dokumen...');

        // Start progressive multi-stage simulation timer immediately
        progressTimer = window.setInterval(() => {
          if (currentProgress < 92) {
            const inc = currentProgress < 40 ? 4 : currentProgress < 70 ? 3 : 1;
            currentProgress = Math.min(92, currentProgress + inc);
            let stageDesc = 'Mengekstrak teks & pasal...';
            if (currentProgress >= 35) stageDesc = 'Identifikasi struktur pasal...';
            if (currentProgress >= 60) stageDesc = 'Validasi regulasi OJK & BI...';
            if (currentProgress >= 80) stageDesc = 'Menyusun laporan kepatuhan...';
            updateProgress?.(id, currentProgress, stageDesc);
          }
        }, 900);

        const formData = new FormData();
        formData.append('file', file);
        formData.append('use_ocr', useOCR.toString());
        if (notebookId) formData.append('report_id', notebookId);
        // Whose side the per-clause plus/minus is scored for. Position only:
        // the literal party names are resolved server-side after the metadata
        // pass (see check_compliance).
        formData.append('pihak_kita', party?.pihak ?? 'pertama');
        if (party?.peran) formData.append('peran_kita', party.peran);

        // Upload with live byte-progress tracking & abort signal
        const response = await api.post('/api/check-compliance', formData, {
          signal: controller.signal,
          onUploadProgress: (progressEvent) => {
            if (progressEvent.total) {
              const uploadPct = Math.min(30, Math.round((progressEvent.loaded * 30) / progressEvent.total));
              if (uploadPct > currentProgress) {
                currentProgress = uploadPct;
                updateProgress?.(id, currentProgress, 'Mengunggah file dokumen...');
              }
            }
          },
        }).catch((e) => {
          if (progressTimer) {
            window.clearInterval(progressTimer);
            progressTimer = null;
          }
          if (isAbortError(e)) {
            throw new LocalizedError({ key: 'pqToastCancelled' });
          }
          throw new LocalizedError(apiErrorMsg(e, 'errProcessDoc'));
        });

        if (progressTimer) {
          window.clearInterval(progressTimer);
          progressTimer = null;
        }
        updateProgress?.(id, 95, 'Menyimpan riwayat analisis...');

        const data = response.data;
        const results = data.report;
        const summary = data.summary || null;

        const saved = await api.post('/api/compliance-history', {
          filename,
          company_name: summary?.pihak_pertama && summary?.pihak_kedua
            ? `${summary.pihak_pertama} & ${summary.pihak_kedua}`
            : summary?.pihak_pertama || summary?.pihak_kedua || null,
          expiration_date: summary?.tanggal_berakhir || null,
          results: {
            summary,
            results,
            ...(data.detected_contract_type ? { detected_contract_type: data.detected_contract_type } : {}),
            ...(Array.isArray(data.missing_clauses) ? { missing_clauses: data.missing_clauses } : {}),
            ...(data.layout_mode ? { layout_mode: data.layout_mode } : {}),
            ...(data.column_order ? { column_order: data.column_order } : {}),
            ...(data.governing_language ? { governing_language: data.governing_language } : {}),
            ...(Array.isArray(data.segments) ? { segments: data.segments } : {}),
            ...(Array.isArray(data.translation_discrepancies)
              ? { translation_discrepancies: data.translation_discrepancies }
              : {}),
          },
          notebook_id: notebookId ?? null,
        }, { signal: controller.signal }).catch((e) => {
          if (isAbortError(e)) throw new LocalizedError({ key: 'pqToastCancelled' });
          throw new LocalizedError({ key: isHttpError(e) ? 'errSaveAnalysis' : 'errNetwork' });
        });

        const savedReportId = saved?.data?.report_id;
        if (savedReportId) {
          const fileForm = new FormData();
          fileForm.append('file', file);
          await api.post(`/api/compliance-history/${savedReportId}/file`, fileForm, { signal: controller.signal })
            .catch(() => { /* non-fatal: preview falls back to summary card */ });
        }

        const doneJob: UploadJob = { id, filename, status: 'done', error: undefined, reportId: savedReportId };
        fileRefs.current.delete(id);
        abortControllersRef.current.delete(id);
        setJobs(prev => prev.map(j => (j.id === id ? { ...j, ...doneJob } : j)));
        // Handled cleanly by FloatingUploadInspector completion badge
        updateProgress(id, 100, 'Analisis selesai');
        updateJob(id, 'completed');
        listenersRef.current.forEach(listener => listener(doneJob));
      } catch (err) {
        if (progressTimer) window.clearInterval(progressTimer);
        abortControllersRef.current.delete(id);

        // Cancellation handling: quiet status update, no alarming red toast
        if (isAbortError(err) || (err instanceof LocalizedError && 'key' in err.msg && err.msg.key === 'pqToastCancelled')) {
          const cancelJobRecord: UploadJob = { id, filename, status: 'error', error: { key: 'pqToastCancelled' } };
          setJobs(prev => prev.map(j => (j.id === id ? { ...j, ...cancelJobRecord } : j)));
          updateJob(id, 'failed');
          listenersRef.current.forEach(listener => listener(cancelJobRecord));
          return;
        }

        // Persist the reason as a Msg so the failure re-renders in the active language.
        const reason: Msg = err instanceof LocalizedError ? err.msg : { key: 'errSystem' };
        const errJob: UploadJob = { id, filename, status: 'error', error: reason };
        setJobs(prev => prev.map(j => (j.id === id ? { ...j, ...errJob } : j)));
        updateJob(id, 'failed');
        listenersRef.current.forEach(listener => listener(errJob));
      } finally {
        if (progressTimer) window.clearInterval(progressTimer);
        abortControllersRef.current.delete(id);
        onFinished?.();
      }
    })();
  };

  const startUpload = (file: File, useOCR: boolean, notebookId?: string, party?: PartyChoice) => {
    startBatchUpload([file], useOCR, notebookId, party);
  };

  const startBatchUpload = (files: File[], useOCR: boolean, notebookId?: string, party?: PartyChoice) => {
    if (!files.length) return;

    const newJobs: UploadJob[] = [];
    files.forEach((file) => {
      const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const filename = file.name;
      fileRefs.current.set(id, { file, useOCR, notebookId, party });
      newJobs.push({ id, filename, status: 'processing' as const, createdAt: Date.now() });
      addJob(id, 'uploading', filename, 'contract', 10, 'Menunggu antrean...');
      registerCancelHandler?.(id, () => {
        queueRef.current = queueRef.current.filter(item => item.id !== id);
        fileRefs.current.delete(id);
        setJobs(prev => prev.map(j => (j.id === id ? { ...j, status: 'error', error: { key: 'pqToastCancelled' } } : j)));
      });
      queueRef.current.push({ id, filename, file, useOCR, notebookId, party });
    });

    setJobs(prev => [...prev, ...newJobs].slice(-MAX_JOBS));

    processNextInQueue();
  };

  const retryJob = (id: string) => {
    const ref = fileRefs.current.get(id);
    const job = jobs.find(j => j.id === id);
    if (!ref || !job) {
      // Restored from storage after a reload — the File is gone for good.
      pushToast('error', {
        key: 'ucFileGone',
        params: { filename: job?.filename ?? { key: 'ucFileGoneName' } },
      }, 12000);
      return;
    }
    // Spread preserves createdAt; error: undefined clears the failure message.
    setJobs(prev => prev.map(j => (j.id === id ? { ...j, status: 'processing' as const, error: undefined } : j)));
    addJob(id, 'uploading', job.filename, 'contract', 10, 'Menunggu antrean...');
    registerCancelHandler?.(id, () => {
      queueRef.current = queueRef.current.filter(item => item.id !== id);
      fileRefs.current.delete(id);
      setJobs(prev => prev.map(j => (j.id === id ? { ...j, status: 'error', error: { key: 'pqToastCancelled' } } : j)));
    });
    queueRef.current.push({ id, filename: job.filename, file: ref.file, useOCR: ref.useOCR, notebookId: ref.notebookId, party: ref.party });
    processNextInQueue();
  };

  const clearJobs = () => {
    // In-flight jobs stay (they still own a pending promise + toast);
    // terminal records leave the panel and the storage.
    jobs.forEach(j => { if (j.status !== 'processing') fileRefs.current.delete(j.id); });
    setJobs(prev => prev.filter(j => j.status === 'processing'));
  };

  const processNextReferenceInQueue = () => {
    if (refActiveRef.current >= MAX_CONCURRENT || refQueueRef.current.length === 0) {
      return;
    }
    const next = refQueueRef.current.shift();
    if (!next) return;

    refActiveRef.current++;
    (async () => {
      const { id, file, reportId, onSuccess, replace } = next;
      const controller = new AbortController();
      abortControllersRef.current.set(id, controller);
      let progressTimer: number | null = null;
      let currentProgress = 10;

      try {
        registerCancelHandler?.(id, () => {
          controller.abort();
          refQueueRef.current = refQueueRef.current.filter(item => item.id !== id);
        });

        updateProgress(id, 10, 'Mengunggah dokumen referensi...');

        const form = new FormData();
        form.append('file', file);
        form.append('report_id', reportId);
        if (replace) form.append('replace', 'true');

        await api.post('/api/upload-internal', form, {
          timeout: 300_000,
          signal: controller.signal,
          onUploadProgress: (progressEvent) => {
            if (progressEvent.total) {
              const uploadPct = Math.min(65, Math.max(10, Math.round((progressEvent.loaded * 65) / progressEvent.total)));
              if (uploadPct > currentProgress) {
                currentProgress = uploadPct;
                updateProgress(id, currentProgress, 'Mengunggah dokumen referensi...');
              }
              if (progressEvent.loaded >= progressEvent.total && !progressTimer) {
                updateProgress(id, 70, 'Mengindeks ke basis referensi...');
                currentProgress = 70;
                progressTimer = window.setInterval(() => {
                  currentProgress = Math.min(93, currentProgress + 3);
                  updateProgress(id, currentProgress, 'Mengindeks ke basis referensi...');
                }, 800);
              }
            }
          },
        });

        if (progressTimer) {
          window.clearInterval(progressTimer);
          progressTimer = null;
        }
        updateProgress(id, 100, 'Referensi siap digunakan');
        updateJob(id, 'completed');
        onSuccess?.();
      } catch (err) {
        if (progressTimer) window.clearInterval(progressTimer);
        updateJob(id, 'failed');
        if (!isAbortError(err)) {
          pushToast('error', apiErrorMsg(err, 'nbRefUploadError'), 12000);
        }
      } finally {
        if (progressTimer) window.clearInterval(progressTimer);
        abortControllersRef.current.delete(id);
        refActiveRef.current--;
        window.setTimeout(processNextReferenceInQueue, 350);
      }
    })();
  };

  const startReferenceUpload = (files: File[], reportId: string, onSuccess?: () => void, replace = false) => {
    if (!files.length) return;
    files.forEach((file) => {
      const id = `ref-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      addJob(id, 'uploading', file.name, 'repository', 5, 'Menunggu antrean...');
      registerCancelHandler?.(id, () => {
        refQueueRef.current = refQueueRef.current.filter(item => item.id !== id);
      });
      refQueueRef.current.push({ id, filename: file.name, file, reportId, onSuccess, replace });
    });
    processNextReferenceInQueue();
  };

  return (
    <ContractUploadContext.Provider value={{ jobs, startUpload, startBatchUpload, startReferenceUpload, retryJob, clearJobs, notify, subscribe }}>
      {children}
      {/* Floating dockable pipeline inspector */}
      <FloatingUploadInspector />
      {/* Single live region: the container announces insertions; per-toast
          role="alert"/"status" would nest a second live region and make
          every toast double-announce (critique minor, 2026-10-06). */}
      <div className="upload-toast-container" aria-live="polite">
        {toasts.map(toast => (
          <div key={toast.id} className={`upload-toast upload-toast--${toast.kind}`}>
            {toast.kind === 'success' ? <CheckCircle size={16} /> : toast.kind === 'error' ? <AlertTriangle size={16} /> : <RefreshCw size={16} className="animate-spin-slow" />}
            <span>{msg(t, toast.message)}</span>
            <button type="button" className="upload-toast-close" onClick={() => dismissToast(toast.id)} aria-label={t.notifClose}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ContractUploadContext.Provider>
  );
};
