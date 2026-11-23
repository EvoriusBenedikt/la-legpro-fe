import React from 'react';
import type { PipelineStageKey, PipelineStages, StageProgress } from '../context/JobStatusContext';

const GAUGE_RADIUS = 17;
const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;

export const PIPELINE_STAGE_ORDER: PipelineStageKey[] = ['upload', 'extract', 'analyze', 'save'];

export const DEFAULT_PIPELINE_STAGES: PipelineStages = {
  upload: { progress: 0, status: 'idle' },
  extract: { progress: 0, status: 'idle' },
  analyze: { progress: 0, status: 'idle' },
  save: { progress: 0, status: 'idle' },
};

export function StageRadialGauge({
  label,
  stage,
}: {
  label: string;
  stage: StageProgress;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(stage.progress ?? 0)));
  const offset = GAUGE_CIRCUMFERENCE * (1 - pct / 100);
  const isDone = stage.status === 'done';
  const isActive = stage.status === 'active';
  const isFailed = stage.status === 'failed';

  return (
    <div
      className={`fui-gauge fui-gauge--${stage.status}`}
      title={stage.label ? `${label}: ${stage.label} (${pct}%)` : `${label}: ${pct}%`}
    >
      <div className="fui-gauge-ring-wrap">
        <svg className="fui-gauge-svg" viewBox="0 0 44 44" aria-hidden="true">
          <circle
            className="fui-gauge-track"
            cx="22"
            cy="22"
            r={GAUGE_RADIUS}
            strokeWidth="3.5"
            fill="none"
          />
          <circle
            className={`fui-gauge-arc${isActive ? ' is-active' : ''}${isDone ? ' is-done' : ''}${isFailed ? ' is-failed' : ''}`}
            cx="22"
            cy="22"
            r={GAUGE_RADIUS}
            strokeWidth="3.5"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={GAUGE_CIRCUMFERENCE}
            strokeDashoffset={offset}
            transform="rotate(-90 22 22)"
          />
        </svg>
        <span className="fui-gauge-value">
          {isDone ? '✓' : `${pct}%`}
        </span>
      </div>
      <span className="fui-gauge-label">{label}</span>
    </div>
  );
}

export const PipelineGaugesGrid: React.FC<{
  stages?: PipelineStages;
  locale: string;
}> = ({ stages = DEFAULT_PIPELINE_STAGES, locale }) => {
  const labels: Record<PipelineStageKey, string> = locale.startsWith('id')
    ? { upload: 'Unggah', extract: 'Ekstrak', analyze: 'Analisis', save: 'Simpan' }
    : { upload: 'Upload', extract: 'Extract', analyze: 'Analyze', save: 'Save' };

  return (
    <div className="fui-gauges-grid">
      {PIPELINE_STAGE_ORDER.map((stageKey) => (
        <StageRadialGauge
          key={stageKey}
          label={labels[stageKey]}
          stage={stages[stageKey]}
        />
      ))}
    </div>
  );
};
