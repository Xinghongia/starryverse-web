import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyImagebedSettings,
  currentImagebedSettings,
  normalizeImagebedBase,
  parseImagebedSettings,
  resetImagebedSettingsForTests,
} from '../server/imagebed-settings.js';

const ENV_KEYS = ['IMGBED_BASE', 'IMGBED_TOKEN', 'IMGBED_UPLOAD_TOKEN'] as const;
let previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  previousEnv = {};
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
    delete process.env[key];
  }
  resetImagebedSettingsForTests();
});

afterEach(() => {
  resetImagebedSettingsForTests();
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
});

describe('图床设置', () => {
  it('规范化地址，去掉结尾斜杠', () => {
    expect(normalizeImagebedBase(' https://img.example.com/ ')).toBe(
      'https://img.example.com',
    );
    expect(normalizeImagebedBase('https://img.example.com/sub/')).toBe(
      'https://img.example.com/sub',
    );
    expect(normalizeImagebedBase('')).toBe('');
    expect(() => normalizeImagebedBase('ftp://img.example.com')).toThrow(
      '只支持',
    );
    expect(() => normalizeImagebedBase('not a url')).toThrow('格式不正确');
  });

  it('没有后台设置时读环境变量，保存后以后台为准', () => {
    process.env.IMGBED_BASE = 'https://env.example.com';
    process.env.IMGBED_TOKEN = 'env-list';
    process.env.IMGBED_UPLOAD_TOKEN = 'env-upload';
    expect(currentImagebedSettings()).toEqual({
      base: 'https://env.example.com',
      listToken: 'env-list',
      uploadToken: 'env-upload',
    });

    applyImagebedSettings({
      base: 'https://admin.example.com/',
      listToken: 'admin-list',
      uploadToken: 'admin-upload',
    });
    expect(currentImagebedSettings()).toEqual({
      base: 'https://admin.example.com',
      listToken: 'admin-list',
      uploadToken: 'admin-upload',
    });
  });

  it('后台提交严格校验坏地址和坏 Token', () => {
    expect(() => parseImagebedSettings(null)).toThrow('格式不正确');
    expect(() => parseImagebedSettings({ base: 'ftp://img' })).toThrow(
      '只支持',
    );
    expect(() => parseImagebedSettings({ listToken: 1 })).toThrow(
      '列表 Token',
    );
    expect(() => parseImagebedSettings({ uploadToken: 2 })).toThrow(
      '上传 Token',
    );
    expect(
      parseImagebedSettings({
        base: 'https://img.example.com/',
        listToken: ' list ',
        uploadToken: ' upload ',
      }),
    ).toEqual({
      base: 'https://img.example.com',
      listToken: 'list',
      uploadToken: 'upload',
    });
  });
});
