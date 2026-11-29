'use strict';

/* ==========================================================
   لوحة التحكم — منطق الصفحة
   ========================================================== */

(function () {
  const loginView = document.getElementById('login-view');
  const appView = document.getElementById('app-view');
  const loginForm = document.getElementById('login-form');
  const loginAlert = document.getElementById('login-alert');
  const loginBtn = document.getElementById('login-btn');

  const rowsEl = document.getElementById('rows');
  const emptyEl = document.getElementById('empty');
  const searchEl = document.getElementById('search');
  const filterEl = document.getElementById('filter');
  const modal = document.getElementById('modal');
  const modalBody = document.getElementById('modal-body');

  let items = [];
  let current = null;
  let stats = {};

  /* ------------------------------ أدوات ------------------------------ */

  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));

  const STATUS_META = {
    pending: { label: 'استنى دورك', cls: 'pending' },
    approved: { label: 'تم اعتماد الهوية', cls: 'approved' },
    rejected: { label: 'مرفوض', cls: 'rejected' },
    paid: { label: 'تم تحويل مكافأة الانطلاق', cls: 'paid' },
  };

  const WALLET_LABEL = {
    vodafone: 'فودافون كاش',
    instapay: 'إنستا باي',
    etisalat: 'إتصالات كاش',
    orange: 'أورنج كاش',
  };

  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('ar-EG', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  }

  function showApp(loggedIn) {
    loginView.style.display = loggedIn ? 'none' : 'block';
    appView.style.display = loggedIn ? 'block' : 'none';
    if (loggedIn) load();
  }

  /* ------------------------------ الدخول ----------------------------- */

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginAlert.classList.remove('show');
    loginBtn.disabled = true;
    loginBtn.textContent = 'جاري الدخول...';

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: document.getElementById('password').value }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        loginAlert.textContent = data.error || 'كلمة السر غلط.';
        loginAlert.classList.add('show');
        return;
      }
      document.getElementById('password').value = '';
      showApp(true);
    } catch {
      loginAlert.textContent = 'تعذّر الاتصال بالسيرفر.';
      loginAlert.classList.add('show');
    } finally {
      loginBtn.disabled = false;
      loginBtn.textContent = 'دخول';
    }
  });

  document.getElementById('logout-btn').addEventListener('click', async () => {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
    showApp(false);
  });

  document.getElementById('refresh-btn').addEventListener('click', () => load());

  /* ------------------------------ تحميل ------------------------------ */

  async function load() {
    const params = new URLSearchParams();
    const q = searchEl.value.trim();
    const status = filterEl.value;
    if (q) params.set('q', q);
    if (status) params.set('status', status);

    try {
      const res = await fetch('/api/admin/submissions?' + params.toString());
      if (res.status === 401) return showApp(false);
      const data = await res.json();
      if (!data.ok) return;

      items = data.items;
      stats = data.stats;
      renderStats();
      renderRows();
    } catch {
      /* ignore */
    }
  }

  function renderStats() {
    document.getElementById('st-total').textContent = stats.total ?? 0;
    document.getElementById('st-pending').textContent = stats.pending ?? 0;
    document.getElementById('st-approved').textContent = stats.approved ?? 0;
    document.getElementById('st-rejected').textContent = stats.rejected ?? 0;
    document.getElementById('st-paid').textContent = stats.paid ?? 0;
    document.getElementById('st-paid-total').textContent = stats.paidTotal ?? 0;
  }

  function renderRows() {
    if (!items.length) {
      rowsEl.innerHTML = '';
      emptyEl.style.display = 'block';
      return;
    }
    emptyEl.style.display = 'none';

    rowsEl.innerHTML = items
      .map((s) => {
        const meta = STATUS_META[s.status] || STATUS_META.pending;
        return `
        <tr data-id="${esc(s.id)}">
          <td><span class="ref-cell">${esc(s.reference)}</span></td>
          <td>${esc(s.name)}</td>
          <td><span class="phone-cell">${esc(s.phone)}</span></td>
          <td>${s.gender === 'female' ? 'أنثى' : 'ذكر'}</td>
          <td>${esc(WALLET_LABEL[s.walletType] || '—')}</td>
          <td><span class="status-chip ${meta.cls}">${meta.label}</span></td>
          <td class="small muted">${esc(fmtDate(s.createdAt))}</td>
          <td><button class="btn btn-ghost btn-sm" data-open="${esc(s.id)}" type="button">عرض</button></td>
        </tr>`;
      })
      .join('');

    rowsEl.querySelectorAll('tr').forEach((tr) => {
      tr.addEventListener('click', (e) => {
        e.preventDefault();
        openModal(tr.dataset.id);
      });
    });
  }

  let searchTimer;
  searchEl.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(load, 300);
  });
  filterEl.addEventListener('change', load);

  /* ------------------------------ المودال ---------------------------- */

  function shot(id, field, label) {
    return `
      <a class="shot" href="/api/admin/submissions/${esc(id)}/file/${field}" target="_blank" rel="noopener">
        <img src="/api/admin/submissions/${esc(id)}/file/${field}" alt="${esc(label)}" loading="lazy">
        <span class="cap">${esc(label)}</span>
      </a>`;
  }

  function openModal(id) {
    const item = items.find((s) => s.id === id);
    if (!item) return;
    current = item;

    const meta = STATUS_META[item.status] || STATUS_META.pending;
    const wa = `https://wa.me/2${item.phone.replace(/^0/, '')}`;

    modalBody.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:18px">
        <div>
          <div class="small muted">رقم الطلب</div>
          <div class="ref-cell" style="font-size:1.05rem">${esc(item.reference)}</div>
        </div>
        <span class="status-chip ${meta.cls}">${meta.label}</span>
      </div>

      <div class="detail-grid">
        <div class="detail"><span class="k">الاسم</span><span class="v">${esc(item.name)}</span></div>
        <div class="detail"><span class="k">الواتساب</span><span class="v"><a href="${esc(wa)}" target="_blank" rel="noopener" style="color:var(--mint)">${esc(item.phone)}</a></span></div>
        <div class="detail"><span class="k">الرقم القومي</span><span class="v" style="direction:ltr;text-align:right">${esc(item.nationalId) || '—'}</span></div>
        <div class="detail"><span class="k">النوع</span><span class="v">${item.gender === 'female' ? 'أنثى' : 'ذكر'}</span></div>
        <div class="detail"><span class="k">المحفظة</span><span class="v">${esc(WALLET_LABEL[item.walletType] || '—')}</span></div>
        <div class="detail"><span class="k">رقم المحفظة</span><span class="v" style="direction:ltr;text-align:right">${esc(item.walletNumber) || '—'}</span></div>
        <div class="detail"><span class="k">تاريخ الإرسال</span><span class="v">${esc(fmtDate(item.createdAt))}</span></div>
      </div>

      <div class="shots">
        ${shot(item.id, 'photo', 'صورة شخصية')}
        ${shot(item.id, 'idFront', 'البطاقة — وش')}
        ${shot(item.id, 'idBack', 'البطاقة — ضهر')}
      </div>

      <div class="field">
        <label for="admin-note">ملاحظة للعميل (تظهر في صفحة التتبع)</label>
        <textarea class="textarea" id="admin-note" maxlength="500" placeholder="مثال: صورة البطاقة غير واضحة، برجاء إعادة رفعها.">${esc(item.note)}</textarea>
      </div>

      <div class="status-actions">
        <button class="btn btn-approve" data-status="approved" type="button">✓ اعتماد الهوية</button>
        <button class="btn btn-paid" data-status="paid" type="button">💸 تم تحويل المكافأة</button>
        <button class="btn btn-reject" data-status="rejected" type="button">× رفض الطلب</button>
        <button class="btn btn-ghost btn-sm" data-status="pending" type="button">إرجاع للطابور</button>
      </div>

      <div class="modal-foot">
        <button class="btn btn-danger btn-sm" id="delete-btn" type="button">حذف الطلب نهائيًا</button>
        <button class="btn btn-primary btn-sm" id="save-note" type="button">حفظ الملاحظة</button>
      </div>
    `;

    modal.classList.add('show');
    document.body.style.overflow = 'hidden';

    modalBody.querySelectorAll('[data-status]').forEach((btn) => {
      btn.addEventListener('click', () => updateStatus(item.id, btn.dataset.status));
    });

    modalBody.querySelector('#save-note').addEventListener('click', async (e) => {
      const note = document.getElementById('admin-note').value;
      await patch(item.id, { note }, e.currentTarget);
    });

    modalBody.querySelector('#delete-btn').addEventListener('click', async () => {
      if (!confirm(`متأكد إنك عايز تحذف طلب ${item.reference} نهائيًا؟`)) return;
      const res = await fetch(`/api/admin/submissions/${item.id}`, { method: 'DELETE' });
      if (res.ok) {
        closeModal();
        load();
      }
    });
  }

  async function patch(id, body, btn) {
    const old = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'جاري الحفظ...';
    }
    try {
      const res = await fetch(`/api/admin/submissions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        alert(data.error || 'حصل خطأ.');
        return false;
      }
      const idx = items.findIndex((s) => s.id === id);
      if (idx !== -1) items[idx] = data.item;
      renderRows();
      renderStats();
      return true;
    } catch {
      alert('تعذّر الاتصال بالسيرفر.');
      return false;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = old;
      }
    }
  }

  async function updateStatus(id, status) {
    const ok = await patch(id, { status });
    if (ok) {
      closeModal();
      load();
    }
  }

  function closeModal() {
    modal.classList.remove('show');
    document.body.style.overflow = '';
    current = null;
  }

  document.getElementById('modal-close').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('show')) closeModal();
  });

  /* ------------------------------ البدء ------------------------------ */

  fetch('/api/admin/session')
    .then((r) => r.json())
    .then((data) => showApp(!!data.loggedIn))
    .catch(() => showApp(false));
})();
