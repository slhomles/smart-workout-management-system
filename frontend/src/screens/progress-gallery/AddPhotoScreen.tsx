// Thêm ảnh tiến độ (spec fe-progress-gallery §2.1, §2.2 "Quyền", "Thêm ảnh"; §2.4; §4 "Giao diện").
// Học bố cục ảnh mẫu 08 (ảnh lớn phía trên, nút gradient) và 07 (Chip góc chụp).
import { EmptyState, Screen } from '@/components/common';
import { MeStates } from '@/screens/profile/MeStates';

import { GalleryHeader } from './GalleryHeader';
import { hasGalleryPermission } from './gallery-utils';
import { PhotoDraftForm } from './PhotoDraftForm';
import { PhotoSourcePicker } from './PhotoSourcePicker';
import { useAddPhotoForm } from './useAddPhotoForm';

/** Chưa có ảnh thì chọn nguồn (bước 1); đã có ảnh thì xem trước và lưu (bước 2, 3). */
function AddPhotoContent() {
  const form = useAddPhotoForm();
  if (form.draft === null) {
    return <PhotoSourcePicker error={form.pickError} isPicking={form.isPicking} onPick={form.pick} />;
  }
  return <PhotoDraftForm draft={form.draft} form={form} />;
}

export default function AddPhotoScreen() {
  return (
    <Screen header={<GalleryHeader title="Thêm ảnh mới" />}>
      <MeStates>
        {(me) =>
          // Quyền chỉ đọc từ `me.permissions` (doc 04 §7 ý 7); thiếu PERM thì không cho chọn ảnh hay gọi API.
          hasGalleryPermission(me) ? (
            <AddPhotoContent />
          ) : (
            <EmptyState title="Bạn không có quyền xem nhật ký ảnh" icon="lock-closed-outline" />
          )
        }
      </MeStates>
    </Screen>
  );
}
