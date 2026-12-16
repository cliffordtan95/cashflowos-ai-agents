// ✅ The Tasks tick: yellow while something is still open, green when all clear.
export default function TaskTick({ open }: { open: number }) {
  return (
    <span className={`ttick ${open ? 'warn' : 'ok'}`} role="img" aria-label={open ? `${open} open task${open === 1 ? '' : 's'}` : 'All tasks done'} title={open ? `${open} open` : 'All done'}>
      ✓
    </span>
  )
}
