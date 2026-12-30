import type { CarId } from './config'

/**
 * Stable runtime URLs registered in assets.lock.json. Keep these as literal paths so the
 * storage route table and offline asset recovery can discover every file.
 */
export const MODEL_URLS: Record<CarId, string> = {
  pulce: '/manus-storage/public/game/sha256/49baf488f2762193ed9b797c048d413c87bc0b211e414c931dc3885a616337c3.glb',
  viper: '/manus-storage/public/game/sha256/b18708a8b6d00ec73d3158226ba2287b8b4e1925fbe993543d50c1464797ae15.glb',
  stallion: '/manus-storage/public/game/sha256/0991c52c7ee28ab329160aa7f1c1b359c98f4fc2537108db3b80754f615a2932.glb',
  fulmine: '/manus-storage/public/game/sha256/8b8bb915fd65c680a6577b485a31f60e91c68541d97cb58b630f13c268e8953d.glb',
}

export const AUDIO_URLS: Record<string, string> = {
  bgm_chase: '/manus-storage/public/game/sha256/86ebca26cde696fc51a90b9e917ebce609e030036228b388ec080604d6c7880a.mp3',
  busted: '/manus-storage/public/game/sha256/3446058e2cac30a07f8cc2bead09caaaa3a9a0a5b35fe9666502e5c57cf1549d.mp3',
  countdown: '/manus-storage/public/game/sha256/78ff062a22addb08edf082bfe441254def7ad2f0df94c14a73bcd5ecfe47e15b.mp3',
  crash: '/manus-storage/public/game/sha256/e88bfac11f16769c6a4579de6a2fa689acc052498c471344dfe5c6b96816abac.mp3',
  engine_loop: '/manus-storage/public/game/sha256/ef9cb132346ce6fe95d3a2d15b3a655a2ace51c769841672482f8411956b59d7.mp3',
  evade: '/manus-storage/public/game/sha256/05ff725da39559519b2e909a97ab815aa575f291af2f37be0f41ff5b09713f9b.mp3',
  jump_whoosh: '/manus-storage/public/game/sha256/4904feb3949ac2db190e6d1b36b91f6405187d9f0d6ea8e379efa8322f5417d3.mp3',
  land_thud: '/manus-storage/public/game/sha256/a212591ff6141baf18da0547a59ebdfdf679acf2bf411c9430d06fa9467b5f0c.mp3',
  near_miss: '/manus-storage/public/game/sha256/4240571aa49c738263990765ec4194f687cb0a97849e65390be97a5e1abb51a1.mp3',
  nitro: '/manus-storage/public/game/sha256/40340f2644cb9badcdc5128880e0de54d27cb8532dbee451d93f58b2b547c930.mp3',
  siren_loop: '/manus-storage/public/game/sha256/ecfc8bc8b188122e8276fec90388f8d8e63a8dbe10acc79609c33294a0987963.mp3',
  stunt_chime: '/manus-storage/public/game/sha256/c36e060914d296360cd9ba359872e0b995ab8ab5a210a15810018497b5c35a26.mp3',
  tire_screech_loop: '/manus-storage/public/game/sha256/03c43594982378404f55ad4655a5957d1637f453d78be8cac54c5c2e4e88cd6c.mp3',
  ui_buy: '/manus-storage/public/game/sha256/f844ed3f34484e83136d6ab7c0aa419a3316d5a0b6a8b29b0f6b4f79c05df54f.mp3',
  ui_click: '/manus-storage/public/game/sha256/a149ce69a3743583971b8d88816492a7bb5c3a8f38b904e4d614cc733bb04535.mp3',
  wanted_up: '/manus-storage/public/game/sha256/ea81962551c0db831d3d5a1d286127ff7cc1c4e9319436a3a82e295a4dac0147.mp3',
}

/** Cars streamed during boot: the starter car plus the two cars used as police/traffic bodies. */
export const CORE_CARS: CarId[] = ['pulce', 'stallion', 'viper']
export const EXTRA_CARS: CarId[] = ['fulmine']

/** Proxy bodies used for NPC traffic and police liveries (all derived from the generated cars). */
export const CORE_AUDIO: string[] = Object.keys(AUDIO_URLS)
