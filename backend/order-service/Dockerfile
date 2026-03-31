FROM node:20-alpine
WORKDIR /app
COPY shared/package.json shared/tsconfig.json ./shared/
COPY shared/src ./shared/src
RUN cd shared && npm install && npm run build
COPY order-service/package.json order-service/tsconfig.json ./order-service/
COPY order-service/src ./order-service/src
WORKDIR /app/order-service
RUN npm install && npm run build
ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
