#!/usr/bin/env bash
# ==========================================================
#  إعداد سيرفر Ubuntu/Debian لتشغيل منصة توثيق
#  الاستخدام:
#     sudo bash deploy/setup-ubuntu.sh yourdomain.com
#  (شغّله من جوه فولدر المشروع بعد ما ترفعه على السيرفر)
# ==========================================================
set -euo pipefail

DOMAIN="${1:-}"
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EMAIL="${EMAIL:-admin@${DOMAIN}}"

if [ -z "$DOMAIN" ]; then
  echo "الاستخدام: sudo bash deploy/setup-ubuntu.sh yourdomain.com"
  exit 1
fi

echo "==> تحديث الحزم"
apt-get update -y
apt-get install -y curl ca-certificates nginx certbot python3-certbot-nginx ufw

echo "==> تثبيت Node.js 20 (لو مش موجود)"
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

echo "==> تثبيت حزم المشروع"
cd "$APP_DIR"
npm ci --omit=dev

echo "==> تشغيل الموقع بـ pm2 (بيشتغل تلقائي بعد إعادة التشغيل)"
npm install -g pm2
pm2 delete tawtheeq >/dev/null 2>&1 || true
pm2 start server.js --name tawtheeq --update-env
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

echo "==> إعداد Nginx"
cat > /etc/nginx/sites-available/tawtheeq <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN} www.${DOMAIN};

    client_max_body_size 25m;

    location ~ ^/(uploads|data)/ {
        deny all;
        return 404;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host              \$host;
        proxy_set_header X-Real-IP         \$remote_addr;
        proxy_set_header X-Forwarded-For   \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
EOF

ln -sf /etc/nginx/sites-available/tawtheeq /etc/nginx/sites-enabled/tawtheeq
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo "==> السماح للبورتات في الفايروول"
ufw allow 22/tcp  >/dev/null 2>&1 || true
ufw allow 80/tcp  >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true

echo "==> إصدار شهادة HTTPS مجانية (Let's Encrypt)"
certbot --nginx -d "$DOMAIN" -d "www.$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect || {
  echo "!! فشل إصدار الشهادة. تأكد إن الدومين موجّه لـ IP السيرفر، وبعدها شغّل:"
  echo "   sudo certbot --nginx -d $DOMAIN -d www.$DOMAIN"
}

echo ""
echo "✅ تم! الموقع شغال على: https://${DOMAIN}"
echo "   لوحة التحكم:        https://${DOMAIN}/admin"
echo ""
echo "ملاحظات:"
echo " - عدّل ملف .env بعدين وشغّل: pm2 restart tawtheeq"
echo " - لمتابعة اللوجز: pm2 logs tawtheeq"
