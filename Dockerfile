# Imagen única: API + dashboard + (opcional) bot de Telegram
FROM node:22-alpine AS build
RUN apk add --no-cache python3 make g++
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY web/package*.json web/
RUN cd web && npm ci
COPY . .
RUN npm run build && cd web && npm run build && cd .. && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
# Requiere DB_ENCRYPTION_KEY y una contraseña (npm run definir-clave) para arrancar expuesto.
ENV NODE_ENV=production DB_PATH=/data/billetera.db HOST=0.0.0.0 PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/web/dist ./web/dist
COPY package.json ./
VOLUME /data
EXPOSE 3000
USER node
CMD ["node", "dist/interfaces/servidor.js"]
