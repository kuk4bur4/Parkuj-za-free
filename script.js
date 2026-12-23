document.addEventListener('DOMContentLoaded', () => {
  if (typeof L === 'undefined') {
    const cardsContainer = document.getElementById('cardsContainer');
    if (cardsContainer) {
      cardsContainer.innerHTML = '<p>Nie udało się załadować biblioteki Leaflet.</p>';
    }
    return;
  }

  // 1. Inicjalizacja mapy – centrum Jarocina
  const map = L.map('mapa').setView([51.972, 17.500], 14);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

  setTimeout(() => map.invalidateSize(), 200);

  const typeMeta = {
    free: { label: 'Darmowy 24h', color: '#10B981' },
    evening: { label: 'Po 18:00', color: '#F59E0B' },
    paid: { label: 'Płatny', color: '#EF4444' }
  };

  let parkings = [];
  let currentFilter = 'all';
  const markerLayer = L.layerGroup().addTo(map);
  const cardsContainer = document.getElementById('cardsContainer');

  function render() {
    markerLayer.clearLayers();
    cardsContainer.innerHTML = '';

    const filtered = parkings.filter(p => currentFilter === 'all' || p.type === currentFilter);

    filtered.forEach(p => {
      const meta = typeMeta[p.type] || typeMeta.free;

      const marker = L.circleMarker(p.coords, {
        radius: 8,
        color: '#ffffff',
        weight: 1.5,
        fillColor: meta.color,
        fillOpacity: 0.92
      })
        .addTo(markerLayer)
        .bindPopup(`<strong>${p.name}</strong><br>${p.info}`);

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
        marker.openPopup();
      });
      cardsContainer.appendChild(card);
    });
  }

  // 2. Wczytanie wszystkich parkingów z parkingi.geojson
  fetch('parkingi.geojson')
    .then(res => res.json())
    .then(data => {
      const features = data.features || [];

      parkings = features
        .map(f => {
          const p = f.properties || {};
          const geom = f.geometry;
          if (!geom) return null;

          // Obsługa punktów (Point) oraz obrysów parkingów (Polygon / MultiPolygon)
          let coords = null;
          if (geom.type === 'Point') {
            coords = [geom.coordinates[1], geom.coordinates[0]];
          } else if (geom.type === 'Polygon' && geom.coordinates[0]?.length) {
            const pts = geom.coordinates[0];
            const lat = pts.reduce((s, c) => s + c[1], 0) / pts.length;
            const lng = pts.reduce((s, c) => s + c[0], 0) / pts.length;
            coords = [lat, lng];
          } else if (geom.type === 'MultiPolygon' && geom.coordinates[0]?.[0]?.length) {
            const pts = geom.coordinates[0][0];
            const lat = pts.reduce((s, c) => s + c[1], 0) / pts.length;
            const lng = pts.reduce((s, c) => s + c[0], 0) / pts.length;
            coords = [lat, lng];
          }

          if (!coords) return null;

          const type = p.fee === 'yes' ? 'paid' : 'free';
          const name = p.name || p['addr:street'] || 'Parking (OSM)';
          const details = [];
          if (p.fee === 'yes') details.push('Strefa płatna');
          else details.push('Darmowy / brak informacji o opłacie');
          if (p.access) details.push(`dostęp: ${p.access}`);
          if (p.capacity) details.push(`miejsca: ${p.capacity}`);

          return {
            name,
            type,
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
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.dataset.filter;
      render();
    });
  });

  // 4. Modal "Zgłoś miejsce"
  const modal = document.getElementById('modal');
  document.getElementById('openModalBtn').addEventListener('click', () => modal.classList.remove('hidden'));
  document.getElementById('closeModalBtn').addEventListener('click', () => modal.classList.add('hidden'));

  document.getElementById('addParkingForm').addEventListener('submit', e => {
    e.preventDefault();
    const center = map.getCenter();
    parkings.unshift({
      name: document.getElementById('newName').value,
      type: document.getElementById('newType').value,
      info: document.getElementById('newInfo').value,
      coords: [center.lat, center.lng]
    });
    e.target.reset();
    modal.classList.add('hidden');
    render();
  });
});
