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
  const map = L.map('mapa').setView([51.972, 17.500], 14);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

  setTimeout(() => map.invalidateSize(), 200);

  const typeMeta = {
    free: { label: 'Darmowy 24h', color: '#10B981' },
    evening: { label: 'Po 18:00', color: '#F59E0B' },
    paid: { label: 'Płatny / 1h free', color: '#EF4444' }
  };

  let parkings = [];
  let currentFilter = 'all';
  let editMode = true; // start w trybie edycji; kliknij przycisk, żeby zablokować
  let manualOverrides = loadOverrides();

  const markerLayer = L.layerGroup().addTo(map);
  const cardsContainer = document.getElementById('cardsContainer');

  function loadOverrides() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function saveOverrides() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(manualOverrides));
    } catch {
      // ignoruj błędy storage
    }
  }

  function makePointKey(coords) {
    return `${coords[0].toFixed(5)},${coords[1].toFixed(5)}`;
  }

  // Pasek narzędzi: blokada klikania + eksport + reset
  const header = document.querySelector('header');
  const controlsWrap = document.createElement('div');
  controlsWrap.style.display = 'flex';
  controlsWrap.style.gap = '8px';
  controlsWrap.style.flexWrap = 'wrap';

  const toggleEditBtn = document.createElement('button');
  toggleEditBtn.type = 'button';
  toggleEditBtn.className = 'pill active';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'pill';
  exportBtn.textContent = 'Pobierz JSON';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'pill';
  resetBtn.textContent = 'Reset zmian';

  function updateEditButtonLabel() {
    toggleEditBtn.textContent = editMode ? 'Edycja: WŁ (zablokuj)' : 'Edycja: WYŁ (odblokuj)';
    toggleEditBtn.classList.toggle('active', editMode);
  }
  updateEditButtonLabel();

  toggleEditBtn.addEventListener('click', () => {
    editMode = !editMode;
    updateEditButtonLabel();
    render();
  });

  exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(manualOverrides, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'parking-overrides.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  resetBtn.addEventListener('click', () => {
    manualOverrides = {};
    saveOverrides();
    render();
  });

  controlsWrap.append(toggleEditBtn, exportBtn, resetBtn);
  if (header) header.appendChild(controlsWrap);

  function getEffectiveType(p) {
    return manualOverrides[p.key] || p.baseType;
  }

  function render() {
    markerLayer.clearLayers();
    cardsContainer.innerHTML = '';

    const enriched = parkings.map(p => ({ ...p, type: getEffectiveType(p) }));
    const filtered = enriched.filter(p => currentFilter === 'all' || p.type === currentFilter);

    filtered.forEach(p => {
      const meta = typeMeta[p.type] || typeMeta.free;

      const marker = L.circleMarker(p.coords, {
        radius: 8,
        color: '#ffffff',
        weight: 1.5,
        fillColor: meta.color,
        fillOpacity: 0.92,
        interactive: editMode
      }).addTo(markerLayer);

      if (editMode) {
        marker.on('click', () => {
          const current = getEffectiveType(p);
          const next = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
          manualOverrides[p.key] = next;
          saveOverrides();
          render();
        });
      }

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
    });
  }

  // 2. Wczytanie parkingów z parkingi.geojson
  fetch('parkingi.geojson')
    .then(res => res.json())
    .then(data => {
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
            name: p.name || p['addr:street'] || 'Parking',
            baseType,
            coords,
            info: details.join(' • ')
          };
        })
        .filter(Boolean);

      render();
    })
    .catch(() => {
      cardsContainer.innerHTML = '<p>Nie udało się wczytać pliku parkingi.geojson.</p>';
    });

  // 3. Filtry
  document.querySelectorAll('.pill').forEach(pill => {
    if (!pill.dataset.filter) return;
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill').forEach(p => {
        if (p.dataset.filter) p.classList.remove('active');
      });
      pill.classList.add('active');
      currentFilter = pill.dataset.filter;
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
      const chosenType = document.getElementById('newType').value || 'free';
      manualOverrides[key] = chosenType;
      saveOverrides();

      parkings.unshift({
        key,
        name: document.getElementById('newName').value,
        baseType: chosenType,
        info: document.getElementById('newInfo').value,
        coords
      });
      e.target.reset();
      modal.classList.add('hidden');
      render();
    });
  }
});
