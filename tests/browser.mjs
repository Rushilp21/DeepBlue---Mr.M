import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url = process.env.CARECIRCLE_URL ?? 'http://127.0.0.1:5173/'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.addInitScript(() => {
    window.careCircleTestTones = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      if (this.context.state === 'running') window.careCircleTestTones += 1
      return start.apply(this, args)
    }
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const video = page.locator('video')
  const slider = page.getByRole('slider', { name: 'Seek video' })
  const timeline = page.getByRole('region', { name: 'Event timeline' })
  const notice = page.getByRole('region', { name: 'Family notification' })
  const heading = (name) => page.getByRole('heading', { name, exact: true })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const sound = page.getByRole('button', { name: 'Alert sound' })
  const tones = () => page.evaluate(() => window.careCircleTestTones)
  const expectTones = (count) => page.waitForFunction((expected) => window.careCircleTestTones === expected, count, { timeout: 5000 })
  const unattended = timeline.getByRole('button', { name: /Resident may be unattended/ })
  const eventRows = timeline.locator('.event-list > li')
  async function frameLight() {
    return video.evaluate((element) => {
      const canvas = document.createElement('canvas')
      canvas.width = 16
      canvas.height = 9
      const context = canvas.getContext('2d')
      context.drawImage(element, 0, 0, 16, 9)
      const pixels = context.getImageData(0, 0, 16, 9).data
      let light = 0
      for (let index = 0; index < pixels.length; index += 4) {
        light += (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3
      }
      return light / (16 * 9)
    })
  }

  async function seek(value) {
    await slider.fill(String(value))
    await page.waitForFunction((at) => {
      const element = document.querySelector('video')
      return !element.seeking && Math.abs(element.currentTime - at) < 0.15
    }, value)
  }

  await page.goto(url)
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
  assert.equal(await video.evaluate((element) => element.duration), 60)
  assert.equal(await video.evaluate((element) => element.videoWidth), 800)
  await heading('Verified present').waitFor()
  const healthyLight = await frameLight()
  await mkdir('.tmp', { recursive: true })
  await page.screenshot({ path: '.tmp/dashboard.png' })

  await click('Start demo')
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0.2)
  await click('Pause')
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  const pausedAt = await video.evaluate((element) => element.currentTime)
  const pausedClock = await page.getByTestId('demo-clock').textContent()
  await page.waitForTimeout(500)
  assert.equal(await video.evaluate((element) => element.currentTime), pausedAt)
  assert.equal(await page.getByTestId('demo-clock').textContent(), pausedClock)
  await click('Play sample footage')
  await page.waitForFunction((at) => document.querySelector('video').currentTime > at + 0.2, pausedAt)

  await click('Caregiver leaves')
  await heading('Not detected').waitFor()
  await page.getByText(/Checking presence · [1-5] s remaining/).waitFor()
  assert.equal(await unattended.count(), 0)
  assert.equal(await tones(), 0)
  await unattended.waitFor({ timeout: 8000 })
  await notice.getByText('Resident may be unattended', { exact: true }).waitFor()
  await notice.getByText('10:00:15 AM', { exact: true }).waitFor()
  await expectTones(3)

  await click('Approved break')
  await heading('Approved break').waitFor()
  await click('Pause')
  await seek(35)
  assert.equal(await unattended.count(), 1)
  assert.equal(await tones(), 3)
  await seek(36)
  await timeline.getByRole('button', { name: /Meal check-in recorded/ }).waitFor()
  await heading('Verified present').waitFor()
  assert.equal(await tones(), 3)

  await click('Camera covered')
  await heading('Cannot verify').waitFor()
  await page.getByText('Unavailable', { exact: true }).waitFor()
  await click('Pause')
  await seek(45)
  assert.ok(await frameLight() < healthyLight * 0.45, 'The covered video frame should be visibly dark')
  assert.equal(await unattended.count(), 1)
  assert.equal(await timeline.getByRole('button', { name: /Camera feed obstructed/ }).count(), 1)
  await page.locator('.active-alerts').getByRole('button', { name: /Camera feed obstructed/ }).waitFor()
  await notice.getByText('Camera feed obstructed', { exact: true }).waitFor()
  await expectTones(5)

  await click('Visitor enters')
  await timeline.getByRole('button', { name: /Unexpected visitor/ }).waitFor()
  await heading('Verified present').waitFor()
  await click('Pause')
  await page.getByText('3 observed / 2 expected').waitFor()
  assert.equal(await eventRows.count(), 4)
  await expectTones(8)
  await page.screenshot({ path: '.tmp/visitor.png', fullPage: true })

  await sound.click()
  assert.equal(await sound.getAttribute('aria-pressed'), 'false')
  await seek(16)
  await page.locator('.active-alerts').getByRole('button', { name: /Resident may be unattended/ }).waitFor()
  assert.equal(await tones(), 8)
  await sound.click()
  assert.equal(await sound.getAttribute('aria-pressed'), 'true')
  await expectTones(11)
  await seek(17)
  assert.equal(await tones(), 11)
  await seek(58)
  await expectTones(14)

  await unattended.click()
  await timeline.getByText('Condition recovered · 10:00:20 AM').waitFor()
  await click('Acknowledge')
  await timeline.getByText('Family acknowledged').waitFor()
  await click('Add caregiver note')
  await page.getByRole('textbox', { name: 'Caregiver note' }).fill('I stepped out to collect supplies.')
  await click('Save note')
  await timeline.getByText('I stepped out to collect supplies.', { exact: true }).waitFor()
  await click('Replay evidence')
  await page.getByText('Sample footage replay', { exact: true }).waitFor()
  assert.ok(await video.evaluate((element) => element.currentTime) < 15)
  await unattended.waitFor()
  await timeline.getByText('Family acknowledged').waitFor()
  assert.equal(await tones(), 14)
  await click('Pause')

  await click('Replay')
  await page.waitForFunction(() => document.querySelector('video').currentTime < 2)
  await click('Pause')
  assert.equal(await eventRows.count(), 0)
  await seek(58)
  assert.equal(await eventRows.count(), 4)

  await page.reload()
  await sound.click()
  await seek(58)
  assert.equal(await tones(), 0)
  await unattended.click()
  await timeline.getByText('Family acknowledged').waitFor()
  await timeline.getByText('I stepped out to collect supplies.', { exact: true }).waitFor()
  await click('Reset demo')
  await page.waitForFunction(() => document.querySelector('[data-testid="demo-clock"]').textContent === '10:00:00 AM')
  await page.waitForFunction(() => localStorage.getItem('carecircle.reviews.v1') === null)
  assert.equal(await eventRows.count(), 0)
  await seek(58)
  await unattended.click()
  await timeline.getByText('Awaiting acknowledgment').waitFor()
  assert.equal(await timeline.getByText('I stepped out to collect supplies.', { exact: true }).count(), 0)
  await seek(0)
  await sound.click()
  await click('Test sound')
  await expectTones(3)
  await seek(16)
  await expectTones(6)
  await seek(20)
  assert.equal(await page.locator('.active-alerts button').count(), 0)
  await seek(16)
  await expectTones(9)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 0))
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  await page.screenshot({ path: '.tmp/mobile.png' })
  assert.deepEqual(errors, [])
  console.log('Chrome verified audible alerts for absence, obstruction, and visitors, plus quiet grace periods and breaks, mute, direct seeking, replay, acknowledgment, reset, and the mobile layout.')
} finally {
  await browser.close()
}
