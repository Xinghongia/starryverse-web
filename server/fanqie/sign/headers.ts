import {
  bytesToHex,
  md5,
  queryParam,
  randomBytes,
} from '../crypto/bytes.js';
import { argusGetSign } from './argus.js';
import { generateXGorgon } from './gorgon.js';
import { ladonEncrypt } from './ladon.js';

const DEFAULT_AID = 1967;
const LICENSE_ID = 1_611_921_764;

export interface SignHeaderOptions {
  enableGorgon?: boolean;
  installIdField16?: string;
  timestamp?: number;
  ladonRandom?: Uint8Array;
}

export interface SignHeaders {
  headers: Array<[string, string]>;
  stubHex: string;
}

export function generateSignHeaders(
  query: string,
  body?: Uint8Array,
  options: SignHeaderOptions = {},
): SignHeaders {
  const timestamp =
    options.timestamp ?? Math.floor(Date.now() / 1000);
  const ladonRandom = options.ladonRandom ?? randomBytes(4);
  // 视频详情/取流用 aid=8662，其余阅读接口是 1967；官方签名按 query 里的
  // aid 取值（fqapp `sign/mod.rs` 的 `aid_from_query`），不能写死。
  const aid = Number.parseInt(queryParam(query, 'aid') ?? '', 10) || DEFAULT_AID;
  const stubHex =
    body && body.length > 0
      ? bytesToHex(md5(Buffer.from(body)))
      : '';

  const headers: Array<[string, string]> = [
    ['x-ss-req-ticket', String(timestamp * 1000)],
    ['x-khronos', String(timestamp)],
    [
      'x-ladon',
      ladonEncrypt(timestamp, LICENSE_ID, aid, ladonRandom),
    ],
    [
      'x-argus',
      argusGetSign({
        queryString: query,
        stubHex,
        timestamp,
        aid,
        licenseId: LICENSE_ID,
        deviceId: queryParam(query, 'device_id'),
        installId: options.installIdField16 ?? '',
      }),
    ],
  ];

  if (stubHex) headers.push(['x-ss-stub', stubHex]);
  if (options.enableGorgon) {
    headers.push(['x-gorgon', generateXGorgon(query)]);
  }

  return { headers, stubHex };
}
