(() => {
  'use strict';
  const raw = window.AI_PATH_ANALYTICS_ENDPOINT;
  if (typeof raw !== 'string' || !raw.trim()) return;
  let endpoint;
  try {
    endpoint = new URL(raw, location.href);
    if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return;
    if (endpoint.origin !== location.origin && endpoint.protocol !== 'https:') return;
    if (!['http:', 'https:'].includes(endpoint.protocol)) return;
  } catch { return; }
  const consentKey = 'ai-path-analytics-choice-v1';
  const sourceKey = 'ai-path-analytics-source-v1';
  const allowedSources = new Set(['youtube','instagram','tiktok','telegram','direct','other']);
  const allowedEvents = new Set(['page_view','video_start','video_complete','lesson_start','lesson_complete','landing_open','telegram_click']);
  const page = location.pathname.endsWith('/free-lesson.html') ? 'landing' : 'lesson';
  const sent = new Set();
  const read = key => { try { return sessionStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { sessionStorage.setItem(key, value); } catch {} };
  const remove = key => { try { sessionStorage.removeItem(key); } catch {} };
  let choice = read(consentKey);
  const source = () => {
    const rawSource = new URLSearchParams(location.search).get('utm_source');
    if (rawSource) {
      const normalized = rawSource.toLowerCase();
      return allowedSources.has(normalized) ? normalized : 'other';
    }
    const saved = read(sourceKey);
    return allowedSources.has(saved) ? saved : 'direct';
  };
  function track(event) {
    if (choice !== 'yes' || !allowedEvents.has(event) || sent.has(event)) return;
    const channel = source();
    write(sourceKey, channel);
    sent.add(event);
    try {
      // Only fixed enumerations. No identity, typed text, full URL, or user agent.
      fetch(endpoint.href, { method:'POST', body:JSON.stringify({event,page,source:channel}),
        headers:{'Content-Type':'application/json'}, credentials:'omit', referrerPolicy:'no-referrer',
        keepalive:true, cache:'no-store' }).catch(() => {});
    } catch {}
  }
  const footer = document.querySelector('footer');
  if (!footer) return;
  const panel = document.createElement('div');
  panel.style.cssText = 'margin:16px auto;max-width:640px;padding:12px;border:1px solid currentColor;border-radius:12px;text-align:left;font-size:14px';
  const description = document.createElement('p');
  description.textContent = 'Разрешить аналитику? Она считает действия на сайте и источник перехода без имени, контактов и введённого текста. Сервер может получать технический IP-адрес. Отказ не влияет на обучение.';
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
  const button = (label, handler) => {
    const el = document.createElement('button');
    el.type='button'; el.textContent=label; el.addEventListener('click', handler);
    el.style.cssText='min-height:44px;padding:8px 12px;border-radius:8px;border:1px solid #53667c;background:#f5f8ff;color:#14243b;cursor:pointer;font:inherit;font-weight:600';
    return el;
  };
  const yes = button('Разрешить аналитику', () => {
    choice='yes'; write(consentKey, choice); track('page_view'); render();
  });
  const no = button('Без аналитики', () => {
    choice='no'; write(consentKey, choice); remove(sourceKey); render();
  });
  const change = button('Настройки аналитики', () => {
    // Reopen controls; do not silently change a previous choice.
    description.hidden=false; yes.hidden=false; no.hidden=false; change.hidden=true;
  });
  function render() {
    const chosen = choice === 'yes' || choice === 'no';
    description.hidden=chosen; yes.hidden=chosen; no.hidden=chosen; change.hidden=!chosen;
  }
  actions.append(yes,no,change);
  panel.append(description,actions); footer.append(panel); render();
  track('page_view');
  const video = document.querySelector('video');
  if (video) {
    video.addEventListener('play', () => track('video_start'));
    video.addEventListener('ended', () => track('video_complete'));
  }
  document.addEventListener('click', ev => {
    const el = ev.target instanceof Element ? ev.target : null;
    if (!el) return;
    if (page === 'lesson' && el.closest('.herotext button, #run, #add, #buy, #choices button')) track('lesson_start');
    const link = el.closest('a[href]');
    if (!link) return;
    const url = new URL(link.href, location.href);
    if (page === 'lesson' && url.origin === location.origin && url.pathname.endsWith('/free-lesson.html')) track('landing_open');
    if (page === 'landing' && url.origin === 'https://t.me' && link.classList.contains('cta')) track('telegram_click');
  });
  const progress = document.getElementById('track');
  if (progress) {
    let prior = Number(progress.getAttribute('aria-valuenow'));
    new MutationObserver(() => {
      const current = Number(progress.getAttribute('aria-valuenow'));
      if (prior < 5 && current === 5) track('lesson_complete');
      prior = current;
    }).observe(progress, {attributes:true, attributeFilter:['aria-valuenow']});
  }
})();
