import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.heat';
import { useLanguage } from './Language';
import { Glyph } from './Workspace';
import { ReportFilters } from './components/ReportFilters';

import { request } from './api';
import { SharedReports } from './Community';

const statusColors = {
  Pending: '#c73440', 'In Progress': '#c15b09', Resolved: '#007553',
  Escalated: '#7541b2', 'Manual review': '#576779',
};
function mapStatus(item) {
  if (item.manualReviewRequired) return 'Manual review';
  if (item.status !== 'Resolved' && (item.escalatedAt || item.escalated)) return 'Escalated';
  return item.status;
}

// Paths are local constants. Report text is only used in text nodes and labels.
const symbols = {
  Roads: 'M7 3 3 21M17 3l4 18M12 4v3m0 4v3m0 4v3',
  Waste: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  Water: 'M12 2Q5 11 5 14a7 7 0 0 0 14 0Q19 11 12 2ZM9 14q0 3 3 3',
  Drainage: 'M3 7h18M5 3v4m5-4v4m4-4v4m5-4v4M3 13q3-3 6 0t6 0t6 0M3 19q3-3 6 0t6 0t6 0',
  Streetlights: 'M9 17h6M10 21h4M9 14C2 7 9 3 12 3s10 4 3 11Z',
  Other: 'M12 6v7m0 4v1M12 2a10 10 0 1 0 .01 0',
};
function pinIcon(category) {
  return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    (symbols[category] || symbols.Other) + '"/></svg>';
}
const Maharashtra = [19.25, 76.1];
const round = (n) => Number(n.toFixed(5));
const position = (p) => [p.lat, p.lng];
const empty = [];

function addPins(reports, layer, t, open) {
  const groups = new Map();
  for (const item of reports) {
    const key = position(item.point).join(',');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  for (const group of groups.values()) {
    const first = group[0];
    const multiple = group.length > 1;
    const title = multiple ? t('Reports at this pin') + ' · ' + group.length
      : [first.title, t(first.category), t(mapStatus(first))].join(' · ');
    const marker = L.marker(position(first.point), {
      title, alt: title,
      icon: L.divIcon({
        className: 'report-pin',
        iconSize: [40, 40],
        html: multiple ? String(group.length) : pinIcon(first.category),
      }),
    }).addTo(layer);
    const element = marker.getElement();
    element.setAttribute('aria-label', title);
    element.style.setProperty('--pin-color', multiple ? '#124936' : statusColors[mapStatus(first)]);
    if (!multiple) {
      marker.on('click', () => open(first));
      marker.on('keydown', ({ originalEvent }) => {
        if (originalEvent.key === 'Enter' || originalEvent.key === ' ') {
          L.DomEvent.stop(originalEvent);
          open(first);
        }
      });
      continue;
    }
    const list = document.createElement('div');
    list.className = 'pin-reports';
    const heading = document.createElement('strong');
    heading.textContent = title;
    list.append(heading);
    for (const report of group) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = report.title + ' · ' + t(mapStatus(report));
      button.style.borderLeft = '4px solid ' + statusColors[mapStatus(report)];
      button.onclick = () => open(report);
      list.append(button);
    }
    marker.bindPopup(list, { minWidth: 120, maxWidth: 210, maxHeight: 180 });
  }
}

function StreetMap({ reports = empty, mode = 'Pins', point, pick, open, recenter }) {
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
        addPins(reports, layer, t, item => openRef.current?.(item));
      }
    }
    return () => {
      view.off('click', select);
      layer.remove();
    };
  }, [reports, mode, point, pick, t, recenter]);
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
          'Pin the issue, not your home. Only you and authorised officers can see the exact pin. Map tiles load from OpenStreetMap.'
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

export function ComplaintMap(props) {
  const { t } = useLanguage();
  const citizen = props.user.role === 'citizen';
  const [community, setCommunity] = useState(citizen);
  if (!citizen) return <MapPanel {...props} />;
  return (
    <>
      <div className="map-scope" role="group" aria-label={t('Complaint map')}>
        <button aria-pressed={community} onClick={() => setCommunity(true)}>{t('Community map')}</button>
        <button aria-pressed={!community} onClick={() => setCommunity(false)}>{t('My pinned reports')}</button>
      </div>
      {community ? <CommunityMap /> : <MapPanel {...props} />}
    </>
  );
}

function CommunityMap() {
  const { t } = useLanguage();
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState('');
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState('loading');
  const clockOffset = useRef(0);
  const [hasSubscriptions, setHasSubscriptions] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function load(background = false) {
      if (pending || (background && document.hidden)) return;
      pending = true;
      try {
        const { reports, serverTime, hasSubscriptions } = await request('/complaints/community?view=map', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setHasSubscriptions(hasSubscriptions);
        clockOffset.current = serverTime - Date.now();
        const next = reports.map(item => ({ ...item, _id: item.id, point: item.approximatePoint }));
        // Preserve the current zoom and open pin if the server has no changes.
        setItems(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
        setState('ready');
      } catch {
        if (!background && !controller.signal.aborted) setState('error');
      } finally {
        pending = false;
      }
    }
    setState('loading');
    load();
    const sync = () => load(true);
    const interval = setInterval(sync, 60000);
    document.addEventListener('visibilitychange', sync);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [retry]);

  // Expire pins even when a tab stays open or the server goes offline.
  useEffect(() => {
    const next = items.reduce((time, item) => Math.min(time, item.mapExpiresAt ?? Infinity), Infinity);
    if (!Number.isFinite(next)) return;
    const now = () => Date.now() + clockOffset.current;
    const timer = setTimeout(() => {
      setItems(list => list.filter(item => !item.mapExpiresAt || item.mapExpiresAt > now()));
    }, Math.max(0, next - now()));
    return () => clearTimeout(timer);
  }, [items]);
  useEffect(() => {
    if (selected && !items.some(item => item.id === selected)) setSelected('');
  }, [items, selected]);
  const current = items.find(item => item.id === selected);
  const refresh = () => setRetry(n => n + 1);
  if (state === 'error') return (
    <div className="dashboard-empty" role="alert">
      {t('Community map unavailable')}
      <button className="remove-pin" onClick={refresh}>{t('Try again')}</button>
    </div>
  );
  return (
    <>
      <MapPanel community hasSubscriptions={hasSubscriptions} complaints={items} loading={state === 'loading'}
        open={item => setSelected(item.id)} refresh={refresh} />
      {current && <IssueCard item={current} setItems={setItems} close={() => setSelected('')} />}
    </>
  );
}

function IssueCard({ item, setItems, close }) {
  const { t } = useLanguage();
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog className="map-issue" ref={ref} aria-label={item.title} onCancel={close}
      onClick={e => { if (e.target === ref.current) close(); }}>
      <div>
        <header>
          <strong><i style={{ background: statusColors[mapStatus(item)] }} />{t(mapStatus(item))}</strong>
          <button type="button" aria-label={t('Close')} onClick={close}><Glyph name="close" /></button>
        </header>
        <SharedReports items={[item]} setItems={setItems} compact />
      </div>
    </dialog>
  );
}

function MapPanel({ complaints, loading, open, user, community = false, hasSubscriptions, refresh }) {
  const { t, place } = useLanguage();
  const [mode, setMode] = useState('Pins');
  const [status, setStatus] = useState('All');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [sector, setSector] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const myAreas = hasSubscriptions && onlyMine;
  const [recenter, setRecenter] = useState(0);
  const mapped = useMemo(
    () => complaints.filter((item) => item.point?.lat != null && item.point?.lng != null),
    [complaints]
  );
  const statuses = Object.keys(statusColors).filter(s => s !== 'Manual review' || mapped.some(item => item.manualReviewRequired));
  const local = mapped.filter(item => !city || item.city === city);
  const areas = [...new Set(local.map(item => item.area).filter(Boolean))].sort();
  const sectors = [...new Set(local.filter(item => !area || item.area === area).map(item => item.sector).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const reports = useMemo(
    () =>
      mapped.filter(
        (item) =>
          (!myAreas || item.inMyAreas) &&
          (status === 'All' || status === mapStatus(item)) &&
          (!area || area === item.area) && (!sector || sector === item.sector) &&
          (!city || city === item.city) && (!category || category === item.category)
      ),
    [mapped, status, category, city, area, sector, myAreas]
  );
  if (loading) return <div className="dashboard-empty">{t('Loading complaints…')}</div>;
  return (
    <section className="desk-card map-card">
      <div className="panel-heading">
        <h2>{t(community ? 'Community map' : user.role === 'citizen' ? 'My pinned reports' : 'Complaint map')}</h2>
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
      {community && <p className="map-notice">{t('Pins show approximate locations. Select a pin or a report for details.')} {t('Resolved issues leave this map after 24 hours.')}</p>}
      <div className="geo-actions report-filters">
        <ReportFilters items={mapped} {...{ city, category, setCategory }}
          setCity={value => { setCity(value); setArea(''); setSector(''); }} />
        {community && <>
          <select name="area" value={area} aria-label={t('Area')} onChange={e => { setArea(e.target.value); setSector(''); }}>
            <option value="">{t('All areas')}</option>
            {areas.map(name => <option key={name} value={name}>{place(name)}</option>)}
          </select>
          <select name="sector" value={sector} disabled={!sectors.length} aria-label={t('Sector')} onChange={e => setSector(e.target.value)}>
            <option value="">{t('All sectors')}</option>
            {sectors.map(name => <option key={name} value={name}>{place(name)}</option>)}
          </select>
        </>}
        <select name="status" aria-label={t('Status')} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="All">{t('All statuses')}</option>
          {statuses.map((key) => (
            <option key={key} value={key}>
              {t(key)}
            </option>
          ))}
        </select>
        <button type="button" className="remove-pin" onClick={() => {
          setOnlyMine(false);
          setStatus('All');
          setCategory('');
          setCity('');
          setArea('');
          setSector('');
        }}>{t('Reset filters')}</button>
        {hasSubscriptions && <button type="button" className="remove-pin my-areas"
          aria-pressed={onlyMine} onClick={() => setOnlyMine(value => !value)}>{t('My areas')}</button>}
      </div>
      <div className="map-summary">
        <output>{t('On map')} · {reports.length} / {mapped.length}</output>
        {community && <button type="button" className="remove-pin" onClick={refresh}>{t('Refresh')}</button>}
        {!!reports.length && (
          <button type="button" className="remove-pin" onClick={() => setRecenter(n => n + 1)}>
            {t('Recenter map')}
          </button>
        )}
      </div>
      {reports.length ? (
        <>
          <StreetMap reports={reports} mode={mode} open={open} recenter={recenter} />
          <div className="map-key">
            {mode === 'Pins' ? (
              statuses.map(s => (
                <span key={s}>
                  <i style={{ background: statusColors[s] }} />
                  {t(s)} · {reports.filter(item => mapStatus(item) === s).length}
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
                <span className="map-status">
                  <i style={{ background: statusColors[mapStatus(item)] }} />{t(mapStatus(item))}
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
