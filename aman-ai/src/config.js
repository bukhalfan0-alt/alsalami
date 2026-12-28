'use strict';
// Central configuration. Everything is overridable by environment variables so
// AMAN AI can run beside other services without touching them.
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const env = process.env;
const int = (v, d) => (v === undefined || v === '' ? d : parseInt(v, 10));
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

module.exports = {
  ROOT,
  host: env.AMAN_HOST || '0.0.0.0',
  port: int(env.AMAN_PORT, 4710),
  dataDir: path.resolve(env.AMAN_DATA_DIR || path.join(ROOT, 'data')),
  publicDir: path.join(ROOT, 'public'),
  // Cookies get the Secure flag when served over HTTPS (behind a reverse proxy).
  secureCookies: bool(env.AMAN_SECURE_COOKIES, false),
  trustProxy: bool(env.AMAN_TRUST_PROXY, false),
  masterKey: env.AMAN_MASTER_KEY || '',
  retentionDays: int(env.AMAN_RETENTION_DAYS, 30),
  loginRatePerMin: int(env.AMAN_LOGIN_RATE, 10),
  ipRatePerMin: int(env.AMAN_IP_RATE, 1200),

  ollama: {
    url: env.OLLAMA_URL || 'http://127.0.0.1:11434',
    model: env.OLLAMA_MODEL || 'qwen2.5:14b',
    // off | flagged (only messages the rules engine finds suspicious) | all
    mode: env.OLLAMA_MODE || 'flagged',
    timeoutMs: int(env.OLLAMA_TIMEOUT_MS, 30000),
    // Reasoning models (qwen3, deepseek-r1 …): OLLAMA_THINK=false skips the hidden reasoning step (faster, same JSON)
    think: env.OLLAMA_THINK === 'true' ? true : env.OLLAMA_THINK === 'false' ? false : undefined,
  },

  dns: {
    enabled: bool(env.AMAN_DNS_ENABLED, true),
    host: env.AMAN_DNS_HOST || '0.0.0.0',
    port: int(env.AMAN_DNS_PORT, 5354),
    // port the home network reaches the filter on (53 when the firewall redirects 53 → port, see deploy/enable-home-dns.sh)
    publicPort: int(env.AMAN_DNS_PUBLIC_PORT, int(env.AMAN_DNS_PORT, 5354)),
    upstream: env.AMAN_DNS_UPSTREAM || '1.1.1.3', // Cloudflare "for families" resolver
    upstreamPort: int(env.AMAN_DNS_UPSTREAM_PORT, 53),
    blocklistFile: env.AMAN_BLOCKLIST || path.join(ROOT, 'config', 'blocklist.txt'),
  },

  portal: {
    // Consent portal: devices that have not accepted the monitoring notice are sent here.
    // Use port 80 in production so phones/PCs show the "Sign in to network" page automatically.
    port: int(env.AMAN_PORTAL_PORT, 8088),
    host: env.AMAN_PORTAL_HOST || '0.0.0.0',
    // LAN address of this server (auto-detected when empty)
    ip: env.AMAN_SERVER_IP || '',
    // Devices that never need to accept (router, TVs, printers...), comma separated
    exempt: (env.AMAN_PORTAL_EXEMPT || '').split(',').map((s) => s.trim()).filter(Boolean),
  },

  whisper: {
    // Local speech-to-text command. {wav} is replaced by a 16 kHz mono WAV path. e.g. whisper.cpp:
    //   /opt/whisper.cpp/build/bin/whisper-cli -m /opt/whisper.cpp/models/ggml-large-v3-turbo.bin -l auto -nt -np -f {wav}
    cmd: env.AMAN_WHISPER_CMD || '',
    timeoutMs: int(env.AMAN_WHISPER_TIMEOUT_MS, 180000),
  },

  // Optional local image classifier (NSFW / violence). {img} is replaced by an image path.
  // Must print JSON like {"nsfw":0.97,"label":"porn"} on stdout. Runs on-device; nothing leaves the home.
  nsfw: {
    cmd: env.AMAN_NSFW_CMD || '',
    timeoutMs: int(env.AMAN_NSFW_TIMEOUT_MS, 30000),
  },
  // Optional local deepfake / synthetic-voice detector. {wav} is replaced by a 16 kHz mono WAV path.
  // Must print JSON like {"synthetic":0.88} on stdout. Runs on-device.
  deepfake: {
    cmd: env.AMAN_DEEPFAKE_CMD || '',
    timeoutMs: int(env.AMAN_DEEPFAKE_TIMEOUT_MS, 60000),
  },

  notify: {
    // Optional self-hosted ntfy topic for phone push, e.g. http://192.168.1.10:8090/aman-family
    ntfyUrl: env.AMAN_NTFY_URL || '',
    ntfyServer: env.AMAN_NTFY_SERVER || 'https://ntfy.sh',
    webhookUrl: env.AMAN_WEBHOOK_URL || '',
    telegramToken: env.AMAN_TELEGRAM_TOKEN || '',
    telegramChat: env.AMAN_TELEGRAM_CHAT || '',
  },

  sessionHours: { parent: int(env.AMAN_PARENT_SESSION_HOURS, 12), child: int(env.AMAN_CHILD_SESSION_HOURS, 24 * 30) },
  helplines: [
    { name_ar: 'الطوارئ (الشرطة)', name_en: 'Emergency (Police)', number: '999' },
    { name_ar: 'خط نجدة الطفل', name_en: 'Child Helpline', number: '116111' },
  ],
};
