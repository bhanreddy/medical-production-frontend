const test = require('node:test');
const assert = require('node:assert/strict');
const { checkStage } = require('../scripts/check-stage.cjs');
const { build } = require('../eas.json');
const stage = {
  EXPO_PUBLIC_API_URL: 'https://qa.example.test/api',
  EXPO_PUBLIC_SUPABASE_URL: 'https://qa.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_example',
};
test('development and preview use separate environments and reject production targets', () => {
  for (const profile of ['development', 'preview']) {
    assert.equal(build[profile].environment, profile);
    assert.equal(build[profile].env.EXPO_NO_DOTENV, '1');
    assert.equal(build[profile].env.EXPO_PUBLIC_MEDPOS_STAGE, '1');
    if (Object.keys(stage).some((key) => key in build[profile].env)) {
      assert.doesNotThrow(() => checkStage(build[profile].env));
    }
  }
  for (const key of Object.keys(stage)) {
    assert.throws(() => checkStage({ ...stage, [key]: build.production.env[key] }));
    assert.throws(() => checkStage({ ...stage, [key]: undefined }));
  }
  for (const url of [
    'https://production-medical-backend-1.onrender.com/api',
    'https://medical-pos-backend-50047153591.catalystappsail.in/api',
    'https://nexmedapi.nexsyrus.com/api',
  ]) assert.throws(() => checkStage({ ...stage, EXPO_PUBLIC_API_URL: url }));
  assert.doesNotThrow(() => checkStage(stage));
});
test('reject privileged and mismatched staging keys and cleartext remote URLs', () => {
  const key = (role, ref) =>
    'header.' + Buffer.from(JSON.stringify({ role, ref })).toString('base64url') + '.sig';
  for (const bad of ['sb_secret_fake', key('service_role', 'qa'), key('anon', 'other')]) {
    assert.throws(() => checkStage({ ...stage, EXPO_PUBLIC_SUPABASE_ANON_KEY: bad }));
  }
  assert.doesNotThrow(() => checkStage({ ...stage, EXPO_PUBLIC_SUPABASE_ANON_KEY: key('anon', 'qa') }));
  assert.throws(() => checkStage({ ...stage, EXPO_PUBLIC_API_URL: 'http://qa.example.test/api' }));
});
