// Cấu hình Babel (spec fe-ai-trainer §6 ý 12, câu trả lời Q1 của owner).
// Frame processor của react-native-vision-camera chạy trên runtime worklet của `react-native-worklets-core`,
// nên cần plugin `react-native-worklets-core/plugin` để biến hàm có 'worklet' thành worklet.
// `babel-preset-expo` không nằm ở gốc `node_modules` mà chỉ có trong `expo/node_modules`, nên phải resolve
// từ thư mục của gói `expo` (không thêm dependency mới, spec §6 ý 12).
// Plugin trong `plugins` chạy trước plugin của preset; preset Expo tự thêm `react-native-worklets/plugin`
// (reanimated 4) ở cuối danh sách của nó, nên plugin worklets/reanimated vẫn chạy sau cùng như tài liệu yêu cầu.
const path = require('path');

const expoDir = path.dirname(require.resolve('expo/package.json'));
const expoPreset = require.resolve('babel-preset-expo', { paths: [expoDir] });

module.exports = function babelConfig(api) {
  api.cache(true);
  return {
    presets: [expoPreset],
    plugins: ['react-native-worklets-core/plugin'],
  };
};
