// Mục "Tải video mới" trên màn phân tích video của một hiệp (`/workout/video/[setId]`).
import { VideoUploadPanel } from './VideoUploadPanel';

export function UploadNotice({ setId }: { setId?: number }) {
  return <VideoUploadPanel setId={setId} title="Tải video mới" />;
}
