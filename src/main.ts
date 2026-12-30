import './styles/main.css'
import { Renderer } from './engine/renderer'
import { Input } from './engine/input'
import { Audio } from './engine/audio'
import { SaveStore, priceOf, type SaveData } from './engine/save'
import { GameLoop } from './engine/loop'
import { i18n } from './engine/i18n'
import { loadCoreAssets, prefetchExtraCars, loadCarModel, isCarModelLoaded } from './game/assets'
import { Game, type GameCallbacks } from './game/game'
import {
  ACCESSORIES, CARS, FINISHES, SPOILERS, WHEELS,
  type CarId, type FinishId, type SpoilerId, type WheelId, itemKey,
} from './game/config'
import { tuning } from './game/tuning'
import { UI, type UIController } from './ui/ui'
import { TouchControls, isTouchDevice } from './ui/touch'

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement
const uiRoot = document.getElementById('ui-root') as HTMLElement
const saveStore = new SaveStore()
const audio = new Audio()

let renderer: Renderer | null = null
let input: Input | null = null
let game: Game | null = null
let touch: TouchControls | null = null
let loop: GameLoop | null = null
let booting = false
let startingRun = false

const callbacks: GameCallbacks = {
  onBank: amount => {
    saveStore.data.money += amount
    saveStore.flush()
    ui.updateWallet()
  },
  onEnd: result => {
    const d = saveStore.data
    d.totalRuns += 1
    d.totalStunts += result.stunts
    d.totalDistance += result.distance
    if (result.reason === 'evaded') d.totalEvaded += 1
    const isRecord = result.elapsed > d.bestTime
    if (isRecord) d.bestTime = result.elapsed
    if (result.earned > d.bestEarned) d.bestEarned = result.earned
    saveStore.flush()
    ui.updateWallet()
    if (result.showResults) ui.showResults(result, isRecord)
  },
  onBanner: (title, subtitle, tone) => ui.showBanner(title, subtitle, tone),
  onPopup: (text, kind, sub) => ui.popup(text, kind, sub),
}

function applySettings(): void {
  const d = saveStore.data
  audio.setVolumes(d.musicVolume, d.sfxVolume, d.muted)
  if (renderer) {
    renderer.applyQuality(d.quality)
    game?.applyShadowQuality()
  }
  game?.setReducedMotion(d.reducedMotion)
}

function previewGarage(carId: CarId): void {
  if (!game) return
  const custom = saveStore.data.cars[carId].custom
  game.updateGarageCar(carId, custom)
  if (!isCarModelLoaded(carId)) {
    void loadCarModel(carId).then(() => {
      if (game && game.mode === 'garage' && ui.currentScreen === 'garage' && ui.garageCar === carId) {
        game.updateGarageCar(carId, saveStore.data.cars[carId].custom)
      }
    }).catch(() => undefined)
  }
}

async function startSelectedRun(): Promise<void> {
  if (!game || !loop || startingRun) return
  startingRun = true
  try {
    const d = saveStore.data
    const carId = d.selectedCar
    audio.unlock()
    audio.startMusic()
    ui.hideModals()
    loop.paused = false
    await game.startRun(carId, d.cars[carId].custom)
    tuning.activate('run')
    loop.resetAccumulator()
    ui.showHud()
  } finally {
    startingRun = false
  }
}

const controller: UIController = {
  getSave: () => saveStore.data,
  getHud: () => (game ? game.hudInfo() : null),
  getMinimap: () => (game ? game.minimapData() : null),
  play: () => { void startSelectedRun() },
  openGarage: () => {
    if (!game || !loop) return
    audio.unlock()
    audio.startMusic()
    const d = saveStore.data
    game.openGarage(d.selectedCar, d.cars[d.selectedCar].custom)
    loop.paused = false
    ui.showGarage()
    previewGarage(d.selectedCar)
  },
  closeGarage: () => {
    if (!game) return
    game.closeGarage()
    audio.startMusic()
    ui.showTitle()
  },
  garagePreview: carId => { previewGarage(carId) },
  buyCar: carId => {
    const d = saveStore.data
    const def = CARS[carId]
    if (d.cars[carId].owned) return
    if (d.money < def.price) {
      ui.toast(i18n.t('toast.notEnough'))
      audio.play('ui_click', 0.5)
      return
    }
    d.money -= def.price
    d.cars[carId].owned = true
    d.selectedCar = carId
    saveStore.flush()
    audio.play('ui_buy', 0.8)
    ui.toast(i18n.t('toast.carBought', { car: def.name }))
    previewGarage(carId)
    ui.refreshGarage()
    ui.updateWallet()
  },
  selectCar: carId => {
    const d = saveStore.data
    if (!d.cars[carId].owned) return
    d.selectedCar = carId
    saveStore.flush()
    audio.play('ui_buy', 0.5)
    ui.toast(i18n.t('toast.selected', { car: CARS[carId].name }))
    previewGarage(carId)
    ui.refreshGarage()
    ui.updateWallet()
  },
  setPaint: hex => {
    const d = saveStore.data
    const carId = ui.garageCar
    if (!d.cars[carId].owned) return
    d.cars[carId].custom.paint = hex
    saveStore.flush()
    audio.play('ui_click', 0.4)
    previewGarage(carId)
    ui.updateWallet()
  },
  equipOrBuy: (kind, id) => {
    const d = saveStore.data
    const carId = ui.garageCar
    if (!d.cars[carId].owned) return
    const key = itemKey(kind, id)
    let bought = false
    if (!d.ownedItems.includes(key)) {
      const price = priceOf(kind, id)
      if (d.money < price) {
        ui.toast(i18n.t('toast.notEnough'))
        audio.play('ui_click', 0.5)
        return
      }
      d.money -= price
      d.ownedItems.push(key)
      bought = true
    }
    const custom = d.cars[carId].custom
    if (kind === 'finish') custom.finish = id as FinishId
    else if (kind === 'wheel') custom.wheels = id as WheelId
    else custom.spoiler = id as SpoilerId
    saveStore.flush()
    const list = kind === 'finish' ? FINISHES : kind === 'wheel' ? WHEELS : SPOILERS
    const itemName = list.find(i => i.id === id)?.name ?? id
    if (bought) {
      audio.play('ui_buy', 0.8)
      ui.toast(i18n.t('toast.bought', { item: itemName }))
    } else {
      audio.play('ui_click', 0.5)
      ui.toast(i18n.t('toast.equipped', { item: itemName }))
    }
    previewGarage(carId)
    ui.updateWallet()
  },
  toggleAccessory: id => {
    const d = saveStore.data
    const carId = ui.garageCar
    if (!d.cars[carId].owned) return
    const custom = d.cars[carId].custom
    const key = itemKey('acc', id)
    const item = ACCESSORIES.find(a => a.id === id)
    if (!item) return
    let bought = false
    if (!d.ownedItems.includes(key)) {
      if (d.money < item.price) {
        ui.toast(i18n.t('toast.notEnough'))
        audio.play('ui_click', 0.5)
        return
      }
      d.money -= item.price
      d.ownedItems.push(key)
      bought = true
    }
    if (custom.accessories.includes(id)) {
      if (!bought) custom.accessories = custom.accessories.filter(a => a !== id)
    } else custom.accessories = [...custom.accessories, id]
    saveStore.flush()
    if (bought) {
      audio.play('ui_buy', 0.8)
      ui.toast(i18n.t('toast.bought', { item: item.name }))
    } else {
      audio.play('ui_click', 0.5)
      ui.toast(custom.accessories.includes(id) ? i18n.t('toast.equipped', { item: item.name }) : i18n.t('toast.saved'))
    }
    previewGarage(carId)
    ui.updateWallet()
  },
  pause: () => {
    if (!game || !loop) return
    if (game.pause()) {
      loop.paused = true
      audio.silenceDrive()
      ui.showPause()
    }
  },
  resume: () => {
    if (!game || !loop) return
    if (game.resume()) {
      loop.paused = false
      loop.resetAccumulator()
      audio.startMusic()
      ui.hideModals()
    }
  },
  restart: () => {
    if (!game || !loop) return
    if (game.mode === 'playing' || game.mode === 'paused') game.quitToTitle()
    loop.paused = false
    ui.hideModals()
    void startSelectedRun()
  },
  quit: () => {
    if (!game || !loop) return
    game.quitToTitle()
    loop.paused = false
    ui.showTitle()
  },
  updateSettings: (patch: Partial<SaveData>) => {
    saveStore.data = { ...saveStore.data, ...patch }
    saveStore.flush()
    applySettings()
  },
  resultsAction: action => {
    if (!game || !loop) return
    if (action === 'retry') {
      ui.hideModals()
      loop.paused = false
      void startSelectedRun()
    } else if (action === 'garage') {
      ui.hideModals()
      controller.openGarage()
    } else {
      game.toTitle()
      ui.showTitle()
    }
  },
  uiSound: name => {
    audio.unlock()
    audio.play(name, name === 'ui_buy' ? 0.7 : 0.5)
  },
  garageRotate: dx => { game?.garageRotate(dx) },
  garageDragging: dragging => { game?.garageDragging(dragging) },
  isTouch: () => isTouchDevice(),
}

const ui = new UI(uiRoot, controller)
const touchDevice = isTouchDevice()
if (touchDevice) document.body.classList.add('has-touch')

function onResize(): void {
  if (!renderer || !game) return
  renderer.resize()
  game.setAspect(window.innerWidth / Math.max(1, window.innerHeight))
}

function setupLoop(): void {
  if (!game || !input) return
  loop = new GameLoop({
    beforeFrame: frameSeconds => {
      input!.update(frameSeconds)
      if (input!.consume('pause')) {
        if (game!.mode === 'playing') controller.pause()
        else if (game!.mode === 'paused') {
          if (ui.currentModal === 'settings') ui.showPause()
          else if (ui.currentModal === 'pause') controller.resume()
        } else if (game!.mode === 'garage') controller.closeGarage()
        else if (game!.mode === 'attract' && (ui.currentModal === 'guide' || ui.currentModal === 'settings')) ui.hideModals()
      }
      if (game!.mode === 'playing') {
        const look = input!.takeLook()
        if (look.x !== 0 || look.y !== 0) game!.follow.orbit(look.x, look.y)
      }
    },
    step: dt => { game!.step(dt) },
    render: (alpha, frameSeconds) => {
      game!.render(alpha, frameSeconds)
      ui.tick(frameSeconds)
      ui.updateHud(frameSeconds)
      input!.endFrame()
    },
  })
  loop.start()
}

function registerTuning(): void {
  if (import.meta.env.DEV) {
    void import('../scripts/manus-tuning/adapter.js')
      .then(adapter => adapter.registerGameTuning(tuning))
      .catch(() => undefined)
  }
}

function exposeDebug(): void {
  const w = window as unknown as Record<string, unknown>
  w.__game = game
  w.__fuga = { game, saveStore, ui, audio, controller, renderer, input, startSelectedRun }
}

async function boot(): Promise<void> {
  if (booting) return
  booting = true
  ui.resetBoot()
  try {
    await loadCoreAssets(audio, (loaded, total, label) => ui.setBootProgress(loaded, total, label))
    ui.setBootProgress(1, 1, i18n.t('boot.world'))
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    if (!renderer) {
      renderer = new Renderer(canvas, saveStore.data.quality)
      input = new Input(canvas)
      input.update(0)
      game = new Game(renderer, input, audio, callbacks, saveStore.data.selectedCar)
      touch = new TouchControls(input)
      game.setReducedMotion(saveStore.data.reducedMotion)
      applySettings()
      setupLoop()
      registerTuning()
      exposeDebug()
      window.addEventListener('resize', onResize)
      onResize()
    }
    prefetchExtraCars()
    const selected = saveStore.data.selectedCar
    if (!isCarModelLoaded(selected)) {
      void loadCarModel(selected).then(() => {
        if (game && game.mode === 'garage' && ui.garageCar === selected) previewGarage(selected)
      }).catch(() => undefined)
    }
    ui.showTitle()
    audio.startMusic()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    ui.showBootError(`${i18n.t('boot.error')} ${msg}`)
  } finally {
    booting = false
  }
}

window.addEventListener('fuga:retry-boot', () => { void boot() })
window.addEventListener('pointerdown', () => {
  audio.unlock()
  if (game && (game.mode === 'attract' || game.mode === 'garage')) audio.startMusic()
})
window.addEventListener('keydown', () => {
  audio.unlock()
  if (game && (game.mode === 'attract' || game.mode === 'garage')) audio.startMusic()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game?.mode === 'playing') controller.pause()
})
window.addEventListener('contextmenu', e => { if (game?.mode === 'playing') e.preventDefault() })

void boot()
void touch
