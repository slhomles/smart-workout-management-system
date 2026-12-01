/** Trang đăng nhập quản trị /login (docs/features/admin-core.md §2.2, §4). */
import { LockOutlined, MailOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Flex, Form, Input, Typography, theme, type FormInstance } from 'antd';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { getErrorCode, getErrorMessage, toAntdFieldErrors } from '@/services/api/errors';
import { useLogin, type LoginCredentials } from '../hooks';
import { getLoginErrorMessage } from '../login-messages';

const CARD_MAX_WIDTH = 420;

const EMAIL_RULES = [{ required: true, whitespace: true, message: 'Vui lòng nhập email' }];
const PASSWORD_RULES = [{ required: true, message: 'Vui lòng nhập mật khẩu' }];

type LoginFieldName = keyof LoginCredentials;

const LOGIN_FIELD_SET: ReadonlySet<string> = new Set<LoginFieldName>(['email', 'password']);

function isLoginFieldName(field: string): field is LoginFieldName {
  return LOGIN_FIELD_SET.has(field);
}

function focusField(form: FormInstance<LoginCredentials>, fieldName: string | number | undefined) {
  if (fieldName === undefined) return;
  const instance = form.getFieldInstance(fieldName) as { focus?: () => void } | undefined;
  instance?.focus?.();
}

function handleLoginError(
  err: unknown,
  form: FormInstance<LoginCredentials>,
  setErrorMessage: (msg: string | null) => void,
): void {
  if (getErrorCode(err) === 'validation_error') {
    const fieldErrors = toAntdFieldErrors(err)
      .filter((item): item is { name: LoginFieldName; errors: string[] } =>
        isLoginFieldName(item.name),
      );
    if (fieldErrors.length > 0) {
      form.setFields(fieldErrors);
      focusField(form, fieldErrors[0].name);
      return;
    }
  }
  setErrorMessage(getLoginErrorMessage(err) ?? getErrorMessage(err));
}

type LoginFormProps = {
  form: FormInstance<LoginCredentials>;
  isPending: boolean;
  onFinish: (values: LoginCredentials) => void;
};

function LoginForm({ form, isPending, onFinish }: LoginFormProps) {
  return (
    <Form<LoginCredentials>
      form={form}
      layout="vertical"
      noValidate
      onFinish={onFinish}
      onFinishFailed={({ errorFields }) => {
        focusField(form, errorFields[0]?.name[0]);
      }}
    >
      <Form.Item label="Email" name="email" rules={EMAIL_RULES}>
        <Input type="email" autoComplete="email" prefix={<MailOutlined aria-hidden="true" />} />
      </Form.Item>

      <Form.Item label="Mật khẩu" name="password" rules={PASSWORD_RULES}>
        <Input.Password
          autoComplete="current-password"
          prefix={<LockOutlined aria-hidden="true" />}
        />
      </Form.Item>

      <Form.Item style={{ marginBottom: 0 }}>
        <Button
          type="primary"
          htmlType="submit"
          block
          loading={isPending}
          disabled={isPending}
          aria-busy={isPending}
        >
          Đăng nhập
        </Button>
      </Form.Item>
    </Form>
  );
}

export function LoginPage() {
  const { token } = theme.useToken();
  const [form] = Form.useForm<LoginCredentials>();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const navigate = useNavigate();
  const loginMutation = useLogin();

  const isPending = loginMutation.isPending;

  const handleFinish = (values: LoginCredentials) => {
    if (isPending || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setErrorMessage(null);

    loginMutation.mutate(values, {
      onSuccess: () => {
        navigate('/', { replace: true });
      },
      onError: (err) => {
        handleLoginError(err, form, setErrorMessage);
      },
      onSettled: () => {
        isSubmittingRef.current = false;
      },
    });
  };

  return (
    <Flex
      component="main"
      id="main-content"
      align="center"
      justify="center"
      style={{
        minHeight: '100vh',
        padding: token.paddingLG,
        backgroundColor: token.colorBgLayout,
      }}
    >
      <Card style={{ width: '100%', maxWidth: CARD_MAX_WIDTH }}>
        <Typography.Title
          level={1}
          style={{ marginTop: 0, marginBottom: token.marginXS, textAlign: 'center' }}
        >
          Đăng nhập quản trị
        </Typography.Title>
        <Typography.Paragraph
          type="secondary"
          style={{ textAlign: 'center', marginBottom: token.marginLG }}
        >
          Smart Workout — Hệ thống quản trị
        </Typography.Paragraph>

        {errorMessage ? (
          <Alert
            type="error"
            role="alert"
            showIcon
            title={errorMessage}
            style={{ marginBottom: token.marginMD }}
          />
        ) : null}

        <LoginForm form={form} isPending={isPending} onFinish={handleFinish} />
      </Card>
    </Flex>
  );
}
