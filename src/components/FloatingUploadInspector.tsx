import React, { useState, useEffect, useRef } from 'react';
import {
  Loader2,
  Ban,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  CheckCircle2,
  XCircle,
  FileText,
  X
} from 'lucide-react';
import {
  useJobStatus,
  type JobEntry,
} from '../context/JobStatusContext';
import { useDateFormatters } from '../format';
import { fill, useStrings } from '../i18n';
import LoadingOrb from './LoadingOrb';
import {
  PipelineGaugesGrid,
  PIPELINE_STAGE_ORDER,
} from './PipelineGauges';

const VISIBLE_QUEUE_COUNT = 2;

function isContractWorkerActive(job: JobEntry): boolean {
  if (job.stages) {
    return PIPELINE_STAGE_ORDER.some((k) => {
      const st = job.stages?.[k]?.status;
      return st === 'active' || st === 'done';
    });
  }
  return Boolean(job.stage && job.stage !== 'Menunggu antrean...');
}

export default function FloatingUploadInspector() {
  const { jobs, cancelJob } = useJobStatus();
  const { locale } = useDateFormatters();
  const t = useStrings();

  const activeJobs = jobs.filter(
    j => (j.type === 'contract' || j.type === 'repository') && (j.status === 'uploading' || j.status === 'idle')
  );
  // Priority: the job currently actively running (stage progressed beyond queue wait), or the first in line
  const currentJob = activeJobs.find(j => j.stage && j.stage !== 'Menunggu antrean...') || activeJobs[0] || null;
  const isContractMode = currentJob?.type === 'contract';

  const activeWorkers: JobEntry[] = isContractMode
    ? (() => {
      const contractJobs = activeJobs.filter(j => j.type === 'contract');
      const running = contractJobs.filter(isContractWorkerActive);
      return running.length > 0 ? running : (contractJobs[0] ? [contractJobs[0]] : []);
    })()
    : (currentJob ? [currentJob] : []);

  const activeWorkerIds = new Set(activeWorkers.map(w => w.id));
  const queuedJobs = activeJobs.filter(
    j => !activeWorkerIds.has(j.id) && j.type === currentJob?.type
  );

  // Track batch total across sequential queue processing
  const totalBatchRef = useRef(activeJobs.length);
  const [isQueueExpanded, setIsQueueExpanded] = useState(false);

  useEffect(() => {
    if (activeJobs.length === 0) {
      totalBatchRef.current = 0;
      setIsQueueExpanded(false);
    } else {
      totalBatchRef.current = Math.max(totalBatchRef.current, activeJobs.length);
    }
  }, [activeJobs.length]);

  useEffect(() => {
    if (queuedJobs.length <= VISIBLE_QUEUE_COUNT && isQueueExpanded) {
      setIsQueueExpanded(false);
    }
  }, [queuedJobs.length, isQueueExpanded]);

  const totalBatch = Math.max(activeJobs.length, totalBatchRef.current);
  const currentStep = totalBatch > 0 ? Math.min(totalBatch, (totalBatch - activeJobs.length) + 1) : 1;

  const visibleQueue = queuedJobs.slice(0, VISIBLE_QUEUE_COUNT);
  const overflowQueue = queuedJobs.slice(VISIBLE_QUEUE_COUNT);
  const hasOverflow = overflowQueue.length > 0;

  const handleCancelQueued = (jobId: string) => {
    totalBatchRef.current = Math.max(1, totalBatchRef.current - 1);
    cancelJob(jobId);
  };

  const handleCancelAllQueued = () => {
    const count = queuedJobs.length;
    if (count === 0) return;
    totalBatchRef.current = Math.max(1, totalBatchRef.current - count);
    setIsQueueExpanded(false);
    queuedJobs.forEach(q => cancelJob(q.id));
  };

  // Track position and docking side
  const CARD_WIDTH = 360;
  const [dockSide, setDockSide] = useState<'left' | 'right'>('right');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window !== 'undefined') {
      return {
        x: Math.max(16, window.innerWidth - CARD_WIDTH - 24),
        y: Math.max(80, window.innerHeight - 220),
      };
    }
    return { x: 0, y: 0 };
  });

  // Track completed flash notification
  const [completedNotice, setCompletedNotice] = useState<{ id: string; label: string; status: 'completed' | 'failed'; type: 'contract' | 'repository' } | null>(null);
  const prevActiveRef = useRef(activeJobs.length);
  const prevJobsRef = useRef(jobs);

  // Auto-expand on new upload
  useEffect(() => {
    if (activeJobs.length > prevActiveRef.current) {
      setIsCollapsed(false);
    }
    prevActiveRef.current = activeJobs.length;
  }, [activeJobs.length]);

  // Flash notification when a job completes or fails
  useEffect(() => {
    let timer: number | null = null;
    const prevJobs = prevJobsRef.current;
    jobs.forEach(curr => {
      if (curr.type !== 'contract' && curr.type !== 'repository') return;
      const prev = prevJobs.find(p => p.id === curr.id);
      if (prev && (prev.status === 'uploading' || prev.status === 'idle') && (curr.status === 'completed' || curr.status === 'failed')) {
        setCompletedNotice({ id: curr.id, label: curr.label, status: curr.status, type: curr.type });
        timer = window.setTimeout(() => {
          setCompletedNotice(null);
        }, 5000);
      }
    });
    prevJobsRef.current = jobs;
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [jobs]);

  // Reposition on window resize
  useEffect(() => {
    const handleResize = () => {
      setPos(prev => ({
        x: dockSide === 'left' ? 20 : Math.max(16, window.innerWidth - CARD_WIDTH - 20),
        y: Math.max(70, Math.min(window.innerHeight - 180, prev.y)),
      }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [dockSide]);

  // Dragging logic with pointer capture
  const dragRef = useRef<{ startX: number; startY: number; mouseX: number; mouseY: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore clicks on buttons inside header
    if ((e.target as HTMLElement).closest('button')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: pos.x,
      startY: pos.y,
      mouseX: e.clientX,
      mouseY: e.clientY,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.mouseX;
    const dy = e.clientY - dragRef.current.mouseY;

    const nextX = Math.max(8, Math.min(window.innerWidth - CARD_WIDTH - 8, dragRef.current.startX + dx));
    const nextY = Math.max(64, Math.min(window.innerHeight - 140, dragRef.current.startY + dy));

    setPos({ x: nextX, y: nextY });
  };

  // Magnetic snap for card to nearest edge
  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // safe fallback
    }
    dragRef.current = null;
    setIsDragging(false);

    // Magnetic snap to nearest edge
    const centerX = pos.x + CARD_WIDTH / 2;
    const screenMid = window.innerWidth / 2;

    if (centerX < screenMid) {
      setDockSide('left');
      setPos(prev => ({ x: 18, y: prev.y }));
    } else {
      setDockSide('right');
      setPos(prev => ({ x: window.innerWidth - CARD_WIDTH - 18, y: prev.y }));
    }
  };

  // ── Tab Draggable & Magnetic Snap Logic ──
  const tabRef = useRef<HTMLDivElement>(null);
  const tabDragRef = useRef<{
    startX: number;
    startY: number;
    pointerX: number;
    pointerY: number;
    hasMoved: boolean;
  } | null>(null);
  const [tabDragPos, setTabDragPos] = useState<{ x: number; y: number } | null>(null);

  const handleTabPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    tabDragRef.current = {
      startX: rect.left,
      startY: rect.top,
      pointerX: e.clientX,
      pointerY: e.clientY,
      hasMoved: false,
    };
  };

  const handleTabPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!tabDragRef.current) return;
    const dx = e.clientX - tabDragRef.current.pointerX;
    const dy = e.clientY - tabDragRef.current.pointerY;

    if (Math.hypot(dx, dy) > 5) {
      tabDragRef.current.hasMoved = true;
    }

    if (tabDragRef.current.hasMoved) {
      const tabWidth = tabRef.current?.offsetWidth || 110;
      const tabHeight = tabRef.current?.offsetHeight || 38;
      const nextX = Math.max(0, Math.min(window.innerWidth - tabWidth, tabDragRef.current.startX + dx));
      const nextY = Math.max(64, Math.min(window.innerHeight - tabHeight - 16, tabDragRef.current.startY + dy));
      setTabDragPos({ x: nextX, y: nextY });
    }
  };

  const handleTabPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!tabDragRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // safe fallback
    }

    const hasMoved = tabDragRef.current.hasMoved;
    const finalDragPos = tabDragPos;
    tabDragRef.current = null;
    setTabDragPos(null);

    // If movement was negligible, treat as a quick click to expand
    if (!hasMoved) {
      setIsCollapsed(false);
      return;
    }

    // Dragged: compute magnetic snap to nearest wall
    const tabWidth = tabRef.current?.offsetWidth || 110;
    const screenMid = window.innerWidth / 2;
    const currentX = finalDragPos ? finalDragPos.x : (dockSide === 'left' ? 0 : window.innerWidth - tabWidth);
    const currentY = finalDragPos ? finalDragPos.y : pos.y;

    const snapLeft = (currentX + tabWidth / 2) < screenMid;
    const nextDock = snapLeft ? 'left' : 'right';

    setDockSide(nextDock);
    setPos({
      x: snapLeft ? 18 : Math.max(16, window.innerWidth - CARD_WIDTH - 18),
      y: Math.max(64, Math.min(window.innerHeight - 140, currentY)),
    });
  };

  // Only render when an active upload is running or a completion notice is lingering
  if (!currentJob && !completedNotice) return null;

  const isReference = (currentJob?.type ?? completedNotice?.type) === 'repository';
  const pct = activeWorkers.length > 0
    ? Math.max(
      5,
      Math.min(
        100,
        Math.round(
          activeWorkers.reduce((sum, w) => sum + (w.progress ?? 12), 0) / activeWorkers.length
        )
      )
    )
    : 100;

  // ── Option A: Collapsed Tab stuck to wall with draggable magnetic snap ──
  if (isCollapsed) {
    const isAirborne = tabDragPos !== null;
    const activeDock = isAirborne
      ? ((tabDragPos.x + (tabRef.current?.offsetWidth || 110) / 2) < window.innerWidth / 2 ? 'left' : 'right')
      : dockSide;

    const tabStyle: React.CSSProperties = isAirborne
      ? {
        position: 'fixed',
        left: `${tabDragPos.x}px`,
        top: `${tabDragPos.y}px`,
        right: 'auto',
        zIndex: 850,
      }
      : {
        position: 'fixed',
        top: `${pos.y}px`,
        ...(dockSide === 'left' ? { left: 0, right: 'auto' } : { right: 0, left: 'auto' }),
      };

    return (
      <div
        ref={tabRef}
        className={`floating-inspector-tab ${isReference ? 'floating-inspector-tab--reference ' : ''}${isAirborne ? 'is-dragging is-airborne' : ''} floating-inspector-tab--${activeDock}`}
        style={tabStyle}
        onPointerDown={handleTabPointerDown}
        onPointerMove={handleTabPointerMove}
        onPointerUp={handleTabPointerUp}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsCollapsed(false);
          }
        }}
        role="button"
        tabIndex={0}
        aria-label={locale.startsWith('id') ? `Buka inspektor proses (${pct}%)` : `Expand upload inspector (${pct}%)`}
        title={locale.startsWith('id') ? 'Tahan & geser untuk memindahkan, klik untuk buka' : 'Drag to reposition, click to expand'}
      >
        <GripVertical size={13} className="floating-tab-grip shrink-0" />
        {activeDock === 'left' && <ChevronRight size={14} className="floating-tab-arrow shrink-0" />}
        <Loader2 size={13} className={`animate-spin shrink-0 ${isReference ? 'text-emerald-400' : 'text-sky-400'}`} />
        <span className="floating-tab-pct">{pct}%</span>
        {activeDock === 'right' && <ChevronLeft size={14} className="floating-tab-arrow shrink-0" />}
      </div>
    );
  }

  // ── Expanded Inspector Window ──
  return (
    <div
      className={`floating-inspector-card ${isReference ? 'floating-inspector-card--reference ' : ''}${isDragging ? 'is-dragging' : ''} floating-inspector--${dockSide}`}
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        width: `${CARD_WIDTH}px`,
      }}
    >
      <div className="floating-inspector-anim-wrap">
        {/* Draggable Header */}
        <div
          className="floating-inspector-header"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <div className="floating-inspector-drag-handle">
            <div className="floating-header-orb shrink-0" aria-hidden="true">
              {currentJob ? (
                isReference ? (
                  <BookOpen size={16} className="text-emerald-500" />
                ) : (
                  <LoadingOrb inline size={20} state="solving" />
                )
              ) : completedNotice?.status === 'completed' ? (
                <CheckCircle2 size={16} className="text-emerald-500" />
              ) : (
                <XCircle size={16} className="text-red-500" />
              )}
            </div>
            <span className="floating-inspector-title">
              {isReference
                ? (locale.startsWith('id') ? 'Basis Referensi' : 'Reference Base')
                : (locale.startsWith('id') ? 'Proses Analisis' : 'Analysis Pipeline')}
              {isReference && <span className="floating-ref-badge">REF</span>}
              {totalBatch > 1 && (
                <span className="floating-job-count">{currentStep}/{totalBatch}</span>
              )}
            </span>
          </div>

          {/* Collapse button: arrow points towards the docked wall */}
          <button
            type="button"
            className="floating-collapse-btn"
            onClick={() => setIsCollapsed(true)}
            title={dockSide === 'right' ? (locale.startsWith('id') ? 'Sembunyikan ke sisi kanan' : 'Collapse to right wall') : (locale.startsWith('id') ? 'Sembunyikan ke sisi kiri' : 'Collapse to left wall')}
            aria-label="Collapse inspector"
          >
            {dockSide === 'right' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        {/* Main Body */}
        <div className="floating-inspector-body" aria-live="polite" aria-atomic="false">
          {currentJob ? (
            <div className="floating-job-content">
              {isContractMode ? (
                <div className="fui-workers-list">
                  {activeWorkers.map((worker) => (
                    <div key={worker.id} className="fui-worker-card">
                      <div className="floating-job-top">
                        <div className="floating-job-name-wrap">
                          <FileText size={14} className="text-sky-400 shrink-0" />
                          <span className="floating-job-name" title={worker.label}>
                            {worker.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="floating-cancel-btn"
                          onClick={() => cancelJob(worker.id)}
                          title={locale.startsWith('id') ? 'Batalkan analisis' : 'Cancel analysis'}
                        >
                          <Ban size={11} />
                          <span>{locale.startsWith('id') ? 'Batal' : 'Cancel'}</span>
                        </button>
                      </div>

                      <PipelineGaugesGrid stages={worker.stages} locale={locale} />

                      <div className="fui-worker-stage-caption">
                        {worker.stage || (locale.startsWith('id') ? 'Sedang memproses dokumen...' : 'Processing document...')}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="floating-job-top">
                    <div className="floating-job-name-wrap">
                      <BookOpen size={14} className="text-emerald-400 shrink-0" />
                      <span className="floating-job-name" title={currentJob.label}>
                        {currentJob.label}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="floating-cancel-btn"
                      onClick={() => cancelJob(currentJob.id)}
                      title={locale.startsWith('id') ? 'Batalkan unggahan' : 'Cancel upload'}
                    >
                      <Ban size={11} />
                      <span>{locale.startsWith('id') ? 'Batal' : 'Cancel'}</span>
                    </button>
                  </div>

                  {/* Live Progress Bar (Repository) */}
                  <div className="floating-progress-track">
                    <div
                      className="floating-progress-bar floating-progress-bar--reference"
                      style={{ transform: `scaleX(${pct / 100})` }}
                    />
                  </div>

                  {/* Status Stage & Percentage */}
                  <div className="floating-job-bottom">
                    <span className="floating-job-stage">
                      {currentJob.stage || (locale.startsWith('id') ? 'Sedang memproses dokumen...' : 'Processing document...')}
                    </span>
                    <span className="floating-job-pct">{pct}%</span>
                  </div>
                </>
              )}

              {/* Up-next queue preview & cancellation */}
              {queuedJobs.length > 0 && (
                <div className="fui-queue-section">
                  <div className="fui-queue-header">
                    <span className="fui-queue-label">
                      {t.fuiUpNext} ({queuedJobs.length})
                    </span>
                    {queuedJobs.length > 1 && (
                      <button
                        type="button"
                        className="fui-cancel-all-btn"
                        onClick={handleCancelAllQueued}
                      >
                        {t.fuiCancelQueued}
                      </button>
                    )}
                  </div>

                  <ul className="fui-queue-list">
                    {visibleQueue.map((item) => (
                      <li key={item.id} className="fui-queue-item">
                        <FileText size={13} className="fui-queue-icon" aria-hidden="true" />
                        <span className="fui-queue-filename" title={item.label}>
                          {item.label}
                        </span>
                        <button
                          type="button"
                          className="fui-queue-remove-btn"
                          onClick={() => handleCancelQueued(item.id)}
                          aria-label={`${t.fuiCancelItem} ${item.label}`}
                          title={t.fuiCancelItem}
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>

                  {hasOverflow && (
                    <>
                      {isQueueExpanded && (
                        <ul className="fui-queue-list fui-queue-overflow">
                          {overflowQueue.map((item) => (
                            <li key={item.id} className="fui-queue-item">
                              <FileText size={13} className="fui-queue-icon" aria-hidden="true" />
                              <span className="fui-queue-filename" title={item.label}>
                                {item.label}
                              </span>
                              <button
                                type="button"
                                className="fui-queue-remove-btn"
                                onClick={() => handleCancelQueued(item.id)}
                                aria-label={`${t.fuiCancelItem} ${item.label}`}
                                title={t.fuiCancelItem}
                              >
                                <X size={13} aria-hidden="true" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      <button
                        type="button"
                        className="fui-queue-toggle"
                        onClick={() => setIsQueueExpanded((prev) => !prev)}
                        aria-expanded={isQueueExpanded}
                      >
                        <span className="fui-queue-dot" aria-hidden="true" />
                        <span>
                          {isQueueExpanded
                            ? t.fuiHideQueue
                            : fill(t.fuiMoreInQueue, { n: overflowQueue.length })}
                        </span>
                        <ChevronDown
                          size={14}
                          className={`fui-chevron${isQueueExpanded ? ' is-open' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ) : completedNotice ? (
            <div className="floating-complete-card">
              {completedNotice.status === 'completed' ? (
                <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
              ) : (
                <XCircle size={16} className="text-red-500 shrink-0" />
              )}
              <span className="floating-complete-text">
                {completedNotice.status === 'completed'
                  ? (completedNotice.type === 'repository'
                    ? (locale.startsWith('id') ? `Referensi ditambahkan: ${completedNotice.label}` : `Reference added: ${completedNotice.label}`)
                    : (locale.startsWith('id') ? `Analisis selesai: ${completedNotice.label}` : `Analysis complete: ${completedNotice.label}`))
                  : (locale.startsWith('id') ? `Gagal / dibatalkan: ${completedNotice.label}` : `Failed / cancelled: ${completedNotice.label}`)}
              </span>
              <button
                type="button"
                className="floating-complete-close-btn"
                onClick={() => setCompletedNotice(null)}
                title={locale.startsWith('id') ? 'Tutup' : 'Dismiss'}
                style={{
                  marginLeft: 'auto',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  padding: '2px',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                <X size={14} />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

