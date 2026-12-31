FROM node:22-alpine
WORKDIR /app
COPY package.json server.js quotes.json seed.json ./
COPY public ./public
RUN mkdir -p /data && chown -R 1000:1000 /data
ENV PORT=8080 DATA_DIR=/data NODE_ENV=production
USER 1000
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
