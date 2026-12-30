import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4321
const url = `http://127.0.0.1:${port}/`
mkdirSync('shots-new', { recursive: true })
const server = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--config', 'scripts/manus-game-assets/vite.config.mjs',
  '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock',
], { stdio: 'ignore' })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
await page.addInitScript(() => {
  if (!localStorage.getItem('fugainfinita.save.v2')) localStorage.setItem('fugainfinita.save.v2', JSON.stringify({ version: 2, money: 100000 }))
})
for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break } catch {} await new Promise(r => setTimeout(r, 250)) }
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('#title:not(.hidden)', { timeout: 60000 })
await page.waitForTimeout(4000)
const client = await context.newCDPSession(page)
const shot = async path => {
  const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(path, Buffer.from(data, 'base64'))
}
await shot('shots-new/nuovo-titolo.png')
await page.locator('text=GIOCA ORA').first().click()
await page.waitForTimeout(12000)
await shot('shots-new/nuova-guida.png')
await page.waitForTimeout(4000)
await shot('shots-new/nuova-guida-2.png')
console.log('PAGE_ERRORS:', JSON.stringify(errors.slice(0, 12)))
await browser.close()
server.kill('SIGTERM')
process.exit(0)
