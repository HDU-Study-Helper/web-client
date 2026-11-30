import { expect, test } from '@playwright/test'

test('邮箱注册处理重复账号，成功后用邮箱登录', async ({ page }) => {
  const user = {
    id: 'registered-student',
    username: 'study.user',
    display_name: 'study.user',
    role: 'user',
  }
  const registration = {
    email: 'Learner@example.test',
    username: user.username,
    password: 'fixture-password-123',
  }
  let created = false
  let attempts = 0
  await page.route('**/api/v1/**', async (route) => {
    switch (new URL(route.request().url()).pathname) {
      case '/api/v1/auth/me':
        return route.fulfill({ status: 401, json: {} })
      case '/api/v1/auth/register':
        expect(route.request().postDataJSON()).toEqual(registration)
        if (++attempts === 1)
          return route.fulfill({
            status: 409,
            json: { error: { code: 'conflict', message: '邮箱或用户名已被使用' } },
          })
        created = true
        return route.fulfill({ status: 201, json: { registered: true } })
      case '/api/v1/auth/login':
        expect(created).toBe(true)
        expect(route.request().postDataJSON()).toEqual({
          email: registration.email,
          password: registration.password,
        })
        return route.fulfill({ json: user })
      default:
        return route.fulfill({ json: { items: [] } })
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: '注册新账号' }).click()
  await page.getByLabel('邮箱', { exact: true }).fill(registration.email)
  await page.getByLabel('用户名', { exact: true }).fill(registration.username)
  await page.getByLabel('密码', { exact: true }).fill(registration.password)
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('邮箱或用户名已被使用')
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page.getByText('账号已创建，请使用邮箱和密码登录。')).toBeVisible()
  await expect(page.getByLabel('账号', { exact: true })).toHaveValue(registration.email)
  await expect(page.getByLabel('密码', { exact: true })).toHaveValue('')
  await page.getByLabel('密码', { exact: true }).fill(registration.password)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('heading', { name: '把学习平台，连在一起。' })).toBeVisible()
})
