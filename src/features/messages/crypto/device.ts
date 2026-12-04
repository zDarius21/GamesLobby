/**
 * Dispositivo della chat cifrata: id e chiave privata X25519 in SecureStore (`chat.device.<userId>`), chiave
 * pubblica sul server. La chiave privata resta solo qui e in memoria: mai in log, AsyncStorage o errori.
 */
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { errorCode, registerDeviceKey, removeDeviceKey } from './keyApi';
import { fromBase64, generateKeyPair, publicKeyOf, toBase64 } from './primitives';

export interface ChatDevice {
  deviceId: string;
  privateKey: Uint8Array;
  publicKey: Uint8Array;
}

const storeKey = (userId: string) => `chat.device.${userId}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Dispositivi già caricati in questa sessione dell'app, per utente. */
const loaded = new Map<string, ChatDevice>();
/** ensureDevice in corso, per utente: due chiamate insieme condividono la stessa promessa. */
const inFlight = new Map<string, Promise<ChatDevice>>();

async function readStored(userId: string): Promise<ChatDevice | null> {
  const raw = await SecureStore.getItemAsync(storeKey(userId));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { deviceId?: unknown; privateKey?: unknown };
    if (typeof v.deviceId !== 'string' || !UUID.test(v.deviceId) || typeof v.privateKey !== 'string') return null;
    const privateKey = fromBase64(v.privateKey);
    if (!privateKey || privateKey.length !== 32) return null;
    return { deviceId: v.deviceId, privateKey, publicKey: publicKeyOf(privateKey) };
  } catch {
    return null;
  }
}

async function createAndStore(userId: string): Promise<ChatDevice> {
  const { publicKey, privateKey } = generateKeyPair();
  const device: ChatDevice = { deviceId: Crypto.randomUUID(), privateKey, publicKey };
  await SecureStore.setItemAsync(
    storeKey(userId),
    JSON.stringify({ deviceId: device.deviceId, privateKey: toBase64(privateKey) }),
  );
  return device;
}

async function loadAndRegister(userId: string): Promise<ChatDevice> {
  let device = (await readStored(userId)) ?? (await createAndStore(userId));
  try {
    await registerDeviceKey(device.deviceId, toBase64(device.publicKey));
  } catch (e) {
    // id già usato da un altro account (praticamente impossibile con uuid casuali): dispositivo nuovo
    if (errorCode(e) !== 'device_taken') throw e;
    device = await createAndStore(userId);
    await registerDeviceKey(device.deviceId, toBase64(device.publicKey));
  }
  loaded.set(userId, device);
  return device;
}

/** Crea (la prima volta) o recupera il dispositivo e registra la chiave pubblica sul server. */
export async function ensureDevice(userId: string): Promise<{ deviceId: string }> {
  const device = await ensureDeviceFull(userId);
  return { deviceId: device.deviceId };
}

/** Come ensureDevice, ma con le chiavi: solo per il modulo crypto (non esportata da index.ts). */
export function ensureDeviceFull(userId: string): Promise<ChatDevice> {
  const running = inFlight.get(userId);
  if (running) return running;
  const p = loadAndRegister(userId).finally(() => inFlight.delete(userId));
  inFlight.set(userId, p);
  return p;
}

/** Dispositivo già registrato in questa sessione, altrimenti lo registra ora. */
export function getDevice(userId: string): Promise<ChatDevice> {
  const device = loaded.get(userId);
  return device ? Promise.resolve(device) : ensureDeviceFull(userId);
}

/**
 * All'uscita dall'account: cancella subito la chiave dal telefono, poi toglie il dispositivo dal server.
 * Gli errori del server si ignorano (il dispositivo rimasto sul server sparisce col limite di 5).
 */
export async function forgetDevice(userId: string): Promise<void> {
  await inFlight.get(userId)?.catch(() => undefined);
  loaded.delete(userId);
  let deviceId: string | null = null;
  try {
    deviceId = (await readStored(userId))?.deviceId ?? null;
  } catch {
    // SecureStore illeggibile: si prova comunque a cancellare la voce
  }
  await SecureStore.deleteItemAsync(storeKey(userId)).catch(() => undefined);
  if (deviceId) await removeDeviceKey(deviceId).catch(() => undefined);
}
