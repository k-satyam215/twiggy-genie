FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir storage && chown node:node storage
COPY *.js *.html cuisine.png ./
COPY data ./data
ENV DB=/app/storage/twiggy.db
USER node
EXPOSE 3000
CMD ["node","server.js"]
