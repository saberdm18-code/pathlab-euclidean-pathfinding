import { useState } from 'react';
import type { Environment, Obstacle, Point } from '../geometry/types';
import { pointInPolygonStrict } from '../geometry/predicates';
import { environmentSummary, loadPreset, canUseEnvironment } from '../data/environment';
import type { SimSettings } from '../algorithms/prereq';

interface Props {
  env: Environment;
  onChange: (env: Environment) => void;
  settings: SimSettings;
  onSettings: (s: SimSettings) => void;
}

function rectFree(env: Environment, x: number, y: number, w: number, h: number): boolean {
  const corners: Point[] = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
    { x: x + w / 2, y: y + h / 2 },
  ];
  for (const c of corners) {
    if (c.x < 1 || c.x > env.width - 1 || c.y < 1 || c.y > env.height - 1) return false;
    for (const o of env.obstacles) if (pointInPolygonStrict(c, o.vertices)) return false;
    // keep away from s/t
    if (Math.abs(c.x - env.start.x) < 2.5 && Math.abs(c.y - env.start.y) < 2.5) return false;
    if (Math.abs(c.x - env.target.x) < 2.5 && Math.abs(c.y - env.target.y) < 2.5) return false;
  }
  return true;
}

function nextId(obstacles: Obstacle[]): string {
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(65 + i);
    if (!obstacles.some((o) => o.id === ch)) return ch;
  }
  let k = obstacles.length + 1;
  for (;;) {
    const id = `M${k}`;
    if (!obstacles.some((o) => o.id === id)) return id;
    k++;
  }
}

export default function EnvironmentPanel({ env, onChange, settings, onSettings }: Props) {
  const [note, setNote] = useState<string>('');

  const clone = (): Environment => ({
    width: env.width,
    height: env.height,
    start: { ...env.start },
    target: { ...env.target },
    obstacles: env.obstacles.map((o) => ({ id: o.id, vertices: o.vertices.map((p) => ({ ...p })) })),
  });

  const addObstacle = () => {
    const next = clone();
    const w = 8;
    const h = 6;
    let placed: Point | null = null;
    outer: for (let y = 48; y >= 6; y -= 8) {
      for (let x = 8; x <= env.width - w - 8; x += 9) {
        if (rectFree(env, x, y, w, h)) {
          placed = { x, y };
          break outer;
        }
      }
    }
    if (!placed) {
      setNote('جای خالی مناسبی برای مانع جدید پیدا نشد؛ ابتدا یک مانع را حذف یا جابه‌جا کنید.');
      return;
    }
    next.obstacles.push({
      id: nextId(next.obstacles),
      vertices: [
        { x: placed.x, y: placed.y },
        { x: placed.x + w, y: placed.y },
        { x: placed.x + w, y: placed.y + h },
        { x: placed.x, y: placed.y + h },
      ],
    });
    if (canUseEnvironment(next)) {
      onChange(next);
      setNote(`مانع جدید در (${placed.x}, ${placed.y}) اضافه شد؛ همهٔ روش‌ها از نو روی محیط جدید محاسبه می‌شوند.`);
    } else setNote('مانع جدید معتبر نبود.');
  };

  const removeObstacle = (idx: number) => {
    const next = clone();
    next.obstacles.splice(idx, 1);
    if (next.obstacles.length === 0) {
      setNote('حداقل یک مانع باید باقی بماند.');
      return;
    }
    if (canUseEnvironment(next)) {
      onChange(next);
      setNote('مانع حذف شد؛ نتایج بازمحاسبه شد.');
    }
  };

  const applyPreset = (name: 'default' | 'few' | 'dense') => {
    onChange(loadPreset(name));
    setNote('محیط پیش‌فرض جایگزین شد.');
  };

  return (
    <aside className="env-panel">
      <section className="panel-card">
        <h3>محیط شبیه‌سازی</h3>
        <p className="panel-desc">
          {environmentSummary(env)} • مبدأ ({env.start.x.toFixed(1)}, {env.start.y.toFixed(1)}) • مقصد ({env.target.x.toFixed(1)},{' '}
          {env.target.y.toFixed(1)})
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyPreset('default')}>
            پیش‌فرض (۸ مانع)
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyPreset('few')}>
            ساده (۴ مانع)
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyPreset('dense')}>
            متراکم (۱۰ مانع)
          </button>
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-sm btn-gold" onClick={addObstacle}>
            + افزودن مانع
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => applyPreset('default')}>
            بازنشانی محیط
          </button>
        </div>
        {note ? <p className="env-note">{note}</p> : null}
        <div className="obstacle-list">
          {env.obstacles.map((o, i) => (
            <div key={`${o.id}-${i}`} className="obstacle-chip">
              <span>
                مانع {o.id} <small>({o.vertices.length} رأس)</small>
              </span>
              <button type="button" onClick={() => removeObstacle(i)} title={`حذف مانع ${o.id}`} aria-label={`حذف مانع ${o.id}`}>
                ×
              </button>
            </div>
          ))}
        </div>
        <p className="hint small">
          با کشیدن رأس‌های موانع یا نشانگرهای s و t روی بوم، محیط تغییر می‌کند و ساختارها، گراف‌ها و مسیرها بلافاصله از نو محاسبه
          می‌شوند. نزدیک رأس مانع، نقطه‌گیری خودکار انجام می‌شود.
        </p>
      </section>

      <section className="panel-card">
        <h3>تنظیمات الگوریتم‌ها</h3>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.refine}
            onChange={(e) => onSettings({ ...settings, refine: e.target.checked })}
          />
          <span>پالایش روپرت (نقاط اشتاینر)</span>
        </label>
        <label className="slider-row">
          <span>
            سقف نقاط اشتاینر: <b>{settings.maxSteiner}</b>
          </span>
          <input
            type="range"
            min={0}
            max={300}
            step={10}
            value={settings.maxSteiner}
            onChange={(e) => onSettings({ ...settings, maxSteiner: Number(e.target.value) })}
          />
        </label>
        <label className="slider-row">
          <span>
            آستانهٔ کمینه زاویه: <b>{settings.minAngleThreshold}°</b>
          </span>
          <input
            type="range"
            min={10}
            max={35}
            step={1}
            value={settings.minAngleThreshold}
            onChange={(e) => onSettings({ ...settings, minAngleThreshold: Number(e.target.value) })}
          />
        </label>
        <label className="slider-row">
          <span>
            پارامتر ε در FPTAS: <b>{settings.fptasEps.toFixed(1)}</b>
          </span>
          <input
            type="range"
            min={0.2}
            max={2}
            step={0.1}
            value={settings.fptasEps}
            onChange={(e) => onSettings({ ...settings, fptasEps: Number(e.target.value) })}
          />
        </label>
        <label className="slider-row">
          <span>
            گام شبکهٔ دایکسترای پیوسته: <b>{settings.cdGridStep.toFixed(1)}</b>
          </span>
          <input
            type="range"
            min={1.5}
            max={5}
            step={0.5}
            value={settings.cdGridStep}
            onChange={(e) => onSettings({ ...settings, cdGridStep: Number(e.target.value) })}
          />
        </label>
        <label className="slider-row">
          <span>
            حذف رأس در کران پایین: <b>{Math.round(settings.lowerRemovePct * 100)}٪</b>
          </span>
          <input
            type="range"
            min={0.1}
            max={0.9}
            step={0.05}
            value={settings.lowerRemovePct}
            onChange={(e) => onSettings({ ...settings, lowerRemovePct: Number(e.target.value) })}
          />
        </label>
        <p className="hint small">
          در مقاله، مبدأ و مقصد روی رأس‌های موانع قرار دارند. اگر s یا t را داخل فضای آزاد بگذارید، مثلث‌بندی آن را به‌عنوان رأس
          پرس‌وجو درج می‌کند (توسعهٔ شبیه‌ساز فراتر از دامنهٔ مقاله). تنظیمات روی همهٔ روش‌ها اعمال می‌شود.
        </p>
      </section>
    </aside>
  );
}
