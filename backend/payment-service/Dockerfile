FROM node:20-alpine
WORKDIR /app
COPY shared/package.json shared/tsconfig.json ./shared/
COPY shared/src ./shared/src
RUN cd shared && npm install && npm run build
COPY payment-service/package.json payment-service/tsconfig.json ./payment-service/
COPY payment-service/src ./payment-service/src
WORKDIR /app/payment-service
RUN npm install && npm run build
ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
