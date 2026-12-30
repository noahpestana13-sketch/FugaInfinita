import { i18n } from '../engine/i18n'
import { formatClock, formatMoney } from '../game/rules'
import {
  ACCESSORIES, CARS, CAR_IDS, FINISHES, PAINTS, SPOILERS, WHEELS, itemKey,
  type AccessoryId, type CarId, type Customization,
} from '../game/config'
import type { SaveData } from '../engine/save'
import type { HudInfo, MinimapData, RunResult } from '../game/game'

export interface UIController {
  getSave(): SaveData
  getHud(): HudInfo | null
  getMinimap(): MinimapData | null
  play(): void
  openGarage(): void
  closeGarage(): void
  garagePreview(carId: CarId): void
  buyCar(carId: CarId): void
  selectCar(carId: CarId): void
  setPaint(hex: string): void
  equipOrBuy(kind: 'finish' | 'wheel' | 'spoiler', id: string): void
  toggleAccessory(id: AccessoryId): void
  pause(): void
  resume(): void
  restart(): void
  quit(): void
  updateSettings(patch: Partial<SaveData>): void
  resultsAction(action: 'retry' | 'garage' | 'menu'): void
  uiSound(name: 'ui_click' | 'ui_buy'): void
  garageRotate(dx: number): void
  garageDragging(dragging: boolean): void
  isTouch(): boolean
}

type GarageTab = 'color' | 'finish' | 'wheels' | 'spoiler' | 'extra'
type ModalName = 'none' | 'pause' | 'settings' | 'guide' | 'results'

const STAR_PATH = 'M12 2.1l3 6.2 6.8.9-5 4.8 1.3 6.8L12 17.6 6 20.9l1.3-6.8-5-4.8 6.8-.9z'
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const starSvg = (cls = '') => `<svg class="star ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`

export class UI {
  private root: HTMLElement
  private controller: UIController
  private screen: 'boot' | 'title' | 'hud' | 'garage' = 'boot'
  private modal: ModalName = 'none'
  private settingsFrom: 'title' | 'pause' = 'title'
  private garageCarId: CarId = 'pulce'
  private garageTab: GarageTab = 'color'
  private lastTimer = ''
  private lastSpeed = -1
  private lastStars = -1
  private lastMoney = ''
  private lastRate = ''
  private lastNext = ''
  private lastStatusKey = ''
  private lastNitro = -1
  private minimapTick = 0
  private bannerTimer = 0
  private toastTimer = 0
  private hudCache: HudInfo | null = null
  private starsPopTimer = 0

  constructor(root: HTMLElement, controller: UIController) {
    this.root = root
    this.controller = controller
    this.build()
    this.bind()
  }

  // ------------------------------------------------------------------ build
  private build(): void {
    this.root.innerHTML = `
      <section id="boot" class="screen boot">
        <div class="boot-card">
          <img class="boot-favicon" src="./favicon.png" alt="Fuga Infinita" width="112" height="112">
          <p class="eyebrow">ARCADE DI FUGA 3D</p>
          <h1 class="logo">FUGA <span>INFINITA</span></h1>
          <p class="tagline" id="boot-tagline">${esc(i18n.t('game.tagline'))}</p>
          <div class="boot-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="boot-bar" id="boot-bar"></div></div>
          <p class="boot-status" id="boot-status">${esc(i18n.t('boot.loading'))}</p>
          <button class="btn btn-primary" id="boot-retry" hidden>${esc(i18n.t('boot.retry'))}</button>
        </div>
      </section>

      <section id="title" class="screen title hidden">
        <div class="title-shade"></div>
        <div class="title-content">
          <div class="title-main">
            <p class="eyebrow">ARCADE DI FUGA 3D · ITALIA</p>
            <h1 class="logo logo-xl">FUGA <span>INFINITA</span></h1>
            <p class="tagline">${esc(i18n.t('game.tagline'))}</p>
            <nav class="menu" aria-label="Menu principale">
              <button class="btn btn-primary btn-play" data-action="play"><span class="play-label">${esc(i18n.t('menu.play'))}</span><span class="play-arrow">→</span></button>
              <div class="menu-grid">
                <button class="btn btn-glass" data-action="garage">${esc(i18n.t('menu.garage'))}</button>
                <button class="btn btn-glass" data-action="guide">${esc(i18n.t('menu.guide'))}</button>
                <button class="btn btn-glass" data-action="settings">${esc(i18n.t('menu.settings'))}</button>
              </div>
            </nav>
            <p class="title-hint" id="title-hint"></p>
          </div>
          <aside class="title-card">
            <div class="wallet-block">
              <span class="label">${esc(i18n.t('title.wallet'))}</span>
              <strong id="title-money">$0</strong>
            </div>
            <div class="title-stat"><span>${esc(i18n.t('title.record'))}</span><strong id="title-record">--</strong></div>
            <div class="title-stat"><span>${esc(i18n.t('title.best'))}</span><strong id="title-best-earned">$0</strong></div>
            <div class="title-stat"><span>${esc(i18n.t('title.car'))}</span><strong id="title-car">Pulce</strong></div>
            <p class="title-version">${esc(i18n.t('title.version'))}</p>
          </aside>
        </div>
      </section>

      <section id="garage" class="screen garage hidden">
        <div class="garage-stage" id="garage-stage" aria-label="${esc(i18n.t('garage.turntable'))}"></div>
        <div class="garage-top">
          <button class="btn btn-ghost" id="garage-back">← ${esc(i18n.t('menu.back'))}</button>
          <div class="garage-wallet"><span>${esc(i18n.t('garage.wallet'))}</span><strong id="garage-money">$0</strong></div>
        </div>
        <aside class="garage-left card">
          <div class="garage-car-head">
            <p class="eyebrow" id="garage-car-class"></p>
            <h2 id="garage-car-name"></h2>
            <p class="garage-tagline" id="garage-car-tagline"></p>
          </div>
          <div class="garage-stats" id="garage-stats"></div>
          <div class="garage-price-row" id="garage-car-actions"></div>
          <div class="garage-car-chips" id="garage-car-chips"></div>
        </aside>
        <aside class="garage-right card">
          <div class="garage-custom-head">
            <h3>${esc(i18n.t('garage.upgradeTitle'))}</h3>
            <span class="garage-owned-count" id="garage-owned-count"></span>
          </div>
          <div class="garage-tabs" id="garage-tabs"></div>
          <div class="garage-panel" id="garage-panel"></div>
          <p class="garage-save-note">${esc(i18n.t('garage.saveNote'))}</p>
        </aside>
      </section>

      <section id="hud" class="hud hidden">
        <div class="hud-top">
          <div class="hud-cash panel">
            <span class="hud-label">${esc(i18n.t('hud.cash'))}</span>
            <strong id="hud-money">$0</strong>
            <span class="hud-rate" id="hud-rate">+$0/s</span>
          </div>
          <div class="hud-wanted panel">
            <span class="hud-label">${esc(i18n.t('hud.wanted'))}</span>
            <div class="wanted-stars" id="wanted-stars" aria-label="${esc(i18n.t('hud.wanted'))}">${[0, 1, 2, 3, 4].map(() => starSvg()).join('')}</div>
            <div class="wanted-progress"><div id="wanted-bar"></div></div>
            <span class="wanted-next" id="wanted-next"></span>
          </div>
          <div class="hud-timer panel">
            <div class="timer-main">
              <span class="hud-label">${esc(i18n.t('hud.survival'))}</span>
              <strong id="hud-timer">00:00</strong>
            </div>
            <span class="hud-best" id="hud-best"></span>
            <button class="icon-btn" id="hud-pause" aria-label="${esc(i18n.t('hud.pause'))}">Ⅱ</button>
          </div>
        </div>

        <div class="hud-banner" id="hud-banner" aria-live="polite"><strong id="banner-title"></strong><span id="banner-sub"></span></div>
        <div class="hud-popups" id="hud-popups" aria-live="polite"></div>

        <div class="hud-bottom">
          <div class="minimap-wrap panel">
            <canvas id="minimap" width="320" height="320" aria-label="Radar"></canvas>
            <span class="minimap-label" id="minimap-label">RADAR</span>
          </div>
          <div class="hud-status panel" id="hud-status">
            <div class="status-head"><span id="status-text"></span><span id="status-pct"></span></div>
            <div class="status-track"><div id="status-bar"></div></div>
            <span class="status-sub" id="status-sub"></span>
          </div>
          <div class="hud-speed panel">
            <div class="speed-line"><strong id="hud-speed">0</strong><span>${esc(i18n.t('hud.kmh'))}</span></div>
            <div class="nitro-line"><span class="hud-label">${esc(i18n.t('hud.nitro'))}</span><div class="nitro-track"><div id="hud-nitro"></div></div></div>
            <span class="hud-car" id="hud-car"></span>
          </div>
        </div>

        <div class="touch-controls" id="touch-controls">
          <div class="stick-zone" id="stick-zone"></div>
          <div class="look-zone" id="look-zone"></div>
          <div class="stick-base" id="stick-base"><div class="stick-knob" id="stick-knob"></div></div>
          <button class="touch-btn touch-drift" data-touch="handbrake" aria-label="${esc(i18n.t('touch.drift'))}">${esc(i18n.t('touch.drift'))}</button>
          <button class="touch-btn touch-nitro" data-touch="nitro" aria-label="${esc(i18n.t('touch.nitro'))}">${esc(i18n.t('touch.nitro'))}</button>
        </div>
      </section>

      <div id="modal-root"></div>
      <div class="global-toast" id="global-toast" role="status"></div>
    `
  }

  private bind(): void {
    this.el('boot-retry').addEventListener('click', () => { this.controller.uiSound('ui_click'); window.dispatchEvent(new CustomEvent('fuga:retry-boot')) })
    this.root.querySelectorAll<HTMLElement>('#title [data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.controller.uiSound('ui_click')
        const action = btn.dataset.action
        if (action === 'play') this.controller.play()
        else if (action === 'garage') this.controller.openGarage()
        else if (action === 'guide') this.openGuide()
        else if (action === 'settings') this.openSettings('title')
      })
    })
    this.el('hud-pause').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.controller.pause() })
    this.el('garage-back').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.controller.closeGarage() })
    this.el('garage-tabs').addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')
      if (!btn) return
      this.garageTab = btn.dataset.tab as GarageTab
      this.controller.uiSound('ui_click')
      this.renderGarage()
    })
    this.el('garage-car-chips').addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-car]')
      if (!btn) return
      const carId = btn.dataset.car as CarId
      this.controller.uiSound('ui_click')
      this.garageCarId = carId
      this.controller.garagePreview(carId)
      this.renderGarage()
    })
    this.el('garage-car-actions').addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-car-action]')
      if (!btn) return
      if (btn.dataset.carAction === 'buy') this.controller.buyCar(this.garageCarId)
      else if (btn.dataset.carAction === 'select') this.controller.selectCar(this.garageCarId)
      this.renderGarage()
    })
    this.el('garage-panel').addEventListener('click', e => {
      const target = e.target as HTMLElement
      const paint = target.closest<HTMLElement>('[data-paint]')
      if (paint) {
        this.controller.setPaint(paint.dataset.paint!)
        this.renderGarage()
        return
      }
      const item = target.closest<HTMLElement>('[data-kind]')
      if (!item) return
      const kind = item.dataset.kind as 'finish' | 'wheel' | 'spoiler' | 'acc'
      const id = item.dataset.id!
      if (kind === 'acc') this.controller.toggleAccessory(id as AccessoryId)
      else this.controller.equipOrBuy(kind, id)
      this.renderGarage()
    })
    // Drag the showroom to rotate the car.
    const stage = this.el('garage-stage')
    let dragging = false, lastX = 0, pointerId = -1
    stage.addEventListener('pointerdown', e => {
      dragging = true; lastX = e.clientX; pointerId = e.pointerId
      stage.setPointerCapture(pointerId)
      this.controller.garageDragging(true)
    })
    stage.addEventListener('pointermove', e => {
      if (!dragging) return
      const dx = e.clientX - lastX
      lastX = e.clientX
      this.controller.garageRotate(dx)
    })
    const endDrag = () => { if (!dragging) return; dragging = false; this.controller.garageDragging(false) }
    stage.addEventListener('pointerup', endDrag)
    stage.addEventListener('pointercancel', endDrag)
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    const node = this.root.querySelector<T>(`#${id}`)
    if (!node) throw new Error(`UI element #${id} missing`)
    return node
  }

  // ------------------------------------------------------------------ boot
  setBootProgress(loaded: number, total: number, label: string): void {
    const pct = total > 0 ? Math.round((loaded / total) * 100) : 0
    this.el('boot-bar').style.width = `${pct}%`
    this.el('boot-status').textContent = `${label} · ${pct}%`
    const bar = this.root.querySelector<HTMLElement>('.boot-progress')
    bar?.setAttribute('aria-valuenow', String(pct))
  }

  showBootError(message: string): void {
    this.el('boot-status').textContent = message
    this.el('boot-retry').hidden = false
    this.el('boot-bar').style.background = 'linear-gradient(90deg,#ff3fa4,#ff6b6b)'
  }

  resetBoot(): void {
    this.el('boot-retry').hidden = true
    this.el('boot-bar').style.background = ''
    this.el('boot-bar').style.width = '0%'
    this.el('boot-status').textContent = i18n.t('boot.loading')
  }

  // ------------------------------------------------------------------ screens
  private hideScreens(): void {
    for (const id of ['boot', 'title', 'garage', 'hud']) this.el(id).classList.add('hidden')
  }

  showTitle(): void {
    this.screen = 'title'
    this.hideScreens()
    this.modal = 'none'
    this.el('modal-root').innerHTML = ''
    this.el('title').classList.remove('hidden')
    this.updateWallet()
    this.el('title-hint').textContent = this.controller.isTouch() ? i18n.t('title.controlsTouch') : i18n.t('title.controls')
    this.renderMinimap(null)
  }

  showHud(): void {
    this.screen = 'hud'
    this.hideScreens()
    this.el('modal-root').innerHTML = ''
    this.modal = 'none'
    this.el('hud').classList.remove('hidden')
    this.lastStars = -1; this.lastTimer = ''; this.lastSpeed = -1; this.lastMoney = ''; this.lastRate = ''; this.lastNext = ''
    this.lastStatusKey = ''; this.lastNitro = -1
    this.el('hud-popups').innerHTML = ''
    this.el('hud-banner').classList.remove('show')
  }

  showGarage(): void {
    this.screen = 'garage'
    this.hideScreens()
    this.el('modal-root').innerHTML = ''
    this.modal = 'none'
    this.garageCarId = this.controller.getSave().selectedCar
    this.garageTab = 'color'
    this.el('garage').classList.remove('hidden')
    this.renderGarage()
  }

  refreshGarage(): void { if (this.screen === 'garage') this.renderGarage() }

  updateWallet(): void {
    const save = this.controller.getSave()
    const money = formatMoney(save.money)
    const tm = this.el('title-money'); if (tm) tm.textContent = money
    const gm = this.el('garage-money'); if (gm) gm.textContent = money
    const rec = this.el('title-record')
    if (rec) rec.textContent = save.bestTime > 0 ? formatClock(save.bestTime) : i18n.t('title.noRecord')
    const be = this.el('title-best-earned'); if (be) be.textContent = formatMoney(save.bestEarned)
    const car = this.el('title-car'); if (car) car.textContent = CARS[save.selectedCar].name
  }

  // ------------------------------------------------------------------ garage
  private renderGarage(): void {
    const save = this.controller.getSave()
    const carId = this.garageCarId
    const def = CARS[carId]
    const carSave = save.cars[carId]
    const owned = carSave.owned
    this.el('garage-money').textContent = formatMoney(save.money)
    this.el('garage-car-class').textContent = def.className.toUpperCase()
    this.el('garage-car-name').textContent = def.name
    this.el('garage-car-tagline').textContent = def.tagline
    const statDefs: [string, number][] = [
      [i18n.t('garage.stats.speed'), def.stats.speed],
      [i18n.t('garage.stats.accel'), def.stats.accel],
      [i18n.t('garage.stats.handling'), def.stats.handling],
      [i18n.t('garage.stats.nitro'), def.stats.nitro],
    ]
    this.el('garage-stats').innerHTML = statDefs.map(([label, value]) => `
      <div class="stat-bar-row"><span>${esc(label)}</span><div class="stat-pips">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= value ? 'on' : ''}"></i>`).join('')}</div></div>
    `).join('')

    const actions = this.el('garage-car-actions')
    if (!owned) {
      actions.innerHTML = `<button class="btn btn-buy" data-car-action="buy">${esc(i18n.t('garage.buy'))} · ${esc(formatMoney(def.price))}</button>`
    } else if (save.selectedCar === carId) {
      actions.innerHTML = `<span class="badge-selected">✓ ${esc(i18n.t('garage.selected'))}</span>`
    } else {
      actions.innerHTML = `<button class="btn btn-primary btn-small" data-car-action="select">${esc(i18n.t('garage.select'))}</button>`
    }

    this.el('garage-car-chips').innerHTML = CAR_IDS.map(id => {
      const c = CARS[id]
      const cs = save.cars[id]
      const active = id === carId
      return `<button class="car-chip ${active ? 'active' : ''} ${cs.owned ? 'owned' : 'locked'}" data-car="${id}">
        <span class="chip-dot" style="background:${cs.custom.paint}"></span>
        <span class="chip-text"><strong>${esc(c.name)}</strong><small>${cs.owned ? (save.selectedCar === id ? esc(i18n.t('garage.selected')) : esc(i18n.t('garage.ownedTag'))) : esc(formatMoney(c.price))}</small></span>
      </button>`
    }).join('')

    const ownedCount = CAR_IDS.filter(id => save.cars[id].owned).length
    this.el('garage-owned-count').textContent = i18n.t('garage.ownedCount', { owned: ownedCount, total: CAR_IDS.length })

    const tabs: [GarageTab, string][] = [
      ['color', i18n.t('garage.tab.color')], ['finish', i18n.t('garage.tab.finish')],
      ['wheels', i18n.t('garage.tab.wheels')], ['spoiler', i18n.t('garage.tab.spoiler')], ['extra', i18n.t('garage.tab.extra')],
    ]
    this.el('garage-tabs').innerHTML = tabs.map(([id, label]) => `<button class="tab-btn ${id === this.garageTab ? 'active' : ''}" data-tab="${id}">${esc(label)}</button>`).join('')

    const panel = this.el('garage-panel')
    if (!owned) {
      panel.innerHTML = `<div class="garage-locked"><strong>${esc(i18n.t('garage.notOwned'))}</strong><p>${esc(i18n.t('garage.locked'))}</p><button class="btn btn-buy" data-car-action="buy">${esc(i18n.t('garage.buy'))} · ${esc(formatMoney(def.price))}</button></div>`
      panel.querySelector('[data-car-action="buy"]')?.addEventListener('click', () => { this.controller.buyCar(carId); this.renderGarage() })
      return
    }
    const custom = carSave.custom
    if (this.garageTab === 'color') {
      panel.innerHTML = `<p class="panel-note">${esc(i18n.t('garage.paintTitle'))} · <strong>${esc(PAINTS.find(p => p.id === custom.paint)?.name ?? '')}</strong></p>
        <div class="swatch-grid">${PAINTS.map(p => `<button class="swatch ${p.id.toLowerCase() === custom.paint.toLowerCase() ? 'active' : ''}" data-paint="${p.id}" style="--sw:${p.id}" aria-label="${esc(p.name)}" title="${esc(p.name)}"></button>`).join('')}</div>`
      return
    }
    if (this.garageTab === 'extra') {
      panel.innerHTML = `<p class="panel-note">${esc(i18n.t('garage.extraTitle'))}</p><div class="item-list">${ACCESSORIES.map(item => {
        const ownedItem = save.ownedItems.includes(itemKey('acc', item.id))
        const equipped = custom.accessories.includes(item.id)
        return `<button class="item-card ${equipped ? 'equipped' : ''}" data-kind="acc" data-id="${item.id}">
          <span class="item-info"><strong>${esc(item.name)}</strong><small>${esc(item.desc)}</small></span>
          <span class="item-action ${equipped ? 'is-on' : ownedItem ? '' : 'is-buy'}">${equipped ? '✓ ' + esc(i18n.t('garage.equipped')) : ownedItem ? esc(i18n.t('garage.equip')) : esc(formatMoney(item.price))}</span>
        </button>`
      }).join('')}</div>`
      return
    }
    const list = this.garageTab === 'finish' ? FINISHES : this.garageTab === 'wheels' ? WHEELS : SPOILERS
    const kind = this.garageTab === 'finish' ? 'finish' : this.garageTab === 'wheels' ? 'wheel' : 'spoiler'
    const current = this.garageTab === 'finish' ? custom.finish : this.garageTab === 'wheels' ? custom.wheels : custom.spoiler
    const title = this.garageTab === 'finish' ? i18n.t('garage.finishTitle') : this.garageTab === 'wheels' ? i18n.t('garage.wheelsTitle') : i18n.t('garage.spoilerTitle')
    panel.innerHTML = `<p class="panel-note">${esc(title)}</p><div class="item-list">${list.map(item => {
      const ownedItem = save.ownedItems.includes(itemKey(kind as 'finish' | 'wheel' | 'spoiler', item.id))
      const equipped = item.id === current
      return `<button class="item-card ${equipped ? 'equipped' : ''}" data-kind="${kind}" data-id="${item.id}">
        <span class="item-info"><strong>${esc(item.name)}</strong><small>${esc(item.desc)}</small></span>
        <span class="item-action ${equipped ? 'is-on' : ownedItem ? '' : 'is-buy'}">${equipped ? '✓ ' + esc(i18n.t('garage.equipped')) : ownedItem ? esc(i18n.t('garage.equip')) : esc(formatMoney(item.price))}</span>
      </button>`
    }).join('')}</div>`
  }

  // ------------------------------------------------------------------ modals
  private openModal(name: ModalName, html: string): void {
    this.modal = name
    this.el('modal-root').innerHTML = html
  }

  hideModals(): void {
    this.modal = 'none'
    this.el('modal-root').innerHTML = ''
  }

  openGuide(): void {
    this.openModal('guide', `
      <div class="modal-backdrop" data-close="1">
        <div class="modal guide-card" role="dialog" aria-modal="true" aria-label="${esc(i18n.t('guide.title'))}">
          <div class="modal-head"><p class="eyebrow">${esc(i18n.t('menu.guide'))}</p><h2>${esc(i18n.t('guide.title'))}</h2></div>
          <div class="guide-grid">
            <div class="guide-item"><h3>${esc(i18n.t('guide.goalTitle'))}</h3><p>${esc(i18n.t('guide.goal'))}</p></div>
            <div class="guide-item"><h3>${esc(i18n.t('guide.heatTitle'))}</h3><p>${esc(i18n.t('guide.heat'))}</p></div>
            <div class="guide-item"><h3>${esc(i18n.t('guide.stuntTitle'))}</h3><p>${esc(i18n.t('guide.stunt'))}</p></div>
            <div class="guide-item wide"><h3>${esc(i18n.t('guide.controlsTitle'))}</h3>
              <p>${esc(i18n.t('guide.controlsKeyboard'))}</p>
              <p>${esc(i18n.t('guide.controlsGamepad'))}</p>
              <p>${esc(i18n.t('guide.controlsTouch'))}</p>
            </div>
            <div class="guide-item wide"><h3>${esc(i18n.t('guide.tipsTitle'))}</h3><p>${esc(i18n.t('guide.tips'))}</p></div>
          </div>
          <div class="modal-actions"><button class="btn btn-primary" data-modal-close="1">${esc(i18n.t('guide.close'))}</button></div>
        </div>
      </div>`)
    this.bindModalClose()
  }

  private bindModalClose(): void {
    this.el('modal-root').querySelectorAll<HTMLElement>('[data-modal-close], [data-close]').forEach(node => {
      node.addEventListener('click', e => {
        if (e.target !== node && node.dataset.close === '1') return
        this.controller.uiSound('ui_click')
        if (this.settingsFrom === 'pause' && this.modal === 'settings') this.showPause()
        else this.hideModals()
      })
    })
  }

  openSettings(from: 'title' | 'pause'): void {
    this.settingsFrom = from
    const save = this.controller.getSave()
    const qualityBtn = (q: 'low' | 'medium' | 'high') => `<button class="seg-btn ${save.quality === q ? 'active' : ''}" data-quality="${q}">${esc(i18n.t(`settings.quality.${q}`))}</button>`
    this.openModal('settings', `
      <div class="modal-backdrop">
        <div class="modal settings-card" role="dialog" aria-modal="true" aria-label="${esc(i18n.t('settings.title'))}">
          <div class="modal-head"><p class="eyebrow">${esc(i18n.t('menu.settings'))}</p><h2>${esc(i18n.t('settings.title'))}</h2></div>
          <section class="settings-section">
            <h3>${esc(i18n.t('settings.audio'))}</h3>
            <label class="slider-row"><span>${esc(i18n.t('settings.music'))}</span><input type="range" id="set-music" min="0" max="100" value="${Math.round(save.musicVolume * 100)}"><output id="set-music-out">${Math.round(save.musicVolume * 100)}%</output></label>
            <label class="slider-row"><span>${esc(i18n.t('settings.sfx'))}</span><input type="range" id="set-sfx" min="0" max="100" value="${Math.round(save.sfxVolume * 100)}"><output id="set-sfx-out">${Math.round(save.sfxVolume * 100)}%</output></label>
            <div class="toggle-row"><span>${esc(i18n.t('settings.mute'))}</span><button class="toggle-btn ${save.muted ? 'on' : ''}" id="set-mute" aria-pressed="${save.muted}">${save.muted ? esc(i18n.t('settings.on')) : esc(i18n.t('settings.off'))}</button></div>
          </section>
          <section class="settings-section">
            <h3>${esc(i18n.t('settings.display'))}</h3>
            <div class="toggle-row"><span>${esc(i18n.t('settings.quality'))}</span><div class="segmented" id="set-quality">${qualityBtn('low')}${qualityBtn('medium')}${qualityBtn('high')}</div></div>
            <div class="toggle-row"><span>${esc(i18n.t('settings.reducedMotion'))}<small>${esc(i18n.t('settings.reducedMotionDesc'))}</small></span><button class="toggle-btn ${save.reducedMotion ? 'on' : ''}" id="set-motion" aria-pressed="${save.reducedMotion}">${save.reducedMotion ? esc(i18n.t('settings.on')) : esc(i18n.t('settings.off'))}</button></div>
          </section>
          <section class="settings-section controls-section">
            <h3>${esc(i18n.t('settings.controls'))}</h3>
            <p>${esc(i18n.t('settings.controlsText'))}</p>
          </section>
          <div class="modal-actions"><button class="btn btn-primary" data-modal-close="1">${esc(i18n.t('settings.back'))}</button></div>
        </div>
      </div>`)
    this.bindModalClose()
    const music = this.el<HTMLInputElement>('set-music')
    const sfx = this.el<HTMLInputElement>('set-sfx')
    music.addEventListener('input', () => {
      this.el('set-music-out').textContent = `${music.value}%`
      this.controller.updateSettings({ musicVolume: Number(music.value) / 100 })
    })
    sfx.addEventListener('input', () => {
      this.el('set-sfx-out').textContent = `${sfx.value}%`
      this.controller.updateSettings({ sfxVolume: Number(sfx.value) / 100 })
    })
    this.el('set-mute').addEventListener('click', e => {
      const next = !this.controller.getSave().muted
      this.controller.updateSettings({ muted: next })
      const btn = e.currentTarget as HTMLElement
      btn.classList.toggle('on', next)
      btn.setAttribute('aria-pressed', String(next))
      btn.textContent = next ? i18n.t('settings.on') : i18n.t('settings.off')
    })
    this.el('set-motion').addEventListener('click', e => {
      const next = !this.controller.getSave().reducedMotion
      this.controller.updateSettings({ reducedMotion: next })
      const btn = e.currentTarget as HTMLElement
      btn.classList.toggle('on', next)
      btn.setAttribute('aria-pressed', String(next))
      btn.textContent = next ? i18n.t('settings.on') : i18n.t('settings.off')
    })
    this.el('set-quality').addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-quality]')
      if (!btn) return
      const q = btn.dataset.quality as 'low' | 'medium' | 'high'
      this.controller.updateSettings({ quality: q })
      this.el('set-quality').querySelectorAll<HTMLElement>('[data-quality]').forEach(b => b.classList.toggle('active', b.dataset.quality === q))
    })
  }

  showPause(): void {
    this.settingsFrom = 'title'
    this.openModal('pause', `
      <div class="modal-backdrop">
        <div class="modal pause-card" role="dialog" aria-modal="true" aria-label="${esc(i18n.t('pause.title'))}">
          <div class="modal-head"><p class="eyebrow">${esc(i18n.t('hud.pause'))}</p><h2>${esc(i18n.t('pause.title'))}</h2><p class="modal-sub">${esc(i18n.t('pause.subtitle'))}</p></div>
          <div class="pause-actions">
            <button class="btn btn-primary" id="pause-resume">${esc(i18n.t('pause.resume'))}</button>
            <button class="btn btn-glass" id="pause-restart">${esc(i18n.t('pause.restart'))}</button>
            <button class="btn btn-glass" id="pause-settings">${esc(i18n.t('pause.settings'))}</button>
            <button class="btn btn-danger" id="pause-quit">${esc(i18n.t('pause.quit'))}</button>
          </div>
          <p class="pause-note">${esc(i18n.t('pause.quitNote'))}</p>
        </div>
      </div>`)
    this.el('pause-resume').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.controller.resume() })
    this.el('pause-restart').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.controller.restart() })
    this.el('pause-settings').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.openSettings('pause') })
    this.el('pause-quit').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.controller.quit() })
  }

  showResults(result: RunResult, isRecord: boolean): void {
    const save = this.controller.getSave()
    const title = i18n.t('results.busted')
    const sub = i18n.t('results.bustedSub')
    const car = CARS[result.carId].name
    this.openModal('results', `
      <div class="modal-backdrop">
        <div class="modal results-card is-busted" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="results-head">
            <p class="eyebrow">${esc(i18n.t('results.car'))}: ${esc(car)}</p>
            <h2 class="results-title" id="results-title">${esc(title)}</h2>
            <p class="results-sub" id="results-sub">${esc(sub)}</p>
            <div class="results-stars">${[1, 2, 3, 4, 5].map(n => `<span class="res-star ${n <= result.heat ? 'on' : ''}">${starSvg()}</span>`).join('')}</div>
            ${isRecord ? `<span class="record-badge">★ ${esc(i18n.t('results.newRecord'))}</span>` : ''}
          </div>
          <div class="results-grid">
            <div class="res-stat"><span>${esc(i18n.t('results.time'))}</span><strong id="res-time">${esc(formatClock(result.elapsed))}</strong><small>${esc(i18n.t('results.bestRecord', { time: formatClock(save.bestTime) }))}</small></div>
            <div class="res-stat highlight"><span>${esc(i18n.t('results.earned'))}</span><strong id="res-earned">${esc(formatMoney(result.earned))}</strong><small>${esc(i18n.t('results.bestEarned', { money: formatMoney(save.bestEarned) }))}</small></div>
            <div class="res-stat"><span>${esc(i18n.t('results.stunts'))}</span><strong id="res-stunts">${result.stunts}</strong></div>
            <div class="res-stat"><span>${esc(i18n.t('results.nearMisses'))}</span><strong id="res-near">${result.nearMisses}</strong></div>
            <div class="res-stat"><span>${esc(i18n.t('results.topSpeed'))}</span><strong id="res-speed">${Math.round(result.topSpeed)} km/h</strong></div>
            <div class="res-stat"><span>${esc(i18n.t('results.distance'))}</span><strong id="res-dist">${(result.distance / 1000).toFixed(2)} km</strong></div>
          </div>
          <div class="results-total"><span>${esc(i18n.t('results.total'))}</span><strong id="res-total">${esc(formatMoney(save.money))}</strong></div>
          <div class="results-actions">
            <button class="btn btn-primary" id="res-retry">${esc(i18n.t('results.retry'))}</button>
            <button class="btn btn-glass" id="res-garage">${esc(i18n.t('results.garage'))}</button>
            <button class="btn btn-glass" id="res-menu">${esc(i18n.t('results.menu'))}</button>
          </div>
        </div>
      </div>`)
    this.el('res-retry').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.controller.resultsAction('retry') })
    this.el('res-garage').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.controller.resultsAction('garage') })
    this.el('res-menu').addEventListener('click', () => { this.controller.uiSound('ui_click'); this.controller.resultsAction('menu') })
  }

  // ------------------------------------------------------------------ HUD events
  showBanner(title: string, subtitle: string, tone: 'heat' | 'busted' | 'info'): void {
    const el = this.el('hud-banner')
    this.el('banner-title').textContent = title
    this.el('banner-sub').textContent = subtitle
    el.className = `hud-banner show tone-${tone}`
    this.bannerTimer = 2.6
    // Restart the entry animation.
    el.style.animation = 'none'
    void el.offsetWidth
    el.style.animation = ''
  }

  popup(text: string, kind: 'money' | 'stunt' | 'near' | 'boost' | 'info', sub?: string): void {
    const wrap = this.el('hud-popups')
    const div = document.createElement('div')
    div.className = `hud-popup kind-${kind}`
    div.innerHTML = `<strong>${esc(text)}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}`
    wrap.appendChild(div)
    while (wrap.children.length > 4) wrap.removeChild(wrap.firstElementChild!)
    window.setTimeout(() => { div.classList.add('out'); window.setTimeout(() => div.remove(), 350) }, 1500)
  }

  toast(text: string): void {
    const el = this.el('global-toast')
    el.textContent = text
    el.classList.add('show')
    this.toastTimer = 2.2
  }

  // ------------------------------------------------------------------ HUD update
  updateHud(_frameDt: number): void {
    if (this.screen !== 'hud') return
    const info = this.controller.getHud()
    if (!info) return
    this.hudCache = info
    const save = this.controller.getSave()

    const moneyText = formatMoney(save.money)
    if (moneyText !== this.lastMoney) { this.el('hud-money').textContent = moneyText; this.lastMoney = moneyText }
    const rateText = `+${formatMoney(info.rate)}/s`
    if (rateText !== this.lastRate) { this.el('hud-rate').textContent = rateText; this.lastRate = rateText }

    const timerText = formatClock(info.elapsed)
    if (timerText !== this.lastTimer) {
      this.el('hud-timer').textContent = timerText
      this.lastTimer = timerText
    }
    const bestText = `${i18n.t('hud.best')}: ${save.bestTime > 0 ? formatClock(save.bestTime) : '--:--'}`
    this.el('hud-best').textContent = bestText

    if (info.heat !== this.lastStars) {
      const stars = this.el('wanted-stars').querySelectorAll<SVGElement>('.star')
      stars.forEach((star, i) => {
        const on = i < info.heat
        star.classList.toggle('filled', on)
        if (on && i >= this.lastStars) {
          star.classList.remove('pop')
          void (star as unknown as HTMLElement).offsetWidth
          star.classList.add('pop')
        }
      })
      this.lastStars = info.heat
      this.starsPopTimer = 0.7
    }
    const bar = this.el('wanted-bar')
    bar.style.width = `${Math.round(info.heatProgress * 100)}%`
    let nextText: string
    if (info.heat >= 5) nextText = i18n.t('hud.maxHeat')
    else nextText = i18n.t('hud.nextStar', { seconds: Math.ceil(info.nextStarIn) })
    if (nextText !== this.lastNext) { this.el('wanted-next').textContent = nextText; this.lastNext = nextText }

    const speed = Math.round(info.speedKmh)
    if (speed !== this.lastSpeed) {
      this.el('hud-speed').textContent = String(speed)
      this.lastSpeed = speed
    }
    const nitroPct = Math.round(info.nitro)
    if (nitroPct !== this.lastNitro) {
      const n = this.el('hud-nitro')
      n.style.width = `${nitroPct}%`
      n.classList.toggle('active', info.nitroActive)
      this.lastNitro = nitroPct
    }
    this.el('hud-car').textContent = `${info.carName}${info.handbrake ? ' · DRIFT' : ''}`

    this.updateStatus(info)
    this.renderMinimap(this.controller.getMinimap())
    this.updateWallet()
  }

  private updateStatus(info: HudInfo): void {
    const el = this.el('hud-status')
    const textEl = this.el('status-text')
    const pctEl = this.el('status-pct')
    const barEl = this.el('status-bar')
    const subEl = this.el('status-sub')
    let key = ''
    let text = ''
    let pct = 0
    let tone = 'info'
    let showBar = true
    let sub = ''
    if (info.arrestProgress > 0.02) {
      key = 'arrest'
      text = i18n.t('hud.arrest')
      pct = Math.round(info.arrestProgress * 100)
      tone = 'danger'
      sub = i18n.t('hud.arrestHint')
    } else if (info.intro) {
      key = `intro:${this.controller.isTouch() ? 't' : 'k'}`
      text = ''
      tone = 'intro'
      showBar = false
      sub = ''
    } else {
      el.classList.add('hidden')
      this.lastStatusKey = 'none'
      return
    }
    el.classList.remove('hidden')
    el.dataset.tone = tone
    if (key !== this.lastStatusKey) {
      this.lastStatusKey = key
      if (tone === 'intro') {
        textEl.textContent = i18n.t('hud.survival')
        subEl.textContent = this.controller.isTouch() ? i18n.t('hud.hintTouch') : i18n.t('hud.hintKeyboard')
      } else {
        textEl.textContent = text
        subEl.textContent = sub
      }
    }
    if (tone !== 'intro') {
      // Keep the arrest meter and hint current.
      textEl.textContent = text
      subEl.textContent = sub
    }
    if (showBar) {
      pctEl.textContent = `${pct}%`
      barEl.style.width = `${pct}%`
      barEl.parentElement!.style.display = ''
    } else {
      pctEl.textContent = ''
      barEl.parentElement!.style.display = 'none'
    }
  }

  private renderMinimap(data: MinimapData | null): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#minimap')
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const W = canvas.width, H = canvas.height
    ctx.clearRect(0, 0, W, H)
    const grad = ctx.createRadialGradient(W / 2, H / 2, W * 0.1, W / 2, H / 2, W * 0.7)
    grad.addColorStop(0, '#151b3d')
    grad.addColorStop(1, '#090c20')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)
    if (!data) return
    const extent = data.bounds + 14
    const scale = W / (extent * 2)
    const toX = (x: number) => W / 2 + x * scale
    const toY = (z: number) => H / 2 + z * scale

    // Blocks.
    for (const bx of data.blockCoords) {
      for (const bz of data.blockCoords) {
        ctx.fillStyle = '#232a55'
        const x = toX(bx - 29), y = toY(bz - 29)
        const s = 58 * scale
        ctx.fillRect(x, y, s, s)
        ctx.fillStyle = 'rgba(255,255,255,0.045)'
        ctx.fillRect(x + 2, y + 2, s - 4, 2)
      }
    }
    // Stunt pieces.
    for (const s of data.stunts) {
      ctx.fillStyle = s.kind === 'platform' ? 'rgba(255,63,164,0.65)' : 'rgba(255,180,80,0.75)'
      const w = Math.max(3, s.w * scale), h = Math.max(3, s.d * scale)
      ctx.fillRect(toX(s.x) - w / 2, toY(s.z) - h / 2, w, h)
    }
    // Boost pads.
    ctx.fillStyle = '#ffd447'
    for (const p of data.pads) {
      ctx.beginPath()
      ctx.arc(toX(p.x), toY(p.z), 2.6, 0, Math.PI * 2)
      ctx.fill()
    }
    // Police.
    for (const p of data.police) {
      const cx = toX(p.x), cy = toY(p.z)
      ctx.beginPath()
      ctx.arc(cx, cy, 8, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,60,80,0.28)'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(cx, cy, 4.2, 0, Math.PI * 2)
      ctx.fillStyle = '#ff3355'
      ctx.fill()
      ctx.lineWidth = 1.2
      ctx.strokeStyle = '#ffd0d8'
      ctx.stroke()
    }
    // Player arrow.
    const px = toX(data.playerX), py = toY(data.playerZ)
    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(Math.PI - data.yaw)
    ctx.beginPath()
    ctx.moveTo(0, -11)
    ctx.lineTo(8, 8)
    ctx.lineTo(0, 4)
    ctx.lineTo(-8, 8)
    ctx.closePath()
    ctx.fillStyle = '#fff36b'
    ctx.fill()
    ctx.lineWidth = 1.8
    ctx.strokeStyle = '#0a0d1f'
    ctx.stroke()
    ctx.restore()
    const label = this.el('minimap-label')
    label.textContent = 'RADAR'
    label.classList.remove('safe')
  }

  tick(frameDt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= frameDt
      if (this.bannerTimer <= 0) this.el('hud-banner').classList.remove('show')
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= frameDt
      if (this.toastTimer <= 0) this.el('global-toast').classList.remove('show')
    }
    this.minimapTick += frameDt
    if (this.starsPopTimer > 0) this.starsPopTimer -= frameDt
  }

  get currentModal(): ModalName { return this.modal }
  get currentScreen(): string { return this.screen }
  get cachedHud(): HudInfo | null { return this.hudCache }
  get garageCar(): CarId { return this.garageCarId }
  get garageCurrentTab(): GarageTab { return this.garageTab }
  getCustomizationFor(carId: CarId): Customization { return this.controller.getSave().cars[carId].custom }
}
