FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production

# 仅安装根目录的后端运行依赖（npm ci --omit=dev）
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

COPY server ./server

RUN mkdir -p /app/uploads

EXPOSE 3050

CMD ["node", "server/index.mjs"]
