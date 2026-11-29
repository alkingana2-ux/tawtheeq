'use strict';

/* ==========================================================
   Auto Pay — حالة الحدث والعدّاد
   ========================================================== */

(function () {
  const daysEl = document.getElementById('cd-days');
  const hoursEl = document.getElementById('cd-hours');
  const minsEl = document.getElementById('cd-mins');
  const secsEl = document.getElementById('cd-secs');
  const liveEl = document.getElementById('event-live');
  const closedEl = document.getElementById('event-closed');

  const pad = (n) => String(n).padStart(2, '0');
  let endsAt = 0;
  let timer = null;
  let ended = false;

  function formatDate(ms) {
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        dateStyle: 'long',
        timeStyle: 'short',
        timeZone: 'Africa/Cairo',
      }).format(new Date(ms));
    } catch {
      return new Date(ms).toLocaleString('ar-EG');
    }
  }

  function closeEvent(isEnded) {
    if (ended) return;
    ended = true;
    if (timer) clearInterval(timer);

    document.body.classList.add('event-ended');
    if (closedEl) {
      closedEl.hidden = false;
      const strong = closedEl.querySelector('strong');
      const span = closedEl.querySelector('span');
      if (strong) strong.textContent = isEnded ? 'حدث الانطلاق قفل خلاص.' : 'حدث الانطلاق لسه ما بدأش.';
      if (span) {
        span.textContent = isEnded
          ? 'شكرًا لكل اللي شاركوا — تابعنا على واتساب عشان تعرف موعد الحدث الجاي.'
          : 'استنى الإعلان الرسمي — التسجيل هيفتح أول ما الحدث يبدأ.';
      }
    }

    if (liveEl) {
      liveEl.classList.add('off');
      liveEl.innerHTML = '<i></i> ' + (isEnded ? 'حدث الانطلاق قفل خلاص' : 'حدث الانطلاق لسه ما بدأش');
    }

    const form = document.getElementById('apply-form');
    if (form) {
      form.querySelectorAll('input, button, textarea').forEach((el) => {
        el.disabled = true;
      });
    }

    const cta = document.getElementById('event-cta');
    if (cta) {
      cta.removeAttribute('href');
      cta.textContent = isEnded ? 'حدث الانطلاق قفل' : 'قريبًا';
      cta.style.opacity = '0.6';
      cta.style.pointerEvents = 'none';
    }
  }

  function render() {
    if (!endsAt) return;
    const diff = endsAt - Date.now();

    if (diff <= 0) {
      if (daysEl) daysEl.textContent = '0';
      if (hoursEl) hoursEl.textContent = '00';
      if (minsEl) minsEl.textContent = '00';
      if (secsEl) secsEl.textContent = '00';
      closeEvent(true);
      return;
    }

    const total = Math.floor(diff / 1000);
    if (daysEl) daysEl.textContent = String(Math.floor(total / 86400));
    if (hoursEl) hoursEl.textContent = pad(Math.floor((total % 86400) / 3600));
    if (minsEl) minsEl.textContent = pad(Math.floor((total % 3600) / 60));
    if (secsEl) secsEl.textContent = pad(total % 60);
  }

  fetch('/api/config')
    .then((r) => r.json())
    .then((cfg) => {
      if (!cfg || !cfg.ok || !cfg.event) return;
      const ev = cfg.event;

      const ms = Date.parse(ev.endsAt);
      if (Number.isFinite(ms)) {
        endsAt = ms;
        const text = formatDate(ms);
        document.querySelectorAll('[data-event-end]').forEach((el) => {
          el.textContent = text;
        });
      }

      const startMs = Date.parse(ev.startsAt);
      if (Number.isFinite(startMs)) {
        const startText = formatDate(startMs);
        document.querySelectorAll('[data-event-start]').forEach((el) => {
          el.textContent = startText;
        });
      }

      document.querySelectorAll('[data-event-name]').forEach((el) => {
        el.textContent = ev.name || 'حدث انطلاق Auto Pay';
      });

      if (!ev.active) {
        closeEvent(!!ev.ended);
      } else {
        render();
        if (timer) clearInterval(timer);
        timer = setInterval(render, 1000);
      }
    })
    .catch(() => {
      /* لو الإعدادات مش متاحة، سيب الحالة زي ما هي */
    });
})();
