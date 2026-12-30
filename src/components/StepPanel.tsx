import { PHASE_LABEL, type PhaseKey, type Step, type Trace } from '../algorithms/types';

interface Props {
  trace: Trace;
  stepIdx: number;
  onJumpPhase: (phase: PhaseKey) => void;
}

const PHASES: PhaseKey[] = ['data', 'process', 'search', 'check', 'result', 'limits'];

function MetricValue({ value }: { value: unknown }) {
  if (value === undefined || value === null) return <span className="muted">—</span>;
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return (
      <span className="metric-nested">
        {Object.entries(obj).map(([k, v]) => (
          <span key={k} className="metric-chip">
            {k}: {String(v)}
          </span>
        ))}
      </span>
    );
  }
  if (typeof value === 'number') {
    return <span>{Number.isInteger(value) ? value.toLocaleString('fa-IR') : value.toFixed(4)}</span>;
  }
  return <span>{String(value)}</span>;
}

export default function StepPanel({ trace, stepIdx, onJumpPhase }: Props) {
  const step: Step | undefined = trace.steps[stepIdx];
  const nextStep: Step | undefined = trace.steps[stepIdx + 1];
  const phaseCounts: Record<PhaseKey, number> = { data: 0, process: 0, search: 0, check: 0, result: 0, limits: 0 };
  for (const s of trace.steps) phaseCounts[s.phase]++;
  if (!step) return null;
  const metricEntries = step.metrics ? Object.entries(step.metrics) : [];

  return (
    <div className="step-panel">
      <div className="phase-strip" aria-label="فازهای اجرا">
        {PHASES.map((p) => (
          <button
            key={p}
            type="button"
            className={`phase-pill ${step.phase === p ? 'current' : ''} ${phaseCounts[p] > 0 ? 'has' : 'empty'}`}
            onClick={() => phaseCounts[p] > 0 && onJumpPhase(p)}
            disabled={phaseCounts[p] === 0}
            title={phaseCounts[p] > 0 ? `پرش به فاز ${PHASE_LABEL[p]}` : 'این فاز در این روش وجود ندارد'}
          >
            <span>{PHASE_LABEL[p]}</span>
            <small>{phaseCounts[p]}</small>
          </button>
        ))}
      </div>

      <div className="step-current">
        <div className="step-phase-tag">{PHASE_LABEL[step.phase]}</div>
        <h3 className="step-title">{step.title}</h3>
        <div className="step-grid">
          <div className="step-field">
            <span className="field-label">عملیات در حال اجرا</span>
            <p>{step.operation}</p>
          </div>
          <div className="step-field">
            <span className="field-label">دادهٔ تغییرکرده</span>
            <p>{step.changed}</p>
          </div>
          <div className="step-field">
            <span className="field-label">چرا این عملیات انجام شد؟</span>
            <p>{step.why}</p>
          </div>
          <div className="step-field step-next">
            <span className="field-label">مرحلهٔ بعدی</span>
            <p>{nextStep ? `${PHASE_LABEL[nextStep.phase]} — ${nextStep.title}` : 'پایان اجرای این روش؛ مرحلهٔ بعدی وجود ندارد.'}</p>
          </div>
        </div>

        {step.details && step.details.length > 0 ? (
          <div className="step-details">
            <span className="field-label">جزئیات عددی و ساختاری</span>
            <ul>
              {step.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {metricEntries.length > 0 ? (
          <div className="step-metrics">
            <span className="field-label">معیارهای این مرحله</span>
            <div className="metric-grid">
              {metricEntries.map(([k, v]) => (
                <div key={k} className="metric-cell">
                  <span className="metric-key">{k}</span>
                  <span className="metric-val">
                    <MetricValue value={v} />
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {(step.queueForward && step.queueForward.length > 0) || (step.queueBackward && step.queueBackward.length > 0) ? (
          <div className="queues">
            {step.queueForward && step.queueForward.length > 0 ? (
              <div className="queue-box">
                <span className="field-label">صف جست‌وجو (رو به جلو / اصلی)</span>
                <div className="queue-chips">
                  {step.queueForward.map((q, i) => (
                    <span key={i} className="queue-chip">{q}</span>
                  ))}
                </div>
              </div>
            ) : null}
            {step.queueBackward && step.queueBackward.length > 0 ? (
              <div className="queue-box">
                <span className="field-label">صف جست‌وجو (برگشت)</span>
                <div className="queue-chips">
                  {step.queueBackward.map((q, i) => (
                    <span key={i} className="queue-chip queue-chip-back">{q}</span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {step.settledForward && step.settledForward.length > 0 ? (
          <div className="settled-line">
            <span className="field-label">رأس‌های قطعی‌شده</span>
            <span className="settled-values">{step.settledForward.join('، ')}</span>
          </div>
        ) : null}
      </div>

      <details className="trace-notes">
        <summary>یادداشت پیاده‌سازی و محدودیت‌های این روش</summary>
        {trace.implementationNote ? <p className="impl-note">{trace.implementationNote}</p> : null}
        <ul className="limit-list">
          {trace.limitations.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
