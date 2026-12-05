FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY . .

ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL

RUN npm run build

EXPOSE 3000
ENV NODE_ENV=production
# Dentro do container escuta em todas as interfaces; o docker-compose publica so em 127.0.0.1.
CMD ["npx", "next", "start", "-H", "0.0.0.0"]
