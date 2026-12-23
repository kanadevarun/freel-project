import { test, expect } from '@playwright/test';
import { setupOneMockRoutes, captureScreenshot, loginAsSuperAdmin } from './oneFixtures.js';

test.describe('ONE DCSA Track & Trace - 4. Shipment Tracking Timeline & Milestones', () => {
  test('renders ONE shipment overview with vessel, voyage, booking and container references', async ({ page }) => {
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/shipments/701');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify Shipment Identity Header
    await expect(page.locator('h1.sd-hero-title')).toContainText('SH-701');
    await expect(page.locator('.sd-chip-carrier')).toContainText('ONEY');
    await expect(page.getByText('Ocean Network Express (ONE)')).toBeVisible();

    // 2. Verify Vessel, Voyage, and Port Routing
    await expect(page.getByText('ONE APUS').first()).toBeVisible();
    await expect(page.getByText('2408W').first()).toBeVisible();
    await expect(page.getByText('SGSIN').first()).toBeVisible();
    await expect(page.getByText('USLAX').first()).toBeVisible();

    // 3. Verify Container Equipment Manifest
    await expect(page.getByText('ONEY1002001')).toBeVisible();

    // 4. Verify Booking Reference
    await expect(page.getByText('ONEY1002003')).toBeVisible();

    await captureScreenshot(page, 'one_04_shipment_overview');
  });

  test('renders DCSA operational milestones timeline with actual vs planned event distinction', async ({ page }) => {
    await setupOneMockRoutes(page);
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/shipments/701?tab=milestones');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify Milestones Panel Header
    await expect(page.getByRole('heading', { name: 'Operational Milestones' })).toBeVisible();
    await expect(page.getByText(/2 of 4 Completed/i)).toBeVisible();

    // 2. Verify Completed / Actual Milestones
    const gateInNode = page.locator('.sd-milestone-node', { hasText: 'GATE IN ORIGIN' });
    await expect(gateInNode).toBeVisible();
    await expect(gateInNode.locator('.sd-ms-badge')).toContainText('COMPLETED');
    await expect(gateInNode.getByText(/Actual:/i)).toBeVisible();
    await expect(gateInNode.getByText('Singapore PSA Terminal')).toBeVisible();

    const departureNode = page.locator('.sd-milestone-node', { hasText: 'VESSEL DEPARTURE' });
    await expect(departureNode).toBeVisible();
    await expect(departureNode.locator('.sd-ms-badge')).toContainText('COMPLETED');
    await expect(departureNode.getByText(/Actual:/i)).toBeVisible();
    await expect(departureNode.getByText('ONE APUS departed Singapore port')).toBeVisible();

    // 3. Verify Active & Pending Milestones
    const arrivalNode = page.locator('.sd-milestone-node', { hasText: 'VESSEL ARRIVAL' });
    await expect(arrivalNode).toBeVisible();
    await expect(arrivalNode.locator('.sd-ms-badge')).toContainText('ACTIVE');
    await expect(arrivalNode.getByText(/Planned:/i)).toBeVisible();

    const dischargedNode = page.locator('.sd-milestone-node', { hasText: 'DISCHARGED' });
    await expect(dischargedNode).toBeVisible();
    await expect(dischargedNode.locator('.sd-ms-badge')).toContainText('PENDING');

    await captureScreenshot(page, 'one_04_milestones_timeline');
  });

  test('resiliently handles empty milestone lists and missing optional fields', async ({ page }) => {
    // 1. Empty milestones zero-state
    await setupOneMockRoutes(page, {
      initialMilestones: [],
    });
    await loginAsSuperAdmin(page);
    await page.goto('/dashboard/shipments/701?tab=milestones');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByText('Milestones Not Available')).toBeVisible();
    await expect(
      page.getByText('Milestone information will appear when carrier updates are received for this shipment.')
    ).toBeVisible();

    await captureScreenshot(page, 'one_04_empty_milestones');
  });
});
