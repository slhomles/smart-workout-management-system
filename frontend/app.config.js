// Mở rộng cấu hình tĩnh từ app.json để gắn EAS Project ID và kênh OTA khi build APK hoặc phát hành EAS Update.
// Không hard-code projectId vào git: truyền qua EXPO_EAS_PROJECT_ID (GitHub Repository Variable).
module.exports = function appConfig({ config }) {
  const projectId = (process.env.EXPO_EAS_PROJECT_ID || '').trim();
  const channel = (process.env.EXPO_UPDATES_CHANNEL || 'preview').trim();
  const updates = projectId
    ? {
        enabled: true,
        url: `https://u.expo.dev/${projectId}`,
        checkAutomatically: 'ON_LOAD',
        fallbackToCacheTimeout: 0,
        requestHeaders: { 'expo-channel-name': channel },
      }
    : { enabled: false };

  return {
    ...config,
    runtimeVersion: config.version,
    updates,
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { projectId } } : {}),
    },
  };
};
