import { DevicePool, getDevicePool } from './device/pool.js';
import { FanqieClient } from './upstream/client.js';

let client: FanqieClient | null = null;
let pool: DevicePool | null = null;

export function getFanqiePool(): DevicePool {
  pool ??= getDevicePool();
  return pool;
}

export function getFanqieClient(): FanqieClient {
  if (!client) client = new FanqieClient(getFanqiePool());
  return client;
}
