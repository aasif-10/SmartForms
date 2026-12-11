import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddValueForm } from '../popup/components/AddValueForm';
import { SavedValuesList } from '../popup/components/SavedValuesList';
import type { SavedValue } from '../shared/types';

afterEach(cleanup);

function makeSavedValue(overrides: Partial<SavedValue> = {}): SavedValue {
  return {
    id: 'val-1',
    field: 'full_name',
    value: 'Ada Lovelace',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    usageCount: 0,
    ...overrides,
  };
}

describe('AddValueForm', () => {
  it('disables submit when value is empty or whitespace-only', () => {
    render(<AddValueForm onSave={vi.fn(async () => true)} onCancel={vi.fn()} />);

    const submitBtn = screen.getByRole('button', { name: 'Save field' }) as HTMLButtonElement;
    const valueInput = screen.getByLabelText('Value');

    expect(submitBtn.disabled).toBe(true);

    fireEvent.change(valueInput, { target: { value: '   ' } });
    expect(submitBtn.disabled).toBe(true);

    fireEvent.change(valueInput, { target: { value: 'Ada' } });
    expect(submitBtn.disabled).toBe(false);
  });

  it('shows validation error when submitting an empty value', () => {
    const onSave = vi.fn(async () => true);
    const { container } = render(<AddValueForm onSave={onSave} onCancel={vi.fn()} />);

    const form = container.querySelector('form')!;
    fireEvent.submit(form);

    expect(screen.getByRole('alert').textContent).toBe('Please enter a value');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('calls onSave with trimmed field, value, and optional label on submit', async () => {
    const onSave = vi.fn(async () => true);
    const onCancel = vi.fn();
    render(<AddValueForm onSave={onSave} onCancel={onCancel} />);

    fireEvent.change(screen.getByLabelText('Field name'), { target: { value: 'email' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '  ada@example.com  ' } });
    fireEvent.change(screen.getByLabelText(/Tag \/ label/), { target: { value: '  Work  ' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save field' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith('email', 'ada@example.com', 'Work');
      expect(onCancel).toHaveBeenCalled();
    });
  });

  it('passes undefined label when label is blank and shows error if onSave returns false', async () => {
    const onSave = vi.fn(async () => false);
    const onCancel = vi.fn();
    render(<AddValueForm onSave={onSave} onCancel={onCancel} />);

    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'Ada Lovelace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save field' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith('full_name', 'Ada Lovelace', undefined);
      expect(screen.getByRole('alert').textContent).toBe('Failed to save field. Please try again.');
    });
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('SavedValuesList', () => {
  it('renders empty state when values array is empty and triggers onAddClick', () => {
    const onAddClick = vi.fn();
    render(
      <SavedValuesList
        values={[]}
        searchQuery=""
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onAddClick={onAddClick}
      />,
    );

    expect(screen.getByText('No saved information yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add Information' }));
    expect(onAddClick).toHaveBeenCalledTimes(1);
  });

  it('groups saved values by category', () => {
    const values: SavedValue[] = [
      makeSavedValue({ id: '1', field: 'full_name', value: 'Ada Lovelace' }),
      makeSavedValue({ id: '2', field: 'first_name', value: 'Ada' }),
      makeSavedValue({ id: '3', field: 'email', value: 'ada@example.com' }),
    ];

    const { container } = render(
      <SavedValuesList
        values={values}
        searchQuery=""
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onAddClick={vi.fn()}
      />,
    );

    const groups = Array.from(container.querySelectorAll('.sf-category-group'));
    expect(groups.length).toBe(2);
    expect(groups[0].querySelector('.sf-category-label')?.textContent).toBe('Personal');
    expect(groups[0].querySelector('.sf-category-count')?.textContent).toBe('2');
    expect(groups[1].querySelector('.sf-category-label')?.textContent).toBe('Contact');
    expect(groups[1].querySelector('.sf-category-count')?.textContent).toBe('1');
  });

  it('filters values by search query', () => {
    const values: SavedValue[] = [
      makeSavedValue({ id: '1', field: 'full_name', value: 'Ada Lovelace', label: 'Personal' }),
      makeSavedValue({ id: '2', field: 'email', value: 'grace@example.com', label: 'Work' }),
    ];

    render(
      <SavedValuesList
        values={values}
        searchQuery="grace"
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onAddClick={vi.fn()}
      />,
    );

    expect(screen.getByText('grace@example.com')).toBeTruthy();
    expect(screen.queryByText('Ada Lovelace')).toBeNull();
  });

  it('renders no-results state when search query matches nothing', () => {
    const values: SavedValue[] = [
      makeSavedValue({ id: '1', field: 'full_name', value: 'Ada Lovelace' }),
    ];

    render(
      <SavedValuesList
        values={values}
        searchQuery="nonexistent-xyz"
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onAddClick={vi.fn()}
      />,
    );

    expect(screen.getByText('No results found')).toBeTruthy();
    expect(screen.getByText('No saved information matches "nonexistent-xyz"')).toBeTruthy();
  });
});
