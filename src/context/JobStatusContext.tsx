/* This module intentionally exports the context hook alongside its provider.
   Keep Fast Refresh checks scoped to component-only modules. */
/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useCallback, useRef } from 'react';

export type JobStatus = 'idle' | 'uploading' | 'completed' | 'failed';

export type JobType = 'opinion' | 'contract' | 'repository';

export type PipelineStageKey = 'upload' | 'extract' | 'analyze' | 'save';
export type PipelineStageState = 'idle' | 'active' | 'done' | 'failed';

export interface StageProgress {
  progress: number;
  label?: string;
  status: PipelineStageState;
}

export type PipelineStages = Record<PipelineStageKey, StageProgress>;

export const createInitialPipelineStages = (): PipelineStages => ({
  upload: { progress: 0, status: 'idle' },
  extract: { progress: 0, status: 'idle' },
  analyze: { progress: 0, status: 'idle' },
  save: { progress: 0, status: 'idle' },
});

export interface JobEntry {
  id: string;
  status: JobStatus;
  label: string;
  type: JobType;
  /** epoch ms when the status last changed to completed/failed */
  finishedAt?: number;
  /** true until the user opens the notification panel */
  unread: boolean;
  /** 0 - 100 percentage */
  progress?: number;
  /** descriptive current stage */
  stage?: string;
  /** per-stage progress for contract analysis pipeline gauges */
  stages?: PipelineStages;
  /** backend compliance_history id once uploaded */
  reportId?: string;
}

export interface JobStatusContextProps {
  jobs: JobEntry[];
  /** Create or update a job entry */
  addJob: (id: string, status: JobStatus, label: string, type: JobType, progress?: number, stage?: string) => void;
  /** Update only the status (and finishedAt) of an existing job */
  updateJob: (id: string, status: JobStatus) => void;
  /** Update progress percentage and stage */
  updateProgress: (id: string, progress: number, stage?: string) => void;
  /** Update per-stage gauge progress for a job */
  updateStages: (
    id: string,
    patch: Partial<Record<PipelineStageKey, StageProgress>>,
    overallProgress?: number,
    stageLabel?: string
  ) => void;
  /** Attach the backend compliance_history reportId to an active job */
  setJobReportId: (id: string, reportId: string) => void;
  /** Register a cancellation callback for an in-flight job */
  registerCancelHandler: (id: string, handler: () => void) => void;
  /** Cancel an active job */
  cancelJob: (id: string) => void;
  /** Remove a job entirely */
  clearJob: (jobId: string) => void;
  /** Clear all terminal (completed/failed) jobs */
  clearFinished: () => void;
  /** Mark all jobs as read (badge goes to 0) */
  markAllRead: () => void;
  /** Count of unread completed/failed jobs — drives the badge */
  unreadCount: number;

  // ── legacy compat (NotificationDock + wiring sites still use these) ──
  /** @deprecated use addJob */
  addStatus: (jobId: string, status: JobStatus) => void;
  /** @deprecated use clearJob */
  clearStatus: (jobId: string) => void;
}

export const JobStatusContext = createContext<JobStatusContextProps | undefined>(undefined);

export const JobStatusProvider: React.FC<{ children: React.ReactNode; userId: string }> = ({
  children,
}) => {
  const [jobs, setJobs] = useState<JobEntry[]>([]);
  const cancelHandlersRef = useRef<Map<string, () => void>>(new Map());

  const registerCancelHandler = useCallback((id: string, handler: () => void) => {
    cancelHandlersRef.current.set(id, handler);
  }, []);

  const addJob = useCallback((id: string, status: JobStatus, label: string, type: JobType, progress?: number, stage?: string) => {
    setJobs(prev => {
      const existing = prev.find(j => j.id === id);
      const terminal = status === 'completed' || status === 'failed';
      if (existing) {
        return prev.map(j =>
          j.id === id
            ? {
                ...j,
                status,
                label,
                type,
                finishedAt: terminal ? Date.now() : j.finishedAt,
                unread: terminal ? true : j.unread,
                progress: progress !== undefined ? progress : j.progress,
                stage: stage !== undefined ? stage : j.stage,
              }
            : j,
        );
      }
      return [
        ...prev,
        {
          id,
          status,
          label,
          type,
          finishedAt: terminal ? Date.now() : undefined,
          unread: terminal,
          progress: progress ?? 0,
          stage: stage ?? 'Menunggu antrean...',
          stages: type === 'contract' ? createInitialPipelineStages() : undefined,
        },
      ];
    });
  }, []);

  const updateProgress = useCallback((id: string, progress: number, stage?: string) => {
    setJobs(prev =>
      prev.map(j => {
        if (j.id !== id) return j;
        return {
          ...j,
          progress: Math.max(0, Math.min(100, Math.round(progress))),
          stage: stage !== undefined ? stage : j.stage,
        };
      })
    );
  }, []);

  const updateStages = useCallback((
    id: string,
    patch: Partial<Record<PipelineStageKey, StageProgress>>,
    overallProgress?: number,
    stageLabel?: string
  ) => {
    setJobs(prev =>
      prev.map(j => {
        if (j.id !== id) return j;
        const base = j.stages ?? createInitialPipelineStages();
        const nextStages: PipelineStages = { ...base };
        (Object.keys(patch) as PipelineStageKey[]).forEach((key) => {
          const val = patch[key];
          if (val) {
            nextStages[key] = {
              ...val,
              progress: Math.max(0, Math.min(100, Math.round(val.progress))),
            };
          }
        });
        const computedPct = overallProgress !== undefined
          ? Math.max(0, Math.min(100, Math.round(overallProgress)))
          : Math.round(
              (nextStages.upload.progress +
                nextStages.extract.progress +
                nextStages.analyze.progress +
                nextStages.save.progress) / 4
            );
        return {
          ...j,
          stages: nextStages,
          progress: computedPct,
          stage: stageLabel !== undefined ? stageLabel : j.stage,
        };
      })
    );
  }, []);

  const setJobReportId = useCallback((id: string, reportId: string) => {
    setJobs(prev => prev.map(j => (j.id === id ? { ...j, reportId } : j)));
  }, []);

  const cancelJob = useCallback((id: string) => {
    const handler = cancelHandlersRef.current.get(id);
    if (handler) {
      try {
        handler();
      } catch (e) {
        console.error('Cancel handler error:', e);
      }
      cancelHandlersRef.current.delete(id);
    }
    setJobs(prev =>
      prev.map(j => {
        if (j.id !== id) return j;
        return {
          ...j,
          status: 'failed',
          stage: 'Dibatalkan pengguna',
          finishedAt: Date.now(),
          unread: true,
        };
      })
    );
  }, []);

  const updateJob = useCallback((id: string, status: JobStatus) => {
    if (status === 'completed' || status === 'failed') {
      cancelHandlersRef.current.delete(id);
    }
    setJobs(prev =>
      prev.map(j => {
        if (j.id !== id) return j;
        const terminal = status === 'completed' || status === 'failed';
        return {
          ...j,
          status,
          finishedAt: terminal ? Date.now() : j.finishedAt,
          unread: terminal ? true : j.unread,
          progress: terminal ? 100 : j.progress,
          stages: status === 'completed' && j.stages
            ? {
                upload: { ...j.stages.upload, progress: 100, status: 'done' },
                extract: { ...j.stages.extract, progress: 100, status: 'done' },
                analyze: { ...j.stages.analyze, progress: 100, status: 'done' },
                save: { ...j.stages.save, progress: 100, status: 'done' },
              }
            : j.stages,
          stage: status === 'completed'
            ? 'Selesai'
            : status === 'failed'
              ? (j.stage === 'Dibatalkan pengguna' ? 'Dibatalkan pengguna' : 'Gagal diproses')
              : j.stage,
        };
      }),
    );
  }, []);

  const clearJob = useCallback((id: string) => {
    cancelHandlersRef.current.delete(id);
    setJobs(prev => prev.filter(j => j.id !== id));
  }, []);

  const clearFinished = useCallback(() => {
    setJobs(prev => prev.filter(j => j.status === 'uploading' || j.status === 'idle'));
  }, []);

  const markAllRead = useCallback(() => {
    setJobs(prev => prev.map(j => ({ ...j, unread: false })));
  }, []);

  const unreadCount = jobs.filter(j => j.unread && (j.status === 'completed' || j.status === 'failed')).length;

  // ── legacy shim ──
  const addStatus = useCallback(
    (jobId: string, status: JobStatus) => {
      // Legacy callers don't supply a label/type; we infer a minimal entry.
      addJob(jobId, status, jobId, 'repository');
    },
    [addJob],
  );

  const clearStatus = useCallback((jobId: string) => clearJob(jobId), [clearJob]);

  // SSE connection – uncomment once the backend /notifications/{userId} endpoint is live.
  // useEffect(() => {
  //   const source = new EventSource(`/notifications/${_userId}`);
  //   source.addEventListener('message', (event) => {
  //     const data = JSON.parse(event.data);
  //     updateJob(data.jobId, data.status as JobStatus);
  //   });
  //   return () => { source.close(); };
  // }, [_userId]);

  return (
    <JobStatusContext.Provider
      value={{
        jobs,
        addJob,
        updateJob,
        updateProgress,
        updateStages,
        setJobReportId,
        registerCancelHandler,
        cancelJob,
        clearJob,
        clearFinished,
        markAllRead,
        unreadCount,
        addStatus,
        clearStatus,
      }}
    >
      {children}
    </JobStatusContext.Provider>
  );
};

export const useJobStatus = () => {
  const ctx = useContext(JobStatusContext);
  if (!ctx) throw new Error('useJobStatus must be used within JobStatusProvider');
  return ctx;
};
