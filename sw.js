// =====================================================================
// Service Worker - سامانه دارالترجمه
//
// استراتژی: Network First با پشتیبان کش (Cache Fallback)
//   - وقتی اینترنت هست: همیشه اول از سرور/CDN گرفته می‌شه (آخرین نسخه)،
//     و در همون لحظه کش هم آپدیت می‌شه.
//   - وقتی اینترنت نیست: از کش (آخرین نسخه‌ی موفق قبلی) سرو می‌شه.
//
// نکته‌ی مهم: هر بار که تغییری در فایل‌های برنامه دادید، فقط کافیه شماره‌ی
// نسخه‌ی زیر (CACHE_VERSION) رو عوض کنید (مثلاً v1 -> v2). با این کار:
//   1) کش قدیمی خودکار پاک می‌شه (در activate)
//   2) کاربرهایی که برنامه باز دارن، بنر «نسخه‌ی جدید آماده است» رو می‌بینن
// =====================================================================

const CACHE_VERSION = 'dar-al-tarjama-v1';

// فایل‌های اصلی که از همون اول (نصب Service Worker) کش می‌شن.
// بقیه‌ی فایل‌ها (فونت‌ها، jQuery، persian-date، supabase-js و ...) به‌محض
// اولین بارگذاری موفق، خودکار در fetch handler زیر کش می‌شن (cache-as-you-go).
const CORE_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './icon-192.png',
    './icon-512.png'
];

// دامنه‌هایی که هرگز نباید کش بشن (داده‌های زنده‌ی پایگاه‌داده، نه فایل ثابت)
const NEVER_CACHE_HOSTS = ['supabase.co', 'supabase.in'];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then((cache) => cache.addAll(CORE_ASSETS))
            .catch((err) => console.error('SW install cache error:', err))
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_VERSION)
                    .map((key) => caches.delete(key))
            )
        ).then(() => self.clients.claim())
    );
});

// اجازه می‌ده صفحه (با postMessage('SKIP_WAITING')) از داخل بنر آپدیت،
// نسخه‌ی جدید رو فوراً فعال کنه، به‌جای اینکه منتظر بسته‌شدن همه‌ی تب‌ها بمونه
self.addEventListener('message', (event) => {
    if (event.data === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('fetch', (event) => {
    const req = event.request;

    // فقط درخواست‌های GET رو مدیریت می‌کنیم (POST/PATCH به Supabase و ... دست‌نخورده می‌مونن)
    if (req.method !== 'GET') return;

    // درخواست‌های داده‌ای زنده (Supabase) هرگز کش نمی‌شن؛ می‌ذاریم مستقیم به شبکه بره
    let isNeverCache = NEVER_CACHE_HOSTS.some((host) => req.url.includes(host));
    if (isNeverCache) return;

    event.respondWith(
        fetch(req)
            .then((networkResponse) => {
                // پاسخ موفق رو برای استفاده‌ی آفلاینِ بعدی کش می‌کنیم
                // (هم فایل‌های خودمون، هم فایل‌های CDN مثل jQuery/فونت/persian-date)
                let resClone = networkResponse.clone();
                caches.open(CACHE_VERSION).then((cache) => {
                    cache.put(req, resClone).catch(() => {});
                });
                return networkResponse;
            })
            .catch(() => {
                // شبکه در دسترس نیست -> برو سراغ کش
                return caches.match(req).then((cachedResponse) => {
                    if (cachedResponse) return cachedResponse;
                    // اگه درخواست ناوبری صفحه بود و چیزی توی کش نبود، صفحه‌ی اصلی رو برگردون
                    if (req.mode === 'navigate') {
                        return caches.match('./index.html');
                    }
                    return undefined;
                });
            })
    );
});
