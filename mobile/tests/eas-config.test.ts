import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { resolveApiBaseUrl } from '../src/lib/env.ts';

const APP_JSON_PATH = fileURLToPath(new URL('../app.json', import.meta.url));
const EAS_JSON_PATH = fileURLToPath(new URL('../eas.json', import.meta.url));

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path, 'utf8')) as Record<string, unknown>;
}

describe('EAS Build configuration invariants', () => {
  it('configures package identifiers, backup hardening, and least-privilege Android permissions', () => {
    const appJson = readJson(APP_JSON_PATH);
    const expo = appJson.expo as Record<string, unknown>;
    const ios = expo.ios as Record<string, unknown>;
    const android = expo.android as Record<string, unknown>;
    const plugins = expo.plugins as Array<string | [string, Record<string, unknown>]>;

    assert.equal(android.package, 'com.givemepic.mobile');
    assert.equal(ios.bundleIdentifier, 'com.givemepic.mobile');
    assert.equal(android.allowBackup, false);

    const blocked = android.blockedPermissions as string[];
    assert.ok(blocked.includes('android.permission.RECORD_AUDIO'));
    assert.ok(blocked.includes('android.permission.READ_MEDIA_IMAGES'));
    assert.ok(blocked.includes('android.permission.READ_MEDIA_VIDEO'));

    const cameraPlugin = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-camera') as
      | [string, Record<string, unknown>]
      | undefined;
    assert.ok(cameraPlugin);
    assert.equal(cameraPlugin[1].recordAudioAndroid, false);
    assert.equal(cameraPlugin[1].barcodeScannerEnabled, false);

    const pickerPlugin = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-image-picker') as
      | [string, Record<string, unknown>]
      | undefined;
    assert.ok(pickerPlugin);
    assert.equal(pickerPlugin[1].microphonePermission, false);
  });

  it('defines internal APK preview and AAB production profiles with valid HTTPS API URLs', () => {
    const easJson = readJson(EAS_JSON_PATH);
    const build = easJson.build as Record<string, Record<string, unknown>>;

    const preview = build.preview;
    assert.equal(preview.distribution, 'internal');
    assert.equal((preview.android as Record<string, unknown>).buildType, 'apk');

    const prod = build.production;
    assert.equal((prod.android as Record<string, unknown>).buildType, 'app-bundle');

    for (const profile of [preview, prod]) {
      const env = profile.env as Record<string, string>;
      const resolved = resolveApiBaseUrl({ envUrl: env.EXPO_PUBLIC_API_URL, isDev: false });
      assert.ok(resolved.url?.startsWith('https://'));
      assert.equal(resolved.warning, null);
    }
  });

  it('rejects malformed, localhost, credentialed, or query-bearing HTTPS URLs in production', () => {
    for (const bad of [
      'https://',
      'https://localhost:8080',
      'https://127.0.0.1:8080',
      'https://user:pass@give-me-pic.onrender.com',
      'https://give-me-pic.onrender.com?foo=bar',
      'https://give-me-pic.onrender.com#frag',
    ]) {
      assert.throws(() => resolveApiBaseUrl({ envUrl: bad, isDev: false }), /EXPO_PUBLIC_API_URL/);
    }
  });
});
