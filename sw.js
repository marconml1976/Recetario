/* SAVIA · Recetas con legado: service worker */
// Guarda la app en el celular para que funcione sin internet.
const APP = 'recetario-app-v10';
const LIBS = 'recetario-libs';
const INBOX = 'recetario-inbox';
const SHELL = ['./', './index.html', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![APP, LIBS, INBOX].includes(k)).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);

  // Recetas, fotos o texto compartidos desde otra app (menú Compartir de Android).
  if (req.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/compartir')) {
    e.respondWith((async () => {
      try {
        const fd = await req.formData();
        const c = await caches.open(INBOX);
        const meta = { title: fd.get('title') || '', text: fd.get('text') || '', files: [] };
        let i = 0;
        for (const f of fd.getAll('archivo')) {
          if (!f || typeof f === 'string') continue;
          const key = `./inbox/${Date.now()}-${i++}`;
          await c.put(key, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || 'archivo') } }));
          meta.files.push(key);
        }
        await c.put('./inbox/meta', new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }));
      } catch (err) {}
      return Response.redirect(new URL('./#recibida', self.registration.scope).href, 303);
    })());
    return;
  }

  if (req.method !== 'GET') return;

  // Aviso de versión nueva: siempre desde internet.
  if (url.origin === location.origin && url.pathname.endsWith('/version.json')) return;

  // Archivos de la app: primero internet (para tener siempre la última versión), y si no hay conexión, lo guardado.
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      try {
        const res = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('lento')), 4000))]);
        if (res.ok) { const copy = res.clone(); caches.open(APP).then(c => c.put(req, copy)); }
        return res;
      } catch (err) {
        return (await caches.match(req, { ignoreSearch: true })) || (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  // Letras y herramientas para leer PDF, Word y fotos: se guardan la primera vez que se usan.
  if (/fonts\.(googleapis|gstatic)\.com$|cdnjs\.cloudflare\.com$|cdn\.jsdelivr\.net$|tessdata\.projectnaptha\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(LIBS).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))));
  }
});
