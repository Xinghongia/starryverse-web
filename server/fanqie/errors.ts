export class FanqieError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      retryable?: boolean;
      cause?: unknown;
    } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'FanqieError';
    this.status = options.status ?? 502;
    this.code = options.code ?? 'fanqie_error';
    this.retryable = options.retryable ?? false;
  }
}

export class DeviceRejectedError extends FanqieError {
  readonly deviceId: string;

  constructor(deviceId: string, message = 'upstream rejected the device') {
    super(message, { status: 502, code: 'device_rejected', retryable: false });
    this.name = 'DeviceRejectedError';
    this.deviceId = deviceId;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
