import { supabase, supabaseConfigured } from '@/lib/supabase'
import { sendMessage } from '@/lib/telegram'
import { deliver } from '@/lib/notify'
import { getRecords, getFunnel, rm, todayISO, type Rec } from '@/lib/records'
import { propose, proposeAndNotify, runAutopilot } from '@/lib/actions'
import { SCHEDULED, type ProposalDraft } from '@/agents/registry'; import { briefWeather } from '@/lib/layover-weather'; import { calendarBrief } from '@/lib/calendar'

// 🔒 Don't edit — this keeps your robot safe.
// THE ONE daily cron (Vercel Hobby allows 2; we ship 1, reserve the other).
// It runs two things in order, once a day, with no AI and no API credit:
//   ① the merged morning brief — the SAME two rows as the Dashboard: the funnel
//      (your whole-business river) + the money row + the 🙋 "needs your YES" count,
//   ② a sweep of every 'daily' scheduled agent — each only CREATES proposals
//      (still passes through the ASK zone; nothing executes here).
//
// AUTH FAILS CLOSED: this endpoint can send messages + create proposals, so with no
// CRON_SECRET set it returns 401 to everyone. Vercel Cron sends the Bearer token
// automatically once you set the same value in your Vercel env. There is NO soft
// ?preview guard on this executing path — soft guards are for read-only previews only.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Who receives the brief: your team's numeric Telegram ids (comma-separated), or
// OWNER_CHAT_ID as the solo fallback. None set = nobody (the brief just no-ops).
function recipients(): string[] {
  const team = (process.env.TELEGRAM_TEAM_CHAT_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^-?\d+$/.test(s))
  const list = team.length
    ? team
    : ([process.env.OWNER_CHAT_ID?.trim()].filter(Boolean) as string[])
  return Array.from(new Set(list))
}

const sum = (rows: Rec[]) => rows.reduce((s, r) => s + Number(r.amount || 0), 0)
const PAID = new Set(['paid', 'done', 'closed', 'reversed'])

export async function GET(req: Request) {
  // ---- FAIL-CLOSED Bearer. Unset secret ⇒ 401 (never open). ----
  const secret = process.env.CRON_SECRET?.trim()
  const authed = !!secret && req.headers.get('authorization') === `Bearer ${secret}`
  if (!authed) return new Response('forbidden', { status: 401 })

  const today = todayISO()
  const rows = await getRecords()

  // ① THE MONEY ROW (mirrors the Dashboard).
  const cashIn = sum(rows.filter((r) => r.category === 'cash_in'))
  const cashOut = sum(rows.filter((r) => r.category === 'cash_out'))
  const owed = sum(rows.filter((r) => r.category === 'cash_in' && !PAID.has((r.status || '').toLowerCase())))

  // ① THE FUNNEL (the whole-business river) — same aggregator the Dashboard uses.
  const f = getFunnel(rows)

  // ① THE 🙋 COUNT + LIST — proposals still waiting on a human YES.
  let proposed: { agent_key: string; payload: any }[] = []
  if (supabaseConfigured) {
    const { data } = await supabase
      .from('agent_actions')
      .select('agent_key, payload')
      .eq('status', 'proposed')
    proposed = (data ?? []) as any[]
  }

  const brief = buildBrief(f, { cashIn, cashOut, owed }, proposed)

  const weather = await briefWeather().catch(() => ''); const message = `${brief}${weather}`

  // Send the brief.
  const to = recipients()
  // The owner's own calendar goes first, as its own message, and only ever to the owner's chat. No AI.
  const day = await calendarBrief('owner', rows).catch(() => '')
  const ownerChat = process.env.OWNER_CHAT_ID?.trim()
  if (day && ownerChat && to.includes(ownerChat)) await deliver(ownerChat, day, { url: '/calendar' }).catch(() => {})
  const sends = await Promise.allSettled(to.map((id) => deliver(id, message, { url: '/brief' })))
  const sent = sends.filter((r) => r.status === 'fulfilled').length

  // ② SWEEP the scheduled agents — CREATE proposals only (they pass through ASK).
  const owner = process.env.OWNER_CHAT_ID?.trim()
  let created = 0
  for (const agent of SCHEDULED) {
    let drafts: ProposalDraft[] = []
    try {
      drafts = agent.check(rows, today)
    } catch (e) {
      console.error(`[CFO] scheduled check "${agent.key}" threw:`, e)
      continue
    }
    for (const d of drafts) {
      // 🟢 GRADUATED (auto) — the owner has taught this one; run it once, then tell
      // them. Still the same claim-check funnel, still undoable, still audited.
      if (d.auto) {
        const done = await runAutopilot(agent.key, d.payload)
        if (done) {
          created++
          if (owner) {
            await sendMessage(
              owner,
              `🟢 <b>${agent.label}</b> handled this for you: ${d.text}\n` +
                `Reply <code>/undo-${done.row.id}</code> within 24h to reverse.`,
            )
          }
        }
        continue
      }
      // 🟡 ASK-FIRST (the default) — create the proposal and surface the buttons.
      // With an owner we send the buttons to them; otherwise just record the
      // proposal (it still shows on the Approvals tab). Either way: create, not run.
      const row = owner
        ? await proposeAndNotify({
            agentKey: agent.key,
            idempotencyKey: d.idempotencyKey,
            payload: d.payload,
            chatId: owner,
            text: d.text,
          })
        : await propose({ agentKey: agent.key, idempotencyKey: d.idempotencyKey, payload: d.payload })
      if (row) created++
    }
  }

  return Response.json({
    ok: true,
    sent,
    recipients: to.length,
    needs_yes: proposed.length,
    proposals_created: created,
  })
}

// The mandated brief text — the funnel, the money, and what needs a YES. Plain,
// deterministic, and always available (no API key required).
function buildBrief(
  f: ReturnType<typeof getFunnel>,
  money: { cashIn: number; cashOut: number; owed: number },
  proposed: { agent_key: string; payload: any }[],
): string {
  const p = (i: number) => (f.pct[i] != null ? `${f.pct[i]}%` : '—')
  const funnelLine =
    `👀 ${f.views} Views → ${p(0)} → ` +
    `🎯 ${f.leads} Leads → ${p(1)} → ` +
    `📅 ${f.appointments} Appts → ${p(2)} → ` +
    `✅ ${f.closed} Closed → ${p(3)} → ` +
    `🔁 ${f.nurture} Nurture`

  const net = money.cashIn - money.cashOut
  const moneyLine =
    `In <b>${rm(money.cashIn)}</b> · Out <b>${rm(money.cashOut)}</b> · ` +
    `Net <b>${rm(net)}</b> · Owed to you <b>${rm(money.owed)}</b>`

  let ask = `🙋 <b>${proposed.length}</b> waiting on your YES.`
  if (proposed.length) {
    const list = proposed
      .slice(0, 5)
      .map((a) => {
        const pl = a.payload || {}
        const bit =
          typeof pl.amount === 'number'
            ? `${rm(pl.amount)}${pl.merchant ? ` · ${pl.merchant}` : ''}`
            : pl.text
              ? String(pl.text).slice(0, 48)
              : a.agent_key
        return `• ${a.agent_key}: ${bit}`
      })
      .join('\n')
    ask += `\n${list}`
    if (proposed.length > 5) ask += `\n…and ${proposed.length - 5} more`
  }

  return (
    `☀️ <b>Ginger — morning brief</b>\n\n` +
    `<b>The river</b>\n${funnelLine}\n\n` +
    `<b>The money</b>\n${moneyLine}\n\n` +
    `<b>Needs you</b>\n${ask}`
  )
}
