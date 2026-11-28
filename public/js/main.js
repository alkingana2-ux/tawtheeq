'use strict';

/* ==========================================================
   منصة توثيق — منطق الصفحة الرئيسية
   ========================================================== */

(function () {
  const form = document.getElementById('apply-form');
  if (!form) return;

  const alertBox = document.getElementById('form-alert');
  const submitBtn = document.getElementById('submit-btn');
  const stepperItems = Array.from(document.querySelectorAll('[data-step-indicator]'));
  const steps = Array.from(document.querySelectorAll('.form-step'));

  const MAX_MB = 15;          // أقصى حجم مقبول للصورة الأصلية
  const KEEP_ORIGINAL_MB = 5; // لحد الحجم ده بنرفع الصورة الأصلية زي ما هي
  const MAX_DIM = 3000;       // أقصى بُعد للصورة بعد الضغط (لو احتاجنا نضغط)
  const QUALITY = 0.92;

  /** الملفات الجاهزة للإرسال: { photo: File, idFront: File, ... } */
  const files = {};
  let currentStep = 1;
  let submitting = false;

  /* ----------------------------- التنبيهات ---------------------------- */

  function showAlert(message) {
    alertBox.textContent = message;
    alertBox.classList.add('show');
    alertBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function hideAlert() {
    alertBox.classList.remove('show');
    alertBox.textContent = '';
  }

  /* ----------------------------- الخطوات ------------------------------ */

  function goTo(step) {
    currentStep = step;
    steps.forEach((el) => el.classList.toggle('active', Number(el.dataset.step) === step));
    stepperItems.forEach((el) => {
      const n = Number(el.dataset.stepIndicator);
      el.classList.toggle('active', n === step);
      el.classList.toggle('done', n < step);
    });
    hideAlert();
    const card = document.querySelector('.form-card');
    if (card) {
      const top = card.getBoundingClientRect().top + window.scrollY - 90;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  }

  document.querySelectorAll('[data-next]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.next);
      if (validateStep(currentStep)) goTo(target);
    });
  });

  document.querySelectorAll('[data-prev]').forEach((btn) => {
    btn.addEventListener('click', () => goTo(Number(btn.dataset.prev)));
  });

  /* ----------------------------- التحقق ------------------------------- */

  const nameInput = document.getElementById('name');
  const phoneInput = document.getElementById('phone');

  const NAME_RE = /^[\u0621-\u064A\u0660-\u0669a-zA-Z\s'.\-]{3,80}$/;
  const PHONE_RE = /^01[0125]\d{8}$/;

  function normalizePhone(raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.startsWith('0020')) d = d.slice(4);
    else if (d.startsWith('20') && d.length === 12) d = d.slice(2);
    if (d.length === 10 && d.startsWith('1')) d = '0' + d;
    return d;
  }

  function mark(input, bad) {
    if (!input) return;
    input.classList.toggle('invalid', bad);
    if (bad) {
      input.addEventListener(
        'input',
        () => input.classList.remove('invalid'),
        { once: true }
      );
    }
  }

  function validateStep(step) {
    if (step === 1) {
      const name = nameInput.value.trim().replace(/\s+/g, ' ');
      if (!NAME_RE.test(name)) {
        mark(nameInput, true);
        showAlert('اكتب الاسم الكامل بشكل صحيح (3 أحرف على الأقل وبدون رموز).');
        nameInput.focus();
        return false;
      }

      const phone = normalizePhone(phoneInput.value);
      if (!PHONE_RE.test(phone)) {
        mark(phoneInput, true);
        showAlert('رقم الواتساب غير صحيح. اكتبه كده: 01012345678');
        phoneInput.focus();
        return false;
      }

      if (!form.querySelector('input[name="gender"]:checked')) {
        showAlert('اختر النوع (ذكر / أنثى).');
        return false;
      }
      hideAlert();
      return true;
    }

    if (step === 2) {
      const missing = [];
      if (!files.photo) missing.push('الصورة الشخصية');
      if (!files.idFront) missing.push('صورة البطاقة (وش)');
      if (!files.idBack) missing.push('صورة البطاقة (ضهر)');
      if (missing.length) {
        missing.forEach((key) => {
          const el = document.querySelector(`.upload[data-upload="${fieldOf(key)}"]`);
          if (el) el.classList.add('bad');
        });
        showAlert('مطلوب رفع: ' + missing.join('، ') + '.');
        return false;
      }
      hideAlert();
      return true;
    }

    if (step === 3) {
      const walletNumber = (document.getElementById('walletNumber').value || '').trim();
      const type = (form.querySelector('input[name="walletType"]:checked') || {}).value;

      if (!type) {
        showAlert('اختر نوع المحفظة اللي عايز تستلم عليها المكافأة.');
        return false;
      }

      const clean = walletNumber.replace(/\s+/g, '');
      const isInstapay = type === 'instapay';
      const ok = isInstapay
        ? /^[A-Za-z0-9._-]{3,30}@[A-Za-z0-9.-]{3,30}$/.test(clean) || PHONE_RE.test(normalizePhone(clean))
        : PHONE_RE.test(normalizePhone(clean));

      if (!ok) {
        mark(document.getElementById('walletNumber'), true);
        showAlert(
          isInstapay
            ? 'اكتب عنوان إنستا باي صحيح (مثال: name@instapay) أو رقم موبايل مصري.'
            : 'رقم المحفظة غير صحيح. اكتبه كده: 01012345678'
        );
        return false;
      }

      if (!document.getElementById('consent').checked) {
        showAlert('لازم توافق على الشروط وسياسة الخصوصية قبل الإرسال.');
        return false;
      }
      hideAlert();
      return true;
    }

    return true;
  }

  function fieldOf(label) {
    return { 'الصورة الشخصية': 'photo', 'صورة البطاقة (وش)': 'idFront', 'صورة البطاقة (ضهر)': 'idBack' }[label];
  }

  /* --------------------------- رفع الصور ------------------------------ */

  function resetUpload(el) {
    el.classList.remove('filled', 'bad');
    const img = el.querySelector('img.preview');
    if (img) {
      URL.revokeObjectURL(img.src);
      img.remove();
    }
    const label = el.querySelector('.file-name');
    if (label) label.remove();
    const remove = el.querySelector('.remove');
    if (remove) remove.remove();
    el.querySelectorAll('.upload-icon, .upload-title, .upload-sub').forEach((n) => {
      n.style.display = '';
    });
    const input = el.querySelector('input[type="file"]');
    if (input) input.value = '';
  }

  function setUpload(el, name, blob, displayName) {
    const key = el.dataset.upload;
    files[key] = new File([blob], displayName || 'image.jpg', { type: blob.type || 'image/jpeg' });

    el.classList.add('filled');
    el.classList.remove('bad');
    el.querySelectorAll('.upload-icon, .upload-title, .upload-sub').forEach((n) => {
      n.style.display = 'none';
    });

    const oldImg = el.querySelector('img.preview');
    if (oldImg) {
      URL.revokeObjectURL(oldImg.src);
      oldImg.remove();
    }

    const img = document.createElement('img');
    img.className = 'preview';
    img.alt = name;
    img.src = URL.createObjectURL(blob);
    el.appendChild(img);

    const fileName = document.createElement('div');
    fileName.className = 'file-name';
    fileName.textContent = displayName || 'صورة';
    el.appendChild(fileName);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.setAttribute('aria-label', 'حذف الصورة');
    remove.textContent = '×';
    remove.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      delete files[key];
      resetUpload(el);
    });
    el.appendChild(remove);
  }

  /** ضغط احتياطي للصور الكبيرة فقط — الصور العادية بتترفع بجودتها الأصلية */
  function compressImage(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        let { width, height } = img;
        const scale = Math.min(1, MAX_DIM / Math.max(width, height));
        width = Math.round(width * scale);
        height = Math.round(height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => resolve(blob || file),
          'image/jpeg',
          QUALITY
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  }

  async function handleFile(el, file) {
    if (!file) return;
    const okType = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
    if (!okType) {
      showAlert('الصيغة غير مدعومة. استخدم JPG أو PNG أو WEBP.');
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      showAlert(`حجم الصورة أكبر من ${MAX_MB} ميجا. اختار صورة أصغر.`);
      return;
    }

    hideAlert();
    el.style.opacity = '0.5';
    try {
      // الصور لحد 5 ميجا بتترفع زي ما هي من غير أي ضغط
      if (file.size <= KEEP_ORIGINAL_MB * 1024 * 1024) {
        const name = file.name || 'image.jpg';
        setUpload(el, el.querySelector('.upload-title').textContent, file, name);
        return;
      }

      const blob = await compressImage(file);
      const name = (file.name || 'image').replace(/\.[^.]+$/, '') + '.jpg';
      setUpload(el, el.querySelector('.upload-title').textContent, blob, name);
    } finally {
      el.style.opacity = '';
    }
  }

  document.querySelectorAll('.upload').forEach((el) => {
    const input = el.querySelector('input[type="file"]');
    if (!input) return;

    input.addEventListener('change', () => {
      if (input.files && input.files[0]) handleFile(el, input.files[0]);
    });

    ['dragenter', 'dragover'].forEach((evt) =>
      el.addEventListener(evt, (e) => {
        e.preventDefault();
        el.classList.add('dragover');
      })
    );
    ['dragleave', 'drop'].forEach((evt) =>
      el.addEventListener(evt, (e) => {
        e.preventDefault();
        el.classList.remove('dragover');
      })
    );
    el.addEventListener('drop', (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(el, f);
    });
  });

  /* --------------------------- إرسال الطلب ---------------------------- */

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (submitting) return;

    for (const step of [1, 2, 3]) {
      if (!validateStep(step)) {
        goTo(step);
        return;
      }
    }

    const data = new FormData();
    data.append('name', nameInput.value.trim().replace(/\s+/g, ' '));
    data.append('phone', normalizePhone(phoneInput.value));
    data.append('gender', form.querySelector('input[name="gender"]:checked').value);
    data.append('walletType', form.querySelector('input[name="walletType"]:checked').value);
    data.append('walletNumber', document.getElementById('walletNumber').value.trim());
    data.append('note', document.getElementById('note').value.trim());
    data.append('consent', 'true');

    Object.entries(files).forEach(([key, file]) => data.append(key, file));

    submitting = true;
    submitBtn.disabled = true;
    const originalHTML = submitBtn.innerHTML;

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/submissions');

    xhr.upload.addEventListener('progress', (ev) => {
      if (!ev.lengthComputable) return;
      const pct = Math.round((ev.loaded / ev.total) * 100);
      submitBtn.textContent = `جاري الإرسال... ${pct}%`;
    });

    xhr.addEventListener('load', () => {
      let res = {};
      try {
        res = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }

      submitting = false;
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHTML;

      if (xhr.status >= 200 && xhr.status < 300 && res.ok) {
        onSuccess(res);
      } else {
        showAlert(res.error || 'حصل خطأ أثناء الإرسال. حاول تاني.');
      }
    });

    xhr.addEventListener('error', () => {
      submitting = false;
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHTML;
      showAlert('تعذّر الاتصال بالسيرفر. اتأكد من الإنترنت وحاول تاني.');
    });

    xhr.send(data);
  });

  function onSuccess(res) {
    const overlay = document.getElementById('success-overlay');
    document.getElementById('success-ref').textContent = res.reference;

    const posEl = document.getElementById('success-position');
    if (posEl) posEl.textContent = res.position ? '#' + res.position : '—';

    const wa = document.getElementById('wa-link');
    const text = `مرحبًا، أنا سجلت طلب توثيق رقم ${res.reference} وترتيبي في الدور ${res.position || '-'}.`;
    wa.href = `https://wa.me/${res.whatsapp}?text=${encodeURIComponent(text)}`;

    overlay.classList.add('show');
    document.body.style.overflow = 'hidden';

    const copyBtn = document.getElementById('copy-ref');
    copyBtn.onclick = () => copyText(res.reference, copyBtn);

    document.getElementById('new-request').onclick = (e) => {
      e.preventDefault();
      window.location.reload();
    };
  }

  /* --------------------------- أدوات النسخ ---------------------------- */

  function copyText(text, btn) {
    const done = () => {
      if (!btn) return;
      const old = btn.textContent;
      btn.textContent = 'تم النسخ ✓';
      setTimeout(() => (btn.textContent = old), 1600);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallback());
    } else {
      fallback();
    }
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        done();
      } catch {
        /* ignore */
      }
      ta.remove();
    }
  }

  document.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const el = document.getElementById(btn.dataset.copy);
      if (el) copyText(el.textContent.trim(), btn);
    });
  });

  /* --------------------------- إعدادات الموقع ------------------------- */

  const WALLET_HINTS = {
    vodafone: 'اكتب رقم الموبايل المسجل عليه محفظة فودافون كاش.',
    instapay: 'اكتب عنوان إنستا باي زي name@instapay أو رقم موبايل مسجل عليه الحساب.',
    etisalat: 'اكتب رقم الإتصالات المسجل عليه محفظة إتصالات كاش.',
    orange: 'اكتب رقم الأورنج المسجل عليه محفظة أورنج كاش.',
  };

  const walletInput = document.getElementById('walletNumber');
  const walletHint = document.getElementById('wallet-hint');

  function syncWalletHint() {
    const type = (form.querySelector('input[name="walletType"]:checked') || {}).value || 'vodafone';
    if (walletHint) walletHint.textContent = WALLET_HINTS[type] || '';
    if (walletInput) {
      const isInstapay = type === 'instapay';
      walletInput.inputMode = isInstapay ? 'text' : 'numeric';
      walletInput.placeholder = isInstapay ? 'name@instapay' : '01012345678';
      walletInput.style.letterSpacing = isInstapay ? '0' : '1px';
    }
  }

  form.querySelectorAll('input[name="walletType"]').forEach((radio) => {
    radio.addEventListener('change', syncWalletHint);
  });
  syncWalletHint();

  fetch('/api/config')
    .then((r) => r.json())
    .then((cfg) => {
      if (!cfg || !cfg.ok) return;
      // مزامنة أي أرقام أو قيم ديناميكية لو احتجت لاحقًا
      if (cfg.whatsapp) window.__supportWhatsapp = cfg.whatsapp;
    })
    .catch(() => {});

  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* ------------------------- خطوة الدفع الافتراضية --------------------- */

  // مزامنة رابط الشروط
  const termsLink = document.getElementById('terms-link');
  if (termsLink) termsLink.href = '/terms';
})();
