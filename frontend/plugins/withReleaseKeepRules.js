// Config plugin cho bản APK release: TẮT R8 (thu gọn + làm rối mã) và giữ sẵn luật keep.
//
// `expo prebuild` mặc định bật R8 cho bản release (`android.enableMinifyInReleaseBuilds=true`). Thư viện camera AI
// (spec fe-ai-trainer §6 ý 12) dùng nhiều JNI và reflection theo TÊN lớp/field, không kèm luật ProGuard. Trên máy
// thật (log adb 03/12/2026) R8 đã làm hỏng lần lượt:
// - VisionCamera: C++ của frame processor gọi `Frame.getOrientation()` qua JNI → R8 xoá → NoSuchMethodError.
// - MediaPipe Tasks: protobuf lite tìm field theo tên → R8 đổi tên → "Field platform_ for sv2 not found".
// - MediaPipe `com.google.mediapipe.framework.Graph`: `<clinit>` gọi `FluentLogger.forEnclosingClass()` của Flogger;
//   Flogger nạp backend theo tên lớp → R8 đổi tên (`qg1`) → ExceptionInInitializerError, không tạo được detector.
// Sửa từng chỗ bằng luật keep tốn một lần build APK (~25 phút) cho mỗi lỗi ẩn, nên bản release tắt hẳn R8; APK lớn
// hơn một chút nhưng không còn nhóm lỗi này. Luật keep vẫn được ghi vào `proguard-rules.pro` để bật lại R8 sau này.
// `frontend/android/` không nằm trong git và CI chạy `prebuild --clean`, nên mọi thứ phải đi qua plugin này.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withGradleProperties } = require('expo/config-plugins');

const BEGIN = '# >>> smart-workout keep rules (plugins/withReleaseKeepRules.js) >>>';
const END = '# <<< smart-workout keep rules <<<';

/** Thuộc tính Gradle do template Expo đọc trong `android/app/build.gradle`. */
const RELEASE_GRADLE_PROPERTIES = {
  'android.enableMinifyInReleaseBuilds': 'false',
  'android.enableShrinkResourcesInReleaseBuilds': 'false',
};

const RULES = [
  '# VisionCamera: frame processor gọi method của Frame/FrameProcessor từ C++ qua JNI',
  '-keep class com.mrousavy.camera.** { *; }',
  '# react-native-worklets-core: runtime worklet gọi qua JSI/JNI',
  '-keep class com.worklets.** { *; }',
  '# Binding MediaPipe pose detection (frame processor plugin)',
  '-keep class com.mediapipeposedetection.** { *; }',
  '# MediaPipe Tasks và protobuf lite: đọc field theo tên bằng reflection',
  '-keep class com.google.mediapipe.** { *; }',
  '-keep class * extends com.google.protobuf.GeneratedMessageLite { *; }',
  '-keep class com.google.protobuf.** { *; }',
  '-dontwarn com.google.mediapipe.**',
  '# Flogger (logger của MediaPipe Graph): nạp backend theo tên lớp',
  '-keep class com.google.common.flogger.** { *; }',
  '-dontwarn com.google.common.flogger.**',
  '# Google Sign-In: class native gọi từ JS/JNI trong bản release',
  '-keep class com.reactnativegooglesignin.** { *; }',
];

/** Thay khối cũ (nếu có) bằng khối mới, nên chạy prebuild nhiều lần không bị lặp. */
function applyKeepRules(contents) {
  const block = [BEGIN, ...RULES, END].join('\n');
  const start = contents.indexOf(BEGIN);
  const end = contents.indexOf(END);
  if (start !== -1 && end > start) {
    return contents.slice(0, start) + block + contents.slice(end + END.length);
  }
  return `${contents.replace(/\s*$/, '')}\n\n${block}\n`;
}

/** Đặt (hoặc ghi đè) các thuộc tính trong `RELEASE_GRADLE_PROPERTIES` trên danh sách mục của gradle.properties. */
function applyReleaseGradleProperties(items) {
  const keys = Object.keys(RELEASE_GRADLE_PROPERTIES);
  const kept = items.filter((item) => !(item.type === 'property' && keys.includes(item.key)));
  return [...kept, ...keys.map((key) => ({ type: 'property', key, value: RELEASE_GRADLE_PROPERTIES[key] }))];
}

function withReleaseKeepRules(config) {
  const withProps = withGradleProperties(config, (modConfig) => {
    modConfig.modResults = applyReleaseGradleProperties(modConfig.modResults);
    return modConfig;
  });
  return withDangerousMod(withProps, [
    'android',
    (modConfig) => {
      const file = path.join(modConfig.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      fs.writeFileSync(file, applyKeepRules(current));
      return modConfig;
    },
  ]);
}

module.exports = withReleaseKeepRules;
module.exports.applyKeepRules = applyKeepRules;
module.exports.applyReleaseGradleProperties = applyReleaseGradleProperties;
