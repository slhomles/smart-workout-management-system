/// <reference types="node" />
/**
 * Quét mã nguồn theo luật máy của frontend-standards §10.7 (UIP-01 đến UIP-03, spec fe-ui-polish §5).
 * Regex và cách xét chép đúng `_scan_ui`/`_label_problem` của scripts/agent-flow/check_frontend.py
 * để test và cổng `standards` cho cùng một kết quả.
 */
import fs from 'fs';
import path from 'path';

type Finding = { pos: number; msg: string };
type Scanner = (text: string) => Finding[];

const SRC_ROOT = path.resolve(__dirname, '..');
// Ngoài phạm vi: file token, màn trưng bày component (không phát hành) và file test (spec §2, §5).
const SKIP_FILES = ['styles/theme.ts'];
const SKIP_DIRS = ['screens/dev/', 'app/dev/'];

const HEX_COLOR_RE = /['"]#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})['"]/g;
const TOUCHABLE_RE = /\bTouchable(?:Opacity|Highlight|WithoutFeedback)\b/g;
const RN_IMAGE_IMPORT_RE = /import\s*\{[^}]*\bImage\b[^}]*\}\s*from\s*['"]react-native['"]/g;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
// Giống bản Python: dừng ở dấu `>` đầu tiên không thuộc `=>` hay `{…}` một cấp.
const NEEDS_LABEL_RE = /<(Pressable|TextInput)\b((?:[^<>]|=>|\{[^{}]*\})*)>/g;

function findAll(re: RegExp, text: string, msg: string): Finding[] {
  return Array.from(text.matchAll(re), (m) => ({ pos: m.index ?? 0, msg }));
}

function isUiFile(rel: string): boolean {
  return (
    rel.endsWith('.tsx') &&
    !SKIP_FILES.includes(rel) &&
    !SKIP_DIRS.some((dir) => rel.startsWith(dir)) &&
    !rel.includes('.test.') &&
    !rel.includes('__tests__')
  );
}

function listUiFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listUiFiles(full);
    const rel = path.relative(SRC_ROOT, full).split(path.sep).join('/');
    return isUiFile(rel) ? [rel] : [];
  });
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

const scanHex: Scanner = (text) => findAll(HEX_COLOR_RE, text, 'màu viết cứng, dùng token trong theme.ts (§4, §10.4)');

const scanBanned: Scanner = (text) => [
  ...findAll(TOUCHABLE_RE, text, 'dùng Pressable thay cho Touchable* (§10.2)'),
  ...findAll(RN_IMAGE_IMPORT_RE, text, 'Image của react-native: dùng expo-image (§10.6)'),
  ...findAll(EMOJI_RE, text, 'emoji trong giao diện: dùng icon @expo/vector-icons (§10.1)'),
];

/** Thân Pressable tới `</Pressable>` đầu tiên; thẻ tự đóng `/>` coi như thân rỗng (như bản Python). */
function pressableBody(text: string, props: string, tagEnd: number): string {
  const closeAt = text.indexOf('</Pressable>', tagEnd);
  return props.trimEnd().endsWith('/') || closeAt < 0 ? '' : text.slice(tagEnd, closeAt);
}

function labelProblem(m: RegExpMatchArray, text: string): Finding[] {
  const [whole, tag, props = ''] = m;
  const start = m.index ?? 0;
  if (props.includes('accessibilityLabel') || props.includes('{...')) return [];
  if (tag === 'TextInput') return [{ pos: start, msg: '<TextInput> thiếu accessibilityLabel (§10.1)' }];
  const body = pressableBody(text, props, start + whole.length);
  if (!body.includes('<Text') && !body.includes('<AppText')) {
    return [{ pos: start, msg: '<Pressable> chỉ có icon, thiếu accessibilityLabel (§10.1)' }];
  }
  if (!props.includes('accessibilityRole')) return [{ pos: start, msg: '<Pressable> thiếu accessibilityRole (§10.1)' }];
  return [];
}

const scanLabels: Scanner = (text) => Array.from(text.matchAll(NEEDS_LABEL_RE)).flatMap((m) => labelProblem(m, text));

function reportFile(rel: string, text: string, scanner: Scanner): string[] {
  return scanner(text)
    .sort((a, b) => a.pos - b.pos)
    .map((f) => `src/${rel}:${lineOf(text, f.pos)} ${f.msg}`);
}

function violationsOf(scanner: Scanner): string[] {
  return listUiFiles(SRC_ROOT).flatMap((rel) =>
    reportFile(rel, fs.readFileSync(path.join(SRC_ROOT, rel), 'utf8'), scanner),
  );
}

function messagesOf(scanner: Scanner, text: string): string[] {
  return scanner(text).map((f) => f.msg);
}

describe('Luật quét UI §10.7', () => {
  it('UIP-01 không còn mã màu hex viết cứng trong src/**/*.tsx', () => {
    expect(listUiFiles(SRC_ROOT).length).toBeGreaterThan(0);
    expect(violationsOf(scanHex)).toEqual([]);
  });

  it('UIP-01 luật quét bắt được mã màu hex mẫu', () => {
    expect(messagesOf(scanHex, `<View style={{ color: '#FFF' }} />`)).toHaveLength(1);
    expect(messagesOf(scanHex, `const c = "#111318";`)).toHaveLength(1);
    expect(messagesOf(scanHex, `const c = '#1E5EFF80';`)).toHaveLength(1);
    expect(messagesOf(scanHex, `<View style={{ color: theme.text }} />`)).toEqual([]);
    expect(messagesOf(scanHex, `const tag = '#12345';`)).toEqual([]);
  });

  it('UIP-02 không còn Touchable*, Image của react-native hay emoji trong src/**/*.tsx', () => {
    expect(violationsOf(scanBanned)).toEqual([]);
  });

  it('UIP-02 luật quét bắt được Touchable*, Image của react-native và emoji mẫu', () => {
    expect(messagesOf(scanBanned, `<TouchableOpacity onPress={go} />`)).toHaveLength(1);
    expect(messagesOf(scanBanned, `<TouchableWithoutFeedback />`)).toHaveLength(1);
    expect(messagesOf(scanBanned, `import { View, Image } from 'react-native';`)).toHaveLength(1);
    expect(messagesOf(scanBanned, `<AppText>Tốt \u{1F4AA}</AppText>`)).toHaveLength(1);
    expect(messagesOf(scanBanned, `<AppText>Nắng ☀</AppText>`)).toHaveLength(1);
    expect(messagesOf(scanBanned, `import { Image } from 'expo-image';`)).toEqual([]);
    expect(messagesOf(scanBanned, `import { ImageBackground } from 'react-native';`)).toEqual([]);
  });

  it('UIP-03 mọi Pressable và TextInput trong src/**/*.tsx có nhãn hoặc vai trò trợ năng', () => {
    expect(violationsOf(scanLabels)).toEqual([]);
  });

  it('UIP-03 luật quét bắt được mẫu vi phạm nhãn trợ năng', () => {
    const iconOnly = `<Pressable onPress={go}><Ionicons name="close" /></Pressable>`;
    const iconLabelled = `<Pressable accessibilityLabel="Đóng" onPress={go}><Ionicons name="close" /></Pressable>`;
    const textNoRole = `<Pressable onPress={go}><AppText>Lưu</AppText></Pressable>`;
    const textWithRole = `<Pressable accessibilityRole="button" onPress={go}><AppText>Lưu</AppText></Pressable>`;
    const arrowFirst = `<Pressable onPress={() => go()} accessibilityLabel="Quay lại"><Ionicons /></Pressable>`;
    expect(messagesOf(scanLabels, iconOnly)).toEqual(['<Pressable> chỉ có icon, thiếu accessibilityLabel (§10.1)']);
    expect(messagesOf(scanLabels, iconLabelled)).toEqual([]);
    expect(messagesOf(scanLabels, textNoRole)).toEqual(['<Pressable> thiếu accessibilityRole (§10.1)']);
    expect(messagesOf(scanLabels, textWithRole)).toEqual([]);
    // Như bản Python: regex dừng ở `>` của `=>` nên nhãn đặt sau prop arrow không được tính.
    expect(messagesOf(scanLabels, arrowFirst)).toEqual(['<Pressable> chỉ có icon, thiếu accessibilityLabel (§10.1)']);
    expect(messagesOf(scanLabels, `<Pressable {...rest}><Ionicons /></Pressable>`)).toEqual([]);
    expect(messagesOf(scanLabels, `<Pressable onPress={go} />`)).toHaveLength(1);
    expect(messagesOf(scanLabels, `<TextInput value={v} />`)).toEqual(['<TextInput> thiếu accessibilityLabel (§10.1)']);
    expect(messagesOf(scanLabels, `<TextInput accessibilityLabel="Email" value={v} />`)).toEqual([]);
  });
});
