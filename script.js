document.addEventListener('DOMContentLoaded', () => {
  const cardsContainer = document.getElementById('cardsContainer');
  if (typeof L === 'undefined') {
    if (cardsContainer) cardsContainer.innerHTML = '<p>Nie udało się załadować biblioteki Leaflet.</p>';
    return;
  }

  const mapEl = document.getElementById('mapa');
  if (!mapEl) return;

  const STORAGE_KEY = 'jarocin_parking_overrides_v1';
  const CYCLE = ['free', 'evening', 'paid'];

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
  let editMode = true;
  let fileOverrides = {};
  let localOverrides = {};

  try {
    localOverrides = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    localOverrides = {};
  }

  const saveLocal = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(localOverrides)); } catch {}
  };

  const getMerged = () => ({ ...fileOverrides, ...localOverrides });
  const makeKey = coords => `${coords[0].toFixed(5)},${coords[1].toFixed(5)}`;

  const markerLayer = L.layerGroup().addTo(map);

  // Pływający panel edycji
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2000;display:flex;gap:8px;align-items:center;padding:10px 12px;border-radius:12px;background:#0f172a;color:#f8fafc;box-shadow:0 10px 25px rgba(0,0,0,.35);font-size:13px';

  const mkBtn = (label, bg = '#1e293b') => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = `border:1px solid #334155;background:${bg};color:#f8fafc;padding:6px 10px;border-radius:8px;cursor:pointer;font-size:12px`;
    return b;
  };

  const toggleBtn = mkBtn('', '#059669');
  const exportBtn = mkBtn('Pobierz JSON');
  const resetBtn = mkBtn('Reset');
  const countSpan = document.createElement('span');

  const refreshPanel = () => {
    toggleBtn.textContent = editMode ? 'Edycja: WŁ (zablokuj)' : 'Edycja: WYŁ (odblokuj)';
    toggleBtn.style.background = editMode ? '#059669' : '#334155';
    countSpan.textContent = `Zmian: ${Object.keys(getMerged()).length}`;
  };

  toggleBtn.addEventListener('click', () => { editMode = !editMode; refreshPanel(); render(); });
  exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(getMerged(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'parking-overrides.json';
    a.click();
    URL.revokeObjectURL(url);
  });
  resetBtn.addEventListener('click', () => { localOverrides = {}; saveLocal(); refreshPanel(); render(); });

  panel.append(toggleBtn, exportBtn, resetBtn, countSpan);
  document.body.appendChild(panel);
  refreshPanel();

  function render() {
    markerLayer.clearLayers();
    if (cardsContainer) cardsContainer.innerHTML = '';

    const merged = getMerged();
    const list = parkings
      .map(p => ({ ...p, type: merged[p.key] || p.baseType }))
      .filter(p => currentFilter === 'all' || p.type === currentFilter);

    list.forEach(p => {
      const meta = typeMeta[p.type] || typeMeta.free;
      const marker = L.circleMarker(p.coords, {
        radius: editMode ?
