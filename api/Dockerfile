FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY claude.js db.js server.js ./
USER node
ENV PORT=4330 PHOTOS_DIR=/data/fotos
EXPOSE 4330
CMD ["node", "server.js"]
