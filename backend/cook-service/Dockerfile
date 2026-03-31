FROM node:20-alpine
WORKDIR /app
COPY shared/package.json shared/tsconfig.json ./shared/
COPY shared/src ./shared/src
RUN cd shared && npm install && npm run build
COPY cook-service/package.json cook-service/tsconfig.json ./cook-service/
COPY cook-service/src ./cook-service/src
WORKDIR /app/cook-service
RUN npm install && npm run build
ENV NODE_ENV=production
CMD ["node", "dist/index.js"]
