// Entrypoint also runs before npm install on EAS. Use only Node built-ins.
const { build } = require('../eas.json');
const production = build.production.env;
const host = (value) => new URL(value).hostname.toLowerCase().replace(/\.$/, '');
const forbidden = new Set([
  host(production.EXPO_PUBLIC_SUPABASE_URL),
  host(production.EXPO_PUBLIC_API_URL),
  'medical-pos-backend-50047153591.catalystappsail.in',
  'production-medical-backend-1.onrender.com',
]);
function checkPublicKey(env) {
  const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!key || key.startsWith('sb_secret_')) throw Error('Expected a public Supabase key.');
  if (key.startsWith('sb_publishable_')) return;
  const claims = JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64url').toString());
  if (
    claims.role !== 'anon' ||
    (claims.ref && host(env.EXPO_PUBLIC_SUPABASE_URL) !== claims.ref + '.supabase.co')
  )
    throw Error('Expected the matching project anon key.');
}
function checkStage(env) {
  for (const name of ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_URL']) {
    const url = URL.canParse(env[name]) ? new URL(env[name]) : null;
    if (
      !url ||
      !['http:', 'https:'].includes(url.protocol) ||
      url.password ||
      url.username ||
      forbidden.has(host(url))
    )
      throw Error('Missing or unsafe staging target for ' + name);
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '10.0.2.2', '[::1]'].includes(host(url)))
      throw Error('Use HTTPS for hosted staging.');
  }
  if (env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() === production.EXPO_PUBLIC_SUPABASE_ANON_KEY)
    throw Error('Provide the staging project public key.');
  checkPublicKey(env);
}
if (
  require.main === module &&
  (process.env.EXPO_PUBLIC_MEDPOS_STAGE === '1' ||
    ['development', 'preview'].includes(process.env.EAS_BUILD_PROFILE))
)
  checkStage(process.env);
module.exports = { checkStage, checkPublicKey };
