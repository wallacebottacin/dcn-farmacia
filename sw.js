/* DCN Farmácia · service worker (funcionamento offline)
   O identificador da versão é trocado automaticamente a cada publicação
   (ver .github/workflows/pages.yml), o que renova o cache. */
const CACHE='dcnfarmacia-__BUILD__';
const V='?v=__BUILD__';
const ASSETS=['./','index.html','guia/','assets/css/app.css'+V,'assets/js/app.js'+V,'assets/js/exemplo.js'+V,'assets/js/copiar.js'+V,'assets/img/icon.svg','assets/img/labcoral.svg',
  'assets/img/icon-192.png','assets/img/icon-512.png','manifest.webmanifest',
  'assets/fonts/inter-latin-400-normal.woff2','assets/fonts/inter-latin-500-normal.woff2','assets/fonts/inter-latin-600-normal.woff2','assets/fonts/inter-latin-700-normal.woff2',
  'assets/fonts/instrument-serif-latin-400-normal.woff2','assets/fonts/instrument-serif-latin-400-italic.woff2','assets/fonts/jetbrains-mono-latin-400-normal.woff2','assets/fonts/inter-latin-300-normal.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('dcnfarmacia-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||new URL(req.url).origin!==location.origin)return;
  /* Páginas: rede primeiro (sempre a versão publicada mais recente), cache se offline */
  if(req.mode==='navigate'){
    e.respondWith(fetch(req).then(r=>{if(r.ok){const cp=r.clone();caches.open(CACHE).then(c=>c.put(req,cp));}return r;}).catch(()=>caches.match(req,{ignoreSearch:true}).then(m=>m||caches.match('index.html'))));
    return;
  }
  /* Demais arquivos: cache imediato e atualização em segundo plano */
  e.respondWith(caches.match(req).then(hit=>{
    const net=fetch(req).then(r=>{if(r.ok){const cp=r.clone();caches.open(CACHE).then(c=>c.put(req,cp));}return r;}).catch(()=>hit);
    return hit||net;
  }));
});
