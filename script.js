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
    paid: { label: 'Płatny / 1h free', color: '#EF4444' }
  };

  // Strefy ZIELONE (wymuszone – mają najwyższy priorytet)
  const freeZones = [
    { name: 'Sienkiewicza / Moniuszki / Dworcowa / PKS', lat: 51.9673, lng: 17.4988, radius: 0.0028 },
    { name: 'Stanisława Staszica (Al. Niepodległości – Chopina)', lat: 51.9708, lng: 17.5028, radius: 0.0014 }
  ];

  // Strefy POMARAŃCZOWE (wyłącznie te ze wcześniejszych zrzutów ekranu)
  const eveningZones = [
    { name: 'Kościół pw. Chrystusa Króla / Paderewskiego', lat: 51.9665, lng: 17.5085, radius: 0.0012 },
    { name: 'Skwer Pamięci / Multi Kebab', lat: 51.9690, lng: 17.4922, radius: 0.0009 },
    { name: 'Wrocławska 41–49a (Duży Ben / Neonet)', lat: 51.9698, lng: 17.4932, radius: 0.0011 },
    { name: 'Wrocławska 30–40 (Pl. Klinkowskiego)', lat: 51.9708, lng: 17.4942, radius: 0.0011 }
  ];

  // Strefy CZERWONE (płatne / 1h za darmo)
  const paidZones = [
    { name: 'Galeria Jarocińska / Wrocławska', lat: 51.9705, lng: 17.4985, radius: 0.0035 },
    { name: 'Śródmiejska', lat: 51.9725, lng: 17.4995, radius: 0.004 },
    { name: 'Lidl / PSB Mrówka', lat: 51.9690, lng: 17.4945, radius: 0.0035 },
    { name: 'Biedronka / Niedźwiedzińskiego', lat: 51.9670, lng: 17.4980, radius: 0.0035 },
    { name: 'Kilińskiego / Gołębia / Rynek', lat: 51.9730, lng: 17.5005, radius: 0.0035 },
    { name: 'Wrocławska / OSM Jarocin', lat: 51.9685, lng: 17.4920, radius: 0.004 }
  ];

  function matchZone(coords, zones) {
    const [lat, lng] = coords;
    return zones.find(z => {
      const dLat = lat - z.lat;
      const dLng = lng - z.lng;
      return Math.sqrt(dLat * dLat + dLng * dLng) <= z.radius;
    });
  }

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

          const matchedFree = matchZone(coords, freeZones);
          const matchedEvening = matchZone(coords, eveningZones);
          const matchedPaid = matchZone(coords, paidZones);

          let type = 'free';
          let feeText = 'Darmowy / brak danych o opłacie';

          if (matchedFree) {
            type = 'free';
            feeText = 'Darmowy 24h (wg zgłoszenia)';
          } else if (matchedEvening) {
            type = 'evening';
            feeText = 'Darmowy po 18:00 / w weekend (wg zgłoszenia)';
          } else if (matchedPaid || p.fee === 'yes') {
            type = 'paid';
            feeText = 'Płatny lub 1. godzina za darmo (wg zgłoszenia)';
          } else if (p.fee === 'no') {
            type = 'free';
            feeText = 'Darmowy (OSM)';
          }

          const name =
            p.name ||
            p['addr:street'] ||
            (matchedFree
              ? `Parking – ${matchedFree.name}`
              : matchedEvening
                ? `Parking – ${matchedEvening.name}`
                : matchedPaid
                  ? `Parking – ${matchedPaid.name}`
                  : 'Parking (OSM)');
          const details = [feeText];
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
