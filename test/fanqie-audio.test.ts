import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { deriveSpadeContentKey } from '../server/fanqie/crypto/spade.js';
import { decryptCencMp4 } from '../server/fanqie/audio/cenc.js';
import {
  getAudioStream,
  normalizeAudioRank,
  normalizeAudioTimeline,
  normalizeAudioTimepoint,
  normalizeAudioTones,
} from '../server/fanqie/endpoints/audio.js';
import type { FanqieClient } from '../server/fanqie/upstream/client.js';

function box(type: string, ...children: Buffer[]): Buffer {
  const payload = Buffer.concat(children);
  const out = Buffer.alloc(8 + payload.length);
  out.writeUInt32BE(out.length, 0);
  out.write(type, 4, 'latin1');
  payload.copy(out, 8);
  return out;
}

function fullBox(type: string, version: number, ...rest: Buffer[]): Buffer {
  const flags = Buffer.from([version, 0, 0, 0]);
  return box(type, flags, ...rest);
}

function u32(value: number): Buffer {
  const out = Buffer.alloc(4);
  out.writeUInt32BE(value, 0);
  return out;
}

describe('番茄听书密钥', () => {
  it('从 spade_a 推导 16 字节内容密钥', () => {
    const vectors: Array<[string, string]> = [
      [
        'kbwf80+1N+V9nwHQSp431GWvLeBlqizTYJ0o5FOrHuZhqimysg==',
        '4990a92de837e29e18031a370ab744e6',
      ],
      [
        'l7wZ+1azG8pUsS7NVIcYzWKCGvlWhCrVV5sa1lWsK+NnqC+2tg==',
        '61826b7eceb342a9ad4fd9d7556be625',
      ],
      [
        'nbwTwF23F/5phBHDb4Qjz3KBC/lBtzrJcLI4y2qGEc9dhRWhoQ==',
        '0f7a32fda0f04388ba27cf1d0a95b024',
      ],
    ];
    for (const [spade, expected] of vectors) {
      expect(deriveSpadeContentKey(spade)?.toString('hex')).toBe(expected);
    }
    expect(deriveSpadeContentKey('')).toBeNull();
    expect(deriveSpadeContentKey('not base64 !!')).toBeNull();
  });
});

describe('CENC 解密', () => {
  it('解密样本数据并抹掉 enca/sinf', () => {
    const key = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
    const iv1 = Buffer.from('0102030405060708', 'hex');
    const iv2 = Buffer.from('1112131415161718', 'hex');
    const plain1 = Buffer.from('plain-sample-001');
    const plain2 = Buffer.from('plain-sample-002');
    const encrypt = (plain: Buffer, iv: Buffer): Buffer => {
      const counter = Buffer.alloc(16);
      iv.copy(counter, 0);
      const cipher = crypto.createCipheriv('aes-128-ctr', key, counter);
      return Buffer.concat([cipher.update(plain), cipher.final()]);
    };
    const cipher1 = encrypt(plain1, iv1);
    const cipher2 = encrypt(plain2, iv2);

    const buildMoov = (mdatOffset: number): Buffer => {
      const frma = box('frma', Buffer.from('mp4a', 'latin1'));
      const sinf = box('sinf', frma);
      const enca = box('enca', Buffer.alloc(28), sinf);
      const stsd = fullBox('stsd', 0, u32(1), enca);
      const stsz = fullBox('stsz', 0, u32(0), u32(2), u32(16), u32(16));
      const stsc = fullBox('stsc', 0, u32(1), u32(1), u32(2), u32(1));
      const stco = fullBox('stco', 0, u32(1), u32(mdatOffset));
      const senc = fullBox(
        'senc',
        0,
        u32(2),
        iv1,
        iv2,
      );
      const stbl = box('stbl', stsd, stsz, stsc, stco, senc);
      const minf = box('minf', stbl);
      const mdia = box('mdia', minf);
      const trak = box('trak', mdia);
      return box('moov', trak);
    };

    const mdatPayload = Buffer.concat([cipher1, cipher2]);
    const placeholder = buildMoov(0);
    const mdatOffset = placeholder.length + 8;
    const moov = buildMoov(mdatOffset);
    const mdat = box('mdat', mdatPayload);
    const file = Buffer.concat([moov, mdat]);

    const decrypted = decryptCencMp4(file, key);
    const sampleStart = moov.length + 8;
    expect(
      decrypted.subarray(sampleStart, sampleStart + 16).equals(plain1),
    ).toBe(true);
    expect(
      decrypted.subarray(sampleStart + 16, sampleStart + 32).equals(plain2),
    ).toBe(true);
    // enca -> frma 里的 mp4a；sinf 头改成 free。
    const encaOffset = moov.indexOf(Buffer.from('enca', 'latin1'));
    expect(decrypted.toString('latin1', encaOffset, encaOffset + 4)).toBe(
      'mp4a',
    );
    const sinfOffset = moov.indexOf(Buffer.from('sinf', 'latin1'));
    expect(decrypted.toString('latin1', sinfOffset, sinfOffset + 4)).toBe(
      'free',
    );
  });

  it('没有加密轨时原样返回', () => {
    const file = Buffer.from('0000000866726565', 'hex');
    expect(decryptCencMp4(file, Buffer.alloc(16)).equals(file)).toBe(true);
  });
});

describe('听书音色归一化', () => {
  it('保住 book_infos 里的精确有声书 ID 和关联原著', () => {
    const tones = normalizeAudioTones(
      {
        data: {
          data: {
            req_book_genre_type: 0,
            relate_novel_bookid_str: '7138249318909086727',
            recommend_tone: 96,
            tts_tones: [{ id: 96, title: '升级版', is_multi_tone: true }],
            audio_tones: [{ abook_id: 7219137872413314000, title: '主播：番茄畅听' }],
            book_infos: [
              {
                book_id: '7138249318909086727',
                book_name: '天渊',
                genre: '0',
                is_ebook: '1',
                related_audio_bookids:
                  '[7219137872413314085,7658338111998528537]',
              },
              {
                book_id: '7219137872413314085',
                book_name: '天渊',
                genre: '4',
                book_type: '1',
                author: '番茄畅听',
                related_novel_bookid: '7138249318909086727',
              },
            ],
          },
        },
      },
      '7138249318909086727',
    );
    // 站在原著页面：关联原著就是自己，归一化为空；有声版列表保留。
    expect(tones.relatedNovelId).toBe('');
    expect(tones.audioBookIds).toEqual([
      '7219137872413314085',
      '7658338111998528537',
    ]);
    expect(tones.narratorTones[0]?.id).toBe('7219137872413314085');
    expect(tones.recommendTone).toBe('96');
    expect(tones.ttsTones[0]?.title).toBe('升级版');
  });
});

describe('听书榜', () => {
  it('只保留 genre=4 并带排名', () => {
    const board = normalizeAudioRank(
      {
        data: {
          result: [
            {
              book_id: '100',
              book_name: '听书甲',
              author: '主播甲',
              genre: '4',
              category: '玄幻',
              score: '9.1',
              creation_status: '1',
              thumb_url: 'https://img/1.jpg',
            },
            {
              book_id: '101',
              book_name: '普通书',
              author: '作者',
              genre: '0',
            },
            {
              book_id: '102',
              book_name: '听书乙',
              author: '主播乙',
              genre: 4,
            },
          ],
        },
      },
      1,
      30,
    );
    expect(board.title).toBe('听书榜');
    expect(board.entries.map((entry) => entry.id)).toEqual(['100', '102']);
    expect(board.entries[0]).toMatchObject({
      title: '听书甲',
      isAudio: true,
      position: 31,
      score: '9.1',
    });
    expect(board.hasMore).toBe(false);
    expect(board.nextOffset).toBe(32);
  });
});

describe('听书字幕时间轴', () => {
  it('解析行首毫秒并按时间排序，忽略坏行', () => {
    const timeline = normalizeAudioTimeline({
      data: {
        data: {
          speech_text:
            '[3000,0]<3000,0,0>第二句\n' +
            '[1000,0]<1000,0,0>第一句\n' +
            '坏行\n' +
            '[2000,0]<2000,0,0>   \n',
        },
      },
    });
    expect(timeline.cues).toEqual([
      { startMs: 1000, text: '第一句' },
      { startMs: 3000, text: '第二句' },
    ]);
  });
});

describe('听书段落映射', () => {
  it('解析音频时间到原著段落偏移', () => {
    const timepoint = normalizeAudioTimepoint({
      data: {
        para_match_data: {
          audio_para_match_data: {
            '7138249318909086727': [
              {
                start_time: 0,
                start_para: 0,
                start_para_off: 0,
                end_para: 0,
                end_para_off: 29,
                item_id: 7138249709948241000,
                item_title: '第1章 从天渊禁区归来',
              },
              {
                start_time: 15940,
                start_para: 1,
                start_para_off: 0,
                end_para: 1,
                end_para_off: 25,
                item_title: '第1章 从天渊禁区归来',
              },
            ],
          },
          item_ids: {
            '7138249318909086727': { '0': 7138249709948241000 },
          },
        },
      },
    });
    expect(timepoint.novelBookId).toBe('7138249318909086727');
    expect(timepoint.novelItemTitle).toBe('第1章 从天渊禁区归来');
    expect(timepoint.entries).toHaveLength(2);
    expect(timepoint.entries[1]).toMatchObject({
      startTime: 15940,
      startPara: 1,
      endPara: 1,
      endOff: 25,
    });
  });
});

describe('听书播放信息', () => {
  it('解析 video_model 并推导密钥，不把 URL/密钥带出接口', async () => {
    const spade = 'kbwf80+1N+V9nwHQSp431GWvLeBlqizTYJ0o5FOrHuZhqimysg==';
    const model = {
      status: 10,
      media_type: 'audio',
      video_duration: 712.411,
      video_list: [
        {
          main_url: 'https://cdn.example/audio.m4a',
          video_meta: { vtype: 'm4a', size: 12345 },
          encrypt_info: {
            encrypt: true,
            spade_a: spade,
            encryption_method: 'cenc-aes-ctr',
          },
        },
      ],
    };
    const fake = {
      async json() {
        return {
          data: {
            data: [{ item_id: '100', video_model: JSON.stringify(model) }],
          },
          device: { deviceId: 'd', secretKey: '00'.repeat(16) },
        };
      },
    } as unknown as FanqieClient;
    const stream = await getAudioStream(fake, '200', '100', '0');
    expect(stream.url).toBe('https://cdn.example/audio.m4a');
    expect(stream.duration).toBeCloseTo(712.411);
    expect(stream.size).toBe(12345);
    expect(stream.encrypted).toBe(true);
    expect(stream.keyHex).toBe('4990a92de837e29e18031a370ab744e6');
  });
});
