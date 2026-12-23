document.addEventListener('DOMContentLoaded', () => {
  if (typeof L === 'undefined') {
    const cardsContainer = document.getElementById('cardsContainer');
    if (cardsContainer) {
      cardsContainer.innerHTML = '<p>Nie udało się załadować biblioteki Leaflet.</p>';
    }
    return;
  }

  const STORAGE_KEY = 'jarocin_parking_overrides_v1';
  const CYCLE = ['free', 'evening', 'paid'];

  // 1. Inicjalizacja mapy – centrum Jarocina
  const mapEl = document.getElementById('mapa');
  if (!mapEl) return;

  const map = L.map('mapa').setView([51.972, 17.500], 14);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

  // Twarde zablokowanie ewentualnych popupów
  map.on('popupopen', e => e.popup.remove());

  setTimeout(() => map.invalidateSize(), 200);

  const typeMeta = {
    free: { label: 'Darmowy 24h', color: '#10B981' },
    evening: { label: 'Po 18:00', color: '#F59E0B' },
    paid: { label: 'Płatny / 1h free', color: '#EF4444' }
  };

  let parkings = [];
  let currentFilter = 'all';
  let editMode = true;
  let fileOverrides = {};
  let localOverrides = loadLocalOverrides();

  const markerLayer = L.layerGroup().addTo(map);
  const cardsContainer = document.getElementById('cardsContainer');

  function loadLocalOverrides() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function saveLocalOverrides() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(localOverrides));
    } catch {
      // ignoruj błędy storage
    }
  }

  function getMergedOverrides() {
    return { ...fileOverrides, ...localOverrides };
  }

  function makePointKey(coords) {
    return `${coords[0].toFixed(5)},${coords[1].toFixed(5)}`;
  }

  // Pływający panel edycji nad mapą (zawsze widoczny)
  const panel = document.createElement('div');
  panel.style.cssText = [
    'position:fixed',
    'right:16px',
    'bottom:16px',
    'z-index:2000',
    'display:flex',
    'flex-wrap:wrap',
    'align-items:center',
    'gap:8px',
    'padding:10px 12px',
    'border-radius:12px',
    'background:#0f172a',
    'color:#f8fafc',
    'box-shadow:0 10px 25px rgba(0,0,0,0.35)',
    'font-family:system-ui,-apple-system,sans-serif',
    'font-size:13px'
  ].join(';');

  const statusSpan = document.createElement('span');
  statusSpan.style.opacity = '0.85';

  const makeBtn = (text, bg = '#1e293b') => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    btn.style.cssText = [
      'border:1px solid #334155',
      `background:${bg}`,
      'color:#f8fafc',
      'padding:6px 10px',
      'border-radius:8px',
      'cursor:pointer',
      'font-size:12px'
    ].join(';');
    return btn;
  };

  const toggleEditBtn = makeBtn('', '#059669');
  const exportBtn = makeBtn('Pobierz JSON');
  const resetBtn = makeBtn('Reset');

  function updatePanel() {
    const count = Object.keys(getMergedOverrides()).length;
    toggleEditBtn.textContent = editMode ? 'Edycja: WŁ (zablokuj)' : 'Edycja: WYŁ (odblokuj)';
    toggleEditBtn.style.background = editMode ? '#059669' : '#334155';
    statusSpan.textContent = `Zmian: ${count}`;
  }

  toggleEditBtn.addEventListener('click', () => {
    editMode = !editMode;
    updatePanel();
    render();
  });

  exportBtn.addEventListener('click', () => {
    const data = JSON.stringify(getMergedOverrides(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'parking-overrides.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  resetBtn.addEventListener('click', () => {
    localOverrides = {};
    saveLocalOverrides();
    updatePanel();
    render();
  });

  panel.append(toggleEditBtn, exportBtn, resetBtn, statusSpan);
  document.body.appendChild(panel);
  updatePanel();

  function getEffectiveType(p) {
    const merged = getMergedOverrides();
    return merged[p.key] || p.baseType;
  }

  function render() {
    markerLayer.clearLayers();
    if (cardsContainer) cardsContainer.innerHTML = '';

    const enriched = parkings.map(p => ({ ...p, type: getEffectiveType(p) }));
    const filtered = enriched.filter(p => currentFilter === 'all' || p.type === currentFilter);

    filtered.forEach(p => {
      const meta = typeMeta[p.type] || typeMeta.free;

      const marker = L.circleMarker(p.coords, {
        radius: editMode ? 9 : 8,
        color: editMode ? '#0f172a' : '#ffffff',
        weight: editMode ? 2 : 1.5,
        fillColor: meta.color,
        fillOpacity: 0.92,
        interactive: editMode
      }).addTo(markerLayer);

      if (editMode) {
        marker.on('click', e => {
          L.DomEvent.stopPropagation(e);
          const current = getEffectiveType(p);
          const next = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
          localOverrides[p.key] = next;
          saveLocalOverrides();
          updatePanel();
          render();
        });
      }

      if (cardsContainer) {
        const card = document.createElement('article');
        card.className = 'card';
        card.innerHTML = `
          <div>
            <h3>${p.name}</h3>
            <p>${p.info}</p>
          </div>
          <span class="badge ${p.type}">${meta.label}</span>
        `;
        card.addEventListener('click', () => {
          map.setView(p.coords, 17);
        });
        cardsContainer.appendChild(card);
      }
    });
  }

  // 2. Wczytanie parkingów + opcjonalnych stałych nadpisań z repozytorium
  Promise.all([
    fetch('parkingi.geojson').then(res => res.json()),
    fetch('parking-overrides.json')
      .then(res => (res.ok ? res.json() : {}))
      .catch(() => ({}))
  ])
    .then(([data, overridesFromFile]) => {
      fileOverrides = overridesFromFile && typeof overridesFromFile === 'object' ? overridesFromFile : {};
      updatePanel();

      const features = data.features || [];

      parkings = features
        .map(f => {
          const p = f.properties || {};
          const geom = f.geometry;
          if (!geom) return null;

          let coords = null;
          if (geom.type === 'Point') {
            coords = [geom.coordinates[1], geom.coordinates[0]];
          } else if (geom.type === 'Polygon' && geom.coordinates[0]?.length) {
            const pts = geom.coordinates[0];
            coords = [
              pts.reduce((s, c) => s + c[1], 0) / pts.length,
              pts.reduce((s, c) => s + c[0], 0) / pts.length
            ];
          } else if (geom.type === 'MultiPolygon' && geom.coordinates[0]?.[0]?.length) {
            const pts = geom.coordinates[0][0];
            coords = [
              pts.reduce((s, c) => s + c[1], 0) / pts.length,
              pts.reduce((s, c) => s + c[0], 0) / pts.length
            ];
          }

          if (!coords) return null;

          let baseType = 'free';
          let feeText = 'Darmowy / brak danych o opłacie';
          if (p.fee === 'yes') {
            baseType = 'paid';
            feeText = 'Płatny (OSM)';
          } else if (p.fee === 'no') {
            baseType = 'free';
            feeText = 'Darmowy (OSM)';
          }

          const details = [feeText];
          if (p.access) details.push(`dostęp: ${p.access}`);
          if (p.capacity) details.push(`miejsca: ${p.capacity}`);

          return {
            key: makePointKey(coords),
            name: p.name || p['addr:street'] || 'Parking (OSM)',
            baseType,
            coords,
            info: details.join(' • ')
          };
        })
        .filter(Boolean);

      render();
    })
    .catch(() => {
      if (cardsContainer) {
        cardsContainer.innerHTML = '<p>Nie udało się wczytać pliku parkingi.geojson.</p>';
      }
    });

  // 3. Filtry (bezpieczne podpięcie tylko tam, gdzie element istnieje)
  const filterPills = document.querySelectorAll('.pill[data-filter]');
  filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      filterPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.dataset.filter || 'all';
      render();
    });
  });

  // 4. Modal "Zgłoś miejsce"
  const modal = document.getElementById('modal');
  const openBtn = document.getElementById('openModalBtn');
  const closeBtn = document.getElementById('closeModalBtn');
  const form = document.getElementById('addParkingForm');

  if (openBtn && modal) openBtn.addEventListener('click', () => modal.classList.remove('hidden'));
  if (closeBtn && modal) closeBtn.addEventListener('click', () => modal.classList.add('hidden'));

  if (form) {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const center = map.getCenter();
      const coords = [center.lat, center.lng];
      const key = makePointKey(coords);
      const chosenType = document.getElementById('newType')?.value || 'free';
      localOverrides[key] = chosenType;
      saveLocalOverrides();
      updatePanel();

      parkings.unshift({
        key,
        name: document.getElementById('newName')?.value || 'Zgłoszony parking',
        baseType: chosenType,
        info: document.getElementById('newInfo')?.value || 'Zgłoszenie użytkownika',
        coords
      });
      e.target.reset();
      if (modal) modal.classList.add('hidden');
      render();
    });
  }
});
