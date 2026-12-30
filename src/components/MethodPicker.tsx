import { METHODS, type MethodGroup, type MethodId, type MethodInfo } from '../algorithms/registry';

interface Props {
  activeId: MethodId;
  onSelect: (id: MethodId) => void;
}

const GROUPS: { key: MethodGroup; title: string; note: string }[] = [
  { key: 'previous', title: 'روش‌های پیشین بررسی‌شده در مقاله', note: 'روش‌های کلاسیک و مبنای مقایسه' },
  { key: 'paper', title: 'روش‌های مقاله (IJCAI 2024)', note: 'خط لولهٔ اصلی: CDT ← گراف ← CH ← SO-CH ← بهینه‌سازی' },
  { key: 'extra', title: 'ابزار کمکی', note: 'برای تحلیل کیفیت' },
];

function badgeClass(info: MethodInfo): string {
  if (info.badge === 'دقیق') return 'badge badge-exact';
  if (info.badge === 'پیاده‌سازی مقاله') return 'badge badge-paper';
  if (info.badge === 'کمکی') return 'badge badge-extra';
  return 'badge badge-edu';
}

export default function MethodPicker({ activeId, onSelect }: Props) {
  return (
    <nav className="method-picker" aria-label="انتخاب روش">
      {GROUPS.map((g) => (
        <section key={g.key} className="method-group">
          <h3>{g.title}</h3>
          <p className="group-note">{g.note}</p>
          <div className="method-list">
            {METHODS.filter((m) => m.group === g.key).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`method-btn ${activeId === m.id ? 'active' : ''}`}
                onClick={() => onSelect(m.id)}
                title={m.statusNote ?? m.description}
              >
                <span className="method-btn-head">
                  <span className="method-btn-label">{m.label}</span>
                  <span className={badgeClass(m)}>{m.badge}</span>
                </span>
                <span className="method-btn-en">{m.shortLabel}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </nav>
  );
}
