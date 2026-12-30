interface Props {
  stepIdx: number;
  total: number;
  playing: boolean;
  speed: number;
  onStep: (delta: number) => void;
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
  onFast: () => void;
  onFull: () => void;
  onSpeed: (ms: number) => void;
}

const SPEEDS = [
  { ms: 900, label: 'آهسته' },
  { ms: 450, label: 'متوسط' },
  { ms: 180, label: 'سریع' },
  { ms: 60, label: 'بسیار سریع' },
];

export default function Controls({
  stepIdx,
  total,
  playing,
  speed,
  onStep,
  onPlay,
  onPause,
  onReset,
  onFast,
  onFull,
  onSpeed,
}: Props) {
  const atStart = stepIdx <= 0;
  const atEnd = stepIdx >= total - 1;
  return (
    <div className="controls" role="group" aria-label="کنترل اجرای الگوریتم">
      <div className="controls-main">
        <button type="button" className="btn btn-ghost" onClick={onReset} disabled={atStart && !playing} title="بازگشت به مرحلهٔ اول">
          ⏮ بازنشانی
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => onStep(-1)} disabled={atStart} title="یک مرحله به عقب">
          ◀ گام به عقب
        </button>
        {playing ? (
          <button type="button" className="btn btn-primary" onClick={onPause} title="توقف اجرای خودکار در همین عملیات">
            ⏸ توقف
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onPlay} disabled={atEnd} title="پخش مرحله‌به‌مرحله">
            ▶ پخش
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={() => onStep(1)} disabled={atEnd} title="یک مرحله به جلو">
          گام به جلو ▶
        </button>
        <button type="button" className="btn btn-gold" onClick={onFast} disabled={atEnd} title="پخش با بیشترین سرعت">
          ⚡ اجرای سریع
        </button>
        <button type="button" className="btn btn-ghost" onClick={onFull} disabled={atEnd} title="پرش به آخرین مرحله">
          ⏭ اجرای کامل
        </button>
      </div>
      <div className="controls-side">
        <span className="step-counter">
          مرحله <b>{stepIdx + 1}</b> از <b>{total}</b>
        </span>
        <label className="speed-label">
          سرعت پخش:
          <select value={speed} onChange={(e) => onSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s.ms} value={s.ms}>
                {s.label} ({s.ms} ms)
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-fill" style={{ width: `${total > 1 ? (stepIdx / (total - 1)) * 100 : 0}%` }} />
      </div>
    </div>
  );
}
