// Invio delle notifiche sul telefono (Web Push, standard RFC 8291 e 8292).
// La chiama solo il database, con un segreto: riceve gli indirizzi dei telefoni e il testo.
import { json } from '../_lib/common';

interface PushEnv { VAPID_PUBLIC: string; VAPID_PRIVATE: string; PUSH_SECRET: string }
interface Sub { endpoint: string; p256dh: string; auth: string }

const enc = new TextEncoder();
const b64u = {
  dec: (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)),
  enc: (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
};
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

async function vapidJwt(env: PushEnv, endpoint: string) {
  const pub = b64u.dec(env.VAPID_PUBLIC);
  const key = await crypto.subtle.importKey('jwk', {
    kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE, x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33, 65)), ext: true,
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u.enc(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u.enc(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://scuola-famiglia.pages.dev',
  })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64u.enc(sig)}`;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array | ArrayBuffer, info: Uint8Array, bits: number) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bits));
}

async function encrypt(sub: Sub, payload: string) {
  const uaPub = b64u.dec(sub.p256dh);
  const authSecret = b64u.dec(sub.auth);
  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const asPub = new Uint8Array((await crypto.subtle.exportKey('raw', local.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as EcdhKeyDeriveParams, local.privateKey, 256);
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPub, asPub), 256);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 128);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 96);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(enc.encode(payload), new Uint8Array([2]))));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPub.length;
  return concat(header, asPub, cipher);
}

export const onRequestPost = async ({ request, env }: { request: Request; env: PushEnv }) => {
  if (!env.PUSH_SECRET || request.headers.get('x-push-secret') !== env.PUSH_SECRET) return json({ error: 'no' }, 403);
  const { subs, title, body, tag } = (await request.json().catch(() => ({}))) as { subs?: Sub[]; title?: string; body?: string; tag?: string };
  if (!Array.isArray(subs) || !title) return json({ error: 'richiesta non valida' }, 400);
  const payload = JSON.stringify({ title, body: body ?? '', tag: tag ?? 'classe', url: '/' });
  const results = await Promise.all(subs.slice(0, 500).map(async (s) => {
    try {
      const r = await fetch(s.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `vapid t=${await vapidJwt(env, s.endpoint)}, k=${env.VAPID_PUBLIC}`,
          'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal',
        },
        body: await encrypt(s, payload),
      });
      return r.status;
    } catch { return 0; }
  }));
  return json({ sent: results.filter((x) => x >= 200 && x < 300).length, gone: results.filter((x) => x === 404 || x === 410).length });
};
