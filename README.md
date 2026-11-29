# منصة توثيق — موقع كامل

موقع توثيق هوية بواجهة عربية (RTL) وسيرفر Node.js.
**المنصة هي اللي بتدفع للمستخدم**: يسجّل بياناته (الاسم، رقم الواتساب، النوع، صور البطاقة)
ويحدد محفظته الإلكترونية، وبعد اعتماد التوثيق بيستلم مكافأة **750 جنيه مصري** على المحفظة.
بعد التسجيل بتظهرله شاشة **«استنى دورك»** برقمه في الطابور، ويقدر يتابع الترتيب من صفحة التتبع.

---

## التشغيل السريع

```bash
# 1) تثبيت الحزم
npm install

# 2) راجع ملف الإعدادات .env (موجود جاهز)
#    غيّر ADMIN_PASSWORD ورقم واتساب الدعم قبل النشر

# 3) تشغيل السيرفر
npm start
```

- الموقع: <http://localhost:3000>
- لوحة التحكم: <http://localhost:3000/admin>
- كلمة سر لوحة التحكم بتتحدد من `ADMIN_PASSWORD` في `.env` (**غيّرها قبل النشر**)

---

## الصفحات

| الرابط | الوصف |
| --- | --- |
| `/` | الصفحة الرئيسية + نموذج التسجيل (3 خطوات) |
| `/track` | تتبع الطلب: «استنى دورك» + ترتيبك + حالة التحويل |
| `/admin` | لوحة التحكم: مراجعة، اعتماد، تحويل، رفض، حذف، تصدير CSV |
| `/terms` | الشروط وسياسة الخصوصية |

## دورة الطلب

```
pending (استنى دورك) → approved (تم التوثيق) → paid (تم تحويل المكافأة)
                     ↘ rejected (مرفوض)
```

- **pending**: الطلب في الطابور، وبيظهر للمستخدم رقمه في الدور.
- **approved**: تم اعتماد البيانات، والمكافأة جاهزة للتحويل.
- **paid**: تم تحويل 750 ج.م على محفظة المستخدم.
- **rejected**: الطلب مرفوض، وبتظهر ملاحظة السبب للمستخدم.

## واجهات API

| الطريقة | المسار | الوصف |
| --- | --- | --- |
| `GET` | `/api/config` | المكافأة + المحافظ المدعومة + رقم الدعم |
| `POST` | `/api/submissions` | إنشاء طلب (multipart/form-data) |
| `POST` | `/api/track` | الاستعلام عن الطلب + ترتيبه في الدور |
| `POST` | `/api/admin/login` | تسجيل دخول الأدمن |
| `GET` | `/api/admin/submissions` | قائمة الطلبات + إحصائيات |
| `PATCH` | `/api/admin/submissions/:id` | تغيير الحالة / الملاحظة |
| `DELETE` | `/api/admin/submissions/:id` | حذف الطلب وملفاته |
| `GET` | `/api/admin/export.csv` | تصدير الطلبات إلى Excel |

### حقول إنشاء الطلب

| الحقل | النوع | مطلوب |
| --- | --- | --- |
| `name` | نص | ✅ |
| `phone` | رقم واتساب مصري | ✅ |
| `gender` | `male` / `female` | ✅ |
| `walletType` | `vodafone` / `instapay` / `etisalat` / `orange` | ✅ |
| `walletNumber` | رقم المحفظة (أو عنوان إنستا باي) | ✅ |
| `photo` | ملف صورة | ✅ |
| `idFront` | ملف صورة | ✅ |
| `idBack` | ملف صورة | ✅ |
| `note` | نص | اختياري |
| `consent` | `true` | ✅ |

الصيغ المدعومة: JPG / PNG / WEBP — بحد أقصى **15 ميجا** للصورة
(الصور بتترفع **بجودتها الأصلية** زي ما هي؛ الضغط بيحصل بس للصور الأكبر من 5 ميجا).

---

## هيكل المشروع

```
tawtheeq-platform/
├── server.js            # السيرفر + واجهات API
├── public/
│   ├── index.html       # الصفحة الرئيسية والنموذج
│   ├── track.html       # تتبع الطلب والدور
│   ├── admin.html       # لوحة التحكم
│   ├── terms.html       # الشروط والخصوصية
│   ├── 404.html
│   ├── css/  style.css  admin.css
│   └── js/   main.js    track.js   admin.js
├── data/                # (بيتولّد تلقائيًا) submissions.json
├── uploads/             # (بيتولّد تلقائيًا) الصور المرفوعة
└── .env.example
```

---

## ملاحظات أمان

- الصور **مش** متاحة كروابط عامة؛ بتتقدّم فقط من خلال `/api/admin/...` بعد تسجيل الدخول.
- جلسة الأدمن موقّعة بـ HMAC وتنتهي بعد 8 ساعات.
- في حدود لمعدل الإرسال: 8 طلبات/ساعة لكل IP، و8 محاولات دخول/15 دقيقة.
- البيانات محفوظة في ملف JSON — مناسبة للاستخدام الخفيف. لو حجم الطلبات كبر،
  الأفضل النقل لـ SQLite/Postgres (المنطق كله في `server.js` وسهل الفصل).
- عند النشر على سيرفر حقيقي: شغّل الموقع على HTTPS، وغيّر `ADMIN_PASSWORD` و`ADMIN_SECRET`،
  واعمل نسخ احتياطي دوري لمجلدي `data` و`uploads`.

## تخصيص سريع

- **قيمة المكافأة**: من `.env` (`REWARD=750`) أو من `server.js`.
- **مدة التحويل المكتوبة**: `PAYOUT_WINDOW` في `.env`.
- **الألوان**: متغيّرات CSS في أول `public/css/style.css`.

---

# 🚀 النشر على الإنترنت (دومين + استضافة مجانية)

المشروع جاهز للنشر: فيه `Dockerfile` و `render.yaml` و `deploy/` (Nginx + سكربت إعداد أوبونتو).

## الطريقة 0 — لينك ثابت فوري (Cloudflare Worker + Tunnel) ⚡

من غير كارت ومن غير تسجيل، واللينك **ثابت ومش بيتغير**:

```bat
run-public.bat
```

- 🔗 اللينك الثابت: `https://tawtheeq.alkingana2.workers.dev`
- `run-public.bat` بيشغّل السيرفر + النفق، وبعدها بيحدّث اللينك الثابت تلقائيًا
  (عن طريق `Cloudflare KV` + `API token` محدود الصلاحيات).
- ✅ مجاني تمامًا، HTTPS، من غير كارت.
- ⚠️ الموقع بيفضل شغال طول ما الجهاز صاحي (البيانات والصور على جهازك).
- التفاصيل التقنية: `worker` صغير على Cloudflare بيـ proxy كل الطلبات للّينك
  المتغيّر بتاع النفق، فاللينك اللي بتوزعه عمره ما بيتغير.

### لو النفق المجاني (trycloudflare) اتغير

الملف `run-public.bat` بيعمل ده لوحده. يدويًا:

```bat
public-link.bat
```

> ملاحظة: تحديث اللينك في Cloudflare KV ممكن ياخد لحد دقيقة لحد ما يظهر.

## الطريقة 1 — Render

> ⚠️ ملاحظة مهمة (نوفمبر 2026): Render بقى بيطلب **كارت بنكي للتحقق** حتى لو هتستخدم الخطة المجانية
> (`PAYMENT_METHOD_REQUIRED`). لو معاك كارت، الخطوات دي هتشتغل عادي.

1. ارفع المشروع على GitHub:

```bash
cd "F:\شغل\مشاريع برامج\tawtheeq-platform"
git init
git add .
git commit -m "Tawtheeq platform"
git branch -M main
git remote add origin https://github.com/USERNAME/tawtheeq.git
git push -u origin main
```

2. من <https://render.com> → **New → Web Service** → اربط ريبو GitHub.
3. الإعدادات:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. في **Environment** ضيف:
   - `ADMIN_PASSWORD` = كلمة سر قوية
   - `ADMIN_SECRET` = نص عشوائي طويل
   - `WHATSAPP_NUMBER` = رقمك بصيغة `2010...`
   - `REWARD` = `750`
   - `TRUST_PROXY` = `1`
   - `NODE_ENV` = `production`
5. اضغط **Deploy** واستنى دقيقتين → هياخد رابط زي `https://tawtheeq.onrender.com`.

**قيود الخطة المجانية في Render:**
- الخدمة بتنام بعد 15 دقيقة خمول، وأول زيارة بعدها بتاخد 30–60 ثانية.
- القرص مؤقت: **الطلبات والصور بتتمسح مع كل نشر أو إعادة تشغيل**. مناسب للتجربة والعرض، مش لشغل حقيقي.
- لو محتاج بيانات تفضل محفوظة: إما **Persistent Disk** (مدفوع) أو قاعدة بيانات مجانية (Supabase/Neon) — محتاج تعديل بسيط في التخزين.

## الطريقة 2 — Oracle Cloud Always Free (مجانية للأبد + بيانات محفوظة) ✅ الأنسب

سيرفر VPS مجاني دائم (ARM 4 cores / 24GB RAM / 200GB disk) — محتاج كارت بنكي للتحقق فقط، ومش بيتخصم منه.

1. اعمل حساب على <https://cloud.oracle.com/free> واختار **Always Free**.
2. **Compute → Instance → Create**: Ubuntu 22.04، شكل `VM.Standard.A1.Flex`، ونزّل مفتاح SSH.
3. ادخل على السيرفر:

```bash
ssh -i your-key.pem ubuntu@IP-السيرفر
```

4. حمّل المشروع (Git أو ارفعه بـ `scp`)، وبعدها:

```bash
cd tawtheeq-platform
sudo bash deploy/setup-ubuntu.sh yourdomain.com
```

السكربت بيثبّت Node و Nginx و pm2 و HTTPS (Let's Encrypt) أوتوماتيك.

5. خلاص: `https://yourdomain.com` شغال 24 ساعة، والبيانات على القرص.

## الدومين المجاني

| الخيار | الشكل | الملاحظات |
| --- | --- | --- |
| **is-a.dev** | `yourname.is-a.dev` | مجاني عبر Pull Request على GitHub — أسهل وأسرع خيار |
| **js.org** | `yourname.js.org` | مجاني عبر GitHub PR، مخصص لمشاريع JavaScript |
| **eu.org** | `yourname.eu.org` | مجاني لكن الموافقة بتاخد أسابيع |
| دومين مدفوع | `yourname.com` | حوالي 10$ في السنة — الأكثر احترافية وثباتًا |

**طريقة ربط الدومين:**
- على Render: **Settings → Custom Domain → Add** → بياخد CNAME تروح تحطه عند مزوّد الدومين.
- على VPS: A Record يروح لـ IP السيرفر (وشغّل `setup-ubuntu.sh` بالدومين).

> ملاحظة: خدمات الدومين المجاني بتتغير مع الوقت — لو `is-a.dev` مش متاح، جرّب `js.org` أو `us.kg`.

## قبل ما تفتح الموقع للناس
- غيّر `ADMIN_PASSWORD` لكلمة سر قوية وجديدة.
- `ADMIN_SECRET` نص عشوائي (32 حرف على الأقل).
- شغّل على HTTPS بس (Render و certbot بيعملوها تلقائي).
- خد نسخة احتياطية من `data/` و `uploads/` (سكربت بسيط + cron).
- راجع الشروط: الصور الشخصية بيانات حساسة — متشاركهاش ومتسيبهاش مكشوفة.
