'use strict';

/**
 * Auto Pay — السيرفر
 * حدث مكافآت محدود المدة + توثيق هوية (مرة واحدة لكل شخص)
 * Express + Multer + تخزين JSON (بدون قاعدة بيانات خارجية)
 */

const express = require('express');
const multer = require('multer');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'submissions.json');

/* ------------------------------------------------------------------ */
/*  إعدادات                                                           */
/* ------------------------------------------------------------------ */

// قارئ بسيط لملف .env (بدون مكتبات إضافية)
(function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.trim().startsWith('#')) continue;
    const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    if (process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
})();

const PORT = Number(process.env.PORT) || 3000;
const REWARD = Number(process.env.REWARD || process.env.PRICE) || 750;
const SITE_NAME = process.env.SITE_NAME || 'Auto Pay';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin1234';
const SECRET = process.env.ADMIN_SECRET
  || crypto.createHash('sha256').update('autopay::' + ADMIN_PASSWORD).digest('hex');

// ---------- الحدث المحدود المدة ----------
// الميعاد بيتقرأ من .env، ولو مش موجود بنستخدم افتراضي: 14 يوم من أول تشغيل.
const DEFAULT_EVENT_DAYS = 14;
function readEventDate(value, fallbackMs) {
  const ms = Date.parse(String(value || ''));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date(fallbackMs).toISOString();
}
const BOOT = Date.now();
const EVENT = {
  name: process.env.EVENT_NAME || 'حدث انطلاق Auto Pay',
  startsAt: readEventDate(process.env.EVENT_STARTS_AT, BOOT),
  endsAt: readEventDate(process.env.EVENT_ENDS_AT, BOOT + DEFAULT_EVENT_DAYS * 86400000),
};
if (Date.parse(EVENT.endsAt) <= Date.parse(EVENT.startsAt)) {
  EVENT.endsAt = new Date(Date.parse(EVENT.startsAt) + DEFAULT_EVENT_DAYS * 86400000).toISOString();
}

const WALLETS = [
  { id: 'vodafone', name: 'فودافون كاش' },
  { id: 'instapay', name: 'إنستا باي' },
  { id: 'etisalat', name: 'إتصالات كاش' },
  { id: 'orange', name: 'أورنج كاش' },
];

const SITE = {
  siteName: SITE_NAME,
  reward: REWARD,
  currency: 'ج.م',
  whatsapp: process.env.WHATSAPP_NUMBER || '201000000000',
  payoutWindow: process.env.PAYOUT_WINDOW || '48 ساعة',
  wallets: WALLETS,
};

const STATUSES = ['pending', 'approved', 'rejected', 'paid'];
const STATUS_LABELS = {
  pending: 'استنى دورك',
  approved: 'تم اعتماد الهوية',
  rejected: 'مرفوض',
  paid: 'تم التحويل',
};

const NATIONAL_ID_RE = /^[23]\d{13}$/;

/** حالة الحدث دلوقتي (بيتحسب مع كل طلب) */
function eventState() {
  const now = Date.now();
  const start = Date.parse(EVENT.startsAt);
  const end = Date.parse(EVENT.endsAt);
  return {
    name: EVENT.name,
    startsAt: EVENT.startsAt,
    endsAt: EVENT.endsAt,
    active: now >= start && now <= end,
    ended: now > end,
    serverTime: new Date().toISOString(),
    entries: submissions.length,
  };
}

/** مسموح يعيد التسجيل لو طلبه القديم اترفض بس */
const isLiveEntry = (s) => s && s.status !== 'rejected';

const MAX_FILE_MB = 15;
const ALLOWED_TYPES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

/* ------------------------------------------------------------------ */
/*  التخزين                                                           */
/* ------------------------------------------------------------------ */

let submissions = [];
let saveChain = Promise.resolve();

async function initStore() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(UPLOAD_DIR, { recursive: true });
  try {
    const raw = await fsp.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    submissions = Array.isArray(parsed) ? parsed : [];
  } catch {
    submissions = [];
  }
}

function persist() {
  const snapshot = JSON.stringify(submissions, null, 2);
  saveChain = saveChain
    .then(async () => {
      const tmp = DB_FILE + '.tmp';
      await fsp.writeFile(tmp, snapshot, 'utf8');
      await fsp.rename(tmp, DB_FILE);
    })
    .catch((err) => console.error('[store] فشل حفظ البيانات:', err));
  return saveChain;
}

/* ------------------------------------------------------------------ */
/*  أدوات مساعدة                                                      */
/* ------------------------------------------------------------------ */

const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
};

function normalizePhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = d.slice(2);
  if (d.length === 10 && d.startsWith('1')) d = '0' + d;
  return d;
}

const PHONE_RE = /^01[0125]\d{8}$/;
const NAME_RE = /^[\u0621-\u064A\u0660-\u0669a-zA-Z\s'.\-]{3,80}$/;

function newReference() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (const b of bytes) code += alphabet[b % alphabet.length];
    const ref = 'AP-' + code;
    if (!submissions.some((s) => s.reference === ref)) return ref;
  }
}

function maskName(name) {
  const parts = String(name).trim().split(/\s+/);
  return parts
    .map((p, i) => (i === 0 ? p : p[0] + '•'.repeat(Math.max(p.length - 1, 1))))
    .join(' ');
}

function maskWallet(type, value) {
  const v = String(value || '');
  if (!v) return '';
  if (type === 'instapay' && v.includes('@')) {
    const [user, domain] = v.split('@');
    return user.slice(0, 2) + '•••@' + domain;
  }
  return v.slice(0, 3) + '•••' + v.slice(-3);
}

function walletLabel(id) {
  const w = WALLETS.find((x) => x.id === id);
  return w ? w.name : 'غير محدد';
}

function removeFiles(record) {
  for (const name of Object.values(record.files || {})) {
    if (!name) continue;
    const full = path.join(UPLOAD_DIR, path.basename(String(name)));
    fsp.unlink(full).catch(() => {});
  }
}

// حد بسيط لعدد المحاولات لكل IP
const buckets = new Map();
function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (b.count >= limit) return false;
  b.count += 1;
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
}, 60_000).unref();

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

const ADMIN_TTL = 8 * 60 * 60 * 1000;
function signToken(ttl = ADMIN_TTL) {
  const exp = Date.now() + ttl;
  const sig = crypto.createHmac('sha256', SECRET).update(`admin|${exp}`).digest('base64url');
  return `${exp}.${sig}`;
}
function verifyToken(token) {
  if (!token) return false;
  const [expStr, sig] = String(token).split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || !sig) return false;
  const expected = crypto.createHmac('sha256', SECRET).update(`admin|${exp}`).digest('base64url');
  return safeEqual(sig, expected);
}
function isAdmin(req) {
  return verifyToken(parseCookies(req.headers.cookie).tw_admin);
}
function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, error: 'غير مصرح لك بالدخول.' });
  next();
}

function publicRecord(s) {
  return {
    id: s.id,
    reference: s.reference,
    name: s.name,
    phone: s.phone,
    nationalId: s.nationalId || '',
    gender: s.gender,
    walletType: s.walletType,
    walletNumber: s.walletNumber,
    note: s.note || '',
    status: s.status,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    files: s.files,
  };
}

/* ------------------------------------------------------------------ */
/*  رفع الملفات                                                       */
/* ------------------------------------------------------------------ */

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_TYPES.get(file.mimetype) || '.jpg';
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_TYPES.has(file.mimetype)) {
      const err = new Error('صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WEBP.');
      err.code = 'BAD_TYPE';
      return cb(err);
    }
    cb(null, true);
  },
});

const uploadFields = upload.fields([
  { name: 'photo', maxCount: 1 },
  { name: 'idFront', maxCount: 1 },
  { name: 'idBack', maxCount: 1 },
]);

/* ------------------------------------------------------------------ */
/*  التطبيق                                                           */
/* ------------------------------------------------------------------ */

const app = express();
app.disable('x-powered-by');
// لو الموقع خلف Nginx/CDN فعّل TRUST_PROXY=1 في .env
app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "script-src 'self'",
      "connect-src 'self'",
      "form-action 'self'",
      "base-uri 'self'",
      "frame-ancestors 'self'",
    ].join('; ')
  );
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

/* --------------------------- إعدادات الموقع -------------------------- */

app.get('/api/config', (_req, res) => {
  res.json({ ok: true, ...SITE, event: eventState() });
});

app.get('/api/health', (_req, res) => res.json({ ok: true, uptime: process.uptime() }));

/* --------------------------- إنشاء طلب ------------------------------ */

app.post('/api/submissions', (req, res, next) => {
  uploadFields(req, res, (err) => {
    if (err) return next(err);
    handleSubmission(req, res).catch(next);
  });
});

async function handleSubmission(req, res) {
  const body = req.body || {};
  const files = req.files || {};
  const cleanup = () => {
    for (const list of Object.values(files)) {
      for (const f of list) fsp.unlink(f.path).catch(() => {});
    }
  };

  const fail = (message, status = 400) => {
    cleanup();
    return res.status(status).json({ ok: false, error: message });
  };

  if (!rateLimit(`submit:${req.ip}`, 8, 60 * 60 * 1000)) {
    return fail('تم إرسال عدد كبير من الطلبات. حاول مرة أخرى بعد ساعة.', 429);
  }

  const event = eventState();
  if (!event.active) {
    return fail(
      event.ended
        ? 'الحدث قفل خلاص. شكرًا لكل اللي شاركوا.'
        : 'الحدث لسه ما بدأش. استنى الإعلان الرسمي.',
      403
    );
  }

  const name = String(body.name || '').trim().replace(/\s+/g, ' ');
  if (!NAME_RE.test(name)) {
    return fail('اكتب الاسم الكامل بشكل صحيح (3 أحرف على الأقل، بدون رموز).');
  }

  const phone = normalizePhone(body.phone);
  if (!PHONE_RE.test(phone)) {
    return fail('رقم الواتساب غير صحيح. اكتب رقم مصري مثل 01012345678.');
  }

  const nationalId = String(body.nationalId || '').replace(/\D/g, '');
  if (!NATIONAL_ID_RE.test(nationalId)) {
    return fail('الرقم القومي لازم يكون 14 رقم (زي المكتوب على البطاقة).');
  }

  const gender = body.gender === 'female' ? 'female' : body.gender === 'male' ? 'male' : null;
  if (!gender) return fail('اختر النوع (ذكر / أنثى).');

  const walletType = WALLETS.some((w) => w.id === body.walletType) ? body.walletType : null;
  if (!walletType) return fail('اختر نوع المحفظة اللي عايز تستلم عليها المكافأة.');

  const walletRaw = String(body.walletNumber || '').trim().slice(0, 60);
  const walletNumber =
    walletType === 'instapay' ? walletRaw.replace(/\s+/g, '') : normalizePhone(walletRaw);

  const walletOk =
    walletType === 'instapay'
      ? /^[A-Za-z0-9._-]{3,30}@[A-Za-z0-9.-]{3,30}$/.test(walletNumber) || PHONE_RE.test(walletNumber)
      : PHONE_RE.test(walletNumber);

  if (!walletOk) {
    return fail(
      walletType === 'instapay'
        ? 'اكتب عنوان إنستا باي صحيح (مثال: name@instapay) أو رقم موبايل مصري.'
        : 'رقم المحفظة غير صحيح. اكتب رقم مصري مثل 01012345678.'
    );
  }

  // ---------- مشاركة واحدة لكل شخص ----------
  // الطلبات المرفوضة مش بتتحسب، عشان صاحبها يقدر يصحّح بياناته ويعيد.
  const dupPhone = submissions.find((s) => isLiveEntry(s) && s.phone === phone);
  if (dupPhone) {
    return fail(
      `الرقم ده مشارك بالفعل في الحدث (رقم الطلب ${dupPhone.reference}). مسموح بمشاركة واحدة لكل شخص.`,
      409
    );
  }

  const dupIdentity = submissions.find(
    (s) =>
      isLiveEntry(s) &&
      ((s.nationalId && s.nationalId === nationalId) || s.walletNumber === walletNumber)
  );
  if (dupIdentity) {
    return fail(
      'الرقم القومي أو رقم المحفظة مسجل بالفعل في مشاركة تانية. مسموح بمشاركة واحدة لكل شخص.',
      409
    );
  }

  const note = String(body.note || '').trim().slice(0, 500);

  if (body.consent !== 'true' && body.consent !== true && body.consent !== 'on') {
    return fail('لازم توافق على الشروط وسياسة الخصوصية.');
  }

  const need = ['photo', 'idFront', 'idBack'];
  for (const field of need) {
    if (!files[field] || !files[field][0]) {
      const labels = { photo: 'الصورة الشخصية', idFront: 'صورة البطاقة (وش)', idBack: 'صورة البطاقة (ضهر)' };
      return fail(`مطلوب رفع ${labels[field]}.`);
    }
  }

  const now = new Date().toISOString();
  const record = {
    id: crypto.randomUUID(),
    reference: newReference(),
    name,
    phone,
    nationalId,
    gender,
    walletType,
    walletNumber,
    note,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    consent: true,
    files: {
      photo: files.photo[0].filename,
      idFront: files.idFront[0].filename,
      idBack: files.idBack[0].filename,
    },
    meta: {
      ip: req.ip,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 250),
    },
  };

  submissions.unshift(record);
  await persist();

  res.status(201).json({
    ok: true,
    reference: record.reference,
    reward: REWARD,
    position: submissions.filter((s) => s.status === 'pending').length,
    whatsapp: SITE.whatsapp,
    message: 'تم استلام طلبك. استنى دورك.',
  });
}

/* --------------------------- تتبع الطلب ----------------------------- */

app.post('/api/track', (req, res) => {
  if (!rateLimit(`track:${req.ip}`, 30, 10 * 60 * 1000)) {
    return res.status(429).json({ ok: false, error: 'محاولات كثيرة، جرب بعد شوية.' });
  }
  const reference = String((req.body || {}).reference || '').trim().toUpperCase();
  const phone = normalizePhone((req.body || {}).phone);

  const found = submissions.find((s) => s.reference === reference && s.phone === phone);
  if (!found) {
    return res.status(404).json({ ok: false, error: 'مفيش طلب بالبيانات دي. تأكد من رقم الطلب ورقم الواتساب.' });
  }

  let position = null;
  if (found.status === 'pending') {
    const queue = submissions
      .filter((s) => s.status === 'pending')
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    position = queue.findIndex((s) => s.id === found.id) + 1;
  }

  res.json({
    ok: true,
    reference: found.reference,
    name: maskName(found.name),
    status: found.status,
    note: found.note || '',
    reward: REWARD,
    position,
    walletType: found.walletType,
    walletNumber: maskWallet(found.walletType, found.walletNumber),
    createdAt: found.createdAt,
    updatedAt: found.updatedAt,
  });
});

/* --------------------------- لوحة التحكم ---------------------------- */

app.post('/api/admin/login', (req, res) => {
  const ip = `login:${req.ip}`;
  if (!rateLimit(ip, 8, 15 * 60 * 1000)) {
    return res.status(429).json({ ok: false, error: 'محاولات دخول كثيرة. استنى 15 دقيقة.' });
  }
  const password = String((req.body || {}).password || '');
  if (!safeEqual(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ ok: false, error: 'كلمة السر غلط.' });
  }
  buckets.delete(ip);
  const isHttps =
    req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  res.setHeader(
    'Set-Cookie',
    `tw_admin=${encodeURIComponent(signToken())}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${
      ADMIN_TTL / 1000
    }${isHttps ? '; Secure' : ''}`
  );
  res.json({ ok: true });
});

app.post('/api/admin/logout', (_req, res) => {
  res.setHeader('Set-Cookie', 'tw_admin=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/admin/session', (req, res) => res.json({ ok: true, loggedIn: isAdmin(req) }));

app.get('/api/admin/submissions', requireAdmin, (req, res) => {
  const status = String(req.query.status || '');
  const q = String(req.query.q || '').trim().toLowerCase();

  let rows = submissions.slice();
  if (STATUSES.includes(status)) rows = rows.filter((s) => s.status === status);
  if (q) {
    rows = rows.filter(
      (s) =>
        s.reference.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.phone.includes(q)
    );
  }

  const stats = {
    total: submissions.length,
    pending: submissions.filter((s) => s.status === 'pending').length,
    approved: submissions.filter((s) => s.status === 'approved').length,
    rejected: submissions.filter((s) => s.status === 'rejected').length,
    paid: submissions.filter((s) => s.status === 'paid').length,
    paidTotal: submissions.filter((s) => s.status === 'paid').length * REWARD,
  };

  res.json({ ok: true, stats, items: rows.map(publicRecord) });
});

app.patch('/api/admin/submissions/:id', requireAdmin, async (req, res) => {
  const rec = submissions.find((s) => s.id === req.params.id);
  if (!rec) return res.status(404).json({ ok: false, error: 'الطلب غير موجود.' });

  const body = req.body || {};
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) {
      return res.status(400).json({ ok: false, error: 'حالة غير صحيحة.' });
    }
    rec.status = body.status;
  }
  if (body.note !== undefined) rec.note = String(body.note).trim().slice(0, 500);
  rec.updatedAt = new Date().toISOString();

  await persist();
  res.json({ ok: true, item: publicRecord(rec) });
});

app.delete('/api/admin/submissions/:id', requireAdmin, async (req, res) => {
  const idx = submissions.findIndex((s) => s.id === req.params.id);
  if (idx === -1) return res.status(404).json({ ok: false, error: 'الطلب غير موجود.' });
  const [removed] = submissions.splice(idx, 1);
  removeFiles(removed);
  await persist();
  res.json({ ok: true });
});

app.get('/api/admin/submissions/:id/file/:field', requireAdmin, (req, res) => {
  const rec = submissions.find((s) => s.id === req.params.id);
  if (!rec) return res.status(404).send('الطلب غير موجود.');
  const name = (rec.files || {})[req.params.field];
  if (!name) return res.status(404).send('لا يوجد ملف.');

  const full = path.join(UPLOAD_DIR, path.basename(String(name)));
  if (!full.startsWith(UPLOAD_DIR) || !fs.existsSync(full)) {
    return res.status(404).send('الملف غير موجود.');
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(full);
});

app.get('/api/admin/export.csv', requireAdmin, (_req, res) => {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['رقم الطلب', 'الاسم', 'الواتساب', 'الرقم القومي', 'النوع', 'المحفظة', 'رقم المحفظة', 'الحالة', 'ملاحظة', 'التاريخ'];
  const lines = [head.map(esc).join(',')];
  for (const s of submissions) {
    lines.push(
      [
        s.reference,
        s.name,
        s.phone,
        s.nationalId || '',
        s.gender === 'female' ? 'أنثى' : 'ذكر',
        walletLabel(s.walletType),
        s.walletNumber,
        STATUS_LABELS[s.status] || s.status,
        s.note,
        new Date(s.createdAt).toLocaleString('ar-EG'),
      ].map(esc).join(',')
    );
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="autopay-submissions.csv"');
  res.send('\uFEFF' + lines.join('\r\n'));
});

/* --------------------------- الملفات الثابتة ------------------------ */

app.get('/admin', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin.html')));

app.use(
  express.static(PUBLIC_DIR, {
    extensions: ['html'],
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  })
);

app.use((_req, res) => res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html')));

/* --------------------------- معالج الأخطاء -------------------------- */

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const msg =
      err.code === 'LIMIT_FILE_SIZE'
        ? `حجم الصورة أكبر من ${MAX_FILE_MB} ميجا. صغّر الصورة وحاول تاني.`
        : err.code === 'LIMIT_UNEXPECTED_FILE'
        ? 'ملف غير متوقع في الطلب.'
        : 'مشكلة في رفع الصور. حاول تاني.';
    return res.status(400).json({ ok: false, error: msg });
  }
  if (err && err.code === 'BAD_TYPE') {
    return res.status(400).json({ ok: false, error: err.message });
  }
  console.error('[error]', err);
  res.status(500).json({ ok: false, error: 'حصل خطأ في السيرفر. حاول تاني.' });
});

/* ------------------------------------------------------------------ */

initStore().then(() => {
  app.listen(PORT, () => {
    console.log(`\n  ${SITE_NAME} شغالة على:  http://localhost:${PORT}`);
    console.log(`  لوحة التحكم:            http://localhost:${PORT}/admin`);
    console.log(`  المكافأة: ${REWARD} جنيه | كلمة سر الأدمن: ${process.env.ADMIN_PASSWORD ? '(من .env)' : 'admin1234'}`);
    console.log(`  الحدث: ${EVENT.startsAt} → ${EVENT.endsAt}\n`);

    if (process.env.NODE_ENV === 'production' && ADMIN_PASSWORD === 'admin1234') {
      console.warn('  ⚠️  تحذير: كلمة سر الأدمن لسه الافتراضية (admin1234). غيّرها فورًا!\n');
    }
  });
});
