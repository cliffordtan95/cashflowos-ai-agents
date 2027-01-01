import beds from './beds.webp'
import things from './things.webp'
import beds2 from './beds-spring.webp'
import things2 from './things-spring.webp'
import meadow from './meadow.webp'

// 📷 The farm's pictures: two sheets of nine for Christmas and two for the rest of the year. [sheet, column, row]
const SHEETS = [beds, things, beds2, things2]
const CELL: Record<string, [0 | 1 | 2 | 3, number, number]> = {
  soil: [0, 0, 0], sprout: [0, 1, 0], leaf: [0, 2, 0], candy: [0, 0, 1], holly: [0, 1, 1], ginger: [0, 2, 1], present: [0, 0, 2], poin: [0, 1, 2], sock: [0, 2, 2],
  tree: [1, 0, 0], pudding: [1, 1, 0], star: [1, 2, 0], gifts: [1, 0, 1], snowman: [1, 1, 1], lights: [1, 2, 1], pup: [1, 0, 2], sleigh: [1, 1, 2], box: [1, 2, 2],
  soil2: [2, 0, 0], sprout2: [2, 1, 0], leaf2: [2, 2, 0], mandarin: [2, 0, 1], berry: [2, 1, 1], plum: [2, 2, 1], tulip: [2, 0, 2], bamboo: [2, 1, 2], sun: [2, 2, 2],
  lantern: [3, 0, 0], pumpkin: [3, 1, 0], rose: [3, 2, 0], drum: [3, 0, 1], goat: [3, 1, 1], arch: [3, 2, 1], bench: [3, 0, 2], balloon: [3, 1, 2], plane: [3, 2, 2],
}
// Two more, cut out of the big picture: [size, position]
const CUT: Record<string, [string, string]> = { lamps: ['278% 239%', '84% 8%'], husky: ['385% 331%', '27% 65%'] }
export function Photo({ id }: { id: string }) {
  if (CUT[id]) return <i className="fm-photo" aria-hidden="true" style={{ backgroundImage: `url(${meadow.src})`, backgroundSize: CUT[id][0], backgroundPosition: CUT[id][1] }} />
  const [s, c, r] = CELL[id] ?? CELL.soil2
  return <i className="fm-photo" aria-hidden="true" style={{ backgroundImage: `url(${SHEETS[s].src})`, backgroundPosition: `${c * 50}% ${r * 50}%` }} />
}
