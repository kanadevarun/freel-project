import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CustomDropdown from '../../../../pages/dashboard/Shipments/CustomDropdown';

describe('CustomDropdown Component in Customer Filter Toolbar', () => {
  it('renders with label and selected option', () => {
    const handleChange = vi.fn();
    render(
      <CustomDropdown
        label="Status"
        value="ACTIVE"
        onChange={handleChange}
        options={[
          { value: 'ALL', label: 'All Statuses' },
          { value: 'ACTIVE', label: 'Active', badge: 'Active' },
          { value: 'INACTIVE', label: 'Inactive' },
        ]}
      />
    );

    expect(screen.getByText('Status')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('opens dropdown menu and triggers onChange when an option is clicked', () => {
    const handleChange = vi.fn();
    render(
      <CustomDropdown
        label="Country"
        value="ALL"
        onChange={handleChange}
        options={[
          { value: 'ALL', label: 'All Countries' },
          { value: 'India', label: '🇮🇳 India' },
          { value: 'Germany', label: '🇩🇪 Germany' },
        ]}
      />
    );

    // Click trigger to open menu
    const trigger = screen.getByRole('button');
    fireEvent.click(trigger);

    // Option should be visible
    const option = screen.getByText('🇮🇳 India');
    expect(option).toBeInTheDocument();

    // Click option
    fireEvent.click(option);
    expect(handleChange).toHaveBeenCalledWith('India');
  });
});
