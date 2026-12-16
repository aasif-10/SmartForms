import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AddValueForm } from '../popup/components/AddValueForm';
import { SavedValuesList } from '../popup/components/SavedValuesList';
import type { SavedValue } from '../shared/types';

const makeSavedValue = (
  id: string,
  field: SavedValue['field'],
  value: string,
  label?: string,
): SavedValue => ({
  id,
  field,
  value,
  label,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  usageCount: 0,
});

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

  it('calls onSave(field, value, label, profileId) and cancels after a successful submit', async () => {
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
      expect(onSave).toHaveBeenCalledWith('email', 'ada@example.com', 'Work', undefined);
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('SavedValuesList', () => {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const onAddClick = vi.fn();

  it('renders the empty state and handles the add action', () => {
    render(
      <SavedValuesList
        values={[]}
        searchQuery=""
        onEdit={onEdit}
        onDelete={onDelete}
        onAddClick={onAddClick}
      />,
    );

    expect(screen.getByText('No saved information yet')).toBeInTheDocument();
    expect(screen.getByText(/Fill out a form and SmartForm/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add Information' }));
    expect(onAddClick).toHaveBeenCalledTimes(1);
  });

  it('groups saved values by category', () => {
    const values = [
      makeSavedValue('1', 'first_name', 'Ada', 'Work'),
      makeSavedValue('2', 'last_name', 'Lovelace'),
      makeSavedValue('3', 'email', 'ada@example.com'),
    ];

    const { container } = render(
      <SavedValuesList
        values={values}
        searchQuery=""
        onEdit={onEdit}
        onDelete={onDelete}
        onAddClick={onAddClick}
      />,
    );

    const groups = container.querySelectorAll('.sf-category-group');
    expect(groups).toHaveLength(2);

    expect(screen.getByText('Personal')).toBeInTheDocument();
    expect(screen.getByText('Contact')).toBeInTheDocument();
    expect(screen.getByText('Ada')).toBeInTheDocument();
    expect(screen.getByText('Lovelace')).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
  });

  it('filters values using the search query', () => {
    const values = [
      makeSavedValue('1', 'first_name', 'Ada', 'Work'),
      makeSavedValue('2', 'email', 'other@example.com', 'Personal'),
    ];

    render(
      <SavedValuesList
        values={values}
        searchQuery="work"
        onEdit={onEdit}
        onDelete={onDelete}
        onAddClick={onAddClick}
      />,
    );

    expect(screen.getByText('Ada')).toBeInTheDocument();
    expect(screen.queryByText('other@example.com')).not.toBeInTheDocument();
  });

  it('renders the no-results state when search matches nothing', () => {
    const values = [makeSavedValue('1', 'email', 'ada@example.com')];

    render(
      <SavedValuesList
        values={values}
        searchQuery="missing"
        onEdit={onEdit}
        onDelete={onDelete}
        onAddClick={onAddClick}
      />,
    );

    expect(screen.getByText('No results found')).toBeInTheDocument();
    expect(screen.getByText('No saved information matches "missing"')).toBeInTheDocument();
  });
});
