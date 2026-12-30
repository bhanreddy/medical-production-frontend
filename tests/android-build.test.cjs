const test = require('node:test');
const assert = require('node:assert/strict');
const { build, cli } = require('../eas.json');
const { expo } = require('../app.json');
const { checkBuild } = require('../scripts/check-eas-build.cjs');

const release = {
  ...build.production.env,
  EAS_BUILD_PROFILE: 'production',
  EAS_BUILD_PLATFORM: 'android',
};

test('Android production uses the medical Firebase registration and Expo signing', () => {
  const firebase = require('../' + expo.android.googleServicesFile);
  assert.equal(firebase.project_info.project_id, 'nex-med');
  assert.equal(expo.owner, 'bhan_reddy');
  assert.equal(expo.android.package, 'com.nexsyrus.nexmed');
  assert.equal(cli.appVersionSource, 'remote');
  assert.equal(build.production.autoIncrement, true);
  assert.equal(build.production.credentialsSource, 'remote');
  assert.equal(build.production.distribution, 'store');
  assert.equal(build.production.android.buildType, 'app-bundle');
  assert.equal(release.EXPO_PUBLIC_API_URL, 'https://nexmedapi.nexsyrus.com/api');
  assert.doesNotThrow(() => checkBuild(release));
});

test('internal production APK inherits the store environment', () => {
  const apk = build['production-apk'];
  assert.equal(apk.extends, 'production');
  assert.equal(apk.distribution, 'internal');
  assert.equal(apk.android.buildType, 'apk');
  assert.equal(apk.env, undefined);
  assert.doesNotThrow(() => checkBuild({ ...release, EAS_BUILD_PROFILE: 'production-apk' }));
});

test('release builds reject missing variables and account or dotenv overrides', () => {
  for (const key of Object.keys(build.production.env)) {
    assert.throws(() => checkBuild({ ...release, [key]: undefined }), new RegExp(key));
    assert.throws(() => checkBuild({ ...release, [key]: 'other' }), new RegExp(key));
  }
  assert.throws(() => checkBuild({ ...release, EAS_BUILD_PROFILE: 'base' }));
});

test('staging cannot silently use credentials from a shared Expo account', () => {
  for (const profile of ['development', 'preview']) {
    const env = {
      ...build[profile].env,
      EAS_BUILD_PROFILE: profile,
      EXPO_PUBLIC_API_URL: 'https://other.example.test/api',
      EXPO_PUBLIC_SUPABASE_URL: 'https://other.supabase.co',
      EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_other',
    };
    assert.throws(() => checkBuild(env), /missing or mismatched/i);
  }
});
