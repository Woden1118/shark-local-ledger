import * as Crypto from 'expo-crypto';
import * as db from './db';
interface PrivacyConfig { salt: string; hash: string; recoveryHash: string; }
const KEY = 'privacy.lock.v1';
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const hash = (value: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value);
export function readPrivacy(): PrivacyConfig | null { try { const config = JSON.parse(db.getSetting(KEY)); return config && typeof config.salt === 'string' && typeof config.hash === 'string' && typeof config.recoveryHash === 'string' ? config : null; } catch { return null; } }
export async function verifyPrivacy(value: string, recovery = false): Promise<boolean> {
  const config = readPrivacy(); if (!config) return true;
  const actual = await hash(config.salt + ':' + (recovery ? 'recovery:' + value.replace(/[\s-]/g, '').toLowerCase() : value));
  return actual === (recovery ? config.recoveryHash : config.hash);
}
export async function configurePrivacy(pin: string): Promise<string> {
  if (!/^\d{6}$/.test(pin)) throw new Error('解锁码需要 6 位数字');
  const salt = hex(await Crypto.getRandomBytesAsync(16)); const recovery = hex(await Crypto.getRandomBytesAsync(12));
  db.setSetting(KEY, JSON.stringify({ salt, hash: await hash(salt + ':' + pin), recoveryHash: await hash(salt + ':recovery:' + recovery) }));
  try { db.setSetting('privacy.failures', ''); } catch { /* The lock itself is saved; failure counters are non-critical. */ }
  return recovery;
}
export function disablePrivacy(): void { db.setSetting(KEY, ''); }
