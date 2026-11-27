// 最小 service worker：只讓網站可安裝成桌面 App，不快取、不攔截任何請求（登入與資料照常走網路）
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
