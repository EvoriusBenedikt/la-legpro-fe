import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  AlertTriangle, ArrowRight, BarChart3, MessageSquareText, ThumbsDown, ThumbsUp,
} from 'lucide-react';
import api from '../../services/api';
import { AdminEmptyState } from './AdminPrimitives';

interface SampleQuestion {
  question_text: string;
  created_at: string;
  feedback: 'up' | 'down' | null;
}

interface MostAskedTopic {
  topic: string;
  total_questions: number;
  sample_questions: SampleQuestion[];
}

interface SatisfactionItem {
  topic: string;
  total_questions: number;
  up_count: number;
  down_count: number;
  rated_count: number;
  unrated_count: number;
  satisfaction_pct: number | null;
  meets_threshold: boolean;
}

interface QaAnalyticsResponse {
  period: '7d' | '30d' | '90d';
  granularity: 'day' | 'week';
  min_rated: number;
  most_asked_by_topic: MostAskedTopic[];
  trend: Array<Record<string, string | number>>;
  trend_topics: string[];
  satisfaction_ranking: SatisfactionItem[];
  lowest_satisfaction_topic: SatisfactionItem | null;
}

const TOPIC_COLORS: Record<string, string> = {
  Kredit: '#2563eb',
  'APU-PPT': '#e11d48',
  SDM: '#059669',
  Operasional: '#d97706',
  'TI & Keamanan Siber': '#4f46e5',
  'Kontrak & Pengadaan': '#0284c7',
  'Kepatuhan & Tata Kelola': '#7c3aed',
  Umum: '#64748b',
};

const FALLBACK_PALETTE = ['#2563eb', '#4f46e5', '#059669', '#d97706', '#e11d48', '#0284c7', '#64748b'];

const colorForTopic = (topic: string, idx: number) =>
  TOPIC_COLORS[topic] || FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length];

const PERIOD_LABELS: Record<'7d' | '30d' | '90d', string> = {
  '7d': '7D Daily',
  '30d': '30D Daily',
  '90d': '90D Weekly',
};

export default function AdminQaAnalyticsSection() {
  const [period, setPeriod] = useState<'7d' | '30d' | '90d'>('30d');
  const [data, setData] = useState<QaAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const loadAnalytics = useCallback(async (p: '7d' | '30d' | '90d') => {
    setLoading(true);
    setError(false);
    try {
      const res = await api.get('/api/admin/qa-analytics', { params: { period: p, min_rated: 3 } });
      setData(res.data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(period);
  }, [period, loadAnalytics]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginBottom: 20 }}>
      {/* Section Header + Period Switcher */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#0f172a' }}>
            AI Q&amp;A Analytics
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: '#64748b' }}>
            Topic demand, volume trends, and user satisfaction across AI interactions
          </p>
        </div>

        <div className="adm-segmented" role="tablist" aria-label="Analytics period">
          {(['7d', '30d', '90d'] as const).map(p => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={period === p}
              className={`adm-seg-btn ${period === p ? 'adm-seg-btn--active' : ''}`}
              onClick={() => setPeriod(p)}
            >
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="adm-card" style={{ padding: 20 }}>
          <AdminEmptyState
            icon={<BarChart3 size={20} />}
            title="Unable to load Q&A analytics"
            guidance="Check admin permissions or try switching periods."
          />
        </div>
      ) : (
        <>
          {/* 1. Trend per Periode (Stacked Volume by Primary Topic) */}
          <section className="adm-card" aria-labelledby="adm-qa-trend-title">
            <div className="adm-card-head">
              <div className="adm-card-title-group">
                <h3 className="adm-card-title" id="adm-qa-trend-title">
                  <BarChart3 size={17} color="#2563eb" aria-hidden="true" />
                  Question Volume Trend ({PERIOD_LABELS[period]})
                </h3>
                <p className="adm-card-subtitle">Broken down by primary topic</p>
              </div>
              <Link
                to="/admin/audit?tab=qa"
                className="adm-btn adm-btn--ghost"
                style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none', height: 32, padding: '0 10px' }}
              >
                Open Q&amp;A Audit
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>

            <div style={{ padding: '18px 22px 22px', height: 280 }}>
              {loading ? (
                <div className="adm-skeleton-bar" style={{ width: '100%', height: '100%', borderRadius: 12 }} />
              ) : !data || data.trend.length === 0 ? (
                <AdminEmptyState
                  icon={<BarChart3 size={20} />}
                  title="No Q&A activity in this period"
                  guidance="Questions asked in Legal Opinion and Workspace Chat will appear here."
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.trend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis
                      dataKey="bucket"
                      tick={{ fontSize: 11.5, fill: '#64748b' }}
                      axisLine={{ stroke: '#e2e8f0' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11.5, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        fontSize: 12.5,
                        boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {data.trend_topics.map((topic, idx) => (
                      <Bar
                        key={topic}
                        dataKey={topic}
                        stackId="qa"
                        fill={colorForTopic(topic, idx)}
                        radius={idx === data.trend_topics.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>

          {/* 2 & 3: Most Asked Questions (by Topic) + Topic Satisfaction Ranking */}
          <div className="adm-overview-grid" style={{ marginBottom: 0 }}>
            {/* 2. Most Asked Questions Ranked by Primary Topic */}
            <section className="adm-card" aria-labelledby="adm-most-asked-title">
              <div className="adm-card-head">
                <div className="adm-card-title-group">
                  <h3 className="adm-card-title" id="adm-most-asked-title">
                    <MessageSquareText size={17} color="#2563eb" aria-hidden="true" />
                    Most Asked Topics &amp; Questions
                  </h3>
                  <p className="adm-card-subtitle">Ranked by primary topic volume</p>
                </div>
              </div>

              <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {loading ? (
                  <div className="adm-skeleton-bar" style={{ height: 140, width: '100%' }} />
                ) : !data || data.most_asked_by_topic.length === 0 ? (
                  <AdminEmptyState
                    icon={<MessageSquareText size={20} />}
                    title="No questions recorded"
                    guidance="No Q&A records found in the selected period."
                  />
                ) : (
                  data.most_asked_by_topic.slice(0, 6).map((item, idx) => (
                    <div
                      key={item.topic}
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        border: '1px solid #f1f5f9',
                        background: '#fafbfc',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5, color: '#0f172a' }}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 9999,
                              background: colorForTopic(item.topic, idx),
                            }}
                          />
                          {item.topic}
                        </span>
                        <span className="adm-badge adm-badge--blue adm-tabular">
                          {item.total_questions} questions
                        </span>
                      </div>
                      {item.sample_questions.length > 0 && (
                        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 12.5, color: '#475569' }}>
                          {item.sample_questions.map((sq, sIdx) => (
                            <li key={sIdx} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={sq.question_text}>
                              {sq.question_text}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* 3. Topic Satisfaction Ranking (Lowest -> Highest) */}
            <section className="adm-card" aria-labelledby="adm-sat-title">
              <div className="adm-card-head">
                <div className="adm-card-title-group">
                  <h3 className="adm-card-title" id="adm-sat-title">
                    <AlertTriangle size={17} color="#d97706" aria-hidden="true" />
                    Topic Satisfaction Ranking
                  </h3>
                  <p className="adm-card-subtitle">
                    Lowest to highest · Excludes unrated · Min {data?.min_rated ?? 3} rated
                  </p>
                </div>
                {data?.lowest_satisfaction_topic && (
                  <span className="adm-badge adm-badge--rose adm-tabular">
                    Lowest: {data.lowest_satisfaction_topic.topic} ({data.lowest_satisfaction_topic.satisfaction_pct}%)
                  </span>
                )}
              </div>

              <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {loading ? (
                  <div className="adm-skeleton-bar" style={{ height: 140, width: '100%' }} />
                ) : !data || data.satisfaction_ranking.length === 0 ? (
                  <AdminEmptyState
                    icon={<ThumbsUp size={20} />}
                    title="No topic ratings yet"
                    guidance="Thumbs up/down feedback on AI answers will populate this ranking."
                  />
                ) : (
                  data.satisfaction_ranking.map(row => {
                    const pct = row.satisfaction_pct ?? 0;
                    const barColor = !row.meets_threshold
                      ? '#cbd5e1'
                      : pct < 60
                        ? '#e11d48'
                        : pct < 80
                          ? '#d97706'
                          : '#059669';
                    return (
                      <div key={row.topic} style={{ display: 'grid', gap: 5 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
                          <span style={{ fontWeight: 600, color: '#0f172a' }}>{row.topic}</span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span className="adm-tabular" style={{ fontSize: 12, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#059669' }}>
                                <ThumbsUp size={11} /> {row.up_count}
                              </span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#e11d48' }}>
                                <ThumbsDown size={11} /> {row.down_count}
                              </span>
                              <span>· {row.unrated_count} unrated</span>
                            </span>
                            {row.meets_threshold && row.satisfaction_pct !== null ? (
                              <span className="adm-badge adm-badge--slate adm-tabular" style={{ fontWeight: 600 }}>
                                {row.satisfaction_pct}%
                              </span>
                            ) : (
                              <span className="adm-badge adm-badge--slate" title={`Requires at least ${data.min_rated} rated answers`}>
                                &lt; {data.min_rated} rated
                              </span>
                            )}
                          </div>
                        </div>
                        <div style={{ height: 7, borderRadius: 9999, background: '#f1f5f9', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${row.satisfaction_pct !== null ? Math.max(pct, 3) : 0}%`,
                              height: '100%',
                              borderRadius: 9999,
                              background: barColor,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
