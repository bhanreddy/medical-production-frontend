const { spawnSync } = require('node:child_process');

const env = { ...process.env };
const fallbacks = {
  EXPO_PUBLIC_API_URL: env.EXPO_PUBLIC_API_BASE_URL ?? env.VITE_API_URL,
  EXPO_PUBLIC_SUPABASE_URL: env.VITE_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY,
};

for (const [name, value] of Object.entries(fallbacks)) {
  if (env[name] === undefined && value !== undefined) env[name] = value;
}

if (env.VERCEL_ENV === 'preview' || env.EXPO_PUBLIC_MEDPOS_STAGE === '1') {
  env.EXPO_NO_DOTENV = '1';
  env.EXPO_PUBLIC_MEDPOS_STAGE = '1';
  require('./check-stage.cjs').checkStage(env);
}

const result = spawnSync(
  process.execPath,
  [require.resolve('expo/bin/cli'), 'export', '--clear', '--platform', 'web', ...process.argv.slice(2)],
  { env, stdio: 'inherit' },
);

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
