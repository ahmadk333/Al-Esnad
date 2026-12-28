# Al Esnad Transportation — Desktop (.EXE) & Mobile (.APK) Installer Guide
# دليل تثبيت برنامج الإسناد على الكمبيوتر (.EXE) والجوال (.APK)

This project now includes ready-to-use packaging files so you can build true standalone installers for **Windows PC (`.exe`)**, **macOS (`.dmg`)**, **Android (`.apk`)**, and **iOS** on your own computer.

---

## 1. Windows PC Installer (`.exe`) — Electron

### What you need once
- **Node.js (LTS)** installed on your Windows PC: https://nodejs.org

### How to build
1. Download / export this project folder to your PC (e.g., via GitHub or ZIP download).
2. Double-click **`scripts\build-windows-exe.bat`** (or run in terminal):
   ```bash
   npm install
   npm run build
   npm install --no-save electron electron-builder
   npx electron-builder --config electron/electron-builder.json --win
   ```
3. When finished, open the **`release/`** folder:
   - **`Al Esnad Transportation Setup ...exe`** — Standard Windows installer (adds Desktop & Start Menu shortcuts, supports English & Arabic installer).
   - **`Al-Esnad-Transportation-Portable-...exe`** — Runs directly without installation (you can copy it onto a USB drive).

### Features in the Desktop App
- Opens in its own native window (no Chrome address bar or tabs).
- Runs fully offline from an internal local server (`http://127.0.0.1:4173`) so your logo, Arabic/English UI, local data, and offline Firestore cache all work reliably.
- Native **Print (`Ctrl+P`)** menu for invoices, vouchers, payslips, and reports.

> **Google Sign-In note:** Email/password login works immediately in the `.exe`. If you also want **Continue with Google** inside the desktop `.exe`, add `127.0.0.1` to **Firebase Console → Authentication → Settings → Authorized domains**.

---

## 2. Android Mobile App (`.apk`) — Capacitor

### What you need once
- **Node.js (LTS)** — https://nodejs.org
- **Android Studio** — https://developer.android.com/studio

### How to build
1. Download / export this project folder to your PC.
2. Double-click **`scripts\build-android-apk.bat`** (or run in terminal):
   ```bash
   npm install
   npm run build
   npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
   npx cap add android
   npx cap sync android
   npx cap open android
   ```
3. In Android Studio, wait for Gradle sync to finish, then click:
   **Build → Build Bundle(s) / APK(s) → Build APK(s)**
4. Copy the generated `.apk` (`android/app/build/outputs/apk/debug/app-debug.apk`) to your phone and install it.

> **App icon tip:** In Android Studio, right-click `app` → **New → Image Asset** and select `public/pwa-512x512.png` to apply the Al Esnad Transportation logo as the Android launcher icon.

---

## 3. macOS (`.dmg`) & iPhone (`.ipa`)

- **macOS Desktop:** On a Mac, run:
  ```bash
  npm install && npm run build
  npm install --no-save electron electron-builder
  npx electron-builder --config electron/electron-builder.json --mac
  ```
- **iPhone / iPad:** On a Mac with Xcode, run:
  ```bash
  npm install && npm run build
  npm install --no-save @capacitor/core @capacitor/cli @capacitor/ios
  npx cap add ios && npx cap sync ios && npx cap open ios
  ```

---

## Quick Alternative (No Local Build Tools)
If you do not want to install Node.js or Android Studio:
1. Publish this app in AI Studio to get its live URL.
2. Visit **https://www.pwabuilder.com**, paste the published URL, and download ready-built **Windows** and **Android** installer packages.
