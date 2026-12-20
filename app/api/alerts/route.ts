import { runAlerts } from '@/lib/alerts'
import { markRun } from '@/lib/health'

// 🔔 Trip alerts (lib/alerts.ts). Pinged every ~10 minutes by GitHub Actions
// (.github/workflows/alerts.yml). No secret needed: it uses no AI, reveals
// nothing (the reply is only a count), and each alert is sent at most once.
// ?dry=1 lists what's coming up without sending anything.
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const dry = new URL(req.url).searchParams.get('dry') === '1'
  const r = await runAlerts(Date.now(), dry)
  if (!dry) await markRun('alerts') // for the weekly "Ginger is OK" message
  return Response.json(dry ? { ok: true, upcoming: r.upcoming?.length ?? 0 } : { ok: true, sent: r.sent.length })
}
