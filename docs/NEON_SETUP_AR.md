# دليل ربط وتشغيل قاعدة بيانات PostgreSQL عبر Neon (مُحسَّن لهواتف Android)

هذا الدليل يشرح خطوة بخطوة كيفية إنشاء قاعدة بيانات **PostgreSQL** مجانية على **Neon** وربطها بالخادم الخلفي لتطبيق **MILEV** باستخدام متصفح الهاتف (مثل Google Chrome على أندرويد)، مع الالتزام الكامل بأفضل ممارسات الأمان.

---

## 1. إنشاء حساب مجاني على Neon (بدون بطاقة بنكية)

1. افتح متصفح **Chrome** على هاتفك الأندرويد وانتقل إلى الموقع الرسمي: `https://neon.tech`
2. اضغط على زر **Sign Up** (أو القائمة العلوية `☰` ثم **Sign Up**).
3. اختر التسجيل السريع عبر **GitHub** أو **Google** أو البريد الإلكتروني (الخطة المجانية **Free Tier** لا تتطلب بطاقة بنكية).
4. أكمل تأكيد البريد الإلكتروني إذا طُلب منك.

---

## 2. إنشاء مشروع PostgreSQL واختيار المنطقة

1. بعد الدخول إلى لوحة تحكم Neon، اضغط **Create a project** (أو **New Project**).
2. أدخل اسم المشروع، مثلاً: `milev-production` (أو `milev-staging`).
3. اختر **Postgres version**: اتركه على أحدث إصدار مستقر (مثل **PostgreSQL 16** أو **17**).
4. اختر **Region** الأقرب جغرافياً لمستخدميك لتقليل زمن الاستجابة (Latency):
   - للشرق الأوسط وشمال أفريقيا وأوروبا: اختر **AWS Europe (Frankfurt)** أو **AWS Europe (London)**.
5. اضغط **Create project**.

---

## 3. الحصول على رابط الاتصال (Pooled Connection String)

1. داخل صفحة المشروع، افتح تبويب **Dashboard** أو **Connection Details** (إذا كانت الشاشة صغيرة على الهاتف، مرّر للأسفل للوصول إلى صندوق **Connection string**).
2. تأكد من تفعيل خيار **Pooled connection** (موصى به جداً لتطبيقات الويب وTelegram Mini Apps لأنه يضيف `-pooler` إلى اسم المضيف ويدير الاتصالات بكفاءة).
3. انسخ رابط الاتصال بالضغط على أيقونة النسخ (**Copy**). يبدو شكل الرابط مشابهاً للصيغة التالية (قيم توضيحية فقط):
   ```text
   postgresql://<USER>:<PASSWORD>@<ENDPOINT>-pooler.<REGION>.aws.neon.tech/<DB_NAME>?sslmode=require
   ```
4. **ملاحظات أمان مهمة**:
   - لا تشارك هذا الرابط في لقطات شاشة أو محادثات عامة.
   - تطبيق MILEV يُفعّل التحقق الصارم من شهادة SSL تلقائياً (`rejectUnauthorized: true`) لأي مضيف خارجي مثل `*.neon.tech`.

---

## 4. أين وكيف تضع `DATABASE_URL` بأمان

- **الممنوع تماماً**:
  - لا تضع `DATABASE_URL` في أي ملف داخل `src/` (الواجهة الأمامية).
  - لا تضع متغيراً يبدأ بـ `VITE_` يحتوي على رابط قاعدة البيانات.
  - لا ترفع ملف `.env` إلى Git أو مستودع عام.

- **الطريقة الصحيحة (على الخادم فقط)**:
  - **في بيئة الاستضافة / AI Studio / Cloud Run / Render / Railway**:
    أضف المتغير في لوحة **Secrets** أو **Environment Variables** الخاصة بالخادم:
    - الاسم: `DATABASE_URL`
    - القيمة: رابط اتصال Neon الذي نسخته في الخطوة السابقة.
  - **عند التشغيل المحلي على الخادم**:
    ضعه في ملف `.env` غير المتتبع في Git (تأكد من وجود `.env` داخل `.gitignore`).
  - **في وضع الإنتاج (`NODE_ENV=production`)**:
    تأكد أيضاً من ضبط بقية المتغيرات الإلزامية على الخادم:
    - `TELEGRAM_BOT_TOKEN` (توكن البوت من BotFather)
    - `SESSION_SECRET` (نص عشوائي لا يقل عن 32 حرفاً لتشفير وتوقيع الجلسات)
    - `APP_ORIGIN` (رابط الـ HTTPS الفعلي لتطبيق MILEV)

---

## 5. تشغيل الترحيلات وفحص حالة الجداول

يتضمن الخادم الخلفي نظام ترحيل آمن يستخدم أقفال PostgreSQL الاستشارية (`pg_advisory_xact_lock`) لمنع تكرار التنفيذ عند تشغيل أكثر من نسخة، كما يبدأ الخادم تلقائياً بتشغيل الترحيلات عند الإقلاع إذا كانت مطلوبة.

للتشغيل والفحص اليدوي من سطر أوامر الخادم:

1. **التحقق من صحة ملفات SQL محلياً (بدون اتصال بالقاعدة)**:
   ```bash
   npm run migrate:validate
   ```
2. **تطبيق الترحيلات وإنشاء الجداول الثمانية + بيانات المجتمع الافتراضية**:
   ```bash
   npm run migrate
   ```
3. **عرض حالة الترحيلات المطبّقة والمعلّقة**:
   ```bash
   npm run migrate:status
   ```

الجداول التي يتم إنشاؤها وإدارتها تلقائياً في `001_initial_schema.sql`:
- `users`
- `user_preferences`
- `user_sessions`
- `activity_events`
- `reward_progress`
- `community_posts`
- `community_post_likes`
- `community_post_comments`
- بالإضافة إلى جدول التتبع `schema_migrations`.

---

## 6. اختبار الاتصال عبر `/api/health`

بعد ضبط `DATABASE_URL` وإعادة تشغيل الخادم، افتح في متصفح الهاتف:
```text
https://<YOUR_SERVER_DOMAIN>/api/health
```
(أو `http://127.0.0.1:3000/api/health` عند التشغيل المحلي).

إذا تم الاتصال بـ Neon بنجاح، ستحصل على استجابة HTTP `200 OK` بالشكل التالي (بدون أي تسريب لبيانات الاتصال):
```json
{
  "status": "ok",
  "environment": "production",
  "storage": "postgres",
  "database": {
    "connected": true,
    "type": "postgresql",
    "provider": "neon-compatible-pg"
  },
  "telegramConfigured": true
}
```
> إذا كان `"storage": "memory"` و `"type": "memory-dev-fallback"` في وضع التطوير، فهذا يعني أن `DATABASE_URL` غير مضبوط بعد على الخادم.

---

## 7. التحقق من بقاء البيانات بعد إعادة التشغيل (Persistence Test)

1. افتح تطبيق MILEV من داخل Telegram Mini App (بحيث يكون `TELEGRAM_BOT_TOKEN` مضبوطاً ويتم التحقق عبر `/api/auth/telegram`).
2. غيّر إعداداتك (مثلاً: اللغة إلى العربية `ar`، أو المظهر إلى `light`، أو فعّل `batterySaver`).
3. نفّذ مطالبة المكافأة اليومية أو أضف منشوراً في المجتمع.
4. أعد تشغيل الخادم الخلفي (Restart).
5. افتح التطبيق مجدداً — يجب أن تبقى اللغة والمظهر ونقاط XP والمنشورات كما هي تماماً لأن مصدرها الآن قاعدة بيانات Neon PostgreSQL وليس الذاكرة المؤقتة.

---

## 8. النسخ الاحتياطي والاستعادة والانتقال من الذاكرة المؤقتة إلى PostgreSQL

### أ. النسخ الاحتياطي والاستعادة في Neon
1. **Point-in-Time Recovery (PITR) والفروع (Branches) داخل Neon**:
   - من لوحة Neon على الهاتف افتح **Branches** ← **Create Branch** لإنشاء نسخة فورية معزولة من قاعدة البيانات قبل أي تحديث كبير أو اختبار ترحيل جديد، دون التأثير على الإنتاج.
   - تتيح خطط Neon الرجوع إلى نقطة زمنية سابقة (History / Restore) عبر واجهة الويب مباشرة.
2. **نسخ احتياطي منطقي تقليدي (`pg_dump` / `pg_restore`)**:
   استخدم **Direct connection** (وليس `-pooler`) عند أخذ نسخة احتياطية كاملة:
   ```bash
   pg_dump "$DIRECT_DATABASE_URL" --format=custom --no-owner --no-acl --file="milev_backup_$(date +%Y%m%d).dump"
   ```
   وللاستعادة إلى قاعدة بيانات جديدة:
   ```bash
   pg_restore --dbname="$DIRECT_DATABASE_URL" --no-owner --no-acl --clean --if-exists milev_backup_YYYYMMDD.dump
   ```

### ب. الانتقال من وضع الذاكرة المؤقتة (`DevMemoryRepository`) إلى PostgreSQL
- قاعدة `DevMemoryRepository` مخصصة **للمعاينة والتطوير فقط (`DEMO ONLY`)**، ولا تحتفظ بهويات Telegram حقيقية موثقة.
- **لا يتم ترحيل بيانات الذاكرة المؤقتة تلقائياً** إلى PostgreSQL لتجنب تلويث قاعدة الإنتاج ببيانات تجريبية وهمية.
- عند تفعيل `DATABASE_URL` و `TELEGRAM_BOT_TOKEN` على الخادم:
  1. ينشئ النظام الجداول الثمانية ويبذر منشورات النظام الافتراضية (`MILEV Official`, `Tech MILEV`) بأمان.
  2. عند دخول كل مستخدم عبر Telegram Mini App لأول مرة، يتحقق الخادم من توقيع `initData` (HMAC-SHA256) وينشئ سجله الفعلي في `users` و`user_preferences` و`reward_progress` داخل PostgreSQL بشكل ذري (Atomic Transaction) دون حذف أو استبدال أي بيانات قائمة.
