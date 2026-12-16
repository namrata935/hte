// Captures README screenshots with Playwright. Usage: npm run screenshots
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const PORT = 4399
const OUT = 'docs/screenshots'
mkdirSync(OUT, { recursive: true })

const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
const stop = () => server.kill()
process.on('exit', stop)

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/`)).ok) return
    } catch {
      /* not ready */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('dev server did not start')
}

await waitForServer()
const browser = await chromium.launch()
const ctx = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 1.5,
})
await ctx.addInitScript(() => {
  localStorage.setItem('bedflow.theme', 'light')
  localStorage.setItem('bedflow.tour', 'done')
})
const page = await ctx.newPage()
// Long pages: grow the viewport rather than using fullPage (which can stall chart animations)
const shot = async (name, tall = false) => {
  if (tall) await page.setViewportSize({ width: 1600, height: 1500 })
  if (tall) await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  if (tall) await page.setViewportSize({ width: 1600, height: 1000 })
}
const go = async (key, wait = 900) => {
  await page.keyboard.press(key)
  await page.waitForTimeout(wait)
}

// tour (fresh context so the first-load tour shows)
{
  const tourPage = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 1.5,
  })
  await tourPage.addInitScript(() => localStorage.setItem('bedflow.theme', 'light'))
  await tourPage.goto(`http://localhost:${PORT}/`)
  await tourPage.waitForTimeout(2600)
  await tourPage.screenshot({ path: `${OUT}/00-tour.png` })
  await tourPage.close()
}

await page.goto(`http://localhost:${PORT}/#/command`)
await page.waitForTimeout(2500)
await go(']', 100) // 60x: fast-forward to the afternoon peak
await page.waitForTimeout(5500)
await go(' ', 400) // pause for a stable frame
await shot('01-command-center')

await page.locator('button[aria-label*="delayed"]').first().click()
await page.waitForTimeout(700)
await shot('02-bed-drawer')
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

await go('2', 1200)
await shot('03-discharge-pipeline')
await go('4', 1800)
await page.getByRole('button', { name: 'All three' }).focus()
await page.keyboard.press('Enter')
await page.waitForTimeout(1800)
await shot('05-forecast-what-if', true)
await go('3', 1800)
await shot('04-turnover-analytics', true)
await go('5', 900)
await shot('06-evs-queue')

// surge
await go('1', 700)
await page.getByRole('button', { name: /Trigger ED surge/ }).click()
await page.evaluate(() => document.activeElement?.blur())
await go(' ', 100) // resume
await page.waitForTimeout(2500)
await go(' ', 400)
await shot('07-ed-surge')

// dark mode
await go('t', 600)
await shot('08-dark-mode')

// command palette
await page.keyboard.press('Control+k')
await page.keyboard.type('card')
await page.waitForTimeout(400)
await shot('09-command-palette')
await page.keyboard.press('Escape')

// wall display
await go('w', 1500)
await shot('10-wall-display')

await browser.close()
stop()
console.log(`Screenshots written to ${OUT}/`)
