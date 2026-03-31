# Paths: /app/shared + /app/ingestion-service so file:../shared resolves in npm install.
FROM node:20-alpine
WORKDIR /app

COPY shared/package.json shared/tsconfig.json ./shared/
COPY shared/src ./shared/src
RUN cd shared && npm install && npm run build

COPY ingestion-service/package.json ingestion-service/tsconfig.json ./ingestion-service/
COPY ingestion-service/src ./ingestion-service/src
WORKDIR /app/ingestion-service
RUN npm install && npm run build

ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
