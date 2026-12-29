// 🌱 Ginger's farm: the rules, the same on the phone (so a tap answers at once) and on the
// server (which decides). Kind on purpose: nothing ever dies or is taken away, long flights
// are fine, and visits are counted, never a streak that can break. No AI, no cost, no real money.
import type { Season } from '@/lib/season'
import { finishQuiz, quizDone, QUIZ_COINS, type Malay } from '@/lib/malay'

export type Crop = { id: string; name: string; many: string; mins: number; cost: number; sell: number; xp: number; level: number; season?: 'xmas' | 'cny' }
const C = (id: string, name: string, many: string, mins: number, cost: number, sell: number, xp: number, level: number, season?: 'xmas' | 'cny'): Crop => ({ id, name, many, mins, cost, sell, xp, level, season })
export const CROPS: Crop[] = [
  C('candy', 'Candy cane', 'candy canes', 2, 5, 11, 1, 1, 'xmas'),
  C('mandarin', 'Mandarin', 'mandarins', 2, 5, 11, 1, 1, 'cny'),
  C('holly', 'Holly', 'hollies', 10, 8, 20, 2, 1, 'xmas'),
  C('berry', 'Strawberry', 'strawberries', 10, 8, 20, 2, 1),
  C('ginger', 'Gingerbread', 'gingerbread men', 30, 12, 32, 4, 2, 'xmas'),
  C('plum', 'Plum blossom', 'plum blossoms', 30, 12, 32, 4, 2, 'cny'),
  C('present', 'Present bush', 'present bushes', 60, 16, 44, 5, 2, 'xmas'),
  C('tulip', 'Tulip', 'tulips', 60, 16, 44, 5, 2),
  C('poin', 'Poinsettia', 'poinsettias', 120, 22, 64, 8, 3, 'xmas'),
  C('bamboo', 'Lucky bamboo', 'lucky bamboos', 120, 22, 64, 8, 3, 'cny'),
  C('sock', 'Stocking tree', 'stocking trees', 240, 30, 92, 11, 3, 'xmas'),
  C('sun', 'Sunflower', 'sunflowers', 240, 30, 92, 11, 3),
  C('tree', 'Christmas tree', 'Christmas trees', 480, 40, 135, 16, 4, 'xmas'),
  C('lantern', 'Lantern tree', 'lantern trees', 480, 40, 135, 16, 4, 'cny'),
  C('pudding', 'Christmas pudding', 'Christmas puddings', 720, 50, 175, 20, 5, 'xmas'),
  C('pumpkin', 'Pumpkin', 'pumpkins', 720, 50, 175, 20, 5),
  C('star', 'Christmas star', 'Christmas stars', 1200, 60, 240, 26, 5, 'xmas'),
  C('rose', 'Layover rose', 'layover roses', 1200, 60, 240, 26, 5),
]
export const cropOf = (id: string) => CROPS.find(c => c.id === id)
export const seeds = (season: Season) => CROPS.filter(c => (season === 'xmas' ? c.season === 'xmas' : !c.season || c.season === season)) // at Christmas everything is Christmas

export type Deco = { id: string; name: string; cost: number; season?: 'xmas' | 'cny' }
export const DECOS: Deco[] = [
  { id: 'gifts', name: 'Presents', cost: 60, season: 'xmas' }, { id: 'snowman', name: 'Snowman', cost: 120, season: 'xmas' }, { id: 'lights', name: 'Fairy lights', cost: 200, season: 'xmas' }, { id: 'pup', name: 'Husky puppy', cost: 280, season: 'xmas' }, { id: 'sleigh', name: 'Santa’s sleigh', cost: 450, season: 'xmas' },
  { id: 'drum', name: 'Festival drum', cost: 60, season: 'cny' }, { id: 'goat', name: 'Lucky goat', cost: 120, season: 'cny' }, { id: 'lamps', name: 'Red lanterns', cost: 200, season: 'cny' }, { id: 'arch', name: 'Moon gate', cost: 400, season: 'cny' },
  { id: 'bench', name: 'Bench', cost: 90 }, { id: 'balloon', name: 'Hot-air balloon', cost: 300 }, { id: 'plane', name: 'Little plane', cost: 600 },
]
export const decos = (season: Season) => DECOS.filter(d => (season === 'xmas' ? d.season === 'xmas' : !d.season || d.season === season))

export type Order = { c: string; n: number; have: number }
export type Farm = { v: 1; coins: number; xp: number; plots: ({ c: string; at: number } | null)[]; deco: string[]; order: Order; done: number; gift: string; visits: number; ride?: string; malay?: Malay }
export const MAX_PLOTS = 12
export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 12)) + 1
export const levelAt = (level: number) => 12 * (level - 1) ** 2 // the points where a level starts
export const plotCost = (plots: number) => (plots >= MAX_PLOTS ? null : 80 * (plots - 5))
export const readyAt = (p: { c: string; at: number }) => p.at + (cropOf(p.c)?.mins ?? 0) * 60_000
export const ripe = (f: Farm, now: number) => f.plots.filter(p => p && readyAt(p) <= now).length
export const dayIn = (now: number) => new Date(now + 3 * 3_600_000).toISOString().slice(0, 10)
export const orderPay = (o: Order) => { const c = cropOf(o.c)!; return { coins: Math.round((o.n * c.sell) / 10) * 10 + 20, xp: 4 + o.n * c.xp } }
// Santa (or Ginger, after Christmas) asks for something she can grow already, and never the slowest things.
function nextOrder(f: Pick<Farm, 'xp' | 'done'>, season: Season): Order {
  const can = seeds(season).filter(c => c.level <= levelOf(f.xp) && c.mins <= 240), c = can[f.done % can.length]
  return { c: c.id, n: c.mins <= 10 ? 6 : c.mins <= 60 ? 4 : 3, have: 0 }
}
export const newFarm = (season: Season): Farm => ({ v: 1, coins: 60, xp: 0, plots: Array(6).fill(null), deco: [], order: nextOrder({ xp: 0, done: 0 }, season), done: 0, gift: '', visits: 0 })

export type Op = { op: 'plant'; i: number; c: string } | { op: 'harvest'; i: number } | { op: 'gift' } | { op: 'quiz'; miss: number[] } | { op: 'ride'; hearts: number } | { op: 'order' } | { op: 'plot'; n: number } | { op: 'deco'; d: string }
export const RIDE_HEARTS = 20
export const giftCoins = (visits: number) => ((visits + 1) % 7 === 0 ? 150 : 40 + ((visits * 17) % 5) * 5)
// One move. null = not allowed, and nothing changes.
export function act(f: Farm, o: Op, now: number, season: Season): Farm | null {
  const level = levelOf(f.xp)
  switch (o?.op) {
    case 'plant': {
      const c = seeds(season).find(x => x.id === o.c)
      if (!c || c.level > level || c.cost > f.coins || !Number.isInteger(o.i) || f.plots[o.i] !== null) return null
      return { ...f, coins: f.coins - c.cost, plots: f.plots.map((p, i) => (i === o.i ? { c: c.id, at: now } : p)) }
    }
    case 'harvest': {
      const p = Number.isInteger(o.i) ? f.plots[o.i] : null, c = p && cropOf(p.c)
      if (!p || !c || readyAt(p) > now) return null
      const order = f.order.c === c.id && f.order.have < f.order.n ? { ...f.order, have: f.order.have + 1 } : f.order
      return { ...f, coins: f.coins + c.sell, xp: f.xp + c.xp, order, plots: f.plots.map((x, i) => (i === o.i ? null : x)) }
    }
    case 'quiz': { // today's five Malay words: coins, and the day's present opens
      const malay = finishQuiz(f.malay, o.miss, dayIn(now))
      return malay && { ...f, malay, coins: f.coins + QUIZ_COINS }
    }
    case 'gift':
      return f.gift === dayIn(now) || !quizDone(f.malay, dayIn(now)) ? null : { ...f, gift: dayIn(now), visits: f.visits + 1, coins: f.coins + giftCoins(f.visits) }
    case 'ride': { // the sled ride can be taken any time; its hearts are worth coins once a day
      const n = Math.min(RIDE_HEARTS, Math.max(0, Math.floor(Number(o.hearts) || 0)))
      return f.ride === dayIn(now) || !n ? null : { ...f, ride: dayIn(now), coins: f.coins + n * 5 }
    }
    case 'order': {
      if (f.order.have < f.order.n) return null
      const pay = orderPay(f.order), next = { ...f, coins: f.coins + pay.coins, xp: f.xp + pay.xp, done: f.done + 1 }
      return { ...next, order: nextOrder(next, season) }
    }
    case 'plot': {
      const cost = plotCost(f.plots.length)
      return cost === null || cost > f.coins || o.n !== f.plots.length ? null : { ...f, coins: f.coins - cost, plots: [...f.plots, null] }
    }
    case 'deco': {
      const d = decos(season).find(x => x.id === o.d)
      return !d || f.deco.includes(d.id) || d.cost > f.coins ? null : { ...f, coins: f.coins - d.cost, deco: [...f.deco, d.id] }
    }
  }
  return null
}
// She can never get stuck: with empty fields and no money for a seed, the cheapest one is on Ginger.
// The season can change while an order is open: then Ginger asks for something she can still plant.
export function settle(f: Farm, season: Season): Farm {
  const o = seeds(season).some(c => c.id === f.order.c) || f.order.have >= f.order.n ? f : { ...f, order: nextOrder(f, season) }
  return o.coins < 5 && o.plots.every(p => !p) ? { ...o, coins: 5 } : o
}
