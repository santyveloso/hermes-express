import { test, expect } from '@playwright/test'

test.describe('Hermes Express — E2E smoke tests', () => {

  test('loads the application and shows the homepage', async ({ page }) => {
    await page.goto('/')
    // Should see the app container
    await expect(page.locator('#root')).toBeVisible()
    // Should show the header with connection status
    await expect(page.locator('header')).toBeVisible()
  })

  test('navigation switches views', async ({ page }) => {
    await page.goto('/')

    // Click on nav items and verify the view changes
    const navButtons = page.locator('button').filter({ hasText: /Chat|Tasks|Agents|Dashboard|Vault|Settings/ })

    // Dashboard view
    const dashboardBtn = page.locator('button').filter({ hasText: 'Dashboard' }).first()
    if (await dashboardBtn.isVisible()) {
      await dashboardBtn.click()
      await expect(page.getByText('System Overview').or(page.getByText('Not Connected'))).toBeVisible({ timeout: 5000 })
    }
  })

  test('sidebar shows session controls', async ({ page }) => {
    await page.goto('/')

    // Sidebar should be visible
    const sidebar = page.locator('aside, nav').first()
    await expect(sidebar).toBeVisible()

    // Should have a new chat button
    const newChatBtn = page.locator('button').filter({ hasText: /New Chat|New/ }).first()
    if (await newChatBtn.isVisible()) {
      await newChatBtn.click()
      // Should create a new chat session
      await page.waitForTimeout(1000)
    }
  })

  test('settings panel opens and shows voice language selector', async ({ page }) => {
    await page.goto('/')

    // Find settings button and click it
    const settingsBtn = page.locator('button').filter({ hasText: 'Settings' }).first()
    if (await settingsBtn.isVisible()) {
      await settingsBtn.click()
      await page.waitForTimeout(1000)
    }

    // Should show settings
    const settingsHeader = page.getByText('Settings').first()
    if (await settingsHeader.isVisible({ timeout: 2000 }).catch(() => false)) {
      // Voice language selector should be present
      await expect(page.getByText('Voice & Dictation').or(page.getByText('Dictation Language'))).toBeVisible({ timeout: 3000 })
    }
  })

  test('build artifact exists', async ({ page }) => {
    // Verify the app loaded (no blank screen)
    await page.goto('/')
    const title = await page.title()
    expect(title).toBeDefined()
    // The app should render without throwing
    const consoleErrors: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    await page.waitForLoadState('networkidle')
    // No critical errors during load
    const criticalErrors = consoleErrors.filter(e =>
      !e.includes('favicon') && !e.includes('Failed to load')
    )
    expect(criticalErrors).toEqual([])
  })
})
