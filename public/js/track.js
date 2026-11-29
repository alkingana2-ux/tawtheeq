'use strict';

/* تتبع الطلب */

(function () {
  const form = document.getElementById('track-form');
  if (!form) return;

  const alertBox = document.getElementById('track-alert');
  const btn = document.getElementById('track-btn');
  const result = document.getElementById('result');
  let supportNumber = '';

  fetch('/api/config')
    .then((r) => r.json())
    .then((cfg) => {
      if (cfg && cfg.ok) supportNumber = cfg.whatsapp;
    })
    .catch(() => {});

  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  function showError(msg) {
    alertBox.textContent = msg;
    alertBox.classList.add('show');
    result.style.display = 'none';
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleString('ar-EG', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  }

  const STATUS_META = {
    pending: { label: 'استنى دورك', cls: 'pending' },
    approved: { label: 'تم اعتماد الهوية', cls: 'approved' },
    rejected: { label: 'مرفوض', cls: 'rejected' },
    paid: { label: 'تم تحويل مكافأة الانطلاق', cls: 'paid' },
  };

  const WALLET_LABELS = {
    vodafone: 'فودافون كاش',
    instapay: 'إنستا باي',
    etisalat: 'إتصالات كاش',
    orange: 'أورنج كاش',
  };

  function render(data) {
    document.getElementById('r-ref').textContent = data.reference;
    document.getElementById('r-name').textContent = data.name;
    document.getElementById('r-date').textContent = formatDate(data.createdAt);
    document.getElementById('r-reward').textContent = (data.reward || 750) + ' ج.م';

    const walletEl = document.getElementById('r-wallet');
    const walletName = WALLET_LABELS[data.walletType] || 'محفظة إلكترونية';
    walletEl.textContent = data.walletNumber ? `${walletName} — ${data.walletNumber}` : walletName;

    const chip = document.getElementById('r-status');
    const meta = STATUS_META[data.status] || STATUS_META.pending;
    chip.textContent = meta.label;
    chip.className = 'status-chip ' + meta.cls;

    const queue = document.getElementById('r-queue');
    if (data.status === 'pending' && data.position) {
      document.getElementById('r-position').textContent = '#' + data.position;
      queue.style.display = 'flex';
    } else {
      queue.style.display = 'none';
    }

    const noteEl = document.getElementById('r-note');
    if (data.note) {
      noteEl.textContent = 'ملاحظة من فريق المراجعة: ' + data.note;
      noteEl.style.display = 'block';
    } else {
      noteEl.style.display = 'none';
    }

    const items = document.getElementById('timeline').children;
    Array.from(items).forEach((li) => li.classList.remove('done', 'fail'));

    // إعادة تسمية الخطوة الأخيرة لو الطلب مرفوض
    const lastTitle = items[3].querySelector('.t-title');
    const lastSub = items[3].querySelector('.t-sub');

    if (data.status === 'paid') {
      Array.from(items).forEach((li) => li.classList.add('done'));
      items[3].querySelector('.dotmark').textContent = '✓';
      lastTitle.textContent = 'تم تحويل مكافأة الانطلاق';
      lastSub.textContent = `${data.reward || 750} ج.م اتحوّلت على محفظتك`;
    } else if (data.status === 'approved') {
      items[0].classList.add('done');
      items[1].classList.add('done');
      items[2].classList.add('done');
      lastTitle.textContent = 'تحويل مكافأة الانطلاق';
      lastSub.textContent = `جاري تحويل ${data.reward || 750} ج.م على محفظتك خلال 48 ساعة`;
    } else if (data.status === 'rejected') {
      items[0].classList.add('done');
      items[1].classList.add('done');
      items[2].classList.add('fail');
      items[2].querySelector('.dotmark').textContent = '×';
      items[2].querySelector('.t-title').textContent = 'تم رفض الطلب';
      items[2].querySelector('.t-sub').textContent = 'كلّمنا على واتساب لمعرفة السبب وإعادة التسجيل';
      items[3].querySelector('.t-title').textContent = 'تحويل مكافأة الانطلاق';
      items[3].querySelector('.t-sub').textContent = 'بيتم بعد اعتماد الهوية';
    } else {
      items[0].classList.add('done');
      items[1].querySelector('.dotmark').textContent = '2';
      items[2].querySelector('.dotmark').textContent = '3';
      items[3].querySelector('.dotmark').textContent = '4';
      items[2].querySelector('.t-title').textContent = 'اعتماد الهوية';
      items[2].querySelector('.t-sub').textContent = 'هنبلغك على واتساب بعد اعتماد هويتك';
      lastTitle.textContent = 'تحويل مكافأة الانطلاق';
      lastSub.textContent = `${data.reward || 750} ج.م على محفظتك الإلكترونية`;
    }

    const wa = document.getElementById('r-wa');
    const text = `مرحبًا، بستفسر عن مشاركتي في حدث Auto Pay رقم ${data.reference}.`;
    wa.href = `https://wa.me/${supportNumber}?text=${encodeURIComponent(text)}`;

    result.style.display = 'block';
    result.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.classList.remove('show');

    const reference = document.getElementById('reference').value.trim().toUpperCase();
    const phone = document.getElementById('phone').value.replace(/\D/g, '');

    if (!/^(?:AP|TW)-[A-Z0-9]{6}$/.test(reference)) {
      showError('رقم الطلب غير صحيح. الشكل الصحيح: AP-XXXXXX');
      return;
    }
    if (phone.length < 10) {
      showError('اكتب رقم الواتساب كامل.');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'جاري البحث...';

    try {
      const res = await fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference, phone }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        showError(data.error || 'مفيش طلب بالبيانات دي.');
        return;
      }
      render(data);
    } catch {
      showError('تعذّر الاتصال بالسيرفر. حاول تاني.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'اعرض حالة الطلب';
    }
  });
})();
