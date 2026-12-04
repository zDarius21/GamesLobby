import { randomUUID, webcrypto } from 'node:crypto';

// noble legge crypto.getRandomValues a ogni chiamata: se l'ambiente di test non lo ha, si usa quello di Node
if (typeof globalThis.crypto?.getRandomValues !== 'function') {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}

type KeyApi = typeof import('../keyApi');
type Keyring = typeof import('../keyring');
type Device = typeof import('../device');
type Primitives = typeof import('../primitives');

const ME = '00000000-0000-4000-8000-00000000000a';
const BOB = '00000000-0000-4000-8000-00000000000b';
const CARLA = '00000000-0000-4000-8000-00000000000c';
const CONV = '11111111-1111-4111-8111-111111111111';
const CONV_B = '22222222-2222-4222-8222-222222222222';
const CONV_C = '33333333-3333-4333-8333-333333333333';

let store: Map<string, string>;
let secure: { getItemAsync: jest.Mock; setItemAsync: jest.Mock; deleteItemAsync: jest.Mock };
let api: jest.Mocked<KeyApi>;
let keyring: Keyring;
let device: Device;
let P: Primitives;

/** Un dispositivo finto di un altro utente, con la sua coppia di chiavi. */
function otherDevice(userId: string) {
  const kp = P.generateKeyPair();
  return {
    row: { user_id: userId, device_id: randomUUID(), public_key: P.toBase64(kp.publicKey) },
    privateKey: kp.privateKey,
  };
}

/** Dati del dispositivo di questo telefono, letti dal SecureStore finto. */
function myDevice() {
  const raw = JSON.parse(store.get(`chat.device.${ME}`)!) as { deviceId: string; privateKey: string };
  const privateKey = P.fromBase64(raw.privateKey)!;
  return { deviceId: raw.deviceId, privateKey, publicKey: P.publicKeyOf(privateKey) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  jest.resetModules();
  store = new Map();
  secure = {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    deleteItemAsync: jest.fn(async (k: string) => {
      store.delete(k);
    }),
  };
  jest.doMock('expo-secure-store', () => secure);
  jest.doMock('expo-crypto', () => ({ randomUUID: () => randomUUID() }));
  jest.doMock('../keyApi', () => ({
    registerDeviceKey: jest.fn(async () => undefined),
    removeDeviceKey: jest.fn(async () => undefined),
    getDeviceKeys: jest.fn(async () => []),
    getConversationKeys: jest.fn(async () => []),
    getConversation: jest.fn(),
    rotateConversationKey: jest.fn(async () => undefined),
    pendingConversationKeys: jest.fn(async () => []),
    shareConversationKeys: jest.fn(async () => undefined),
    errorCode: (e: unknown) => (e instanceof Error ? e.message : ''),
    isMissingFunction: () => false,
  }));
  api = require('../keyApi');
  keyring = require('../keyring');
  device = require('../device');
  P = require('../primitives');
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('prepareNewConversation', () => {
  it('cifra la chiave per tutti i dispositivi dei membri e per il proprio', async () => {
    await device.ensureDevice(ME);
    const me = myDevice();
    const bob1 = otherDevice(BOB);
    const bob2 = otherDevice(BOB);
    const carla = otherDevice(CARLA);
    api.getDeviceKeys.mockResolvedValue([bob1.row, bob2.row, carla.row]);

    const res = await keyring.prepareNewConversation(ME, [BOB, CARLA], 'Amici');

    expect(api.getDeviceKeys).toHaveBeenCalledWith([ME, BOB, CARLA]);
    expect(res.keys.map((k) => k.device_id).sort()).toEqual(
      [me.deviceId, bob1.row.device_id, bob2.row.device_id, carla.row.device_id].sort(),
    );
    const key = P.unwrapKey(res.keys.find((k) => k.device_id === me.deviceId)!.wrapped_key, me.privateKey, res.id, 1, me.deviceId)!;
    expect(key).not.toBeNull();
    for (const d of [bob1, bob2, carla]) {
      const w = res.keys.find((k) => k.device_id === d.row.device_id)!.wrapped_key;
      expect(Array.from(P.unwrapKey(w, d.privateKey, res.id, 1, d.row.device_id)!)).toEqual(Array.from(key));
    }
    expect(P.decryptGroupName(res.id, 1, key, res.nameCiphertext!)).toBe('Amici');
    // la chiave è già in cache: niente download
    expect(await keyring.getConversationKey(ME, res.id, 1)).toEqual(key);
    expect(api.getConversationKeys).not.toHaveBeenCalled();
  });

  it('salta solo i dispositivi con chiave pubblica non valida', async () => {
    await device.ensureDevice(ME);
    const bob = otherDevice(BOB);
    const malformed = { user_id: CARLA, device_id: randomUUID(), public_key: 'non-base64' };
    // 32 byte a zero: punto di ordine basso, getSharedSecret lo rifiuta
    const lowOrder = { user_id: CARLA, device_id: randomUUID(), public_key: P.toBase64(new Uint8Array(32)) };
    api.getDeviceKeys.mockResolvedValue([malformed, lowOrder, bob.row]);

    const res = await keyring.prepareNewConversation(ME, [BOB, CARLA]);

    expect(res.keys.map((k) => k.device_id).sort()).toEqual([myDevice().deviceId, bob.row.device_id].sort());
    expect(res.nameCiphertext).toBeNull();
  });

  it('fallisce se non riesce a cifrare per il proprio dispositivo', async () => {
    await device.ensureDevice(ME);
    const mine = myDevice().deviceId;
    api.getDeviceKeys.mockResolvedValue([otherDevice(BOB).row]);
    const real = P.wrapKey;
    jest.spyOn(P, 'wrapKey').mockImplementation((...args: Parameters<typeof real>) => {
      if (args[4] === mine) throw new Error('boom');
      return real(...args);
    });
    await expect(keyring.prepareNewConversation(ME, [BOB])).rejects.toThrow('keys_missing');
  });
});

describe('ensureCurrentKey', () => {
  /** Gruppo con nome cifrato con la chiave v1, che questo dispositivo ha. */
  async function groupNeedingRotation() {
    await device.ensureDevice(ME);
    const me = myDevice();
    const bob = otherDevice(BOB);
    const oldKey = P.generateConversationKey();
    api.getConversationKeys.mockResolvedValue([
      { key_version: 1, wrapped_key: P.wrapKey(oldKey, me.publicKey, CONV, 1, me.deviceId) },
    ]);
    api.getDeviceKeys.mockResolvedValue([bob.row]);
    const conv = {
      id: CONV,
      kind: 'group' as const,
      name_ciphertext: P.encryptGroupName(CONV, 1, oldKey, 'Amici'),
      name_key_version: 1,
      key_version: 2,
      has_key: false,
      created_by: ME,
      my_role: 'admin' as const,
      muted: false,
      members: [ME, BOB].map((user_id) => ({
        user_id,
        username: null,
        avatar_url: null,
        role: 'member' as const,
        joined_at: '',
      })),
    };
    api.getConversation.mockResolvedValue(conv);
    return { me, bob, conv };
  }

  it('senza has_key ruota: versione corrente, chiavi per tutti i dispositivi, nome ricifrato', async () => {
    const { me, bob } = await groupNeedingRotation();

    const res = await keyring.ensureCurrentKey(ME, CONV);

    expect(res?.version).toBe(2);
    expect(api.rotateConversationKey).toHaveBeenCalledTimes(1);
    const [conv, version, keys, name] = api.rotateConversationKey.mock.calls[0];
    expect([conv, version]).toEqual([CONV, 2]);
    expect(keys.map((k) => k.device_id).sort()).toEqual([me.deviceId, bob.row.device_id].sort());
    for (const [id, priv] of [
      [me.deviceId, me.privateKey],
      [bob.row.device_id, bob.privateKey],
    ] as const) {
      const w = keys.find((k) => k.device_id === id)!.wrapped_key;
      expect(Array.from(P.unwrapKey(w, priv, CONV, 2, id)!)).toEqual(Array.from(res!.key));
    }
    expect(P.decryptGroupName(CONV, 2, res!.key, name!)).toBe('Amici');
  });

  it('con key_already_set riprova e usa la chiave arrivata dal server', async () => {
    const { me, conv } = await groupNeedingRotation();
    const serverKey = P.generateConversationKey();
    api.rotateConversationKey.mockRejectedValueOnce(new Error('key_already_set'));
    api.getConversation.mockResolvedValueOnce(conv).mockResolvedValueOnce({ ...conv, has_key: true });
    api.getConversationKeys.mockResolvedValue([
      { key_version: 2, wrapped_key: P.wrapKey(serverKey, me.publicKey, CONV, 2, me.deviceId) },
    ]);

    const res = await keyring.ensureCurrentKey(ME, CONV);

    expect(api.rotateConversationKey).toHaveBeenCalledTimes(1);
    expect(res?.version).toBe(2);
    expect(Array.from(res!.key)).toEqual(Array.from(serverKey));
  });

  it('dopo 3 key_already_set ritorna null', async () => {
    await groupNeedingRotation();
    api.rotateConversationKey.mockRejectedValue(new Error('key_already_set'));

    expect(await keyring.ensureCurrentKey(ME, CONV)).toBeNull();
    expect(api.rotateConversationKey).toHaveBeenCalledTimes(3);
  });

  it('con has_key ma senza la chiave per questo dispositivo ritorna null senza ruotare', async () => {
    const { conv } = await groupNeedingRotation();
    api.getConversation.mockResolvedValue({ ...conv, has_key: true });
    api.getConversationKeys.mockResolvedValue([]);

    expect(await keyring.ensureCurrentKey(ME, CONV)).toBeNull();
    expect(api.rotateConversationKey).not.toHaveBeenCalled();
  });
});

describe('distributePendingKeys', () => {
  async function setup() {
    await device.ensureDevice(ME);
    const me = myDevice();
    const keyA = P.generateConversationKey();
    const keyC = P.generateConversationKey();
    // questo dispositivo ha A v1 e C v1, non B v3
    api.getConversationKeys.mockImplementation(async (conv: string) => {
      if (conv === CONV) return [{ key_version: 1, wrapped_key: P.wrapKey(keyA, me.publicKey, CONV, 1, me.deviceId) }];
      if (conv === CONV_C) return [{ key_version: 1, wrapped_key: P.wrapKey(keyC, me.publicKey, CONV_C, 1, me.deviceId) }];
      return [];
    });
    const d1 = otherDevice(BOB);
    const d2 = otherDevice(CARLA);
    const d3 = otherDevice(BOB);
    const d4 = otherDevice(CARLA);
    const row = (conversation_id: string, key_version: number, d: ReturnType<typeof otherDevice>) => ({
      conversation_id,
      key_version,
      ...d.row,
    });
    api.pendingConversationKeys.mockResolvedValue([
      row(CONV, 1, d1),
      row(CONV_B, 3, d3),
      row(CONV, 1, d2),
      row(CONV_C, 1, d4),
    ]);
    return { keyA, keyC, d1, d2, d4 };
  }

  it('condivide solo le versioni che questo dispositivo ha, una chiamata per conversazione', async () => {
    const { keyA, d1, d2, d4 } = await setup();

    await keyring.distributePendingKeys(ME);

    expect(api.shareConversationKeys).toHaveBeenCalledTimes(2);
    const calls = new Map(api.shareConversationKeys.mock.calls.map((c) => [c[0], c]));
    expect(calls.has(CONV_B)).toBe(false);
    const [, versionA, keysA] = calls.get(CONV)!;
    expect(versionA).toBe(1);
    expect(keysA.map((k) => k.device_id).sort()).toEqual([d1.row.device_id, d2.row.device_id].sort());
    const w = keysA.find((k) => k.device_id === d1.row.device_id)!.wrapped_key;
    expect(Array.from(P.unwrapKey(w, d1.privateKey, CONV, 1, d1.row.device_id)!)).toEqual(Array.from(keyA));
    expect(calls.get(CONV_C)![2].map((k) => k.device_id)).toEqual([d4.row.device_id]);
  });

  it('non lancia se il server dà errore', async () => {
    await setup();
    api.shareConversationKeys.mockRejectedValueOnce(new Error('stale_key'));
    await expect(keyring.distributePendingKeys(ME)).resolves.toBeUndefined();
    // l'errore sulla prima conversazione non ferma la seconda
    expect(api.shareConversationKeys).toHaveBeenCalledTimes(2);

    api.pendingConversationKeys.mockRejectedValueOnce(new Error('network'));
    await expect(keyring.distributePendingKeys(ME)).resolves.toBeUndefined();
  });

  it('due chiamate contemporanee fanno un solo giro', async () => {
    await setup();
    const a = keyring.distributePendingKeys(ME);
    const b = keyring.distributePendingKeys(ME);
    expect(b).toBe(a);
    await Promise.all([a, b]);
    expect(api.pendingConversationKeys).toHaveBeenCalledTimes(1);
    expect(api.shareConversationKeys).toHaveBeenCalledTimes(2);
  });
});

describe('invalidateConversationKeys', () => {
  it('forza il nuovo download, senza aspettare i 5 secondi', async () => {
    await device.ensureDevice(ME);
    const me = myDevice();
    expect(await keyring.getConversationKey(ME, CONV, 2)).toBeNull();
    expect(api.getConversationKeys).toHaveBeenCalledTimes(1);

    // arriva la chiave v2: senza invalidare, entro 5 secondi non si riscarica
    const key = P.generateConversationKey();
    api.getConversationKeys.mockResolvedValue([
      { key_version: 2, wrapped_key: P.wrapKey(key, me.publicKey, CONV, 2, me.deviceId) },
    ]);
    expect(await keyring.getConversationKey(ME, CONV, 2)).toBeNull();
    expect(api.getConversationKeys).toHaveBeenCalledTimes(1);

    keyring.invalidateConversationKeys(CONV);
    expect(Array.from((await keyring.getConversationKey(ME, CONV, 2))!)).toEqual(Array.from(key));
    expect(api.getConversationKeys).toHaveBeenCalledTimes(2);
  });

  it('un download partito prima di invalidate e finito dopo non blocca quello nuovo', async () => {
    await device.ensureDevice(ME);
    const me = myDevice();
    const key = P.generateConversationKey();
    // il primo download resta in sospeso finché non lo sblocchiamo, e risponde senza la chiave v2
    let releaseOld!: () => void;
    api.getConversationKeys.mockImplementationOnce(
      () => new Promise((resolve) => (releaseOld = () => resolve([]))),
    );
    const first = keyring.getConversationKey(ME, CONV, 2);
    await flush();

    // arriva la riga nuova: invalidate, poi il nuovo download trova la chiave
    keyring.invalidateConversationKeys(CONV);
    api.getConversationKeys.mockResolvedValue([
      { key_version: 2, wrapped_key: P.wrapKey(key, me.publicKey, CONV, 2, me.deviceId) },
    ]);
    const second = keyring.getConversationKey(ME, CONV, 2);
    expect(Array.from((await second)!)).toEqual(Array.from(key));

    // il vecchio finisce dopo: non deve scrivere niente né bloccare
    releaseOld();
    // chi aspettava il vecchio download riceve comunque la chiave (riscarica una volta)
    expect(Array.from((await first)!)).toEqual(Array.from(key));
    keyring.invalidateConversationKeys(CONV);
    api.getConversationKeys.mockClear();
    expect(await keyring.getConversationKey(ME, CONV, 2)).not.toBeNull();
    expect(api.getConversationKeys).toHaveBeenCalledTimes(1);
  });

  it('il download annullato non scrive nella cache la risposta vecchia', async () => {
    await device.ensureDevice(ME);
    const me = myDevice();
    const stale = P.generateConversationKey();
    let releaseOld!: () => void;
    api.getConversationKeys.mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          (releaseOld = () =>
            resolve([{ key_version: 1, wrapped_key: P.wrapKey(stale, me.publicKey, CONV, 1, me.deviceId) }])),
        ),
    );
    const pending = keyring.getConversationKey(ME, CONV, 1);
    await flush();
    keyring.invalidateConversationKeys(CONV);
    // dopo l'invalidate il server non ha più quella chiave (es. dispositivo tolto)
    api.getConversationKeys.mockResolvedValue([]);
    releaseOld();
    expect(await pending).toBeNull();
    expect(await keyring.getConversationKey(ME, CONV, 1)).toBeNull();
  });

  it('toglie dalla cache solo le chiavi di quella conversazione', async () => {
    await device.ensureDevice(ME);
    api.getDeviceKeys.mockResolvedValue([]);
    const a = await keyring.prepareNewConversation(ME, [BOB]);
    const b = await keyring.prepareNewConversation(ME, [BOB]);
    keyring.invalidateConversationKeys(a.id);
    expect(await keyring.getConversationKey(ME, b.id, 1)).not.toBeNull();
    expect(api.getConversationKeys).not.toHaveBeenCalled();
    expect(await keyring.getConversationKey(ME, a.id, 1)).toBeNull();
    expect(api.getConversationKeys).toHaveBeenCalledWith(a.id, myDevice().deviceId);
  });
});

describe('device', () => {
  it('due ensureDevice contemporanee creano un solo dispositivo', async () => {
    const [a, b] = await Promise.all([device.ensureDevice(ME), device.ensureDevice(ME)]);
    expect(a.deviceId).toBe(b.deviceId);
    expect(secure.setItemAsync).toHaveBeenCalledTimes(1);
    expect(api.registerDeviceKey).toHaveBeenCalledTimes(1);
    const [id, pub] = api.registerDeviceKey.mock.calls[0];
    expect(id).toBe(a.deviceId);
    expect(pub).toBe(P.toBase64(myDevice().publicKey));
    // la chiamata successiva riusa la chiave salvata e registra di nuovo
    expect((await device.ensureDevice(ME)).deviceId).toBe(a.deviceId);
    expect(secure.setItemAsync).toHaveBeenCalledTimes(1);
    expect(api.registerDeviceKey).toHaveBeenCalledTimes(2);
  });

  it('forgetDevice cancella SecureStore anche se remove_device_key fallisce', async () => {
    const { deviceId } = await device.ensureDevice(ME);
    api.removeDeviceKey.mockRejectedValue(new Error('network'));
    await expect(device.forgetDevice(ME)).resolves.toBeUndefined();
    expect(store.has(`chat.device.${ME}`)).toBe(false);
    expect(api.removeDeviceKey).toHaveBeenCalledWith(deviceId);
  });

  it('forgetDevice cancella SecureStore anche se remove_device_key non risponde', async () => {
    await device.ensureDevice(ME);
    api.removeDeviceKey.mockReturnValue(new Promise<void>(() => undefined));
    void device.forgetDevice(ME);
    await flush();
    expect(store.has(`chat.device.${ME}`)).toBe(false);
    expect(api.removeDeviceKey).toHaveBeenCalledTimes(1);
  });
});
