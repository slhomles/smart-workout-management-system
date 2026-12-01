/** Hooks hỗ trợ chọn file media, tạo/huỷ object URL cục bộ và tải ảnh xem trước từ URL hoặc blob. */
import type { UploadChangeParam, UploadFile } from 'antd/es/upload/interface';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMediaContentBlob } from './api';
import { useMediaMeta } from './hooks';
import type { ExerciseUploadMediaRole } from './types';
import { validateMediaFile } from './utils';

const ABSOLUTE_HTTP_URL_PATTERN = /^https?:\/\//i;

interface BlobPreviewState {
  forUrl: string;
  src: string | null;
  isError: boolean;
}

export interface RemoteMediaPreviewResult {
  src: string | null;
  isLoading: boolean;
  isError: boolean;
}

function safeRevokeObjectUrl(url: string | null): void {
  if (url && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

function extractRawFile(uploadFile: UploadFile | undefined): File | null {
  if (!uploadFile) return null;
  if (uploadFile.originFileObj instanceof File) return uploadFile.originFileObj;
  if (uploadFile instanceof File) return uploadFile;
  return null;
}

/** Quản lý object URL cho file người dùng vừa chọn và tự revoke khi đổi file hoặc unmount. */
export function useFilePreviewUrl() {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const currentUrlRef = useRef<string | null>(null);

  const setPreviewFile = useCallback((file: File | null) => {
    safeRevokeObjectUrl(currentUrlRef.current);
    currentUrlRef.current = null;

    if (!file || typeof URL.createObjectURL !== 'function') {
      setPreviewUrl(null);
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    currentUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  }, []);

  useEffect(() => {
    return () => {
      safeRevokeObjectUrl(currentUrlRef.current);
      currentUrlRef.current = null;
    };
  }, []);

  return { previewUrl, setPreviewFile };
}

/** Quản lý vai trò media, file đang chọn, kiểm tra phía client và ảnh xem trước cục bộ. */
export function useMediaFileSelection(onClearUploadError: () => void) {
  const { previewUrl, setPreviewFile } = useFilePreviewUrl();
  const [mediaRole, setMediaRole] = useState<ExerciseUploadMediaRole>('thumbnail');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setFileList([]);
    setPreviewFile(null);
  };

  const handleRoleChange = (nextRole: ExerciseUploadMediaRole) => {
    setMediaRole(nextRole);
    onClearUploadError();
    if (!selectedFile) {
      setValidationError(null);
      return;
    }
    const result = validateMediaFile(selectedFile, nextRole);
    setValidationError(result.valid ? null : result.error);
    if (!result.valid) clearSelectedFile();
  };

  const handleUploadChange = (info: UploadChangeParam<UploadFile>) => {
    onClearUploadError();
    const latest = info.fileList[info.fileList.length - 1];
    const rawFile = extractRawFile(latest);
    if (!latest || !rawFile) {
      clearSelectedFile();
      setValidationError(null);
      return;
    }
    const result = validateMediaFile(rawFile, mediaRole);
    if (!result.valid) {
      setValidationError(result.error);
      clearSelectedFile();
      return;
    }
    setValidationError(null);
    setSelectedFile(rawFile);
    setFileList([latest]);
    setPreviewFile(rawFile);
  };

  const handleRemoveFile = () => {
    clearSelectedFile();
    setValidationError(null);
    return true;
  };

  return {
    mediaRole,
    selectedFile,
    fileList,
    previewUrl,
    validationError,
    setValidationError,
    clearSelectedFile,
    handleRoleChange,
    handleUploadChange,
    handleRemoveFile,
  };
}

/** Tải ảnh xem trước của media đã lưu: dùng thẳng URL http(s), hoặc tải blob qua Axios kèm Bearer. */
export function useRemoteMediaPreview(mediaId: string): RemoteMediaPreviewResult {
  const metaQuery = useMediaMeta(mediaId);
  const metaUrl = metaQuery.data?.url ?? null;
  const isAbsoluteUrl = Boolean(metaUrl && ABSOLUTE_HTTP_URL_PATTERN.test(metaUrl));
  const [blobState, setBlobState] = useState<BlobPreviewState | null>(null);

  useEffect(() => {
    if (!metaUrl || isAbsoluteUrl) return;
    let isCancelled = false;
    let createdUrl: string | null = null;

    fetchMediaContentBlob(metaUrl)
      .then((blob) => {
        if (isCancelled) return;
        if (typeof URL.createObjectURL !== 'function') {
          setBlobState({ forUrl: metaUrl, src: null, isError: true });
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        setBlobState({ forUrl: metaUrl, src: createdUrl, isError: false });
      })
      .catch(() => {
        if (!isCancelled) {
          setBlobState({ forUrl: metaUrl, src: null, isError: true });
        }
      });

    return () => {
      isCancelled = true;
      safeRevokeObjectUrl(createdUrl);
    };
  }, [metaUrl, isAbsoluteUrl]);

  if (metaQuery.isPending) return { src: null, isLoading: true, isError: false };
  if (metaQuery.isError || !metaUrl) return { src: null, isLoading: false, isError: true };
  if (isAbsoluteUrl) return { src: metaUrl, isLoading: false, isError: false };
  if (blobState?.forUrl !== metaUrl) return { src: null, isLoading: true, isError: false };
  return { src: blobState.src, isLoading: false, isError: blobState.isError };
}
