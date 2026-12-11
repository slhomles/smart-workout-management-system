/** Cấu hình jest riêng cho replay C4 -> C5 (spec fe-pose-engine-v3 §2.3). Không sửa jest.config.js. */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testMatch: ['<rootDir>/tools/pose-replay/**/*.replay.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|react-native-svg|react-native-body-highlighter|@tanstack/.*|zustand))',
  ],
  collectCoverage: false,
  testTimeout: 300000,
};
