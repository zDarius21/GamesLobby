/**
 * Primitive della chat cifrata: funzioni pure e sincrone, senza React né rete.
 * Formati (byte per byte) in docs/chat-e2e.md, sezione "Formati". Solo primitive di noble:
 * X25519 (@noble/curves), HKDF-SHA256 (@noble/hashes), XChaCha20-Poly1305 con nonce casuale in testa
 * (managedNonce di @noble/ciphers).
 *
 * Le funzioni che decifrano non lanciano mai: ritornano null se i dati sono alterati, il prefisso è sconosciuto
 * o la chiave è sbagliata. Nessuna chiave finisce in log o messaggi d'errore.
 */
import { decode as decodeArrayBuffer, encode as encodeArrayBuffer } from 'base64-arraybuffer';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { managedNonce, randomBytes } from '@noble/ciphers/utils.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

/** Massimo di caratteri (code point, dopo trim) di un messaggio. */
export const CHAT_TEXT_MAX = 1000;
/** Massimo di caratteri (code point, dopo trim) del nome di un gruppo. */
export const GROUP_NAME_MAX = 40;
/** Lunghezze massime accettate dal server (migrazione 20261212000001_chat.sql). */
export const SERVER_CIPHERTEXT_MAX = 6000;
export const SERVER_NAME_CIPHERTEXT_MAX = 400;
export const SERVER_WRAPPED_KEY_MAX = 200;

const WRAP_PREFIX = 'w1.';
const MESSAGE_PREFIX = 'm1.';
const WRAP_INFO = 'gameslobby/chat/wrap/v1';
const KEY_BYTES = 32;
/** nonce XChaCha (24) + tag Poly1305 (16) */
const NONCE_BYTES = 24;
const TAG_BYTES = 16;
/** chiave pubblica effimera + nonce + chiave cifrata + tag */
const WRAPPED_BYTES = KEY_BYTES + NONCE_BYTES + KEY_BYTES + TAG_BYTES;

/** Sorgente di byte casuali: nell'app sempre quella di noble (crypto.getRandomValues). */
type RandomBytes = typeof randomBytes;

// ---------------------------------------------------------------------------------------------------------------
// Codifiche
// ---------------------------------------------------------------------------------------------------------------

// Il modulo si carica all'avvio dell'app: niente nel corpo del modulo deve poter lanciare. TextEncoder e
// TextDecoder si creano al primo uso e, se il motore JS non li ha, si usano le alternative qui sotto.
let encoder: TextEncoder | null | undefined;
let decoder: TextDecoder | null | undefined;

/** Da stringa a UTF-8. Senza TextEncoder: codifica a mano per code point (surrogati soli → U+FFFD, come TextEncoder). */
function utf8(s: string): Uint8Array {
  if (encoder === undefined) encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  if (encoder) return encoder.encode(s);
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      } else {
        c = 0xfffd;
      }
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      c = 0xfffd;
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
  }
  return Uint8Array.from(out);
}

/**
 * Da UTF-8 a stringa; lancia se i byte non sono UTF-8 valido. Senza TextDecoder usa decodeURIComponent, che è
 * altrettanto rigoroso.
 */
function fromUtf8(bytes: Uint8Array): string {
  if (decoder === undefined) {
    try {
      decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: true }) : null;
    } catch {
      // TextDecoder senza l'opzione fatal
      decoder = null;
    }
  }
  if (decoder) return decoder.decode(bytes);
  let s = '';
  for (const b of bytes) s += '%' + (b < 16 ? '0' : '') + b.toString(16);
  return decodeURIComponent(s);
}

/** Base64 standard, con padding. */
export function toBase64(bytes: Uint8Array): string {
  return encodeArrayBuffer(bytes.slice().buffer);
}

/** Base64 standard con padding; null se la stringa non è base64 valido. */
export function fromBase64(s: string): Uint8Array | null {
  if (typeof s !== 'string' || s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) return null;
  return new Uint8Array(decodeArrayBuffer(s));
}

/** Lunghezza in caratteri come la conta la chat: code point (un'emoji = 1), non unità UTF-16. */
export const charCount = (s: string): number => Array.from(s).length;

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Chiavi
// ---------------------------------------------------------------------------------------------------------------

export interface KeyPair {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

/** Nuova coppia X25519 per un dispositivo. */
export function generateKeyPair(): KeyPair {
  const { secretKey, publicKey } = x25519.keygen();
  return { publicKey, privateKey: secretKey };
}

/** Chiave pubblica di una chiave privata X25519. */
export const publicKeyOf = (privateKey: Uint8Array): Uint8Array => x25519.getPublicKey(privateKey);

/** Nuova chiave simmetrica (32 byte) per una versione di una conversazione. */
export const generateConversationKey = (): Uint8Array => randomBytes(KEY_BYTES);

/** Chiave pubblica in base64 (dal server): null se non sono 32 byte. */
export function parsePublicKey(b64: string): Uint8Array | null {
  const bytes = fromBase64(b64);
  return bytes && bytes.length === KEY_BYTES ? bytes : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Chiave di conversazione cifrata per un dispositivo: "w1." + base64(eph_pub[32] || box)
// ---------------------------------------------------------------------------------------------------------------

const wrapAad = (conversationId: string, version: number, deviceId: string) =>
  utf8(`${conversationId}|${version}|${deviceId}`);

function deriveKek(shared: Uint8Array, ephPub: Uint8Array, devicePub: Uint8Array): Uint8Array {
  return hkdf(sha256, shared, concat(ephPub, devicePub), utf8(WRAP_INFO), KEY_BYTES);
}

function wrapKeyWith(
  rng: RandomBytes,
  convKey: Uint8Array,
  devicePublicKey: Uint8Array,
  conversationId: string,
  version: number,
  deviceId: string,
): string {
  if (convKey.length !== KEY_BYTES || devicePublicKey.length !== KEY_BYTES) throw new Error('invalid_key');
  // coppia effimera nuova a ogni cifratura
  const eph = x25519.keygen(rng(KEY_BYTES));
  const shared = x25519.getSharedSecret(eph.secretKey, devicePublicKey);
  const kek = deriveKek(shared, eph.publicKey, devicePublicKey);
  const box = managedNonce(xchacha20poly1305, rng)(kek, wrapAad(conversationId, version, deviceId)).encrypt(convKey);
  return WRAP_PREFIX + toBase64(concat(eph.publicKey, box));
}

/** Cifra la chiave di una conversazione per un dispositivo. */
export function wrapKey(
  convKey: Uint8Array,
  devicePublicKey: Uint8Array,
  conversationId: string,
  version: number,
  deviceId: string,
): string {
  return wrapKeyWith(randomBytes, convKey, devicePublicKey, conversationId, version, deviceId);
}

/** Decifra la chiave di una conversazione con la chiave privata di questo dispositivo; null se non si può. */
export function unwrapKey(
  wrapped: string,
  devicePrivateKey: Uint8Array,
  conversationId: string,
  version: number,
  deviceId: string,
): Uint8Array | null {
  try {
    if (typeof wrapped !== 'string' || !wrapped.startsWith(WRAP_PREFIX)) return null;
    const bytes = fromBase64(wrapped.slice(WRAP_PREFIX.length));
    if (!bytes || bytes.length !== WRAPPED_BYTES) return null;
    const ephPub = bytes.subarray(0, KEY_BYTES);
    const box = bytes.subarray(KEY_BYTES);
    const devicePub = x25519.getPublicKey(devicePrivateKey);
    const shared = x25519.getSharedSecret(devicePrivateKey, ephPub);
    const kek = deriveKek(shared, ephPub, devicePub);
    const key = managedNonce(xchacha20poly1305)(kek, wrapAad(conversationId, version, deviceId)).decrypt(box);
    return key.length === KEY_BYTES ? key : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Messaggi e nome del gruppo: "m1." + base64(nonce || cifrato), JSON { t } oppure { n }
// ---------------------------------------------------------------------------------------------------------------

function sealJson(rng: RandomBytes, key: Uint8Array, aad: string, value: object): string {
  if (key.length !== KEY_BYTES) throw new Error('invalid_key');
  const box = managedNonce(xchacha20poly1305, rng)(key, utf8(aad)).encrypt(utf8(JSON.stringify(value)));
  return MESSAGE_PREFIX + toBase64(box);
}

function openJson(key: Uint8Array, aad: string, ciphertext: string): unknown {
  try {
    if (typeof ciphertext !== 'string' || !ciphertext.startsWith(MESSAGE_PREFIX)) return null;
    const bytes = fromBase64(ciphertext.slice(MESSAGE_PREFIX.length));
    if (!bytes || bytes.length < NONCE_BYTES + TAG_BYTES) return null;
    const plain = managedNonce(xchacha20poly1305)(key, utf8(aad)).decrypt(bytes);
    return JSON.parse(fromUtf8(plain));
  } catch {
    return null;
  }
}

const textAad = (conversationId: string, version: number, senderId: string) =>
  `${conversationId}|${version}|${senderId}`;
const nameAad = (conversationId: string, version: number) => `${conversationId}|${version}|name`;

function encryptTextWith(
  rng: RandomBytes,
  conversationId: string,
  version: number,
  senderId: string,
  key: Uint8Array,
  text: string,
): string {
  const n = charCount(text);
  if (n < 1) throw new Error('empty_message');
  if (n > CHAT_TEXT_MAX) throw new Error('message_too_long');
  const out = sealJson(rng, key, textAad(conversationId, version, senderId), { t: text });
  // caratteri di controllo (\u0000…) diventano 6 byte nel JSON: il server non accetterebbe il messaggio
  if (out.length > SERVER_CIPHERTEXT_MAX) throw new Error('message_too_long');
  return out;
}

/** Cifra il testo di un messaggio (1–1000 caratteri; il trim lo fa chi chiama). */
export function encryptText(
  conversationId: string,
  version: number,
  senderId: string,
  key: Uint8Array,
  text: string,
): string {
  return encryptTextWith(randomBytes, conversationId, version, senderId, key, text);
}

/** Testo di un messaggio; null se non si decifra. */
export function decryptText(
  conversationId: string,
  version: number,
  senderId: string,
  key: Uint8Array,
  ciphertext: string,
): string | null {
  const v = openJson(key, textAad(conversationId, version, senderId), ciphertext);
  return v && typeof v === 'object' && typeof (v as { t?: unknown }).t === 'string' ? (v as { t: string }).t : null;
}

function encryptGroupNameWith(
  rng: RandomBytes,
  conversationId: string,
  version: number,
  key: Uint8Array,
  name: string,
): string {
  const n = charCount(name);
  if (n < 1) throw new Error('name_required');
  if (n > GROUP_NAME_MAX) throw new Error('invalid_name');
  const out = sealJson(rng, key, nameAad(conversationId, version), { n: name });
  if (out.length > SERVER_NAME_CIPHERTEXT_MAX) throw new Error('invalid_name');
  return out;
}

/** Cifra il nome di un gruppo (1–40 caratteri; il trim lo fa chi chiama). */
export function encryptGroupName(conversationId: string, version: number, key: Uint8Array, name: string): string {
  return encryptGroupNameWith(randomBytes, conversationId, version, key, name);
}

/** Nome del gruppo; null se non si decifra. */
export function decryptGroupName(
  conversationId: string,
  version: number,
  key: Uint8Array,
  ciphertext: string,
): string | null {
  const v = openJson(key, nameAad(conversationId, version), ciphertext);
  return v && typeof v === 'object' && typeof (v as { n?: unknown }).n === 'string' ? (v as { n: string }).n : null;
}

/**
 * Solo per i test: le stesse funzioni con la sorgente casuale iniettata, per il vettore fisso.
 * Non è esportato da index.ts: l'app usa sempre nonce e chiavi effimere casuali.
 */
export const __forTests = {
  wrapKeyWith,
  encryptTextWith,
  encryptGroupNameWith,
  /** Simula un motore JS senza TextEncoder/TextDecoder (true) o torna a quelli veri (false). */
  useUtf8Fallback(on: boolean) {
    encoder = on ? null : undefined;
    decoder = on ? null : undefined;
  },
};
