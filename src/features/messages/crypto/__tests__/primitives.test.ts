import { webcrypto } from 'node:crypto';
import {
  CHAT_TEXT_MAX,
  GROUP_NAME_MAX,
  SERVER_CIPHERTEXT_MAX,
  SERVER_NAME_CIPHERTEXT_MAX,
  SERVER_WRAPPED_KEY_MAX,
  __forTests,
  decryptGroupName,
  decryptText,
  encryptGroupName,
  encryptText,
  fromBase64,
  generateConversationKey,
  generateKeyPair,
  parsePublicKey,
  publicKeyOf,
  toBase64,
  unwrapKey,
  wrapKey,
} from '../primitives';

// noble legge crypto.getRandomValues a ogni chiamata: se l'ambiente di test non lo ha, si usa quello di Node
if (typeof globalThis.crypto?.getRandomValues !== 'function') {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}

const CONV = '6f1c2b8e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';
const CONV2 = '6f1c2b8e-3a4d-4e5f-8a9b-0c1d2e3f4a5c';
const DEVICE = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d';
const DEVICE2 = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6e';
const ALICE = '00000000-0000-4000-8000-000000000001';
const BOB = '00000000-0000-4000-8000-000000000002';

/** Altera un byte del contenuto base64 dopo il prefisso. */
function tamper(s: string, index: number): string {
  const prefix = s.slice(0, 3);
  const bytes = fromBase64(s.slice(3))!;
  bytes[index] ^= 0x01;
  return prefix + toBase64(bytes);
}

describe('base64', () => {
  it('andata e ritorno, con padding standard', () => {
    for (let n = 0; n < 40; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 0xff);
      const s = toBase64(b);
      expect(s.length % 4).toBe(0);
      expect(Array.from(fromBase64(s)!)).toEqual(Array.from(b));
    }
    expect(toBase64(Uint8Array.of(0xfb, 0xff))).toBe('+/8=');
  });
  it('rifiuta stringhe non base64', () => {
    expect(fromBase64('abc')).toBeNull();
    expect(fromBase64('ab-_')).toBeNull();
    expect(fromBase64('a===')).toBeNull();
  });
  it('chiave pubblica: solo 32 byte', () => {
    expect(parsePublicKey(toBase64(new Uint8Array(32)))).not.toBeNull();
    expect(parsePublicKey(toBase64(new Uint8Array(31)))).toBeNull();
    expect(toBase64(generateKeyPair().publicKey)).toHaveLength(44);
  });
});

describe('wrapKey / unwrapKey', () => {
  const device = generateKeyPair();
  const key = generateConversationKey();

  it('andata e ritorno', () => {
    const w = wrapKey(key, device.publicKey, CONV, 3, DEVICE);
    expect(Array.from(unwrapKey(w, device.privateKey, CONV, 3, DEVICE)!)).toEqual(Array.from(key));
  });

  it('formato: prefisso w1., 32 byte di chiave effimera in testa, sotto i 200 caratteri', () => {
    const w = wrapKey(key, device.publicKey, CONV, 1, DEVICE);
    expect(w.startsWith('w1.')).toBe(true);
    const bytes = fromBase64(w.slice(3))!;
    // eph_pub (32) + nonce (24) + chiave cifrata (32) + tag (16)
    expect(bytes.length).toBe(32 + 24 + 32 + 16);
    expect(bytes.slice(0, 32)).not.toEqual(device.publicKey);
    expect(w.length).toBeLessThanOrEqual(SERVER_WRAPPED_KEY_MAX);
  });

  it('due cifrature della stessa chiave sono diverse (chiave effimera e nonce casuali)', () => {
    expect(wrapKey(key, device.publicKey, CONV, 1, DEVICE)).not.toBe(wrapKey(key, device.publicKey, CONV, 1, DEVICE));
  });

  it('null se cambia un elemento dell\'AAD', () => {
    const w = wrapKey(key, device.publicKey, CONV, 1, DEVICE);
    expect(unwrapKey(w, device.privateKey, CONV2, 1, DEVICE)).toBeNull();
    expect(unwrapKey(w, device.privateKey, CONV, 2, DEVICE)).toBeNull();
    expect(unwrapKey(w, device.privateKey, CONV, 1, DEVICE2)).toBeNull();
  });

  it('null con la chiave privata di un altro dispositivo', () => {
    const w = wrapKey(key, device.publicKey, CONV, 1, DEVICE);
    expect(unwrapKey(w, generateKeyPair().privateKey, CONV, 1, DEVICE)).toBeNull();
  });

  it('null se si altera un byte (chiave effimera, nonce, dati o tag)', () => {
    const w = wrapKey(key, device.publicKey, CONV, 1, DEVICE);
    for (const i of [0, 31, 32, 55, 56, 87, 88, 103]) {
      expect(unwrapKey(tamper(w, i), device.privateKey, CONV, 1, DEVICE)).toBeNull();
    }
  });

  it('null con prefisso sconosciuto o dati troncati', () => {
    const w = wrapKey(key, device.publicKey, CONV, 1, DEVICE);
    expect(unwrapKey('w2.' + w.slice(3), device.privateKey, CONV, 1, DEVICE)).toBeNull();
    expect(unwrapKey(w.slice(3), device.privateKey, CONV, 1, DEVICE)).toBeNull();
    expect(unwrapKey('w1.' + toBase64(fromBase64(w.slice(3))!.slice(0, 80)), device.privateKey, CONV, 1, DEVICE)).toBeNull();
    expect(unwrapKey('w1.%%%', device.privateKey, CONV, 1, DEVICE)).toBeNull();
    expect(unwrapKey('', device.privateKey, CONV, 1, DEVICE)).toBeNull();
  });
});

describe('testo dei messaggi', () => {
  const key = generateConversationKey();
  const samples = ['ciao', 'perché sì? È già così: àèìòù', 'scacco matto 😀👍🏽👨‍👩‍👧', ' spazi ', '"virgolette" \\ e \n a capo'];

  it('andata e ritorno, anche con emoji e lettere accentate', () => {
    for (const t of samples) {
      const c = encryptText(CONV, 2, ALICE, key, t);
      expect(decryptText(CONV, 2, ALICE, key, c)).toBe(t);
    }
  });

  it('prefisso m1. e lunghezza: nonce (24) + JSON { t } + tag (16)', () => {
    const c = encryptText(CONV, 1, ALICE, key, 'ciao');
    expect(c.startsWith('m1.')).toBe(true);
    expect(fromBase64(c.slice(3))!.length).toBe(24 + JSON.stringify({ t: 'ciao' }).length + 16);
  });

  it('due cifrature dello stesso testo sono diverse (nonce casuale)', () => {
    expect(encryptText(CONV, 1, ALICE, key, 'ciao')).not.toBe(encryptText(CONV, 1, ALICE, key, 'ciao'));
  });

  it('null se cambia un elemento dell\'AAD', () => {
    const c = encryptText(CONV, 1, ALICE, key, 'ciao');
    expect(decryptText(CONV2, 1, ALICE, key, c)).toBeNull();
    expect(decryptText(CONV, 2, ALICE, key, c)).toBeNull();
    expect(decryptText(CONV, 1, BOB, key, c)).toBeNull();
  });

  it('null con un\'altra chiave, un byte alterato o un prefisso sconosciuto', () => {
    const c = encryptText(CONV, 1, ALICE, key, 'ciao');
    expect(decryptText(CONV, 1, ALICE, generateConversationKey(), c)).toBeNull();
    for (const i of [0, 23, 24, 30, fromBase64(c.slice(3))!.length - 1]) {
      expect(decryptText(CONV, 1, ALICE, key, tamper(c, i))).toBeNull();
    }
    expect(decryptText(CONV, 1, ALICE, key, 'm2.' + c.slice(3))).toBeNull();
    expect(decryptText(CONV, 1, ALICE, key, c.slice(3))).toBeNull();
    expect(decryptText(CONV, 1, ALICE, key, 'm1.')).toBeNull();
    expect(decryptText(CONV, 1, ALICE, key, 'm1.AAAA')).toBeNull();
  });

  it('il testo non si legge come nome del gruppo e viceversa', () => {
    const c = encryptText(CONV, 1, ALICE, key, 'ciao');
    expect(decryptGroupName(CONV, 1, key, c)).toBeNull();
    const n = encryptGroupName(CONV, 1, key, 'Amici');
    expect(decryptText(CONV, 1, 'name', key, n)).toBeNull();
  });

  it('1000 caratteri, anche solo emoji, stanno sotto i 6000 accettati dal server', () => {
    const letters = 'a'.repeat(CHAT_TEXT_MAX);
    const emoji = '😀'.repeat(CHAT_TEXT_MAX);
    const accents = 'è'.repeat(CHAT_TEXT_MAX);
    for (const t of [letters, emoji, accents]) {
      const c = encryptText(CONV, 1, ALICE, key, t);
      expect(c.length).toBeLessThanOrEqual(SERVER_CIPHERTEXT_MAX);
      expect(decryptText(CONV, 1, ALICE, key, c)).toBe(t);
    }
  });

  it('rifiuta testi vuoti, troppo lunghi o che il server non accetterebbe', () => {
    expect(() => encryptText(CONV, 1, ALICE, key, '')).toThrow('empty_message');
    expect(() => encryptText(CONV, 1, ALICE, key, 'a'.repeat(CHAT_TEXT_MAX + 1))).toThrow('message_too_long');
    // caratteri di controllo: 6 byte ciascuno nel JSON
    expect(() => encryptText(CONV, 1, ALICE, key, '\u0001'.repeat(CHAT_TEXT_MAX))).toThrow('message_too_long');
  });
});

describe('nome del gruppo', () => {
  const key = generateConversationKey();

  it('andata e ritorno, anche con emoji e lettere accentate', () => {
    for (const n of ['Amici', 'Più bèlli 🃏♠️', '😀'.repeat(GROUP_NAME_MAX)]) {
      const c = encryptGroupName(CONV, 4, key, n);
      expect(c.startsWith('m1.')).toBe(true);
      expect(c.length).toBeLessThanOrEqual(SERVER_NAME_CIPHERTEXT_MAX);
      expect(decryptGroupName(CONV, 4, key, c)).toBe(n);
    }
  });

  it('null se cambiano conversazione o versione, con un\'altra chiave o un byte alterato', () => {
    const c = encryptGroupName(CONV, 1, key, 'Amici');
    expect(decryptGroupName(CONV2, 1, key, c)).toBeNull();
    expect(decryptGroupName(CONV, 2, key, c)).toBeNull();
    expect(decryptGroupName(CONV, 1, generateConversationKey(), c)).toBeNull();
    expect(decryptGroupName(CONV, 1, key, tamper(c, 30))).toBeNull();
    expect(decryptGroupName(CONV, 1, key, 'x1.' + c.slice(3))).toBeNull();
  });

  it('rifiuta nomi vuoti o troppo lunghi', () => {
    expect(() => encryptGroupName(CONV, 1, key, '')).toThrow('name_required');
    expect(() => encryptGroupName(CONV, 1, key, 'a'.repeat(GROUP_NAME_MAX + 1))).toThrow('invalid_name');
  });
});

describe('vettore fisso (se cambia il formato, questo test fallisce)', () => {
  /** Byte "casuali" prevedibili, SOLO per questo test: 0, 1, 2, … */
  function counterRng() {
    let next = 0;
    return (n = 32) => Uint8Array.from({ length: n }, () => next++ & 0xff);
  }
  const DEVICE_PRIVATE = Uint8Array.from({ length: 32 }, (_, i) => 0xa0 + i);
  const CONV_KEY = Uint8Array.from({ length: 32 }, (_, i) => 0x10 + i);

  // Calcolati anche con uno script separato che applica la specifica con noble e nonce espliciti
  // (senza managedNonce né questo modulo): i risultati coincidono.
  const EXPECTED_WRAP =
    'w1.j0DFrbaPJWJK5bIU6nZ6bslNgp09e14a0bpvPiE4KF8gISIjJCUmJygpKissLS4vMDEyMzQ1NjeHOtDDbHlYpwoNVz5S8ScEB1P/MD4MfQa467Qtn0HOsV/E2ZYw9DK6VCFvUN7NcDc=';
  const EXPECTED_TEXT = 'm1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXgqimbSP7nS9XwGxU5Y7jE+zbDxxK+tuMWoKfDtTyillIdVtJ';
  const EXPECTED_NAME = 'm1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXgqi8bSP7nytfzCW3vTGQA1Yme96iAZ21oTpHANDaHoFTPA==';

  it('wrapKey', () => {
    const w = __forTests.wrapKeyWith(counterRng(), CONV_KEY, publicKeyOf(DEVICE_PRIVATE), CONV, 7, DEVICE);
    expect(w).toBe(EXPECTED_WRAP);
    expect(Array.from(unwrapKey(EXPECTED_WRAP, DEVICE_PRIVATE, CONV, 7, DEVICE)!)).toEqual(Array.from(CONV_KEY));
  });

  it('encryptText', () => {
    const c = __forTests.encryptTextWith(counterRng(), CONV, 7, ALICE, CONV_KEY, 'Ciao è 😀');
    expect(c).toBe(EXPECTED_TEXT);
    expect(decryptText(CONV, 7, ALICE, CONV_KEY, EXPECTED_TEXT)).toBe('Ciao è 😀');
  });

  it('encryptGroupName', () => {
    const c = __forTests.encryptGroupNameWith(counterRng(), CONV, 7, CONV_KEY, 'Amici 🃏');
    expect(c).toBe(EXPECTED_NAME);
    expect(decryptGroupName(CONV, 7, CONV_KEY, EXPECTED_NAME)).toBe('Amici 🃏');
  });
});

describe('senza TextEncoder/TextDecoder (alternativa per motori JS che non li hanno)', () => {
  afterEach(() => __forTests.useUtf8Fallback(false));

  it('cifrato con l\'alternativa si decifra con TextDecoder e viceversa (emoji, accenti, surrogati soli)', () => {
    const key = generateConversationKey();
    const samples = ['ciao', 'perché È', '😀👍🏽👨‍👩‍👧', '\ud800 solo', 'fine \udc00', '\u0000\u007f\u0080߿ࠀ￿'];
    for (const t of samples) {
      // cifrato con l'alternativa, decifrato con TextDecoder vero (e viceversa)
      __forTests.useUtf8Fallback(true);
      const c1 = encryptText(CONV, 1, ALICE, key, t);
      __forTests.useUtf8Fallback(false);
      const c2 = encryptText(CONV, 1, ALICE, key, t);
      const cp = (s: string | null) => Array.from(s ?? '', (c) => c.codePointAt(0));
      // JSON.stringify scrive i surrogati soli come \ud800 (ASCII): tornano identici
      const expected = cp(t);
      expect(cp(decryptText(CONV, 1, ALICE, key, c1))).toEqual(expected);
      __forTests.useUtf8Fallback(true);
      expect(cp(decryptText(CONV, 1, ALICE, key, c2))).toEqual(expected);
    }
  });

  it('il vettore fisso non cambia', () => {
    __forTests.useUtf8Fallback(true);
    let next = 0;
    const rng = (n = 32) => Uint8Array.from({ length: n }, () => next++ & 0xff);
    const CONV_KEY = Uint8Array.from({ length: 32 }, (_, i) => 0x10 + i);
    expect(__forTests.encryptTextWith(rng, CONV, 7, ALICE, CONV_KEY, 'Ciao è 😀')).toBe(
      'm1.AAECAwQFBgcICQoLDA0ODxAREhMUFRYXgqimbSP7nS9XwGxU5Y7jE+zbDxxK+tuMWoKfDtTyillIdVtJ',
    );
  });
});
