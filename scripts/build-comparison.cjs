// Keep both sets of synthetic QA bundles separate from release builds.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const frontend = path.resolve(__dirname, '..');
const root = path.join(frontend, '.expo/paired');
function build(cwd, entry, args, vars) {
  const script = path.join(cwd, 'node_modules', entry);
  if (!fs.existsSync(script)) throw Error('Run npm ci in ' + cwd + ' first.');
  const child = spawnSync(process.execPath, [script, ...args], {
    cwd,
    env: { ...process.env, CI: '1', ...vars },
    stdio: 'inherit',
  });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
}
if (!process.argv.includes('--expo-only')) {
  if (!process.env.WEB_REFERENCE) throw Error('Set WEB_REFERENCE to an archived Vite checkout.');
  build(path.resolve(process.env.WEB_REFERENCE), 'vite/bin/vite.js', ['build', '--outDir', path.join(root, 'web')], {
    VITE_SUPABASE_URL: 'https://example.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'fixture',
    VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY: 'fixture',
    VITE_API_URL: 'http://127.0.0.1:8833/api',
    VITE_SUPERADMIN_API_URL: 'http://127.0.0.1:8833/api',
    VITE_PHONEPE_RETURN_PATH: '/payment-return',
    VITE_QUERY_DEVTOOLS: 'false',
  });
}
build(
  frontend,
  'expo/bin/cli',
  ['export', '--clear', '--platform', 'web', '--output-dir', path.join(root, 'expo'), '--max-workers', '4'],
  {
    EXPO_NO_DOTENV: '1',
    EXPO_NO_TELEMETRY: '1',
    EXPO_OFFLINE: '1',
    EXPO_PUBLIC_API_URL: 'http://10.0.2.2:8196/api',
    EXPO_PUBLIC_SUPABASE_URL: 'http://10.0.2.2:8196',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'fixture',
  },
);
