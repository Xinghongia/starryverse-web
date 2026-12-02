import {
  aesCbcDecrypt,
  aesCbcEncrypt,
  base64ToBytes,
  bytesToBase64,
  hexToBytes,
  pkcs7Pad,
  pkcs7Unpad,
  randomBytes,
  sha512,
} from '../crypto/bytes.js';

const TT_FIXED_STRING_B64 =
  'TdTC5rgxYgkOUrPHpnM7pByyRiuCmrWKGWs521cXdST0m69/COjWjSanLjfBqVovHwWlGJKu8pSXMrYqOKrdWA==';
const TT_MAGIC = Buffer.from([0x74, 0x63, 0x05, 0x10, 0x00, 0x00]);

const REGISTER_KEY_MASTER_HEX = 'ac25c67ddd8f38c1b37a2348828e222e';
const REGISTER_KEY_REQUEST_KEY_B64 = 'rCXGfd2POMGzeiNIgo4iLg==';

export function ttEncrypt(
  data: Uint8Array,
  random32?: Uint8Array,
): Buffer {
  const seed = random32
    ? Buffer.from(random32)
    : randomBytes(32);
  const fixed = base64ToBytes(TT_FIXED_STRING_B64);
  const inner = sha512(seed);
  const derived = sha512(Buffer.concat([inner, fixed]));
  const key = derived.subarray(0, 16);
  const iv = derived.subarray(16, 32);

  const hashedData = Buffer.concat([sha512(data), Buffer.from(data)]);
  const padded = pkcs7Pad(hashedData, 16);
  const encrypted = aesCbcEncrypt(padded, key, iv);

  return Buffer.concat([TT_MAGIC, seed, encrypted]);
}

export function decryptRegisterKey(encryptedKeyBase64: string): Buffer {
  const data = base64ToBytes(encryptedKeyBase64);
  if (data.length < 16) {
    throw new Error('registerkey data too short');
  }
  const key = hexToBytes(REGISTER_KEY_MASTER_HEX);
  const iv = data.subarray(0, 16);
  const ciphertext = data.subarray(16);
  if (!ciphertext.length) {
    throw new Error('registerkey ciphertext empty');
  }
  const plaintext = aesCbcDecrypt(ciphertext, key, iv);
  return pkcs7Unpad(plaintext, 16, true);
}

export function reverseHex(deviceId: string): string {
  if (!/^\d+$/.test(deviceId)) {
    throw new Error(`device_id is not numeric: ${deviceId}`);
  }
  const value = BigInt(deviceId);
  if (value >= 1n << 64n) {
    throw new Error(`device_id exceeds u64: ${deviceId}`);
  }
  const hex = value.toString(16).padStart(32, '0');
  const output: string[] = [];
  for (let i = hex.length; i >= 2; i -= 2) {
    output.push(hex[i - 2]! + hex[i - 1]!);
  }
  return output.join('');
}

export function encryptRegisterKeyRequest(
  deviceId: string,
  ivValue?: Uint8Array,
): string {
  const key = base64ToBytes(REGISTER_KEY_REQUEST_KEY_B64);
  if (key.length !== 16) {
    throw new Error(`registerkey request key length ${key.length}`);
  }
  const iv = ivValue ? Buffer.from(ivValue) : randomBytes(16);
  if (iv.length !== 16) {
    throw new Error('registerkey iv must be 16 bytes');
  }
  const raw = hexToBytes(reverseHex(deviceId));
  const padded = pkcs7Pad(raw, 16);
  const encrypted = aesCbcEncrypt(padded, key, iv);
  return bytesToBase64(Buffer.concat([iv, encrypted]));
}
