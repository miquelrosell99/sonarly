import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { StorageQuotaField } from './StorageQuotaField.js';

describe('StorageQuotaField', () => {
  it('defaults to 0 disabled and shows the muted 320 kbps song estimate next to it for positive GB values', () => {
    const onChange = vi.fn();
    const { rerender } = render(<StorageQuotaField id="quota" value="0" onChange={onChange} />);
    expect(screen.getByLabelText('Personal library quota (GB)')).toHaveProperty('value', '0');
    expect(screen.getByText('Disabled (0 = no quota limit)').className).toContain('text-on-surface-variant');

    rerender(<StorageQuotaField id="quota" value="10" onChange={onChange} />);
    const hint = screen.getByText('≈ 1,041 songs at 320 kbps MP3');
    expect(hint.className).toContain('text-on-surface-variant');

    fireEvent.change(screen.getByLabelText('Personal library quota (GB)'), { target: { value: '25' } });
    expect(onChange).toHaveBeenCalledWith('25');
  });
});
