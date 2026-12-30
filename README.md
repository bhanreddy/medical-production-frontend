# MedPOS for Android, iOS and Expo Web

This Expo Router app is the shared frontend for web, Android and iOS. Edit the React Native screens here for all three targets. Installation, development, release exports and the default test suite run from this directory alone.

The former web repository now hosts this entire app. The archived Vite checkout is optional comparison material. The frontend verification workflow runs from this repository root without a sibling backend checkout.

## Run locally

Use Node 20.19 or later, npm, and a development build for native testing. Android needs an SDK and a device or emulator. iOS needs macOS, Xcode and a device or simulator.

```sh
npm ci
cp .env.example .env
```

Fill in the new file with development values. Keep an existing configured file if you already have one.

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Backend base URL such as `http://localhost:5001/api`. Web defaults to the same origin under `/api`. Android emulator requests to localhost use `10.0.2.2`. Use a reachable host on a physical device. |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL for authentication and password recovery. |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Public anon key for the same project. Keep privileged keys out of the client. |
| `EXPO_PUBLIC_SUPERADMIN_API_URL` | SuperAdmin origin for festival posters. Omit it locally to disable posters. |

Restart Metro when changing environment values. Start one target at a time.

```sh
npm run web
npm run android
npm run ios
```

Native dependencies include MMKV, camera, secure storage, local authentication and native printing. Rebuild the native development client after changing those dependencies or the Expo plugins. The app supports portrait and landscape orientations.

## Routing and access

- `app/` contains the route tree. `src/workspace/Shell.tsx` applies role checks, clinic switching and responsive navigation. Shared fields, tables, calendars, dialogs and animations live in `src/workspace/ui.tsx`.
- The primary links are `/billing/new`, `/billing`, `/customers` and `/purchases/new`. Older links to `/pos`, `/sales`, `/patients` and `/purchases/add` redirect to those screens in order. Existing detail links remain available.
- Super admins can open the administration area and enter or exit a clinic. Changing clinics clears the previous query cache and cart. The backend enforces access for each request.
- Browser sessions use tab storage or persistent storage according to Remember me. On native builds, the PIN is stored per user in SecureStore. Test PIN and biometric unlock on a development build.
- Configure the auth provider to allow the recovery URL generated for `/reset-password`. Native links use the `medical-pos` scheme. Payment callbacks use `/payment-return` or `/settings/billing`. A callback carries an order ID through login or unlock. Only successful backend verification confirms payment.
- POS reports use UTC dates and UTC day boundaries on all three platforms. Billing continues to use the local business day. Batch creation sends MRP to the purchase API. Its schema has no separate selling price field.

## Owner management and employee self-service

Use the matching API build and its full migration ledger. Verify that it exposes `/api/owner/*`, `/api/employee/*`, `POST /api/sales/recover` and `POST /api/owner/finance/reconcile`. Set `EXPO_PUBLIC_API_URL` to the API root ending in `/api`. Sign in through the existing authentication flow. The backend resolves the organization and checks permissions.

- Owners can open **Owner workspace** in the POS sidebar or **Owner** on the phone dock. The overview is at `/owner`. On phones, **More** opens the full menu. **Medical POS** returns to the store.
- For immediate sign-in, choose **Employees → Add employee → Login method → Create login with password**. **Invite by email** requires the employee to finish setup from the invitation.
- If an existing employee shows **Login incomplete**, open **Edit employee → Create login with password**. Check the login email and enter a new password twice. This keeps the employee ID and branch assignments. The original password was never saved.
- Use **Businesses & branches → Manage → Select** to save a default branch. Filters on individual screens change the current view. The signed-in POS clinic stays the same.
- Link an active employee record to the user's account for self-service. Receptionists and hospital-only staff open **My day** at `/employee`. Linked medical staff can use **My workspace** or **My day** from the POS. Existing POS accounts without an employee profile retain their store routes.
- Assignment choices follow the backend role allowlist in `src/domain/ownerTypes.ts`. Version `6584623` rejects `INVENTORY_CLERK` and `SUPERVISOR` as medical assignment roles, so the forms omit them.
- Owner screens and forms live in [src/workspace/owner](src/workspace/owner). Currency inputs accept rupees with up to two decimal places. Payroll requests use integer paise. Check-in and checkout use the server clock.

### Data and release considerations

- Dashboard payroll totals cover the current month across the organization. Pending leave counts are organization-wide. Branch filters apply to expenses and payroll liabilities. Cash collections are clinic-wide and cash salary payments are business-wide.
- Hospital revenue and clinical counters are unavailable in this API version. Consolidated profit includes hospital expenses and medical revenue. When there are multiple medical businesses, select one for its revenue report. The unfiltered API repeats the combined figure for each medical business.
- All 17 reports support JSON, CSV, XLSX and PDF. The server limits report sizes and includes only the first 200 returned rows in a report PDF. Payslips use separate PDF endpoints.
- Alerts are internal. Automatic statutory calculations, outbound messaging, receptionist queues and doctor consultations are outside this API version. Employee password reset delivery depends on server configuration.

## Verify a change

```sh
npm run test:all
npm run build:web
npm run build:all -- --output-dir dist-all
```

`npm run test:all` runs TypeScript, unit tests, the stored POS route check, an isolated Expo Web export and desktop and phone browser checks for the POS, Owner and employee screens. Use `npm run test:owner` to repeat the last two runs against that fixture export. Rebuild it after edits with `node scripts/build-comparison.cjs --expo-only`. The export under `.expo/paired/expo` uses synthetic settings. Keep it out of deployments.

The browser suite uses Playwright Core and an installed Chrome browser. Set `CHROME_CHANNEL` to another installed Playwright channel if needed. It serves the exported site on loopback, intercepts API calls with synthetic records, and checks routing, role redirects, several viewport sizes and selected workflows. `QA_LOGIN=1` exercises the sign-in form against a mocked Supabase token endpoint. Use fixture values for the export when running this option. Add `QA_PHONE=1` to run the full route list with a 390 px touch viewport. `QA_SHOTS=/tmp/medpos-shots` saves screenshots. For focused checks, set `QA_PATHS=/dashboard,/inventory` and optionally `QA_ACTIONS=1`.

For isolated Android testing, use a clean copy with only these entries in its `.env` and no inherited Expo environment overrides.

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.2.2:8196/api
EXPO_PUBLIC_SUPABASE_URL=http://10.0.2.2:8196
EXPO_PUBLIC_SUPABASE_ANON_KEY=fixture
```

Run `node scripts/fixtures.cjs` on the host and start fresh Metro and Android processes in that copy. Use `qa@example.test` and a dummy password. Look for requests to `/auth/v1/token` and `/auth/me` in the fixture terminal. The fixture serves a small, in-memory dataset. It does not simulate durable storage or a payment provider.

## Optional legacy comparison

`npm run test:comparison` compares the original POS routes with an archived Vite checkout. Set `WEB_REFERENCE` to that checkout's path after installing its dependencies. The Owner and employee routes live only in this Expo app.

## Android production

Run these commands from the Expo frontend. The project is [@bhan_reddy/medical-pos-mobile](https://expo.dev/accounts/bhan_reddy/projects/medical-pos-mobile). Its Android package `com.nexsyrus.nexmed` matches the `nex-med` Firebase client in `google-services.json`. Android installs it separately from the older `com.medpos.app` package.

```sh
eas whoami
eas project:info
eas build --platform android --profile production
```

The production profile creates a signed Play Store AAB. To create a signed, directly installable APK with **live data**, run `eas build --platform android --profile production-apk`. Both profiles use the Expo-managed keystore and increment the remote Android version code. Change the user-facing version in `app.json` for a new release. Keep the signing key backed up securely.

`npm ci` applies the [Reanimated 4.1.7 patch](patches/react-native-reanimated+4.1.7.patch). It links the Worklets library through Android Prefab for each architecture and build type. When upgrading Reanimated, check whether the upstream CMake configuration already uses Prefab and verify a fresh Android release build.

Edit public release values in `build.production.env` in `eas.json`. The APK inherits them. EAS may report duplicate account variables for another application. Profile values take precedence. Both builds disable dotenv and check the effective endpoints, public key and staging flag before installing dependencies. Keep private keys, signing passwords and service account files out of this configuration.

The mobile and web clients use `https://nexmedapi.nexsyrus.com/api`. Check that `GET /api/auth/access` returns 401 without a session and a workplace list with a valid session. A 404 indicates an incompatible API. Older Catalyst builds accepted employee details while ignoring passwords. Rebuild the mobile app after changing its API URL.

The build commands do not submit a release. The optional submission profile targets a Google Play internal draft and requires separate Play credentials. The Firebase Android client file cannot authorize a submission.

## Release checks

Before a staging build, set `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in the corresponding `build.development.env` or `build.preview.env` in `eas.json`. Both profiles fail until independent staging values are supplied. The pre-install check rejects missing settings, known production hosts and privileged keys. For a local staging export, set the same three variables and `EXPO_PUBLIC_MEDPOS_STAGE=1`, then run `node scripts/check-stage.cjs` and `npm run build:web`. A Vercel preview also runs the check automatically. Keep the API and Auth projects paired.

For an ARM64 Android debug build use a disposable copy with the Android SDK and JDK installed. Run `npx expo prebuild --platform android --no-install` followed by `npm run android:qa`. Start Metro with the same staging variables and install the resulting debug APK on the test emulator. The build command leaves connected devices alone.

Checkout saves a pending request key on the device before submitting. If confirmation is interrupted, reopen New invoice in the same store and account and choose **Check previous sale**. A confirmed sale opens the original invoice. A cancelled request cannot subsequently create a sale. When switching devices or clearing site data, check the sales register for the original invoice before entering it again.

Cloudflare Workers runs `npm run build` and serves `dist/` with Expo Router handling page routes. Vercel runs `npm run build:web` and serves the same output. Set `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` before building. Existing deployments can supply `VITE_API_URL`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as fallbacks. Verify hard refreshes on nested clinic, admin, owner and employee URLs. Native bundle exports check JavaScript packaging. Build and run each native client before release.

Compare seeded records at phone, tablet and desktop widths. Test owner and employee accounts separately. Check dark mode, reduced motion, keyboard and touch input. Test a real barcode, biometric prompt, password reset link, printer and payment sandbox on the intended devices. Route checks and mocked requests cannot establish pixel equality or end-to-end provider behavior.

Private — All rights reserved.
