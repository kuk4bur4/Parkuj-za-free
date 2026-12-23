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

  // 2. Dane parkingów (Jarocin i okolice)
  const parkings = [
    {
      name: 'Parking przy Parku Radolińskich',
      type: 'free',
      coords: [51.9742, 17.5038],
      info: 'Darmowy postój 24h blisko parku i pałacu.'
    },
    {
      name: 'Rynek / okolice centrum',
      type: 'evening',
      coords: [51.9725, 17.5000],
      info: 'Darmowy po 18:00 oraz w weekendy.'
    },
    {
      name: 'Parking przy Dworcu PKP Jarocin',
      type: 'paid',
      coords: [51.9668, 17.4970],
      info: 'Strefa płatna w dni robocze 8:00–18:00.'
    },
    {
      name: 'Parking przy Spichlerzu Polskiego Rocka',
      type: 'free',
      coords: [51.9708, 17.5055],
      info: 'Bezpłatny parking przy ul. Hallera.'
    },
    {
      name: 'Parking – ul. Wrocławska / sklepy',
      type: 'free',
      coords: [51.9685, 17.4925],
      info: 'Otwarty, bezpłatny plac postojowy.'
    }
  ];

  const typeMeta = {
    free: { label: 'Darmowy 24h', color: '#10B981' },
    evening: { label: 'Po 18:00', color: '#F59E0B' },
    paid: { label: 'Płatny', color: '#EF4444' }
  };

  let currentFilter = 'all';
  const markerLayer = L.layerGroup().addTo(map);
  const cardsContainer = document.getElementById('cardsContainer');

  function render() {
    markerLayer.clearLayers();
    cardsContainer.innerHTML = '';

    const filtered = parkings.filter(p => currentFilter === 'all' || p.type === currentFilter);

    filtered.forEach(p => {
      const meta = typeMeta[p.type];

      const marker = L.circleMarker(p.coords, {
        radius: 10,
        color: '#ffffff',
        weight: 2,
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
        map.setView(p.coords, 16);
        marker.openPopup();
      });
      cardsContainer.appendChild(card);
    });
  }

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

  render();
});
