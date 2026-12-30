# IMS Cross-platform starter

This package preserves the supplied IMS HTML and prepares a shared web/Android/iOS project.

## Current state
- Existing IMS page copied to `www/index.html` without rewriting its application logic.
- PWA manifest, service worker and app icons added.
- Capacitor project configuration and package dependencies added.
- Supabase API/auth traffic is deliberately not cached by the service worker. IMS still requires internet for Supabase data and authentication.

## Prerequisites
- Node.js LTS and npm.
- Android builds: Android Studio + Android SDK.
- iOS builds/signing: macOS + Xcode. Apple App Store distribution also requires Apple Developer enrollment.

## Install dependencies
```bash
npm install
```

## Add native platforms (one time)
```bash
npx cap add android
npx cap add ios
```

If a platform has already been added, do not run its `cap add` command again.

## Copy web files and open native projects
```bash
npm run cap:sync
npm run android
# On macOS only:
npm run ios
```

## Local web/PWA testing
Serve the `www` folder using VS Code Live Server or another local HTTP server. Service workers require HTTPS or localhost.

## Important security notes
- The browser-facing Supabase publishable key is present in the supplied HTML. This is expected only when Supabase Row Level Security (RLS) and least-privilege policies are correctly configured.
- Never place a Supabase secret/service-role key, passwords, or private signing credentials in HTML, JavaScript, this repository, or the app package.
- Before real employee use or store release, review Supabase RLS policies, Auth redirect URLs, allowed origins, and role-based access.
- This starter has not yet been built or tested on a real Android/iOS device.
