FROM node:20-alpine
WORKDIR /app
COPY shared/package.json shared/tsconfig.json ./shared/
COPY shared/src ./shared/src
RUN cd shared && npm install && npm run build
COPY serving-service/package.json serving-service/tsconfig.json ./serving-service/
COPY serving-service/src ./serving-service/src
WORKDIR /app/serving-service
RUN npm install && npm run build
ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
