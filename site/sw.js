// Guarda o site e os dados no aparelho: abre rápido e funciona sem internet com a última versão baixada.
// Páginas e scripts: rede primeiro. Dados: cache primeiro, atualizado em segundo plano.
const CACHE = 'cat-analytics-v1';
self.addEventListener('install', (e) => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const ehDado = url.pathname.includes('/data/') && url.pathname.endsWith('.csv');
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const guardado = await c.match(e.request);
    const rede = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (ehDado && guardado) { rede.catch(() => {}); return guardado; }
    return rede.catch(() => guardado || Response.error());
  }));
});
