import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AddValueForm } from '../popup/components/AddValueForm';

afterEach(() => {
  cleanup();
});

describe('AddValueForm', () => {
  it('disables submit and shows validation for an empty or whitespace value', () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onCancel = vi.fn();

    render(<AddValueForm onSave={onSave} onCancel={onCancel} />);

    const submitButton = screen.getByRole('button', { name: 'Save field' });
    expect(submitButton).toBeDisabled();

    const valueInput = screen.getByLabelText('Value');
    fireEvent.change(valueInput, { target: { value: '   ' } });
    fireEvent.submit(valueInput.closest('form')!);

    expect(screen.getByRole('alert')).toHaveTextContent('Please enter a value');
    expect(submitButton).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('enables submit when a value is entered', () => {
    const onSave = vi.fn().mockResolvedValue(true);

    render(<AddValueForm onSave={onSave} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Value'), {
      target: { value: 'Ada Lovelace' },
    });

    expect(screen.getByRole('button', { name: 'Save field' })).toBeEnabled();
  });

  it('calls onSave(field, value, label) and cancels after a successful submit', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onCancel = vi.fn();

    render(<AddValueForm onSave={onSave} onCancel={onCancel} />);

    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'email' },
    });
    fireEvent.change(screen.getByLabelText('Value'), {
      target: { value: '  ada@example.com  ' },
    });
    fireEvent.change(screen.getByLabelText(/Tag \/ label/i), {
      target: { value: '  Work  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save field' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith('email', 'ada@example.com', 'Work');
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
