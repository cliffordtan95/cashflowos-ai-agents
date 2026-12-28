import beds from './beds.webp'
import things from './things.webp'

// 📷 The Christmas farm's pictures: two sheets of nine, three by three. [sheet, column, row]
const CELL: Record<string, [0 | 1, number, number]> = {
  soil: [0, 0, 0], sprout: [0, 1, 0], leaf: [0, 2, 0], candy: [0, 0, 1], holly: [0, 1, 1], ginger: [0, 2, 1], present: [0, 0, 2], poin: [0, 1, 2], sock: [0, 2, 2],
  tree: [1, 0, 0], pudding: [1, 1, 0], star: [1, 2, 0], gifts: [1, 0, 1], snowman: [1, 1, 1], lights: [1, 2, 1], pup: [1, 0, 2], sleigh: [1, 1, 2], box: [1, 2, 2],
}
export const hasPhoto = (id: string) => id in CELL
export function Photo({ id }: { id: string }) {
  const [s, c, r] = CELL[id]
  return <i className="fm-photo" aria-hidden="true" style={{ backgroundImage: `url(${(s ? things : beds).src})`, backgroundPosition: `${c * 50}% ${r * 50}%` }} />
}
