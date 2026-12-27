# Quick Start Guide - Mobile App Conversion

Your Assignify app is now ready to become a mobile app! Here's what you need to do:

## 🚀 3-Step Quick Start

### Step 1: Firebase Setup (5 minutes)

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Create a new project: "Assignify"
3. Enable these services:
   - **Authentication** → Sign-in method → Enable Email/Password
   - **Firestore Database** → Create database → Start in test mode
   - **Cloud Messaging** → Copy your Server key and VAPID key

4. Get your Firebase config:
   - Project Settings → General → Your apps → Add web app
   - Copy all the config values

5. Create `.env` file:
   ```bash
   cp .env.example .env
   ```
   Paste your Firebase config values into `.env`

### Step 2: Build & Test (2 minutes)

```bash
# Install dependencies (if not done)
npm install

# Build the app
npm run build

# Sync to mobile platforms
npm run cap:sync
```

### Step 3: Run on Device

**For Android:**
```bash
npm run cap:android
# Android Studio will open → Click Run ▶️
```

**For iOS (macOS only):**
```bash
npm run cap:ios
# Xcode will open → Click Run ▶️
```

## ✅ What Works Now

- ✅ **Firebase Authentication** - Sign up/login with email
- ✅ **Cloud Database** - All assignments stored in Firestore
- ✅ **Offline Support** - Works without internet, syncs when connected
- ✅ **Real-time Sync** - Changes appear instantly across devices
- ✅ **Push Notifications** - Smart reminders (after deploying Cloud Functions)

## 🔔 Enable Push Notifications

To get notifications working:

1. **Deploy Cloud Functions:**
   ```bash
   cd functions
   npm install
   cd ..
   firebase deploy --only functions
   ```

2. **Grant notification permissions** when the app asks

3. **Test:** Create an assignment due in 1 hour → You'll get reminders!

## 📱 What's Different from Web Version?

| Feature | Web Version | Mobile Version |
|---------|------------|----------------|
| Database | SQLite (local) | Firestore (cloud) |
| Auth | JWT tokens | Firebase Auth |
| Notifications | Email only | Push notifications |
| Offline | No | Yes (syncs later) |
| Multi-device | No | Yes (syncs across devices) |

## 🐛 Troubleshooting

**"Firebase config not found"**
→ Check `.env` file exists and has all values

**"Build failed"**
→ Run `npm run build` first, then `npm run cap:sync`

**"Notifications not working"**
→ Deploy Cloud Functions: `firebase deploy --only functions`

**"Can't open Android Studio"**
→ Install Android Studio first, then run `npm run cap:android`

## 📚 Need More Help?

- **Detailed Setup:** See [MOBILE_SETUP.md](./MOBILE_SETUP.md)
- **Full Guide:** See [README-MOBILE.md](./README-MOBILE.md)

## 🎉 You're Done!

Your app is now a mobile app! Test it, customize it, and publish it to the app stores!

---

**Next:** Follow [MOBILE_SETUP.md](./MOBILE_SETUP.md) for:
- App icons and splash screens
- App Store publishing
- Advanced configuration
