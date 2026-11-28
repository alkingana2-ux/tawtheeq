# ---------- منصة توثيق — صورة Docker جاهزة للنشر ----------
FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

# تثبيت الحزم أولًا للاستفادة من الكاش
COPY package*.json ./
RUN npm ci --omit=dev

# نسخ المشروع
COPY . .

# مجلدات التخزين
RUN mkdir -p data uploads

ENV PORT=3000
EXPOSE 3000

# فحص الصحة (اختياري لمنصات تدعم healthcheck)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
