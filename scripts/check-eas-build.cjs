// EAS runs this before dependency installation. Only use Node built-ins.
const { build } = require('../eas.json');
const { expo } = require('../app.json');
const { checkStage, checkPublicKey } = require('./check-stage.cjs');

function checkBuild(env) {
  const profile = env.EAS_BUILD_PROFILE;
  const production = profile === 'production' || profile === 'production-apk';
  if (!production && !['development', 'preview'].includes(profile))
    throw Error('Choose an EAS release or staging profile.');

  // Do not fall back to account-wide variables from a different application.
  const expected = production ? build.production.env : build[profile].env;
  const required = [
    'EXPO_NO_DOTENV',
    'EXPO_PUBLIC_MEDPOS_STAGE',
    'EXPO_PUBLIC_API_URL',
    'EXPO_PUBLIC_SUPABASE_URL',
    'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  ];
  if (production) required.push('EXPO_PUBLIC_SUPERADMIN_API_URL');
  for (const name of required) {
    if (!expected[name] || expected[name] !== env[name])
      throw Error('Missing or mismatched ' + name + ' for ' + profile + '. Check eas.json.');
  }
  if (env.EXPO_NO_DOTENV !== '1' || env.EXPO_PUBLIC_MEDPOS_STAGE !== (production ? '0' : '1'))
    throw Error('Incorrect dotenv or staging flag in eas.json.');
  if (!production) return checkStage(env);

  for (const name of ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPERADMIN_API_URL']) {
    const url = new URL(env[name]);
    if (url.protocol !== 'https:' || url.username || url.password)
      throw Error('Expected an HTTPS endpoint for ' + name);
  }
  checkPublicKey(env);
  if (env.EAS_BUILD_PLATFORM === 'android') {
    const { client } = require('../' + expo.android.googleServicesFile);
    if (!client.some((c) => c.client_info.android_client_info?.package_name === expo.android.package))
      throw Error('Firebase Android package does not match app.json.');
  }
}

if (require.main === module) checkBuild(process.env);
module.exports = { checkBuild };
