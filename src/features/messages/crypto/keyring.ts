/**
 * Chiavi delle conversazioni: cache in memoria, creazione, rotazione dopo un cambio di membri e distribuzione
 * ai dispositivi che non le hanno. Le chiavi in chiaro stanno solo in memoria (mai salvate né scritte nei log).
 */
import * as Crypto from 'expo-crypto';
import { getDevice } from './device';
import {
  errorCode,
  getConversation,
  getConversationKeys,
  getDeviceKeys,
  isMissingFunction,
  pendingConversationKeys,
  rotateConversationKey,
  shareConversationKeys,
  type DeviceKeyRow,
  type WrappedKeyInput,
} from './keyApi';
import {
  decryptGroupName,
  encryptGroupName,
  generateConversationKey,
  parsePublicKey,
  toBase64,
  unwrapKey,
  wrapKey,
} from './primitives';

/** Nome usato per ricifrare un gruppo il cui nome non si riesce a decifrare. */
const FALLBACK_GROUP_NAME = 'Gruppo';
/** Dopo un tentativo andato a vuoto non si riscaricano le chiavi della stessa conversazione per qualche secondo. */
const REFETCH_AFTER_MS = 5000;

/** `<userId>:<conversationId>:<version>` → chiave in chiaro */
const cache = new Map<string, Uint8Array>();
/** `<userId>:<conversationId>` → quando sono state scaricate l'ultima volta */
const fetchedAt = new Map<string, number>();
/** `<userId>:<conversationId>` → download in corso */
const fetching = new Map<string, Promise<void>>();
/**
 * `<conversationId>` → generazione: invalidateConversationKeys la incrementa. Un download partito con una
 * generazione vecchia, se finisce dopo, non scrive né la cache né fetchedAt (non deve bloccare per 5 secondi
 * il download della chiave appena arrivata). `epoch` fa lo stesso per clearKeyCache (uscita dall'account).
 */
const generation = new Map<string, number>();
let epoch = 0;
const genOf = (conversationId: string) => generation.get(conversationId) ?? 0;

const keyId = (userId: string, conversationId: string, version: number) => `${userId}:${conversationId}:${version}`;
const convId = (userId: string, conversationId: string) => `${userId}:${conversationId}`;

function warn(message: string, e: unknown) {
  // solo il codice dell'errore: mai chiavi o dati cifrati
  if (__DEV__ && !isMissingFunction(e)) console.warn(message, errorCode(e));
}

/** Svuota la cache in memoria (uscita dall'account). */
export function clearKeyCache(): void {
  epoch++;
  cache.clear();
  fetchedAt.clear();
  fetching.clear();
  generation.clear();
}

/**
 * Toglie dalla cache le chiavi di una conversazione (per qualsiasi utente collegato su questo telefono) e annulla
 * l'attesa prima del nuovo download: il prossimo getConversationKey riscarica subito. Da chiamare quando arriva
 * in tempo reale una riga nuova di conversation_keys.
 */
export function invalidateConversationKeys(conversationId: string): void {
  generation.set(conversationId, genOf(conversationId) + 1);
  const marker = `:${conversationId}`;
  for (const k of [...cache.keys()]) if (k.includes(marker + ':')) cache.delete(k);
  for (const k of [...fetchedAt.keys()]) if (k.endsWith(marker)) fetchedAt.delete(k);
  // un download già partito potrebbe non vedere la riga nuova: il prossimo ne fa partire un altro
  for (const k of [...fetching.keys()]) if (k.endsWith(marker)) fetching.delete(k);
}

/** Scarica e decifra tutte le versioni della chiave per questo dispositivo. */
function fetchKeys(userId: string, conversationId: string): Promise<void> {
  const id = convId(userId, conversationId);
  const running = fetching.get(id);
  if (running) return running;
  const startGen = genOf(conversationId);
  const startEpoch = epoch;
  const p = (async () => {
    const device = await getDevice(userId);
    const rows = await getConversationKeys(conversationId, device.deviceId);
    // superato da un invalidate (o da un'uscita dall'account) mentre era in corso: non scrive niente
    if (genOf(conversationId) !== startGen || epoch !== startEpoch) return;
    for (const row of rows) {
      const key = unwrapKey(row.wrapped_key, device.privateKey, conversationId, row.key_version, device.deviceId);
      if (key) cache.set(keyId(userId, conversationId, row.key_version), key);
    }
    fetchedAt.set(id, Date.now());
  })().finally(() => {
    if (fetching.get(id) === p) fetching.delete(id);
  });
  fetching.set(id, p);
  return p;
}

/** Chiave di una versione per questo dispositivo (null se non c'è). Cache in memoria. */
export async function getConversationKey(
  userId: string,
  conversationId: string,
  version: number,
): Promise<Uint8Array | null> {
  const k = keyId(userId, conversationId, version);
  const hit = cache.get(k);
  if (hit) return hit;
  // al massimo due giri: se il download atteso è stato superato da un invalidate, se ne fa partire uno nuovo
  for (let round = 0; round < 2; round++) {
    const last = fetchedAt.get(convId(userId, conversationId));
    if (last !== undefined && Date.now() - last <= REFETCH_AFTER_MS) break;
    const startGen = genOf(conversationId);
    try {
      await fetchKeys(userId, conversationId);
    } catch (e) {
      warn('Chat: chiavi non disponibili', e);
      return null;
    }
    if (cache.has(k) || genOf(conversationId) === startGen) break;
  }
  return cache.get(k) ?? null;
}

/**
 * Cifra una chiave per tutti i dispositivi dati. Un dispositivo con chiave pubblica non valida (formato sbagliato,
 * punto di ordine basso rifiutato da X25519…) si salta, senza fermare gli altri. Se è indicato requiredDeviceId
 * (il dispositivo di chi chiama), la sua copia è obbligatoria: senza, l'operazione fallisce.
 */
function wrapForDevices(
  key: Uint8Array,
  devices: Pick<DeviceKeyRow, 'device_id' | 'public_key'>[],
  conversationId: string,
  version: number,
  requiredDeviceId?: string,
): WrappedKeyInput[] {
  const out: WrappedKeyInput[] = [];
  const seen = new Set<string>();
  for (const d of devices) {
    if (seen.has(d.device_id)) continue;
    seen.add(d.device_id);
    try {
      const pub = parsePublicKey(d.public_key);
      if (!pub) continue;
      out.push({ device_id: d.device_id, wrapped_key: wrapKey(key, pub, conversationId, version, d.device_id) });
    } catch {
      // chiave pubblica non utilizzabile: si salta solo questo dispositivo
    }
  }
  if (requiredDeviceId && !out.some((k) => k.device_id === requiredDeviceId)) throw new Error('keys_missing');
  return out;
}

/**
 * Dispositivi di questi utenti, compreso sicuramente questo. Per questo dispositivo si usa la chiave pubblica
 * locale, non quella del server: chi crea o ruota la chiave deve poterla rileggere.
 */
async function devicesOf(userId: string, userIds: string[]) {
  const device = await getDevice(userId);
  const rows = (await getDeviceKeys([...new Set([userId, ...userIds])])).filter(
    (r) => r.device_id !== device.deviceId,
  );
  rows.unshift({ user_id: userId, device_id: device.deviceId, public_key: toBase64(device.publicKey) });
  return { deviceId: device.deviceId, rows };
}

/** Prepara una conversazione nuova: id, chiave v1 cifrata per tutti i dispositivi dei membri, nome cifrato. */
export async function prepareNewConversation(
  userId: string,
  memberIds: string[],
  groupName?: string,
): Promise<{ id: string; keys: WrappedKeyInput[]; nameCiphertext: string | null }> {
  const id = Crypto.randomUUID();
  const key = generateConversationKey();
  const { deviceId, rows } = await devicesOf(userId, memberIds);
  const keys = wrapForDevices(key, rows, id, 1, deviceId);
  const nameCiphertext = groupName !== undefined ? encryptGroupName(id, 1, key, groupName) : null;
  // pronta per i primi messaggi, senza riscaricarla
  cache.set(keyId(userId, id, 1), key);
  return { id, keys, nameCiphertext };
}

/**
 * Se la versione corrente non ha chiave, la crea e la distribuisce (rotate_conversation_key).
 * Gestisce key_already_set ricaricando. Ritorna la chiave corrente o null se non è stato possibile.
 */
export async function ensureCurrentKey(
  userId: string,
  conversationId: string,
): Promise<{ version: number; key: Uint8Array } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const conv = await getConversation(conversationId);
      const version = conv.key_version;

      if (conv.has_key) {
        let key = await getConversationKey(userId, conversationId, version);
        if (!key) {
          // può essere appena arrivata: si riscarica subito una volta
          invalidateConversationKeys(conversationId);
          key = await getConversationKey(userId, conversationId, version);
        }
        // null: la versione ha una chiave ma non ancora per questo dispositivo (arriverà con la distribuzione)
        return key ? { version, key } : null;
      }

      const key = generateConversationKey();
      const { deviceId, rows } = await devicesOf(
        userId,
        conv.members.map((m) => m.user_id),
      );
      const keys = wrapForDevices(key, rows, conversationId, version, deviceId);

      let nameCiphertext: string | null = null;
      if (conv.kind === 'group') {
        let name: string | null = null;
        if (conv.name_ciphertext && conv.name_key_version) {
          const oldKey = await getConversationKey(userId, conversationId, conv.name_key_version);
          if (oldKey) name = decryptGroupName(conversationId, conv.name_key_version, oldKey, conv.name_ciphertext);
        }
        nameCiphertext = encryptGroupName(conversationId, version, key, name ?? FALLBACK_GROUP_NAME);
      }

      await rotateConversationKey(conversationId, version, keys, nameCiphertext);
      cache.set(keyId(userId, conversationId, version), key);
      return { version, key };
    } catch (e) {
      const code = errorCode(e);
      // un altro client ha ruotato prima (o i membri sono cambiati ancora): si ricarica e si riprova
      if (code === 'key_already_set' || code === 'stale_key') {
        invalidateConversationKeys(conversationId);
        continue;
      }
      warn('Chat: chiave della conversazione non pronta', e);
      return null;
    }
  }
  return null;
}

let distributing: Promise<void> | null = null;

async function distribute(userId: string): Promise<void> {
  const pending = await pendingConversationKeys();
  const groups = new Map<string, { conversationId: string; version: number; devices: typeof pending }>();
  for (const row of pending) {
    const g = `${row.conversation_id}:${row.key_version}`;
    const group = groups.get(g) ?? { conversationId: row.conversation_id, version: row.key_version, devices: [] };
    group.devices.push(row);
    groups.set(g, group);
  }
  for (const { conversationId, version, devices } of groups.values()) {
    try {
      // solo se questo dispositivo ha la chiave della versione richiesta
      const key = await getConversationKey(userId, conversationId, version);
      if (!key) continue;
      const keys = wrapForDevices(key, devices, conversationId, version);
      if (keys.length > 0) await shareConversationKeys(conversationId, version, keys);
    } catch (e) {
      warn('Chat: distribuzione delle chiavi non riuscita', e);
    }
  }
}

/** Cifra la chiave corrente per i dispositivi che non ce l'hanno (pending_conversation_keys). Non lancia errori. */
export function distributePendingKeys(userId: string): Promise<void> {
  if (distributing) return distributing;
  distributing = distribute(userId)
    .catch((e) => warn('Chat: distribuzione delle chiavi non riuscita', e))
    .finally(() => {
      distributing = null;
    });
  return distributing;
}
