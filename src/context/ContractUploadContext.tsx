import React, { useCallback, useEffect, useRef, useState } from 'react';
import api, { isHttpError, isAbortError } from '../services/api';
import { getSettings, subscribeSettings } from '../settings';
import { useStrings, msg, LocalizedError, type Msg } from '../i18n';
import { apiErrorMsg } from '../apiErrors';
import { ContractUploadContext, type UploadJob, type PartyChoice } from '../hooks/useContractUpload';
import type { ToastKind } from '../components/notifications/types';
import { useNotificationDeck } from '../hooks/useNotificationDeck';
import { useInboxNotifications } from '../hooks/useInboxNotifications';
import { MAX_JOBS, loadPersistedJobs, persistJobs, pruneByRetention } from '../uploadJobs';
import { useJobStatus } from './JobStatusContext';
import FloatingUploadInspector from '../components/FloatingUploadInspector';
import { NotificationDeck } from '../components/notifications/NotificationDeck';
import { MorphGhostLayer } from '../components/notifications/MorphGhostLayer';

/* Lives above the router so contract-analysis uploads survive navigation:
   the modal only hands the file over, the provider runs the pipeline,
   notifies via toasts, and tells subscribers (Contracts page) when done. */
export const UploadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [jobs, setJobs] = useState<UploadJob[]>(() =>
    pruneByRetention(loadPersistedJobs(), getSettings().jobRetentionDays)
  );
  const t = useStrings();
  const deck = useNotificationDeck(4);
  const inbox = useInboxNotifications((notif) => {
    deck.pushToast({
      kind: notif.kind,
      title: notif.title,
      description: notif.description ?? undefined,
      durationMs: notif.kind === 'error' ? 9000 : 5500,
    });
  });
  const listenersRef = useRef<Set<(job: UploadJob) => void>>(new Set());
  const fileRefs = useRef<Map<string, { file: File; useOCR: boolean; notebookId?: string; party?: PartyChoice }>>(new Map());
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  const { addJob, updateJob, updateProgress, updateStages, setJobReportId, registerCancelHandler } = useJobStatus();
  const uploadQueueRef = useRef<Array<{ id: string; filename: string; file: File; useOCR: boolean; notebookId?: string; party?: PartyChoice }>>([]);
  const extractQueueRef = useRef<Array<{ id: string; filename: string; backendJobId: string; savedReportId: string }>>([]);
  const analyzeQueueRef = useRef<Array<{ id: string; filename: string; backendJobId: string; savedReportId: string }>>([]);
  const saveQueueRef = useRef<Array<{ id: string; filename: string; savedReportId: string; data: any }>>([]);

  const activeWorkersRef = useRef(0);
  const activeAnalyzeCountRef = useRef(0);
  const MAX_WORKERS = 4;
  // Serialize heavy LLM analysis stage (1 at a time) so multi-file batch uploads
  // never overwhelm the upstream LLM provider with concurrent socket resets.
  const MAX_CONCURRENT_ANALYZE = 1;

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

  const pushToast = useCallback((kind: ToastKind, message: Msg, ttl: number, anchorEl?: HTMLElement | null, description?: string) => {
    deck.pushToast({
      kind,
      title: msg(t, message),
      description,
      durationMs: ttl,
      anchorEl,
    });
  }, [deck, t]);

  /** Shared toast entry point for pages (delete/save/load failures) so the
      whole app speaks through one notification system. */
  const notify = useCallback((kind: ToastKind, message: Msg | string, ttl?: number, anchorEl?: HTMLElement | null, description?: string) => {
    const msgObj: Msg = typeof message === 'string' ? { text: message } : message;
    pushToast(kind, msgObj, ttl ?? (kind === 'error' ? 12000 : 4500), anchorEl, description);
  }, [pushToast]);

  const subscribe = useCallback((listener: (job: UploadJob) => void) => {
    listenersRef.current.add(listener);
    return () => { listenersRef.current.delete(listener); };
  }, []);

  const removeFromAllQueues = (id: string) => {
    uploadQueueRef.current = uploadQueueRef.current.filter(item => item.id !== id);
    extractQueueRef.current = extractQueueRef.current.filter(item => item.id !== id);
    analyzeQueueRef.current = analyzeQueueRef.current.filter(item => item.id !== id);
    saveQueueRef.current = saveQueueRef.current.filter(item => item.id !== id);
  };

  /** 4-worker priority scheduler: Upload (frontline) -> Extract -> Analyze (cap 2) -> Save. */
  const dispatchNextWorkers = () => {
    while (activeWorkersRef.current < MAX_WORKERS) {
      if (uploadQueueRef.current.length > 0) {
        const next = uploadQueueRef.current.shift()!;
        activeWorkersRef.current++;
        runUploadStage(next.id, next.filename, next.file, next.useOCR, next.notebookId, next.party, () => {
          activeWorkersRef.current--;
          window.setTimeout(dispatchNextWorkers, 50);
        });
      } else if (extractQueueRef.current.length > 0) {
        const next = extractQueueRef.current.shift()!;
        activeWorkersRef.current++;
        runExtractStage(next.id, next.filename, next.backendJobId, next.savedReportId, () => {
          activeWorkersRef.current--;
          window.setTimeout(dispatchNextWorkers, 50);
        });
      } else if (analyzeQueueRef.current.length > 0 && activeAnalyzeCountRef.current < MAX_CONCURRENT_ANALYZE) {
        const next = analyzeQueueRef.current.shift()!;
        activeWorkersRef.current++;
        activeAnalyzeCountRef.current++;
        runAnalyzeStage(next.id, next.filename, next.backendJobId, next.savedReportId, () => {
          activeAnalyzeCountRef.current--;
          activeWorkersRef.current--;
          window.setTimeout(dispatchNextWorkers, 50);
        });
      } else if (saveQueueRef.current.length > 0) {
        const next = saveQueueRef.current.shift()!;
        activeWorkersRef.current++;
        runSaveStage(next.id, next.filename, next.savedReportId, next.data, () => {
          activeWorkersRef.current--;
          window.setTimeout(dispatchNextWorkers, 50);
        });
      } else {
        break;
      }
    }
  };

  const cleanupPendingReport = (savedReportId?: string) => {
    if (!savedReportId) return;
    api.delete(`/api/compliance-history/${savedReportId}`).catch(() => { });
  };

  const handleJobFailure = (id: string, filename: string, err: unknown, savedReportId?: string) => {
    cleanupPendingReport(savedReportId);
    if (isAbortError(err) || (err instanceof LocalizedError && 'key' in err.msg && err.msg.key === 'pqToastCancelled')) {
      const cancelJobRecord: UploadJob = { id, filename, status: 'error', error: { key: 'pqToastCancelled' }, reportId: savedReportId };
      setJobs(prev => prev.map(j => (j.id === id ? { ...j, ...cancelJobRecord } : j)));
      updateJob(id, 'failed');
      listenersRef.current.forEach(listener => listener(cancelJobRecord));
      return;
    }

    const reason: Msg = err instanceof LocalizedError ? err.msg : { key: 'errSystem' };
    notify('error', reason);
    const errJob: UploadJob = { id, filename, status: 'error', error: reason, reportId: savedReportId };
    setJobs(prev => prev.map(j => (j.id === id ? { ...j, ...errJob } : j)));
    updateJob(id, 'failed');
    listenersRef.current.forEach(listener => listener(errJob));
  };

  const registerBackendCancel = (id: string, controller: AbortController, backendJobId?: string, savedReportId?: string) => {
    registerCancelHandler?.(id, () => {
      controller.abort();
      removeFromAllQueues(id);
      fileRefs.current.delete(id);
      if (backendJobId) {
        api.post(`/api/check-compliance/cancel/${backendJobId}`).catch(() => { });
      }
      cleanupPendingReport(savedReportId);
      setJobs(prev => prev.map(j => (j.id === id ? { ...j, status: 'error', error: { key: 'pqToastCancelled' } } : j)));
    });
  };

  const pollStageUntil = async (
    id: string,
    backendJobId: string,
    targetStatuses: string[],
    controller: AbortController
  ): Promise<any> => {
    while (!controller.signal.aborted) {
      const statusRes = await api.get(`/api/check-compliance/status/${backendJobId}`, {
        signal: controller.signal,
      }).catch((e) => {
        if (isAbortError(e)) throw new LocalizedError({ key: 'pqToastCancelled' });
        throw new LocalizedError(apiErrorMsg(e, 'errProcessDoc'));
      });

      const payload = statusRes.data;
      const st = payload?.stages;
      const extPct = st?.extract?.progress ?? 0;
      const extStatus = st?.extract?.status ?? 'idle';
      const extLabel = st?.extract?.label ?? 'Mengekstrak dokumen...';
      const anaPct = st?.analyze?.progress ?? 0;
      const anaStatus = st?.analyze?.status ?? 'idle';
      const anaLabel = st?.analyze?.label ?? 'Menganalisis regulasi...';

      const activeLabel = anaStatus === 'active' ? anaLabel : extLabel;
      const overall = 25 + Math.round((extPct * 0.25) + (anaPct * 0.40));

      updateStages(
        id,
        {
          upload: { progress: 100, label: 'Terunggah', status: 'done' },
          extract: { progress: extPct, label: extLabel, status: extStatus },
          analyze: { progress: anaPct, label: anaLabel, status: anaStatus },
        },
        overall,
        activeLabel
      );

      if (targetStatuses.includes(payload.status)) {
        return payload;
      }
      if (payload.status === 'cancelled') {
        throw new LocalizedError({ key: 'pqToastCancelled' });
      }
      if (payload.status === 'failed') {
        throw new LocalizedError(payload.error ? { text: payload.error } : { key: 'errProcessDoc' });
      }

      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, 900);
        controller.signal.addEventListener('abort', () => {
          window.clearTimeout(timer);
          reject(new LocalizedError({ key: 'pqToastCancelled' }));
        }, { once: true });
      });
    }
    throw new LocalizedError({ key: 'pqToastCancelled' });
  };

  /** Stage 1 (Upload Worker - Highest Priority): uploads file to /start,
      immediately creates the pending compliance_history row + attaches raw file
      so the document is accessible right away, then queues Extract. */
  const runUploadStage = (
    id: string,
    filename: string,
    file: File,
    useOCR: boolean,
    notebookId?: string,
    party?: PartyChoice,
    onDone?: () => void
  ) => {
    (async () => {
      const controller = new AbortController();
      abortControllersRef.current.set(id, controller);

      try {
        registerBackendCancel(id, controller);

        updateStages(id, {
          upload: { progress: 5, label: 'Mengunggah dokumen...', status: 'active' },
        }, 2, 'Mengunggah dokumen...');

        const formData = new FormData();
        formData.append('file', file);
        formData.append('use_ocr', useOCR.toString());
        if (notebookId) {
          formData.append('report_id', notebookId);
          formData.append('workspace_id', notebookId);
        }
        formData.append('pihak_kita', party?.pihak ?? 'pertama');
        if (party?.peran) formData.append('peran_kita', party.peran);
        if (Array.isArray(party?.playbookCategories) && party.playbookCategories.length > 0) {
          formData.append('playbook_categories', JSON.stringify(party.playbookCategories));
        }

        const startRes = await api.post('/api/check-compliance/start', formData, {
          signal: controller.signal,
          onUploadProgress: (progressEvent) => {
            if (progressEvent.total) {
              const pct = Math.min(90, Math.round((progressEvent.loaded * 90) / progressEvent.total));
              updateStages(
                id,
                { upload: { progress: pct, label: 'Mengunggah dokumen...', status: 'active' } },
                Math.round(pct * 0.25),
                'Mengunggah dokumen...'
              );
            }
          },
        }).catch((e) => {
          if (isAbortError(e)) throw new LocalizedError({ key: 'pqToastCancelled' });
          throw new LocalizedError(apiErrorMsg(e, 'errProcessDoc'));
        });

        const backendJobId = startRes?.data?.job_id as string | undefined;
        if (!backendJobId) {
          throw new LocalizedError({ key: 'errProcessDoc' });
        }

        // Create pending compliance_history record + attach raw file immediately
        // so the user can view/preview the uploaded document before analysis finishes.
        const saved = await api.post('/api/compliance-history', {
          filename,
          company_name: null,
          expiration_date: null,
          results: {},
          notebook_id: notebookId ?? null,
        }, { signal: controller.signal }).catch((e) => {
          if (isAbortError(e)) throw new LocalizedError({ key: 'pqToastCancelled' });
          throw new LocalizedError({ key: isHttpError(e) ? 'errSaveAnalysis' : 'errNetwork' });
        });

        const savedReportId = saved?.data?.report_id as string;
        if (savedReportId) {
          const fileForm = new FormData();
          fileForm.append('file', file);
          await api.post(`/api/compliance-history/${savedReportId}/file`, fileForm, { signal: controller.signal })
            .catch(() => { /* non-fatal */ });
          setJobReportId(id, savedReportId);
          setJobs(prev => prev.map(j => (j.id === id ? { ...j, reportId: savedReportId } : j)));
          listenersRef.current.forEach(listener =>
            listener({ id, filename, status: 'processing', reportId: savedReportId })
          );
        }

        updateStages(
          id,
          {
            upload: { progress: 100, label: 'Terunggah', status: 'done' },
            extract: { progress: 0, label: 'Menunggu ekstraksi...', status: 'idle' },
          },
          25,
          'Terunggah, menunggu ekstraksi...'
        );

        abortControllersRef.current.delete(id);
        extractQueueRef.current.push({ id, filename, backendJobId, savedReportId });
      } catch (err) {
        abortControllersRef.current.delete(id);
        handleJobFailure(id, filename, err);
      } finally {
        onDone?.();
      }
    })();
  };

  /** Stage 2 (Extract Worker): runs Pass 0-1 on backend, then queues Analyze. */
  const runExtractStage = (
    id: string,
    filename: string,
    backendJobId: string,
    savedReportId: string,
    onDone?: () => void
  ) => {
    (async () => {
      const controller = new AbortController();
      abortControllersRef.current.set(id, controller);

      try {
        registerBackendCancel(id, controller, backendJobId, savedReportId);
        await api.post(`/api/check-compliance/extract/${backendJobId}`, null, {
          signal: controller.signal,
        }).catch((e) => {
          if (isAbortError(e)) throw new LocalizedError({ key: 'pqToastCancelled' });
          throw new LocalizedError(apiErrorMsg(e, 'errProcessDoc'));
        });

        await pollStageUntil(id, backendJobId, ['extracted', 'completed'], controller);

        updateStages(
          id,
          {
            extract: { progress: 100, label: 'Ekstraksi selesai', status: 'done' },
            analyze: { progress: 0, label: 'Menunggu analisis...', status: 'idle' },
          },
          50,
          'Ekstraksi selesai, menunggu analisis...'
        );

        abortControllersRef.current.delete(id);
        analyzeQueueRef.current.push({ id, filename, backendJobId, savedReportId });
      } catch (err) {
        abortControllersRef.current.delete(id);
        handleJobFailure(id, filename, err, savedReportId);
      } finally {
        onDone?.();
      }
    })();
  };

  /** Stage 3 (Analyze Worker - capped at 2): runs Pass 2-4 on backend, then queues Save. */
  const runAnalyzeStage = (
    id: string,
    filename: string,
    backendJobId: string,
    savedReportId: string,
    onDone?: () => void
  ) => {
    (async () => {
      const controller = new AbortController();
      abortControllersRef.current.set(id, controller);

      try {
        registerBackendCancel(id, controller, backendJobId, savedReportId);
        await api.post(`/api/check-compliance/analyze/${backendJobId}`, null, {
          signal: controller.signal,
        }).catch((e) => {
          if (isAbortError(e)) throw new LocalizedError({ key: 'pqToastCancelled' });
          throw new LocalizedError(apiErrorMsg(e, 'errProcessDoc'));
        });

        const completed = await pollStageUntil(id, backendJobId, ['completed'], controller);
        const data = completed.result;
        if (!data) {
          throw new LocalizedError({ key: 'errProcessDoc' });
        }

        updateStages(
          id,
          {
            analyze: { progress: 100, label: 'Analisis selesai', status: 'done' },
            save: { progress: 0, label: 'Menunggu simpan...', status: 'idle' },
          },
          90,
          'Menunggu penyimpanan...'
        );

        abortControllersRef.current.delete(id);
        saveQueueRef.current.push({ id, filename, savedReportId, data });
      } catch (err) {
        abortControllersRef.current.delete(id);
        handleJobFailure(id, filename, err, savedReportId);
      } finally {
        onDone?.();
      }
    })();
  };

  /** Stage 4 (Save Worker): attaches final analysis results to the existing history row. */
  const runSaveStage = (
    id: string,
    filename: string,
    savedReportId: string,
    data: any,
    onDone?: () => void
  ) => {
    (async () => {
      const controller = new AbortController();
      abortControllersRef.current.set(id, controller);

      try {
        registerBackendCancel(id, controller);
        updateStages(
          id,
          { save: { progress: 40, label: 'Menyimpan analisis...', status: 'active' } },
          95,
          'Menyimpan hasil analisis...'
        );

        const results = data.report;
        const summary = data.summary || null;

        await api.put(`/api/compliance-history/${savedReportId}/analysis`, {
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
            ...(Array.isArray(data.bilingual_glossary)
              ? { bilingual_glossary: data.bilingual_glossary }
              : {}),
            ...(Array.isArray(data.terminology_mismatches)
              ? { terminology_mismatches: data.terminology_mismatches }
              : {}),
            ...(Array.isArray(data.playbook_results)
              ? { playbook_results: data.playbook_results }
              : {}),
          },
        }, { signal: controller.signal }).catch((e) => {
          if (isAbortError(e)) throw new LocalizedError({ key: 'pqToastCancelled' });
          throw new LocalizedError({ key: isHttpError(e) ? 'errSaveAnalysis' : 'errNetwork' });
        });

        const doneJob: UploadJob = { id, filename, status: 'done', error: undefined, reportId: savedReportId };
        fileRefs.current.delete(id);
        abortControllersRef.current.delete(id);
        setJobs(prev => prev.map(j => (j.id === id ? { ...j, ...doneJob } : j)));
        updateStages(
          id,
          { save: { progress: 100, label: 'Tersimpan', status: 'done' } },
          100,
          'Analisis selesai'
        );
        updateJob(id, 'completed');
        pushToast('success', { key: 'ucDoneToast', params: { filename } }, 5000);
        listenersRef.current.forEach(listener => listener(doneJob));
      } catch (err) {
        abortControllersRef.current.delete(id);
        handleJobFailure(id, filename, err);
      } finally {
        abortControllersRef.current.delete(id);
        onDone?.();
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
      addJob(id, 'uploading', filename, 'contract', 0, 'Menunggu antrean...');
      registerCancelHandler?.(id, () => {
        removeFromAllQueues(id);
        fileRefs.current.delete(id);
        setJobs(prev => prev.map(j => (j.id === id ? { ...j, status: 'error', error: { key: 'pqToastCancelled' } } : j)));
      });
      uploadQueueRef.current.push({ id, filename, file, useOCR, notebookId, party });
    });

    setJobs(prev => [...prev, ...newJobs].slice(-MAX_JOBS));

    dispatchNextWorkers();
  };

  const retryJob = (id: string) => {
    const ref = fileRefs.current.get(id);
    const job = jobs.find(j => j.id === id);
    if (!ref || !job) {
      pushToast('error', {
        key: 'ucFileGone',
        params: { filename: job?.filename ?? { key: 'ucFileGoneName' } },
      }, 12000);
      return;
    }
    setJobs(prev => prev.map(j => (j.id === id ? { ...j, status: 'processing' as const, error: undefined } : j)));
    addJob(id, 'uploading', job.filename, 'contract', 0, 'Menunggu antrean...');
    registerCancelHandler?.(id, () => {
      removeFromAllQueues(id);
      fileRefs.current.delete(id);
      setJobs(prev => prev.map(j => (j.id === id ? { ...j, status: 'error', error: { key: 'pqToastCancelled' } } : j)));
    });
    uploadQueueRef.current.push({ id, filename: job.filename, file: ref.file, useOCR: ref.useOCR, notebookId: ref.notebookId, party: ref.party });
    dispatchNextWorkers();
  };

  const clearJobs = () => {
    // In-flight jobs stay (they still own a pending promise + toast);
    // terminal records leave the panel and the storage.
    jobs.forEach(j => { if (j.status !== 'processing') fileRefs.current.delete(j.id); });
    setJobs(prev => prev.filter(j => j.status === 'processing'));
  };

  const processNextReferenceInQueue = () => {
    if (refActiveRef.current >= 1 || refQueueRef.current.length === 0) {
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
        pushToast('success', { key: 'nbRefUploadDoneToast', params: { filename: next.filename } }, 5000);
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
    <ContractUploadContext.Provider
      value={{
        jobs,
        startUpload,
        startBatchUpload,
        startReferenceUpload,
        retryJob,
        clearJobs,
        notify,
        recentToasts: deck.recentToasts,
        clearRecentToasts: deck.clearRecentToasts,
        inboxNotifications: inbox.items,
        inboxUnreadCount: inbox.unreadCount,
        markInboxRead: inbox.markRead,
        deleteInboxItem: inbox.deleteItem,
        clearInbox: inbox.clearInbox,
        approveAccessRequest: inbox.approveAccessRequest,
        denyAccessRequest: inbox.denyAccessRequest,
        registerNotificationAnchor: deck.registerAnchor,
        subscribe,
      }}
    >
      {children}
      {/* Floating dockable pipeline inspector */}
      <FloatingUploadInspector />
      {/* Dedicated fixed overlay for WAAPI button-morph ghosts */}
      <MorphGhostLayer ghosts={deck.ghosts} />
      {/* Stacked / expandable notification deck */}
      <NotificationDeck
        state={deck.state}
        deckListRef={deck.deckListRef}
        onExpand={deck.expand}
        onCollapse={deck.collapse}
        onDismiss={deck.dismissToast}
        onClearAll={deck.clearAll}
        onHoverChange={deck.setHovered}
        onFocusChange={deck.setFocused}
        onScrollableActiveChange={deck.setScrollableActive}
        onClearUnseenTop={() => deck.setHasUnseenTop(false)}
      />
    </ContractUploadContext.Provider>
  );
};
