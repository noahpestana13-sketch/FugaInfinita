// Fuga Infinita — browser smoke test. Build first with `pnpm build`.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
const SAVE_KEY = 'fugainfinita.save.v2'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js', 'preview', '--config', 'scripts/manus-game-assets/vite.config.mjs',
  '--port', String(port), '--strictPort', '--host', '127.0.0.1', '--bypass-lock',
], { stdio: 'ignore' })
let browser
const guard = setTimeout(() => fail('timeout complessivo'), 180_000)

function cleanup() {
  clearTimeout(guard)
  try { server.kill('SIGTERM') } catch {}
}
async function fail(message) {
  console.error(`smoke: FAIL — ${message}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}
async function waitForServer() {
  for (let i = 0; i < 80; i += 1) {
    try { if ((await fetch(url)).ok) return } catch {}
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('server preview non disponibile')
}
function watch(page, errors) {
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('pageerror', error => errors.push(String(error)))
  page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`) })
}
async function openGame(context, errors, seedMoney = 100_000) {
  const page = await context.newPage()
  watch(page, errors)
  await page.addInitScript(({ key, money }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 2, money }))
  }, { key: SAVE_KEY, money: seedMoney })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#title:not(.hidden)', { timeout: 45_000 })
  const title = await page.title()
  if (!/Fuga Infinita/i.test(title)) throw new Error(`titolo HTML non italiano: ${title}`)
  await page.evaluate(async () => {
    await document.fonts.ready
    const favicon = document.querySelector('link[rel="icon"]')
    const faviconHref = favicon?.getAttribute('href')
    if (!faviconHref) throw new Error('favicon PNG non collegata')
    const faviconResponse = await fetch(faviconHref)
    if (!faviconResponse.ok || !faviconResponse.headers.get('content-type')?.includes('image/png')) throw new Error('file favicon PNG non disponibile')
    if (!document.documentElement.lang.startsWith('it')) throw new Error(`lingua documento: ${document.documentElement.lang}`)
  })
  return page
}
const snapshot = page => page.evaluate(() => {
  const { game } = window.__fuga
  const p = game.player
  return {
    mode: game.mode, elapsed: game.run.elapsed, heat: game.run.heat, rate: game.run.rate,
    earned: game.run.earned, pending: game.run.pending, stunts: game.run.stunts,
    phase: game.run.phase, reason: game.run.endReason, police: game.police.count,
    speed: p.speedKmh, x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw,
  }
})
async function waitPlaying(page) {
  await page.waitForFunction(() => window.__fuga?.game?.mode === 'playing', null, { timeout: 20_000 })
  await page.waitForSelector('#hud:not(.hidden)')
}
async function assertHudFits(page, label) {
  const issues = await page.evaluate(() => {
    const selectors = ['.hud-cash', '.hud-wanted', '.hud-timer', '.minimap-wrap', '.hud-speed', '.hud-status', '.touch-drift', '.touch-nitro']
    const boxes = []
    const problems = []
    for (const selector of selectors) {
      const el = document.querySelector(selector)
      if (!el) continue
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.01) continue
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) problems.push(`${selector} fuori schermo`)
      boxes.push({ selector, rect: r })
    }
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i].rect, b = boxes[j].rect
      if (a.right > b.left + 2 && b.right > a.left + 2 && a.bottom > b.top + 2 && b.bottom > a.top + 2) {
        problems.push(`${boxes[i].selector} sovrapposto a ${boxes[j].selector}`)
      }
    }
    return problems
  })
  if (issues.length) throw new Error(`${label}: layout HUD non valido: ${issues.join('; ')}`)
}
async function touchDrag(page, startX, startY, endX, endY) {
  const cdp = await page.context().newCDPSession(page)
  const idle = await page.locator('#stick-base').evaluate(el => ({ active: el.classList.contains('active'), opacity: Number(getComputedStyle(el).opacity) }))
  if (idle.active || idle.opacity > 0.01) throw new Error(`joystick visibile a riposo: ${JSON.stringify(idle)}`)
  const before = await snapshot(page)
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: startX, y: startY, id: 1 }] })
    await page.waitForFunction(() => document.querySelector('#stick-base')?.classList.contains('active'), null, { timeout: 2_000 })
    for (let i = 1; i <= 4; i += 1) {
      const t = i / 4
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: startX + (endX - startX) * t, y: startY + (endY - startY) * t, id: 1 }] })
      await page.waitForTimeout(50)
    }
    await page.waitForTimeout(500)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForFunction(() => !document.querySelector('#stick-base')?.classList.contains('active'), null, { timeout: 2_000 })
  } finally { await cdp.detach() }
  await page.waitForFunction(() => {
    const base = document.querySelector('#stick-base')
    return !!base && Number(getComputedStyle(base).opacity) <= 0.01
  }, null, { timeout: 2_000 })
  const idleAfter = await page.locator('#stick-base').evaluate(el => ({ active: el.classList.contains('active'), opacity: Number(getComputedStyle(el).opacity) }))
  if (idleAfter.active || idleAfter.opacity > 0.01) throw new Error(`joystick non si nasconde al rilascio: ${JSON.stringify(idleAfter)}`)
  const after = await snapshot(page)
  const distance = Math.hypot(after.x - before.x, after.z - before.z)
  if (distance < 0.7) throw new Error(`guida touch non ha mosso l'auto (${distance.toFixed(2)} m)`)
  console.log(`smoke: joystick touch ok — ${distance.toFixed(1)} m`)
}

try {
  await waitForServer()
  const args = ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-unsafe-swiftshader']
  browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, channel: 'chrome' }))
  const errors = []

  // Desktop: garage purchase/customization/persistence and real keyboard gameplay.
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'it-IT' })
  const page = await openGame(desktop, errors)
  await page.screenshot({ path: `${out}/01-titolo.png` })
  const shareMeta = await page.evaluate(() => ({
    ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute('content'),
    ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
    twitterImage: document.querySelector('meta[name="twitter:image"]')?.getAttribute('content'),
  }))
  if (shareMeta.ogTitle !== 'Fuga Infinita' || !shareMeta.ogImage || !shareMeta.twitterImage) throw new Error(`metadati sharing incompleti: ${JSON.stringify(shareMeta)}`)

  await page.click('[data-action="garage"]')
  await page.waitForSelector('#garage:not(.hidden)')
  await page.click('[data-car="viper"]')
  await page.click('#garage-car-actions [data-car-action="buy"]')
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('fugainfinita.save.v2')).cars.viper.owned)
  await page.click('#garage-tabs [data-tab="color"]')
  await page.click('#garage-panel [data-paint="#c6ff33"]')
  await page.click('#garage-tabs [data-tab="finish"]')
  await page.click('#garage-panel [data-kind="finish"][data-id="matte"]')
  await page.click('#garage-tabs [data-tab="wheels"]')
  await page.click('#garage-panel [data-kind="wheel"][data-id="neon"]')
  await page.click('#garage-tabs [data-tab="spoiler"]')
  await page.click('#garage-panel [data-kind="spoiler"][data-id="double"]')
  await page.click('#garage-tabs [data-tab="extra"]')
  await page.click('#garage-panel [data-kind="acc"][data-id="neon"]')
  const custom = await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('fugainfinita.save.v2'))
    return { money: save.money, selected: save.selectedCar, car: save.cars.viper }
  })
  if (custom.selected !== 'viper' || custom.car.custom.paint !== '#c6ff33' || custom.car.custom.finish !== 'matte' || custom.car.custom.wheels !== 'neon' || custom.car.custom.spoiler !== 'double' || !custom.car.custom.accessories.includes('neon')) {
    throw new Error(`acquisto o personalizzazione non persistita: ${JSON.stringify(custom)}`)
  }
  await page.screenshot({ path: `${out}/02-garage-desktop.png` })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#title:not(.hidden)', { timeout: 45_000 })
  await page.click('[data-action="garage"]')
  await page.waitForSelector('#garage:not(.hidden)')
  if (await page.locator('#garage-car-name').textContent() !== 'Viper GT') throw new Error('garage non ha recuperato l’auto selezionata dopo il reload')
  await page.click('#garage-back')

  await page.click('[data-action="play"]')
  await waitPlaying(page)
  const start = await snapshot(page)
  await page.keyboard.down('KeyW')
  try { await page.waitForFunction(t => window.__fuga.game.run.elapsed > t + 0.65, start.elapsed, { timeout: 8_000 }) }
  finally { await page.keyboard.up('KeyW') }
  const driven = await snapshot(page)
  if (driven.mode !== 'playing' || Math.hypot(driven.x - start.x, driven.z - start.z) < 1 || driven.speed < 3) {
    throw new Error(`guida WASD non funzionante: ${JSON.stringify({ start, driven })}`)
  }
  const yawBefore = driven.yaw
  await page.keyboard.down('KeyW'); await page.keyboard.down('KeyD')
  try { await page.waitForFunction(t => window.__fuga.game.run.elapsed > t + 0.4, driven.elapsed, { timeout: 8_000 }) }
  finally { await page.keyboard.up('KeyD'); await page.keyboard.up('KeyW') }
  const steered = await snapshot(page)
  if (Math.abs(steered.yaw - yawBefore) < 0.03) throw new Error('sterzata non ha modificato la direzione')
  await page.screenshot({ path: `${out}/03-guida-desktop.png` })

  await page.keyboard.press('Escape')
  await page.waitForSelector('#pause-resume')
  await page.click('#pause-settings')
  await page.waitForSelector('.settings-card')
  await page.click('.settings-card [data-modal-close]')
  await page.waitForSelector('#pause-resume')
  if ((await snapshot(page)).mode !== 'paused') throw new Error('la pausa non resta sospesa uscendo dalle impostazioni')
  await page.click('#pause-resume')
  await page.waitForFunction(() => window.__fuga.game.mode === 'playing')

  await page.evaluate(() => window.__fuga.game.debugSetTime(124.1))
  await page.waitForFunction(() => window.__fuga.game.run.heat === 5 && window.__fuga.game.police.count === 8)
  await page.waitForFunction(() => document.querySelectorAll('#wanted-stars .star.filled').length === 5)
  const maxHeat = await snapshot(page)
  if (maxHeat.rate !== 255 || maxHeat.police !== 8) throw new Error(`progressione 5 stelle errata: ${JSON.stringify(maxHeat)}`)
  console.log('smoke: 5 stelle, ricompensa 255/s e 8 volanti ok')

  // Reset the deliberate heat probe before the stunt run; keep a patrol within sight so
  // the real stunt flight, rather than the far-away timer, controls the run outcome.
  await page.keyboard.press('Escape')
  await page.waitForSelector('#pause-quit')
  await page.click('#pause-quit')
  await page.waitForSelector('#title:not(.hidden)')
  await page.click('[data-action="play"]')
  await waitPlaying(page)
  await page.evaluate(() => {
    const game = window.__fuga.game
    game.debugSetTime(0)
    game.debugTeleport(0, -42, 0)
    game.run.evade = 0; game.run.arrest = 0
    const patrol = game.police.units[0].vehicle
    patrol.placeAt(0, -55, 0, game.world)
    patrol.speed = 0; patrol.vx = 0; patrol.vz = 0
  })
  // Fly the stunt-park route (boost pad → launch ramp → elevated platform → exit ramp).
  await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft')
  try { await page.waitForFunction(() => window.__fuga.game.run.stunts > 0 || window.__fuga.game.mode !== 'playing', null, { timeout: 16_000 }) }
  finally { await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW') }
  let stunt = await snapshot(page)
  if (stunt.stunts < 1) throw new Error(`nessuna acrobazia completata: ${JSON.stringify(stunt)}`)
  console.log(`smoke: stunt completato — ${stunt.stunts} bonus, ${stunt.earned.toFixed(0)} $ maturati`)

  // Exercise the genuine police contact/arrest rule with a nearby unit and a stopped car.
  await page.evaluate(() => {
    const game = window.__fuga.game
    if (game.mode !== 'playing') return
    const p = game.player
    p.speed = 0; p.vx = 0; p.vz = 0
    const unit = game.police.units[0]
    unit.vehicle.placeAt(p.pos.x + 5, p.pos.z, p.yaw + Math.PI / 2, game.world)
    unit.vehicle.speed = 0; unit.vehicle.vx = 0; unit.vehicle.vz = 0
    game.run.arrest = 1.50
  })
  await page.waitForFunction(() => window.__fuga.game.mode === 'ended', null, { timeout: 12_000 })
  await page.waitForSelector('#res-menu')
  const busted = await snapshot(page)
  if (busted.reason !== 'busted') throw new Error(`atteso arresto, ricevuto ${busted.reason}`)
  const bankedAfterBust = await page.evaluate(() => JSON.parse(localStorage.getItem('fugainfinita.save.v2')).money)
  if (bankedAfterBust <= custom.money) throw new Error(`ricompensa non accreditata dopo arresto (${custom.money} -> ${bankedAfterBust})`)
  await page.screenshot({ path: `${out}/04-arresto.png` })
  console.log(`smoke: arresto e accredito ok — saldo ${bankedAfterBust} $`)

  // Start a fresh run, create real distance and let the normal evasion meter conclude it.
  await page.click('#res-menu')
  await page.waitForSelector('#title:not(.hidden)')
  await page.click('[data-action="play"]')
  await waitPlaying(page)
  await page.evaluate(() => {
    const game = window.__fuga.game
    game.debugSetTime(4)
    game.debugTeleport(-250, -250, 0)
    game.run.evade = 3.12
  })
  await page.waitForFunction(() => window.__fuga.game.mode === 'ended', null, { timeout: 12_000 })
  await page.waitForSelector('#res-menu')
  const evaded = await snapshot(page)
  if (evaded.reason !== 'evaded') throw new Error(`attesa evasione, ricevuto ${evaded.reason}`)
  await page.screenshot({ path: `${out}/05-evasione.png` })
  console.log('smoke: allontanamento e conclusione evasione ok')
  await desktop.close()

  // Phone portrait: review the final two-column showroom composition, then exercise joystick.
  const portrait = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'it-IT' })
  const phone = await openGame(portrait, errors)
  await phone.click('[data-action="garage"]')
  await phone.waitForSelector('#garage:not(.hidden)')
  await phone.waitForTimeout(450)
  const garageBoxes = await phone.evaluate(() => {
    const box = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
    return { left: box('.garage-left'), right: box('.garage-right'), stage: box('#garage-stage'), name: document.querySelector('#garage-car-name').textContent }
  })
  if (garageBoxes.left.bottom + 4 > garageBoxes.right.top) throw new Error(`garage portrait sovrapposto: ${JSON.stringify(garageBoxes)}`)
  await phone.screenshot({ path: `${out}/06-garage-portrait.png` })
  await phone.click('#garage-back')
  await phone.click('[data-action="play"]')
  await waitPlaying(phone)
  await phone.waitForTimeout(300)
  await assertHudFits(phone, 'portrait 390x844')
  await phone.screenshot({ path: `${out}/07-hud-portrait.png` })
  await touchDrag(phone, 92, 620, 92, 565)
  // Right-side drag must orbit the chase camera without interfering with the movement stick.
  const cameraBefore = await phone.evaluate(() => window.__fuga.game.follow.camera.position.toArray())
  const cdp = await phone.context().newCDPSession(phone)
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 315, y: 620, id: 2 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 345, y: 620, id: 2 }] })
    await phone.waitForTimeout(200)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } finally { await cdp.detach() }
  const cameraAfter = await phone.evaluate(() => window.__fuga.game.follow.camera.position.toArray())
  if (Math.hypot(...cameraAfter.map((v, i) => v - cameraBefore[i])) < 0.01) throw new Error('trascinamento destro non ruota la telecamera')
  console.log('smoke: trascinamento destro touch ruota la visuale')
  await phone.close()

  // Small landscape HUD remains within the viewport and its steering pad is hidden at rest.
  const landscape = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'it-IT' })
  const widePhone = await openGame(landscape, errors)
  await widePhone.click('[data-action="play"]')
  await waitPlaying(widePhone)
  await assertHudFits(widePhone, 'landscape 844x390')
  const stick = await widePhone.locator('#stick-base').evaluate(el => ({ active: el.classList.contains('active'), opacity: Number(getComputedStyle(el).opacity) }))
  if (stick.active || stick.opacity > 0.01) throw new Error(`joystick visibile a riposo in orizzontale: ${JSON.stringify(stick)}`)
  await widePhone.screenshot({ path: `${out}/08-hud-landscape.png` })
  await landscape.close()

  if (errors.length) throw new Error(`errori browser/runtime:\n  ${errors.join('\n  ')}`)
  await browser.close()
  cleanup()
  console.log(`smoke: OK — gioco, garage/persistenza, progressione, stunt, arresto/evasione, touch e layout; schermate in ${out}/`)
} catch (error) {
  await fail(error?.message ?? String(error))
}
