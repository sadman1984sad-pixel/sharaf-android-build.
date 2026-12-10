# Sharaf Android build

This repository is only a temporary build workspace for producing an Android APK.
The installed app bundles its web assets locally; this repository is not its runtime host.

## Build
1. Upload `Sharaf-platform-Android-independent-starter-v1.zip` to the repository root.
2. The Android workflow runs on push and can also be started manually from Actions.
3. Download the `sharaf-android-debug-apk` artifact from the completed workflow run.

Do not upload signing keys, passwords, API secrets, or personal backups.
