// Config plugin: giữ các class native bị R8 xoá hoặc đổi tên trong bản APK release.
//
// `expo prebuild` bật R8 cho bản release (`android.enableMinifyInReleaseBuilds=true`). Ba thư viện camera AI
// (spec fe-ai-trainer §6 ý 12) không kèm luật ProGuard nên bị hỏng ở bản release:
// - VisionCamera: phần C++ của frame processor gọi `Frame.getOrientation()` qua JNI → R8 xoá → NoSuchMethodError.
// - MediaPipe Tasks: đọc cấu hình model bằng protobuf lite, tìm field theo TÊN → R8 đổi tên → "Field platform_
//   for sv2 not found", Pose Landmarker không nạp được model.
// - worklets-core, binding posedetection: được gọi từ JSI/JNI.
// `frontend/android/` không nằm trong git và CI chạy `prebuild --clean`, nên luật phải được ghi lại ở mỗi lần
// prebuild bằng plugin này (không sửa tay `proguard-rules.pro`). Thêm thư viện native mới thì xem lại danh sách.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const BEGIN = '# >>> smart-workout keep rules (plugins/withReleaseKeepRules.js) >>>';
const END = '# <<< smart-workout keep rules <<<';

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

function withReleaseKeepRules(config) {
  return withDangerousMod(config, [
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
