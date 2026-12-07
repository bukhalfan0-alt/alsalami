FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN useradd --system aman && mkdir -p /data && chown aman /data /app/config
USER aman
ENV AMAN_DATA_DIR=/data AMAN_PORT=4710 AMAN_DNS_PORT=5354
EXPOSE 4710 5354/udp
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
