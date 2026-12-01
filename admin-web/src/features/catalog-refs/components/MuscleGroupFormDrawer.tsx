/** Drawer tạo và sửa nhóm cơ: hỗ trợ nút gốc (vùng cơ thể) và nút con (nhóm cha); hỏi khi đóng lúc chưa lưu. */
import { Alert, Drawer, Form, Modal, Skeleton, theme } from 'antd';
import type { FormInstance } from 'antd/es/form';
import { ErrorState } from '@/components/common';
import { getErrorCode } from '@/services/api/errors';
import { PERMISSION_DENIED_MESSAGE } from '../constants';
import type { MuscleGroup, MuscleGroupFormValues, ParentOption } from '../types';
import { EMPTY_MUSCLE_GROUP_FORM_VALUES } from './muscle-group-form-helpers';
import { MuscleGroupFormFields } from './MuscleGroupFormFields';
import { useMuscleGroupForm } from './use-muscle-group-form';

export interface MuscleGroupFormDrawerProps {
  open: boolean;
  editingId: number | null;
  tree: readonly MuscleGroup[];
  onClose: () => void;
  onSuccess: (message: string) => void;
  onNotFound: (message: string) => void;
}

interface DrawerDetailBodyProps {
  isEditMode: boolean;
  isDetailPending: boolean;
  isDetailError: boolean;
  detailError: unknown;
  onRetryDetail: () => void;
  submitError: string | null;
  onClearSubmitError: () => void;
  form: FormInstance<MuscleGroupFormValues>;
  bodyRegionOptions: Array<{ value: number; label: string }>;
  parentOptions: ParentOption[];
  isSubmitting: boolean;
  onValuesChange: () => void;
  onFinish: (values: MuscleGroupFormValues) => void;
  onCancel: () => void;
}

function DrawerDetailBody(props: DrawerDetailBodyProps) {
  const { token } = theme.useToken();

  if (props.isEditMode && props.isDetailPending) {
    return <Skeleton active paragraph={{ rows: 6 }} />;
  }

  if (props.isEditMode && props.isDetailError) {
    const code = getErrorCode(props.detailError);
    if (code === 'not_found') return null;
    if (code === 'permission_denied') {
      return <Alert type="error" role="alert" showIcon title={PERMISSION_DENIED_MESSAGE} />;
    }
    return <ErrorState error={props.detailError} onRetry={props.onRetryDetail} />;
  }

  return (
    <>
      {props.submitError ? (
        <Alert
          type="error"
          role="alert"
          showIcon
          closable={{ onClose: props.onClearSubmitError }}
          title={props.submitError}
          style={{ marginBottom: token.marginMD }}
        />
      ) : null}
      <Form<MuscleGroupFormValues>
        form={props.form}
        layout="vertical"
        initialValues={EMPTY_MUSCLE_GROUP_FORM_VALUES}
        onValuesChange={props.onValuesChange}
        onFinish={props.onFinish}
      >
        <MuscleGroupFormFields
          form={props.form}
          bodyRegionOptions={props.bodyRegionOptions}
          parentOptions={props.parentOptions}
          isSubmitting={props.isSubmitting}
          onCancel={props.onCancel}
        />
      </Form>
    </>
  );
}

export function MuscleGroupFormDrawer(props: MuscleGroupFormDrawerProps) {
  const state = useMuscleGroupForm(props);
  const title = state.isEditMode ? 'Sửa nhóm cơ' : 'Thêm nhóm cơ';

  return (
    <>
      <Drawer
        open={props.open}
        title={title}
        size="large"
        destroyOnHidden
        onClose={state.requestClose}
      >
        <DrawerDetailBody
          isEditMode={state.isEditMode}
          isDetailPending={state.detailQuery.isPending}
          isDetailError={state.detailQuery.isError}
          detailError={state.detailQuery.error}
          onRetryDetail={() => void state.detailQuery.refetch()}
          submitError={state.submitError}
          onClearSubmitError={state.clearSubmitError}
          form={state.form}
          bodyRegionOptions={state.bodyRegionOptions}
          parentOptions={state.parentOptions}
          isSubmitting={state.isSubmitting}
          onValuesChange={state.markDirty}
          onFinish={(values) => void state.submitValues(values)}
          onCancel={state.requestClose}
        />
      </Drawer>
      <Modal
        open={state.isConfirmDiscardOpen}
        title="Đóng biểu mẫu chưa lưu?"
        okText="Bỏ thay đổi"
        cancelText="Ở lại"
        okButtonProps={{ danger: true }}
        cancelButtonProps={{ autoFocus: true }}
        onOk={state.confirmDiscard}
        onCancel={state.cancelDiscard}
        destroyOnHidden
      >
        Các thay đổi chưa lưu sẽ bị mất nếu bạn đóng biểu mẫu này.
      </Modal>
    </>
  );
}
