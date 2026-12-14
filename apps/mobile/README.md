# Mana Business Mobile

Expo React Native hybrid development preview.

## Development

npm install
npx expo start

## Validation

npx tsc --noEmit
npx expo install --check

## Android preview APK

npx eas login
npx eas build:configure
npx eas build --platform android --profile preview

## Android AAB

npx eas build --platform android --profile production

## iOS

npx eas build --platform ios --profile production

## Limitations

Hosted HTTPS frontend and API required.

Native barcode scanning, offline checkout,
invoice downloads, physical-device testing,
production signing and security verification
remain pending.

Production release is not approved.