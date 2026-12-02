import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fanqieConfig } from '../config.js';
import { FanqieError, errorMessage } from '../errors.js';
import { registerDevice, type RegisteredDevice } from './register.js';

export interface FanqieDevice extends RegisteredDevice {
  status: 'active' | 'disabled';
}

interface DeviceFile {
  version: 1;
  devices: FanqieDevice[];
  updatedAt: string;
}

export const FANQIE_MAX_POOL_SIZE = 5;

function isDevice(value: unknown): value is FanqieDevice {
  if (!value || typeof value !== 'object') return false;
  const device = value as Partial<FanqieDevice>;
  return (
    typeof device.deviceId === 'string' &&
    typeof device.installId === 'string' &&
    typeof device.secretKey === 'string'
  );
}

export class DevicePool {
  private readonly filePath: string;
  private readonly targetSize: number;
  private devices: FanqieDevice[] = [];
  private loaded = false;
  private loading: Promise<void> | null = null;
  private registration: Promise<void> | null = null;
  private readonly replacements = new Map<string, Promise<FanqieDevice>>();

  constructor(
    filePath = fanqieConfig.deviceFile,
    targetSize = fanqieConfig.deviceCount,
  ) {
    this.filePath = filePath;
    this.targetSize = Math.max(1, Math.min(targetSize, FANQIE_MAX_POOL_SIZE));
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const raw = await fs.readFile(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DeviceFile>;
        this.devices = Array.isArray(parsed.devices)
          ? parsed.devices.filter(isDevice)
          : [];
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'ENOENT') {
          const backup = `${this.filePath}.corrupt-${Date.now()}`;
          await fs
            .rename(this.filePath, backup)
            .catch(() => undefined);
          console.warn(
            `fanqie device pool unreadable (${errorMessage(error)}), moved to ${backup}`,
          );
        }
        this.devices = [];
      } finally {
        this.loaded = true;
        this.loading = null;
      }
    })();
    return this.loading;
  }

  private async save(): Promise<void> {
    const payload: DeviceFile = {
      version: 1,
      devices: this.devices,
      updatedAt: new Date().toISOString(),
    };
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(payload, null, 2), {
      mode: 0o600,
    });
    await fs.rename(temporary, this.filePath);
  }

  private async ensureDevices(): Promise<void> {
    await this.load();
    if (this.devices.some((device) => device.secretKey)) return;
    if (this.registration) {
      await this.registration;
      return;
    }

    this.registration = (async () => {
      const failures: string[] = [];
      for (let index = 0; index < this.targetSize; index += 1) {
        try {
          const device = await registerDevice();
          this.devices.push({ ...device, status: 'active' });
          await this.save();
        } catch (error) {
          failures.push(errorMessage(error));
          console.warn(`fanqie device registration ${index + 1} failed: ${errorMessage(error)}`);
        }
        if (index < this.targetSize - 1) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
      if (!this.devices.some((device) => device.secretKey)) {
        throw new FanqieError(
          `device pool is empty; registration failed: ${failures.join('; ') || 'unknown error'}`,
          { code: 'device_pool_empty', status: 503 },
        );
      }
    })();

    try {
      await this.registration;
    } finally {
      this.registration = null;
    }
  }

  async getDevice(): Promise<FanqieDevice> {
    await this.ensureDevices();
    const usable = this.devices
      .filter((device) => device.secretKey && device.status !== 'disabled')
      .sort((a, b) => a.lastUsed.localeCompare(b.lastUsed));
    const device = usable[0];
    if (!device) {
      throw new FanqieError('device pool has no usable device', {
        code: 'device_pool_empty',
        status: 503,
      });
    }
    device.lastUsed = new Date().toISOString();
    device.useCount += 1;
    await this.save().catch(() => undefined);
    return device;
  }

  async replaceFailed(deviceId: string): Promise<FanqieDevice> {
    const pending = this.replacements.get(deviceId);
    if (pending) return pending;
    const task = (async () => {
      const replacement = await registerDevice();
      const next: FanqieDevice = { ...replacement, status: 'active' };
      const index = this.devices.findIndex(
        (device) => device.deviceId === deviceId,
      );
      if (index >= 0) {
        this.devices[index] = next;
      } else if (this.devices.length < FANQIE_MAX_POOL_SIZE) {
        this.devices.push(next);
      } else {
        this.devices[0] = next;
      }
      await this.save();
      return next;
    })();
    this.replacements.set(deviceId, task);
    try {
      return await task;
    } finally {
      this.replacements.delete(deviceId);
    }
  }

  /** 只读快照，供后台查看；调用方不得把 secretKey 返回给前端。 */
  async listDevices(): Promise<FanqieDevice[]> {
    await this.load();
    return this.devices.map((device) => ({ ...device }));
  }

  async status(): Promise<{ devices: number; usable: number }> {
    await this.load();
    return {
      devices: this.devices.length,
      usable: this.devices.filter((device) => device.secretKey).length,
    };
  }
}

let defaultPool: DevicePool | null = null;

export function getDevicePool(): DevicePool {
  defaultPool ??= new DevicePool();
  return defaultPool;
}
