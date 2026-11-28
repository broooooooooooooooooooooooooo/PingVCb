import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { TwaGenerator, TwaManifest, ConsoleLog } from '@meta-quest/bubblewrap-core';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'quest-twa');
const RELEASE_DIR = path.join(ROOT, 'release');
const KEYS_DIR = path.join(ROOT, '.keys');
const ANDROID_SDK = process.env.ANDROID_HOME || '/opt/android-sdk';
const BUILD_TOOLS = path.join(ANDROID_SDK, 'build-tools', '34.0.0');

const KEYSTORE = path.join(KEYS_DIR, 'quest-release.keystore');
const SHA256_FP = '90:AA:00:78:DF:EF:66:21:B6:6F:AC:0E:46:A1:39:21:45:DE:4D:94:4E:1C:14:10:14:C1:27:C4:CC:B8:F3:50';
const META_APP_ID = '1471362852733878';

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION_NAME = pkg.version || '1.0.1';
const VERSION_CODE = 2;

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(RELEASE_DIR, { recursive: true });

// 1. Write Digital Asset Links file for TWA verification
const assetLinks = [
  {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: 'com.pingvcb.quest',
      sha256_cert_fingerprints: [SHA256_FP]
    }
  }
];
fs.mkdirSync(path.join(ROOT, 'public', '.well-known'), { recursive: true });
fs.writeFileSync(
  path.join(ROOT, 'public', '.well-known', 'assetlinks.json'),
  JSON.stringify(assetLinks, null, 2) + '\n'
);

// 2. Generate official Meta Quest Horizon PWA Gradle project via @meta-quest/bubblewrap-core
const twaManifest = new TwaManifest({
  packageId: 'com.pingvcb.quest',
  host: 'broooooooooooooooooooooooooo.github.io',
  name: 'PingVCb VR',
  launcherName: 'PingVCb VR',
  display: 'fullscreen',
  themeColor: '#070D1E',
  themeColorDark: '#070D1E',
  navigationColor: '#070D1E',
  navigationColorDark: '#070D1E',
  navigationDividerColor: '#070D1E',
  navigationDividerColorDark: '#070D1E',
  backgroundColor: '#070D1E',
  enableNotifications: false,
  startUrl: '/PingVCb/?platform=quest&apk=1',
  iconUrl: 'https://broooooooooooooooooooooooooo.github.io/PingVCb/icons/icon-512.png',
  maskableIconUrl: 'https://broooooooooooooooooooooooooo.github.io/PingVCb/icons/icon-512.png',
  splashScreenFadeOutDuration: 300,
  signingKey: {
    path: KEYSTORE,
    alias: 'pingvcb'
  },
  appVersion: VERSION_NAME,
  appVersionName: VERSION_NAME,
  appVersionCode: VERSION_CODE,
  shortcuts: [],
  generatorApp: 'bubblewrap-cli',
  webManifestUrl: 'https://broooooooooooooooooooooooooo.github.io/PingVCb/.well-known/manifest.webmanifest',
  fallbackType: 'customtabs',
  features: {
    horizonPlatformSDK: {
      enabled: true
    }
  },
  enableSiteSettingsShortcut: false,
  isChromeOSOnly: false,
  isMetaQuest: true,
  horizonOSAppMode: 'immersive',
  applicationId: META_APP_ID,
  fullScopeUrl: 'https://broooooooooooooooooooooooooo.github.io/PingVCb/',
  minSdkVersion: 32,
  orientation: 'landscape',
  fingerprints: [{ name: 'pingvcb', value: SHA256_FP }],
  additionalTrustedOrigins: []
});

const generator = new TwaGenerator();
const log = new ConsoleLog('quest-apk');
await generator.createTwaProject(OUT_DIR, twaManifest, log);

// 3. Patch AndroidManifest.xml for strict Meta Horizon Store VRC compliance
const manifestPath = path.join(OUT_DIR, 'app', 'src', 'main', 'AndroidManifest.xml');
let manifestXml = fs.readFileSync(manifestPath, 'utf8');

// a) Add android:installLocation="auto"
manifestXml = manifestXml.replace(
  '<manifest xmlns:android="http://schemas.android.com/apk/res/android"',
  '<manifest xmlns:android="http://schemas.android.com/apk/res/android"\n    android:installLocation="auto"'
);

// b) Add OpenGL ES 3.1 feature requirement
manifestXml = manifestXml.replace(
  '<uses-permission android:name="com.oculus.permission.HAND_TRACKING" />',
  '<uses-permission android:name="com.oculus.permission.HAND_TRACKING" />\n    <uses-feature android:glEsVersion="0x00030001" android:required="true" />'
);

// c) Add canonical supportedDevices (Quest 2, Quest Pro, Quest 3 [eureka], Quest 3S [panther] — NO Quest 1!)
manifestXml = manifestXml.replace(
  '<meta-data\n            android:name="twa_generator"',
  '<meta-data\n            android:name="com.oculus.supportedDevices"\n            android:value="quest2|questpro|eureka|panther" />\n        <meta-data\n            android:name="com.oculus.vr.focusaware"\n            android:value="true" />\n        <meta-data\n            android:name="twa_generator"'
);

// d) Set android:excludeFromRecents="true" on LauncherActivity per VRC.Quest.Packaging
manifestXml = manifestXml.replace(
  '<activity android:name="LauncherActivity"',
  '<activity android:name="LauncherActivity"\n            android:excludeFromRecents="true"'
);

fs.writeFileSync(manifestPath, manifestXml);

// 4. Patch build.gradle files (SDK 34 + replace jcenter with Google Maven Central mirror + mavenCentral)
const MAVEN_MIRROR = "maven { url 'https://maven-central.storage-download.googleapis.com/maven2/' }\n        mavenCentral()";

const rootGradlePath = path.join(OUT_DIR, 'build.gradle');
let rootGradle = fs.readFileSync(rootGradlePath, 'utf8');
rootGradle = rootGradle.replaceAll('jcenter()', MAVEN_MIRROR);
rootGradle = rootGradle.replaceAll('mavenCentral()', MAVEN_MIRROR);
fs.writeFileSync(rootGradlePath, rootGradle);

const appGradlePath = path.join(OUT_DIR, 'app', 'build.gradle');
let appGradle = fs.readFileSync(appGradlePath, 'utf8');
appGradle = appGradle.replaceAll('jcenter()', MAVEN_MIRROR);
appGradle = appGradle.replaceAll('mavenCentral()', MAVEN_MIRROR);
appGradle = appGradle.replace('compileSdkVersion 32', 'compileSdkVersion 34');
appGradle = appGradle.replace('targetSdkVersion 32', '//noinspection ExpiredTargetSdkVersion\n        targetSdkVersion 34');
// Use Java 17/11 compatible sourceCompatibility
appGradle = appGradle.replace('sourceCompatibility JavaVersion.VERSION_1_8', 'sourceCompatibility JavaVersion.VERSION_11');
appGradle = appGradle.replace('targetCompatibility JavaVersion.VERSION_1_8', 'targetCompatibility JavaVersion.VERSION_11');
fs.writeFileSync(appGradlePath, appGradle);

// Write local.properties pointing to /opt/android-sdk
fs.writeFileSync(path.join(OUT_DIR, 'local.properties'), `sdk.dir=${ANDROID_SDK}\n`);

// Ensure Gradle wrapper is executable
fs.chmodSync(path.join(OUT_DIR, 'gradlew'), 0o755);

console.log('Building Meta Horizon Store APK via Gradle...');
execSync('./gradlew assembleRelease --no-daemon', {
  cwd: OUT_DIR,
  stdio: 'inherit',
  env: {
    ...process.env,
    ANDROID_HOME: ANDROID_SDK,
    ANDROID_SDK_ROOT: ANDROID_SDK
  }
});

// 5. Align and sign release APK with our persistent Quest keystore
const unsignedApk = path.join(OUT_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'app-release-unsigned.apk');
const alignedApk = path.join(OUT_DIR, 'app', 'build', 'outputs', 'apk', 'release', 'app-release-aligned.apk');
const finalApk = path.join(RELEASE_DIR, 'pingvcb-quest.apk');

execSync(`"${path.join(BUILD_TOOLS, 'zipalign')}" -f -p 4 "${unsignedApk}" "${alignedApk}"`, { stdio: 'inherit' });
execSync(
  `"${path.join(BUILD_TOOLS, 'apksigner')}" sign --ks "${KEYSTORE}" --ks-key-alias pingvcb --ks-pass pass:pingvcb123 --key-pass pass:pingvcb123 --out "${finalApk}" "${alignedApk}"`,
  { stdio: 'inherit' }
);
execSync(`"${path.join(BUILD_TOOLS, 'apksigner')}" verify "${finalApk}"`, { stdio: 'inherit' });

const stat = fs.statSync(finalApk);
console.log(`✓ Meta Horizon Store APK built & signed: ${finalApk} (${(stat.size / 1024).toFixed(1)} KB)`);
