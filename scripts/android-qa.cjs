// Build the ARM64 debug APK in an Expo prebuild. Never start Metro or install to connected devices.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const cwd = path.join(root, 'android');
const env = { ...process.env, NODE_ENV: 'development', EXPO_NO_DOTENV: '1' };
const gradle = path.join(cwd, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
if (!fs.existsSync(gradle)) {
  throw Error('Generate the Android project with npx expo prebuild --platform android first.');
}
const build = (task) =>
  execFileSync(gradle, [task, '-PreactNativeArchitectures=arm64-v8a', '--max-workers', '3'], {
    cwd,
    env,
    stdio: 'inherit',
  });
// Reanimated 4.1 looks in CMake's compatibility directory. Some Gradle builds
// publish libworklets.so only in Prefab. Use the current variant's own output.
build(':react-native-worklets:prefabDebugPackage');
const inter = path.join(root, 'node_modules/react-native-worklets/android/build/intermediates');
const output = path.join(inter, 'cmake/debug/obj/arm64-v8a/libworklets.so');
const prefab = path.join(
  inter,
  'prefab_package/debug/prefab/modules/worklets/libs/android.arm64-v8a/libworklets.so',
);
if (!fs.existsSync(output)) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.symlinkSync(path.relative(path.dirname(output), fs.realpathSync(prefab)), output);
}
build(':app:assembleDebug');
