import { useLanguage } from './Language';
import { useEffect, useRef, useState } from 'react';
import { Glyph } from './Workspace';

function dailyCounts(complaints, days) {
  const today = new Date();
  const points = Array.from({ length: days }, (_, i) => {
    const day = new Date(today);
    day.setDate(day.getDate() - days + i + 1);
    return { day, total: 0, resolved: 0 };
  });
  const lookup = new Map(points.map((p) => [p.day.toDateString(), p]));
  for (const item of complaints) {
    const point = lookup.get(new Date(item.createdAt).toDateString());
    if (!point) continue;
    point.total++;
    if (item.status === 'Resolved') point.resolved++;
  }
  return points;
}

export default function ActivityChart({ complaints }) {
  const { t, locale } = useLanguage();

  const dayLabel = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const [days, setDays] = useState(30);
  const [index, setIndex] = useState(null);
  const [width, setWidth] = useState(0);
  const root = useRef(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  const points = dailyCounts(complaints, days);
  const submitted = points.reduce((sum, point) => sum + point.total, 0);
  const resolved = points.reduce((sum, point) => sum + point.resolved, 0);
  // Isolated submission dates are easier to read as bars than as spikes.
  const sparse = points.filter(point => point.total).length <= days / 2;
  const peak = Math.max(...points.map((p) => p.total));
  const step = Math.max(1, Math.ceil(peak / 4));
  const ticks = Math.max(1, Math.ceil(peak / step));
  const left = 18 + String(ticks * step).length * 7;
  const bottom = width < 540 ? 161 : 191;
  const span = Math.max(width - left - 29, 1);
  const barWidth = Math.min(23, span / days * 0.76);
  const barGap = Math.min(3, barWidth * 0.15);
  const pairedWidth = (barWidth - barGap) / 2;
  const x = (i) => left + (span * i) / (days - 1);
  const y = (n) => bottom - (n / (ticks * step)) * (bottom - 13);
  const labelCount = Math.min(days, Math.max(2, Math.floor(span / 78) + 1));
  const labels = Array.from({ length: labelCount }, (_, i) =>
    Math.round((i * (days - 1)) / (labelCount - 1))
  );
  const line = (key) => points.map((p, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(p[key])).join(' ');
  const focused = points[index];
  return (
    <section className="activity">
      <div className="panel-heading">
        <h2>{t('Complaint trends')}</h2>
        <label className="period-select">
          <Glyph name="calendar" size={16} />
          <select
            value={days}
            aria-label={t('Chart date range')}
            onChange={(e) => {
              setDays(Number(e.target.value));
              setIndex(null);
            }}
          >
            {[7, 14, 30, 90].map((d) => (
              <option key={d} value={d}>
                {t('Last')} {d} {t('days')}
              </option>
            ))}
          </select>
          <Glyph name="down" size={14} />
        </label>
      </div>
      <div className="chart-key">
        <span>{t('Submitted')} <b>{submitted.toLocaleString(locale)}</b></span>
        <span>{t('Now resolved')} <b>{resolved.toLocaleString(locale)}</b></span>
        <small>{t('By submission date')}</small>
      </div>
      <div ref={root} className="plot">
        {!peak ? (
          <div className="dashboard-empty chart-empty">
            <Glyph name="calendar" size={28} />
            {complaints.length ? (
              <><b>{t('No reports in this period.')}</b>{days < 90 && t('Try a longer date range.')}</>
            ) : t('No reports to chart yet.')}
          </div>
        ) : (
          <>
            <svg width="100%" height={bottom + 33} aria-hidden="true">
              <defs>
                <linearGradient id="activity-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="#03a56b" stopOpacity=".17" />
                  <stop offset="1" stopColor="#03a56b" stopOpacity=".015" />
                </linearGradient>
              </defs>
              {Array.from({ length: ticks + 1 }, (_, i) => (
                <g key={i}>
                  <path
                    d={'M' + left + ' ' + y(i * step) + 'h' + span}
                    stroke="#e1eae6"
                    strokeDasharray={i ? '4 4' : ''}
                  />
                  <text x={left - 12} y={y(i * step) + 4} textAnchor="end">
                    {i * step}
                  </text>
                </g>
              ))}
              {labels.map((i) => (
                <text key={i} x={x(i)} y={bottom + 25} textAnchor="middle">
                  {dayLabel.format(points[i].day)}
                </text>
              ))}
              {!sparse && <path fill="url(#activity-fill)" d={line('total') + 'V' + bottom + 'H' + left + 'Z'} />}
              {focused && (
                <path d={'M' + x(index) + ' 8V' + bottom} stroke="#82988f" strokeDasharray="4 4" />
              )}
              {sparse ? points.map((point, i) => (
                <g key={i}>
                  {point.total > 0 && (
                    <rect x={x(i) - barWidth / 2} y={y(point.total)}
                      width={point.resolved ? pairedWidth : barWidth}
                      height={bottom - y(point.total)} rx={Math.min(4, barWidth / 4)}
                      fill="#00855f" opacity={focused && index !== i ? 0.55 : 1} />
                  )}
                  {point.resolved > 0 && (
                    <rect x={x(i) + barGap / 2} y={y(point.resolved)} width={pairedWidth}
                      height={bottom - y(point.resolved)} rx={Math.min(3, barWidth / 4)}
                      fill="#1689b1" opacity={focused && index !== i ? 0.55 : 1} />
                  )}
                </g>
              )) : ['total', 'resolved'].map((key) => (
                <g key={key} color={key === 'total' ? '#00855f' : '#1689b1'}>
                  <path
                    d={line(key)}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {points.map(
                    (p, i) =>
                      (i === index || (p[key] > 0 && days <= 30)) && (
                        <circle
                          key={i}
                          cx={x(i)}
                          cy={y(p[key])}
                          r={i === index ? 5 : 3.5}
                          fill="currentColor"
                          stroke="white"
                          strokeWidth="1.5"
                        />
                      )
                  )}
                </g>
              ))}
            </svg>
            <input
              className="plot-scrub"
              type="range"
              aria-label={t('Inspect daily complaints')}
              min="0"
              max={days - 1}
              value={index ?? days - 1}
              aria-valuetext={
                focused
                  ? dayLabel.format(focused.day) +
                    ', ' +
                    focused.total +
                    ' ' +
                    t('Submitted') +
                    ', ' +
                    focused.resolved +
                    ' ' +
                    t('Now resolved')
                  : t('Today')
              }
              style={{ left, width: span }}
              onChange={(e) => setIndex(+e.target.value)}
              onPointerMove={(e) =>
                setIndex(
                  Math.max(
                    0,
                    Math.min(
                      days - 1,
                      Math.round(
                        ((e.clientX - e.currentTarget.getBoundingClientRect().left) / span) * (days - 1)
                      )
                    )
                  )
                )
              }
              onFocus={() => setIndex((i) => i ?? days - 1)}
              onKeyDown={e => { if (e.key === 'Escape') setIndex(null); }}
              onBlur={() => setIndex(null)}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') setIndex(null);
              }}
            />
            {focused && (
              <div
                className="chart-tip"
                style={{
                  left: Math.max(
                    0,
                    Math.min(width - 161, x(index) + (x(index) > width / 2 ? -171 : 12))
                  ),
                }}
              >
                <b>{dayLabel.format(focused.day)}</b>
                <span>
                  {t('Submitted')} <strong>{focused.total}</strong>
                </span>
                <span>
                  {t('Now resolved')} <strong>{focused.resolved}</strong>
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
