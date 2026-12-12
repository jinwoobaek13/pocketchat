// 포켓챗 서비스워커
// 1) 앱 파일을 저장해 두고 오프라인에서도 열리게 함
// 2) 응답에 COOP/COEP 헤더를 붙여 cross-origin isolation을 켬 → 멀티스레드 추론 가능
//    (GitHub Pages처럼 헤더를 못 바꾸는 호스팅에서도 동작)
// 엔진 파일(wllama-<버전>.*)은 이름에 버전이 있어서, 엔진을 바꾸면 주소 자체가 바뀜.
const SHELL_CACHE = 'pocketchat-shell-v2';
const VENDOR_CACHE = 'pocketchat-vendor';
const SHELL = ['./', './index.html', './style.css', './app.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
const VENDOR = ['./wllama-4.0.0.js', './wllama-4.0.0.wasm'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    await (await caches.open(SHELL_CACHE)).addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' })));
    const v = await caches.open(VENDOR_CACHE);
    for (const u of VENDOR) if (!(await v.match(u))) await v.add(u);
    // 처음 설치할 때만 바로 활성화. 업데이트는 앱을 완전히 닫았다 열 때 적용 (실행 중인 페이지와 엔진이 어긋나지 않게)
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL_CACHE && k !== VENDOR_CACHE) await caches.delete(k);
    // 지금 엔진 목록에 없는 옛 버전 엔진 파일 정리
    const v = await caches.open(VENDOR_CACHE);
    const keep = new Set(VENDOR.map((u) => new URL(u, self.location).href));
    for (const req of await v.keys()) if (!keep.has(req.url)) await v.delete(req);
    await self.clients.claim();
  })());
});

function isolate(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

const scopePath = new URL(self.registration.scope).pathname;
const isAppRoot = (url) => url.pathname === scopePath || url.pathname === scopePath + 'index.html';

// 네트워크가 느리거나 멈춰 있으면 저장본으로 바로 열기
function fetchWithTimeout(req, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req).then((r) => { clearTimeout(t); resolve(r); }, (err) => { clearTimeout(t); reject(err); });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // 다른 사이트(모델 다운로드 등)는 건드리지 않음. Range 요청도 그대로 통과.
  if (url.origin !== self.location.origin || req.method !== 'GET' || req.headers.has('range')) return;

  // 엔진 파일: 저장본 우선 (주소에 버전이 있어서 내용이 안 바뀜)
  if (/\/wllama-[\d.]+\.(js|wasm)$/.test(url.pathname)) {
    e.respondWith((async () => {
      const v = await caches.open(VENDOR_CACHE);
      const hit = await v.match(req);
      if (hit) return isolate(hit);
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') v.put(req, res.clone()).catch(() => {});
      return isolate(res);
    })());
    return;
  }

  // 앱 화면 파일: 네트워크 우선 (업데이트 반영), 3초 안에 안 오면 저장본
  // cache: 'no-cache' = 브라우저 HTTP 캐시(GitHub Pages는 10분)를 믿지 않고 매번 서버에 새 버전 확인
  const nav = req.mode === 'navigate';
  const key = nav && isAppRoot(url) ? './index.html' : req;
  e.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    try {
      const res = await fetchWithTimeout(new Request(req, { cache: 'no-cache' }), 3000);
      if (res.ok && res.type === 'basic' && (!nav || isAppRoot(url))) cache.put(key, res.clone()).catch(() => {});
      return isolate(res);
    } catch (err) {
      const hit = await cache.match(key, { ignoreSearch: true });
      if (hit) return isolate(hit);
      throw err;
    }
  })());
});
