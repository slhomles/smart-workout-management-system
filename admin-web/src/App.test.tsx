import { render, screen } from '@testing-library/react';

import App from './App';

describe('App', () => {
  it('ADMIN-00 hiện tiêu đề trang quản trị', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: /Quản trị/ })).toBeInTheDocument();
  });
});
