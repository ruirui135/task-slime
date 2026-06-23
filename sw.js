/* タスクスライム Service Worker（オフライン対応）
   方針：
   ・アプリ本体(HTML)は「ネット優先」… オンラインなら毎回“最新”を取得＝更新が即反映。
     成功(200)時だけキャッシュ更新するので、404等の応答で本体を汚さない。ネット無しはキャッシュ。
   ・アイコン等の静的ファイルは「stale-while-revalidate」… まずキャッシュを即返し、裏で最新を取得して更新。
     → アイコン/manifest を差し替えても次回起動で自動的に新しくなる（CACHE名の上げ忘れでも陳腐化しない）。
   ・プリキャッシュは1ファイルずつ（1つ失敗しても残りは入る）。万一空でもネット優先HTMLが次回オンラインで補修。
   ★SW自体の作り（このファイル）を大きく変えた時は CACHE 名を v1→v2… に上げると、古いキャッシュを掃除して確実に切替わる。 */
const CACHE = 'taskslime-v1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', function(e){
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function(c){
      return Promise.allSettled(ASSETS.map(function(a){ return c.add(a); })); // 個別add＝1つ失敗で全滅しない
    }).catch(function(err){ try{ console.warn('SW precache failed:', err); }catch(_){} })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k!==CACHE; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method!=='GET') return;
  var isHTML = req.mode==='navigate' || (req.headers.get('accept')||'').indexOf('text/html')>=0;

  if(isHTML){
    // ページ＝ネット優先（成功200だけキャッシュ更新／オフラインはキャッシュ）
    e.respondWith(
      fetch(req).then(function(res){
        try{ if(res && res.ok && res.status===200){ var clone=res.clone(); caches.open(CACHE).then(function(c){ c.put('./index.html', clone); }); } }catch(_){}
        return res;
      }).catch(function(){ return caches.match('./index.html').then(function(h){ return h || caches.match('./'); }); })
    );
    return;
  }

  // 静的＝stale-while-revalidate（キャッシュ即返し＋裏で最新へ更新／未キャッシュはネット待ち）
  e.respondWith(
    caches.open(CACHE).then(function(c){
      return c.match(req).then(function(hit){
        var net = fetch(req).then(function(res){
          try{ if(res && res.status===200 && new URL(req.url).origin===location.origin){ c.put(req, res.clone()); } }catch(_){}
          return res;
        }).catch(function(){ return hit; });
        return hit || net;
      });
    })
  );
});
