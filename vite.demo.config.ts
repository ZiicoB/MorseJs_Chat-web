import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Página de demonstração independente (npm run dev). */
export default defineConfig({
  root: resolve(import.meta.dirname, 'demo'),
  publicDir: resolve(import.meta.dirname, 'demo/public'),
  server: { port: 3001, host: '127.0.0.1' },
  build: { outDir: resolve(import.meta.dirname, 'dist-demo'), emptyOutDir: true },
  plugins: [imageProxy()],
});

/** Tamanho máximo da imagem buscada. */
const LIMIT = 15 * 1024 * 1024;

/**
 * Buscador de imagens da demonstração (`/__image-proxy?url=...`), só no servidor de
 * desenvolvimento. Faz o papel do servidor do app: busca a imagem de um site que não deixa o
 * navegador salvar a cópia desenhada (CORS), para o editor de imagens poder marcá-la.
 * Aceita só endereços http(s) públicos e só imagens, de até 15 MB.
 */
function imageProxy(): Plugin {
  return {
    name: 'buscador-de-imagens',
    configureServer(server) {
      server.middlewares.use('/__image-proxy', (request, response) => { void handle(request, response); });
    },
  };
}

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const target = new URL(request.url ?? '/', 'http://localhost').searchParams.get('url') ?? '';
  let url: URL;
  try { url = new URL(target); } catch { send(response, 400, 'Endereço inválido.'); return; }
  if (!/^https?:$/.test(url.protocol) || isPrivateHost(url.hostname)) { send(response, 400, 'Endereço não permitido.'); return; }
  try {
    const remote = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10_000), headers: { accept: 'image/*' } });
    if (isPrivateHost(new URL(remote.url).hostname)) { send(response, 400, 'Endereço não permitido.'); return; }
    const type = remote.headers.get('content-type') ?? '';
    if (!remote.ok || !type.startsWith('image/')) { send(response, 502, 'O endereço não é uma imagem.'); return; }
    if (Number(remote.headers.get('content-length') ?? 0) > LIMIT) { send(response, 413, 'Imagem grande demais.'); return; }
    const body = Buffer.from(await remote.arrayBuffer());
    if (body.length > LIMIT) { send(response, 413, 'Imagem grande demais.'); return; }
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    response.end(body);
  } catch {
    send(response, 502, 'Não foi possível buscar a imagem.');
  }
}

function send(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  response.end(text);
}

/** Endereços da própria máquina ou da rede local não são buscados. */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (isIP(host) === 4) {
    const [a = 0, b = 0] = host.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (isIP(host) === 6) return host === '::1' || host === '::' || /^(fc|fd|fe8|fe9|fea|feb)/.test(host) || host.startsWith('::ffff:');
  return false;
}
