# Assignify - Mobile App

Your assignment reminder app is now ready to become a native mobile app! 🎉

## What's Been Done

✅ **Capacitor Integration** - Mobile app wrapper for iOS/Android  
✅ **Firebase Backend** - Replaced SQLite with Firestore (cloud database)  
✅ **Firebase Authentication** - Secure email/password auth  
✅ **Push Notifications** - Smart reminders via Firebase Cloud Messaging  
✅ **Offline Support** - Data syncs when you reconnect  
✅ **Real-time Updates** - Changes sync instantly across devices  

## Quick Start

### 1. Set Up Firebase

1. Create a Firebase project at [console.firebase.google.com](https://console.firebase.google.com)
2. Enable:
   - **Authentication** → Email/Password
   - **Firestore Database** → Start in test mode
   - **Cloud Messaging** → Get VAPID key for web
3. Copy your Firebase config to `.env` file:
   ```bash
   cp .env.example .env
   # Edit .env with your Firebase credentials
   ```

### 2. Build & Run

```bash
# Install dependencies
npm install

# Build web app
npm run build

# Sync to mobile platforms
npm run cap:sync

# Open in IDE
npm run cap:android  # For Android
npm run cap:ios      # For iOS (macOS only)
```

### 3. Deploy Cloud Functions (for notifications)

```bash
cd functions
npm install
cd ..
firebase deploy --only functions
```

## Features

### 📱 Native Mobile App
- Works offline - all data stored locally
- Push notifications even when app is closed
- Native UI feel on iOS and Android

### 🔔 Smart Notifications
- **Standard Reminders**: 3 days, 1 day, 6 hours, 1 hour before deadline
- **Smart Nagging**: 
  - Overdue tasks: Remind every 6 hours
  - Due in 1 hour: Remind every 15 minutes
  - Due in 2 hours: Remind every 30 minutes
  - Due in 6 hours: Remind every 2 hours
- **Daily Summary**: Morning reminder at 8 AM

### ☁️ Cloud Sync
- All data stored in Firebase Firestore
- Automatic sync across all your devices
- Offline-first: Works without internet, syncs when connected

## File Structure

```
├── src/
│   ├── App.tsx                    # Main app (Firebase version)
│   ├── services/
│   │   ├── firebase-service.ts   # Firestore operations
│   │   └── notification-service.ts # Push notifications
│   └── types.ts                   # TypeScript types
├── firebase-config.ts             # Firebase initialization
├── functions/                     # Cloud Functions for notifications
│   ├── index.js                  # Notification scheduling logic
│   └── package.json
├── capacitor.config.ts            # Capacitor config
├── android/                       # Android project (generated)
├── ios/                          # iOS project (generated)
└── MOBILE_SETUP.md               # Detailed setup guide
```

## Next Steps

1. **Follow MOBILE_SETUP.md** for detailed platform setup
2. **Test notifications** - Create an assignment due in 1 hour
3. **Customize app** - Add your app icon, splash screen
4. **Publish** - Submit to App Store / Play Store

## Troubleshooting

**Notifications not working?**
- Check Firebase Cloud Messaging is enabled
- Verify FCM token exists in Firestore (`user_tokens` collection)
- Ensure Cloud Functions are deployed

**Build errors?**
- Run `npm run cap:sync` after any changes
- Clean build folders in Android Studio / Xcode

**Firebase connection issues?**
- Verify `.env` file has correct values
- Check Firebase security rules allow your operations

## Resources

- [Capacitor Docs](https://capacitorjs.com/docs)
- [Firebase Docs](https://firebase.google.com/docs)
- [MOBILE_SETUP.md](./MOBILE_SETUP.md) - Complete setup guide

---

**Need help?** Check `MOBILE_SETUP.md` for detailed instructions! 🚀
