document.addEventListener('DOMContentLoaded', () => {
  const cardsContainer = document.getElementById('cardsContainer');
  if (typeof L === 'undefined') {
    if (cardsContainer) cardsContainer.innerHTML = '<p>Nie udało się załadować biblioteki Leaflet.</p>';
    return;
  }

  const mapEl = document.getElementById('mapa');
  if (!mapEl) return;

  const STORAGE_KEY = 'jarocin_parking_overrides_v1';

  const map = L.map('mapa').setView([51.972, 17.500], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);
  map.on('popupopen', e => e.popup.remove());
  setTimeout(() => map.invalidateSize(), 200);

  const typeMeta = {
    free: { label: 'Darmowy 24h', color: '#10B981' },
    evening: { label: 'Po 18:00', color: '#F59E0B' },
    paid: { label: 'Płatny / 1h free', color: '#EF4444' }
  };

  let parkings = [];
  let currentFilter = 'all';
  let fileOverrides = {};
  let localOverrides = {};

  try {
    localOverrides = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    localOverrides = {};
  }

  const getMerged = () => ({ ...fileOverrides, ...localOverrides });
  const makeKey = coords => `${coords[0].toFixed(5)},${coords[1].toFixed(5)}`;

  const markerLayer = L.layerGroup().addTo(map);

  function render() {
    markerLayer.clearLayers();
    if (cardsContainer) cardsContainer.innerHTML = '';

    const merged = getMerged();
    const list = parkings
      .map(p => ({ ...p, type: merged[p.key] || p.baseType }))
      .filter(p => currentFilter === 'all' || p.type === currentFilter);

    list.forEach(p => {
      const meta = typeMeta[p.type] || typeMeta.free;
      L.circleMarker(p.coords, {
        radius: 8,
        color: '#ffffff',
        weight: 1.5,
        fillColor: meta.color,
        fillOpacity: 0.92,
        interactive: false
      }).addTo(markerLayer);

      if (cardsContainer) {
        const card = document.createElement('article');
        card.className = 'card';
        card.innerHTML = `<div><h3>${p.name}</h3><p>${p.info}</p></div><span class="badge ${p.type}">${meta.label}</span>`;
        card.addEventListener('click', () => map.setView(p.coords, 17));
        cardsContainer.appendChild(card);
      }
    });
  }

  Promise.all([
    fetch('parkingi.geojson').then(r => r.json()),
    fetch('parking-overrides.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}))
  ]).then(([data, overrides]) => {
    fileOverrides = overrides && typeof overrides === 'object' ? overrides : {};

    parkings = (data.features || []).map(f => {
      const p = f.properties || {};
      const g = f.geometry;
      if (!g) return null;

      let coords = null;
      if (g.type === 'Point') coords = [g.coordinates[1], g.coordinates[0]];
      else if (g.type === 'Polygon' && g.coordinates[0]?.length) {
        const pts = g.coordinates[0];
        coords = [pts.reduce((s, c) => s + c[1], 0) / pts.length, pts.reduce((s, c) => s + c[0], 0) / pts.length];
      } else if (g.type === 'MultiPolygon' && g.coordinates[0]?.[0]?.length) {
        const pts = g.coordinates[0][0];
        coords = [pts.reduce((s, c) => s + c[1], 0) / pts.length, pts.reduce((s, c) => s + c[0], 0) / pts.length];
      }
      if (!coords) return null;

      const baseType = p.fee === 'yes' ? 'paid' : 'free';
      const feeText = p.fee === 'yes' ? 'Płatny (OSM)' : p.fee === 'no' ? 'Darmowy (OSM)' : 'Darmowy / brak danych o opłacie';
      const details = [feeText];
      if (p.access) details.push(`dostęp: ${p.access}`);
      if (p.capacity) details.push(`miejsca: ${p.capacity}`);

      return { key: makeKey(coords), name: p.name || p['addr:street'] || 'Parking (OSM)', baseType, coords, info: details.join(' • ') };
    }).filter(Boolean);

    render();
  }).catch(() => {
    if (cardsContainer) cardsContainer.innerHTML = '<p>Nie udało się wczytać parkingi.geojson.</p>';
  });

  document.querySelectorAll('.pill[data-filter]').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill[data-filter]').forEach(x => x.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.dataset.filter || 'all';
      render();
    });
  });

  const modal = document.getElementById('modal');
  document.getElementById('openModalBtn')?.addEventListener('click', () => modal?.classList.remove('hidden'));
  document.getElementById('closeModalBtn')?.addEventListener('click', () => modal?.classList.add('hidden'));

  document.getElementById('addParkingForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const c = map.getCenter();
    const coords = [c.lat, c.lng];
    const key = makeKey(coords);
    const type = document.getElementById('newType')?.value || 'free';
    localOverrides[key] = type;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(localOverrides)); } catch {}
    parkings.unshift({
      key,
      name: document.getElementById('newName')?.value || 'Zgłoszony parking',
      baseType: type,
      info: document.getElementById('newInfo')?.value || 'Zgłoszenie użytkownika',
      coords
    });
    e.target.reset();
    modal?.classList.add('hidden');
    render();
  });
});
