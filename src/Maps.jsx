import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.heat';
import { useLanguage } from './Language';
import { Glyph } from './Workspace';

const statusColors = { Pending: '#d78108', 'In Progress': '#2074c5', Resolved: '#00805e' };
const Maharashtra = [19.25, 76.1];
const round = (n) => Number(n.toFixed(5));
const position = (p) => [p.lat, p.lng];
const empty = [];

function StreetMap({ reports = empty, mode = 'Pins', point, pick, open }) {
  const { t } = useLanguage();
  const host = useRef(null);
  const map = useRef(null);
  const [offline, setOffline] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const view = L.map(host.current, { scrollWheelZoom: false, minZoom: 3, maxZoom: 19 }).setView(
      Maharashtra,
      6
    );
    map.current = view;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      noWrap: true,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    })
      .on('tileerror', () => setOffline(true))
      .on('tileload', () => setOffline(false))
      .addTo(view);
    const observer = new ResizeObserver(() => view.invalidateSize());
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      view.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const view = map.current;
    const layer = L.layerGroup().addTo(view);
    function select({ latlng }) {
      if (pick) pick({ lat: round(latlng.lat), lng: round(latlng.wrap().lng) });
    }
    if (pick) view.on('click', select);
    if (point) {
      view.setView(position(point), Math.max(view.getZoom(), 16), { animate: false });
      L.circleMarker(position(point), {
        radius: 10,
        color: '#fff',
        weight: 3,
        fillColor: '#007b57',
        fillOpacity: 1,
        interactive: false,
      }).addTo(layer);
    }
    if (reports.length) {
      const coords = reports.map((item) => position(item.point));
      view.fitBounds(coords, { maxZoom: 16, padding: [36, 36], animate: false });
      if (mode === 'Heatmap') {
        L.heatLayer(coords, {
          radius: 30,
          blur: 20,
          maxZoom: 3,
          max: 4,
          minOpacity: 0.38,
          gradient: { 0.2: '#0685ae', 0.4: '#18b695', 0.6: '#f7d647', 0.8: '#fb8523', 1: '#ce293a' },
        }).addTo(layer);
      } else {
        reports.forEach((item) => {
          const label = document.createElement('span');
          label.textContent = item.title + ' · ' + t(item.status);
          L.circleMarker(position(item.point), {
            radius: 9,
            fillColor: statusColors[item.status],
            fillOpacity: 1,
            weight: 3,
            color: '#fff',
          })
            .bindTooltip(label)
            .on('click', () => openRef.current?.(item))
            .addTo(layer);
        });
      }
    }
    return () => {
      view.off('click', select);
      layer.remove();
    };
  }, [reports, mode, point, pick, t]);
  return (
    <>
      <div
        ref={host}
        className={'street-map' + (pick ? ' pick-pin' : '')}
        aria-label={t('Complaint map')}
      />
      {offline && <p role="status">{t('Street tiles unavailable. Check your internet connection.')}</p>}
    </>
  );
}

export function PinPicker({ point, setPoint }) {
  const { t } = useLanguage();
  const [show, setShow] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  function locate() {
    const failed = () => {
      setError('Location unavailable. Place a pin manually.');
      setLocating(false);
    };
    if (!navigator.geolocation || !window.isSecureContext) return failed();
    setError('');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!mounted.current) return;
        setPoint({ lat: round(coords.latitude), lng: round(coords.longitude) });
        setShow(true);
        setLocating(false);
      },
      failed,
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }
  return (
    <section className="pin-picker">
      <strong>
        {t('Issue location')} <small>{t('(Optional)')}</small>
      </strong>
      <p>
        {t(
          'Pin the issue, not your home. Only you and authorised staff can see the exact pin. Map tiles load from OpenStreetMap.'
        )}
      </p>
      <div className="geo-actions">
        <button type="button" disabled={locating} className="outline-button" onClick={locate}>
          <Glyph name="resolved" size={17} />
          {t(locating ? 'Locating…' : 'Use my location')}
        </button>
        <button
          type="button"
          disabled={locating}
          className="outline-button"
          aria-expanded={show}
          onClick={() => setShow(!show)}
        >
          {t(show ? 'Hide map' : 'Place on map')}
        </button>
      </div>
      {error && !point && <p role="status">{t(error)}</p>}
      {show && (
        <>
          <p>{t('Zoom in and tap the exact spot to set or move the pin.')}</p>
          <StreetMap point={point} pick={locating ? undefined : setPoint} />
        </>
      )}
      {point && (
        <div className="geo-actions">
          <output>
            {point.lat}, {point.lng}
          </output>
          <button
            type="button"
            className="remove-pin"
            onClick={() => {
              setPoint(null);
              setError('');
            }}
          >
            {t('Remove pin')}
          </button>
        </div>
      )}
    </section>
  );
}

export function ComplaintMap({ complaints, loading, open, user }) {
  const { t, place } = useLanguage();
  const [mode, setMode] = useState('Pins');
  const [status, setStatus] = useState('All');
  const [category, setCategory] = useState('All');
  const mapped = useMemo(
    () => complaints.filter((item) => item.point?.lat != null && item.point?.lng != null),
    [complaints]
  );
  const reports = useMemo(
    () =>
      mapped.filter(
        (item) =>
          (status === 'All' || status === item.status) &&
          (category === 'All' || category === item.category)
      ),
    [mapped, status, category]
  );
  if (loading) return <div className="dashboard-empty">{t('Loading complaints…')}</div>;
  return (
    <section className="desk-card map-card">
      <div className="panel-heading">
        <h2>{t(user.role === 'citizen' ? 'My pinned reports' : 'Complaint map')}</h2>
        <div className="filter-tabs">
          {['Pins', 'Heatmap'].map((name) => (
            <button
              key={name}
              className={mode === name ? 'selected' : ''}
              aria-pressed={mode === name}
              onClick={() => setMode(name)}
            >
              {t(name)}
            </button>
          ))}
        </div>
      </div>
      <div className="geo-actions">
        <select aria-label={t('Status')} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="All">{t('All statuses')}</option>
          {Object.keys(statusColors).map((key) => (
            <option key={key} value={key}>
              {t(key)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('Category')}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="All">{t('All categories')}</option>
          {[...new Set(mapped.map((item) => item.category))].map((key) => (
            <option key={key} value={key}>
              {t(key)}
            </option>
          ))}
        </select>
        <span>
          {t('On map')} · {reports.length}
        </span>
      </div>
      {reports.length ? (
        <>
          <StreetMap reports={reports} mode={mode} open={open} />
          <div className="map-key">
            {mode === 'Pins' ? (
              Object.entries(statusColors).map(([s, color]) => (
                <span key={s}>
                  <i style={{ background: color }} />
                  {t(s)}
                </span>
              ))
            ) : (
              <>
                <span>{t('Fewer complaints')}</span>
                <div />
                <span>{t('More complaints')}</span>
              </>
            )}
          </div>
          <div className="map-list">
            {reports.map((item) => (
              <button key={item._id} onClick={() => open(item)}>
                <span>
                  <b>{item.title}</b>
                  <small>
                    {[t(item.category), place(item.city), place(item.area), place(item.sector)]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <span className={'status-badge status-' + item.status.toLowerCase().replace(' ', '-')}>
                  {t(item.status)}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="dashboard-empty">{t('No pinned reports in this view.')}</div>
      )}
      <p>
        {t('Only reports with a pin appear here.')} {t('Without a pin')} ·{' '}
        {complaints.length - mapped.length}
      </p>
    </section>
  );
}
