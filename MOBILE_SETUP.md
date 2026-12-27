# Mobile App Setup Guide

This guide will help you convert your Assignify web app into a native mobile app (iOS/Android) with Firebase backend and push notifications.

## Prerequisites

- Node.js 18+ installed
- Firebase account (free tier works)
- For iOS: macOS with Xcode
- For Android: Android Studio
- Capacitor CLI (already installed)

## Step 1: Firebase Setup

1. **Create a Firebase Project**
   - Go to [Firebase Console](https://console.firebase.google.com/)
   - Click "Add project"
   - Enter project name: "Assignify"
   - Enable Google Analytics (optional)
   - Create project

2. **Enable Firebase Services**
   - **Authentication**: 
     - Go to Authentication > Sign-in method
     - Enable "Email/Password"
   
   - **Firestore Database**:
     - Go to Firestore Database
     - Click "Create database"
     - Start in "test mode" (we'll add security rules later)
     - Choose a location (closest to your users)
   
   - **Cloud Messaging**:
     - Go to Project Settings > Cloud Messaging
     - Note your Server key and Sender ID
     - For Web: Generate a Web Push certificate and copy the VAPID key

3. **Get Firebase Config**
   - Go to Project Settings > General
   - Scroll to "Your apps" section
   - Click the Web icon (`</>`)
   - Register app name: "Assignify Web"
   - Copy the config values

4. **Create `.env` file**
   ```bash
   cp .env.example .env
   ```
   - Fill in all Firebase config values from step 3
   - Add VAPID key from Cloud Messaging settings

## Step 2: Security Rules

Go to Firestore Database > Rules and paste:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Users can only access their own data
    match /assignments/{assignmentId} {
      allow read, write: if request.auth != null && request.auth.uid == resource.data.user_id;
      allow create: if request.auth != null && request.auth.uid == request.resource.data.user_id;
    }
    
    match /reminders/{reminderId} {
      allow read, write: if request.auth != null;
    }
    
    match /user_tokens/{tokenId} {
      allow read, write: if request.auth != null && request.auth.uid == resource.data.user_id;
      allow create: if request.auth != null && request.auth.uid == request.resource.data.user_id;
    }
  }
}
```

## Step 3: Build Web App

```bash
npm run build
```

This creates the `dist` folder that Capacitor will use.

## Step 4: Add Mobile Platforms

### Android

```bash
npx cap add android
npx cap sync
```

**Android Setup:**
1. Open Android Studio
2. File > Open > Select `android` folder
3. Wait for Gradle sync
4. Configure Firebase:
   - Download `google-services.json` from Firebase Console
   - Place it in `android/app/`
   - Update `android/build.gradle`:
     ```gradle
     dependencies {
         classpath 'com.google.gms:google-services:4.4.0'
     }
     ```
   - Update `android/app/build.gradle`:
     ```gradle
     apply plugin: 'com.google.gms.google-services'
     ```

5. Run: `npx cap open android` or open in Android Studio
6. Click Run ▶️

### iOS

```bash
npx cap add ios
npx cap sync
```

**iOS Setup:**
1. Install CocoaPods (if not installed):
   ```bash
   sudo gem install cocoapods
   ```

2. Install iOS dependencies:
   ```bash
   cd ios/App
   pod install
   cd ../..
   ```

3. Configure Firebase:
   - Download `GoogleService-Info.plist` from Firebase Console
   - Drag it into `ios/App/App` in Xcode
   - Enable Push Notifications capability in Xcode:
     - Select project > Signing & Capabilities
     - Click "+ Capability"
     - Add "Push Notifications"
     - Add "Background Modes" > Enable "Remote notifications"

4. Run: `npx cap open ios` or open `ios/App/App.xcworkspace` in Xcode
5. Select a simulator or device
6. Click Run ▶️

## Step 5: Deploy Cloud Functions (for Push Notifications)

1. **Install Firebase CLI**:
   ```bash
   npm install -g firebase-tools
   ```

2. **Login to Firebase**:
   ```bash
   firebase login
   ```

3. **Initialize Functions**:
   ```bash
   cd functions
   npm install
   cd ..
   ```

4. **Deploy Functions**:
   ```bash
   firebase deploy --only functions
   ```

This deploys:
- `checkReminders`: Runs every 5 minutes to send reminder notifications
- `dailySummary`: Sends daily morning summary at 8 AM

## Step 6: Test the App

1. **Build and run**:
   ```bash
   npm run build
   npx cap sync
   ```

2. **Test on device**:
   - Android: Connect device, enable USB debugging, run from Android Studio
   - iOS: Connect device, trust computer, run from Xcode

3. **Test notifications**:
   - Create an assignment with deadline in 1 hour
   - You should receive notifications at: 1 hour before, 6 hours before, 1 day before, 3 days before

## Step 7: App Icons and Splash Screens

### Generate Icons
- Use [Capacitor Assets](https://capacitorjs.com/docs/guides/splash-screens-and-icons) or
- Use [AppIcon.co](https://www.appicon.co/) to generate icons
- Place icons in:
  - Android: `android/app/src/main/res/mipmap-*/ic_launcher.png`
  - iOS: `ios/App/App/Assets.xcassets/AppIcon.appiconset/`

### Splash Screen
- Android: `android/app/src/main/res/drawable/splash.xml`
- iOS: Configure in Xcode > App > Launch Screen

## Troubleshooting

### Notifications not working?
1. Check Firebase Cloud Messaging is enabled
2. Verify FCM token is saved in Firestore (`user_tokens` collection)
3. Check device notification permissions
4. Verify Cloud Functions are deployed and running

### Build errors?
1. Run `npx cap sync` after any dependency changes
2. Clean build folders:
   - Android: `cd android && ./gradlew clean`
   - iOS: Clean build folder in Xcode (Cmd+Shift+K)

### Firebase connection issues?
1. Verify `.env` file has correct values
2. Check Firebase project is active
3. Verify security rules allow your operations

## Next Steps

- **App Store/Play Store**: Follow platform guidelines for publishing
- **Analytics**: Add Firebase Analytics for usage tracking
- **Crashlytics**: Enable Firebase Crashlytics for error tracking
- **Performance**: Monitor with Firebase Performance Monitoring

## Resources

- [Capacitor Docs](https://capacitorjs.com/docs)
- [Firebase Docs](https://firebase.google.com/docs)
- [Firebase Cloud Messaging](https://firebase.google.com/docs/cloud-messaging)
- [Capacitor Push Notifications](https://capacitorjs.com/docs/apis/push-notifications)
