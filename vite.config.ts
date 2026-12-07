import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { checkerApi } from './server/api.ts';

// Server-only secrets (ANTHROPIC_API_KEY, GEMINI_API_KEY) come from .env.local and win over
// the shell's environment. They are not prefixed with VITE_, so they never
// reach the browser bundle.
if (existsSync('.env.local')) {
  const env = parseEnv(readFileSync('.env.local', 'utf8'));
  if (env.ANTHROPIC_API_KEY) process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY;
  if (env.GEMINI_API_KEY) process.env.GEMINI_API_KEY = env.GEMINI_API_KEY;
}

export default defineConfig({
  plugins: [react(), checkerApi()],
  // One fixed address for the app and the browser extension. "localhost" can
  // land on IPv6 only, which Chrome's extension can't reach on IPv4.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  // Hosted copies are served by `vite preview`; allow the host's address.
  preview: { host: '127.0.0.1', port: 4173, allowedHosts: ['.onrender.com'] },
});
