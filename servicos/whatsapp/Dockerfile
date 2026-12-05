FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY . .

# Pasta dedicada para sessoes (.sessao*, .espelho.json, .instancias.json),
# separada de /app para o volume nao sobrescrever src/ e node_modules/.
RUN mkdir -p /dados-wa
WORKDIR /dados-wa

EXPOSE 4320
ENV WHATSAPP_HOST=0.0.0.0
ENV WHATSAPP_PORT=4320

CMD ["/app/node_modules/.bin/tsx", "/app/src/index.ts"]
