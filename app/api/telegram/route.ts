import Anthropic from '@anthropic-ai/sdk'
import { after } from 'next/server'
import { createHash } from 'crypto'
import { supabase, supabaseConfigured } from '@/lib/supabase'
import {
  sendMessage,
  answerCallbackQuery,
  editMessageReplyMarkup,
  getFilePath,
  downloadFileBytes,
} from '@/lib/telegram'
import { loadTurns, appendTurn, bumpDailyCounter } from '@/lib/bot-memory'
import { getRecords, rm, todayISO } from '@/lib/records'
import { claim, executeClaimed, summarizeResult, undoAction, runAutopilot, proposeAndNotify } from '@/lib/actions'
import { readImage, type VisionResult } from '@/lib/vision'
import { BOT_TOOLS, runBotTool } from '@/lib/bot-tools'
import { BOT_ACTION_TOOLS, ACTION_TOOL_NAMES, runBotAction } from '@/lib/bot-actions'
import { SCHEDULED } from '@/agents/registry'
import { JARVIS, jarvisIdentity, jarvisName } from '@/jarvis/config'
import { logRun } from '@/lib/runs'; import { runRosterPipeline } from '@/lib/layover-weather'
import { isFoodCaption, proteinText, queueFoodPhoto, telegramProtein } from '@/lib/trainer'
import { answerWithTools, threshold } from '@/lib/ginger-answer'

// 🔒 Don't edit — this keeps your robot safe.
// The Telegram brain + hands. This ONE webhook does three jobs:
//   • answers questions about your numbers (text Q&A),
//   • handles the ✅ Approve / ❌ Reject button taps (the HITL heart), and
//   • runs the owner's /undo-<id> soft-reversal command.
// Every path fails CLOSED: wrong secret, wrong Telegram id, or a lost race all end
// safely without doing anything. No YES = no action.

export const dynamic = 'force-dynamic'
export const maxDuration = 300 // roster photos can take 1-2 min to read (runs in after())

// Who may talk to this bot. FAIL CLOSED: an empty allowlist = "not set up yet" =
// nobody is authorized, forcing you to add your own Telegram id first.
const ALLOWED = (process.env.TELEGRAM_ALLOWED_USER_IDS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean)

const isAllowed = (id: unknown) => ALLOWED.length > 0 && ALLOWED.includes(String(id))

// The owner (for /undo). If OWNER_CHAT_ID is set, only they may undo; otherwise any
// allowed user can. Either way the caller is already through the allowlist.
const OWNER = (process.env.OWNER_CHAT_ID || '').trim()
const isOwner = (id: unknown) => (OWNER ? String(id) === OWNER : isAllowed(id))
// Everyone else on the allowlist (e.g. a spouse) is CREW-ONLY: rosters, layover
// weather and together-in-Doha — no money, tasks, receipts, approvals or agents.
// Fail closed: with no OWNER_CHAT_ID, only the FIRST allowed id gets full access.
const isFullUser = (id: unknown) => (OWNER ? String(id) === OWNER : ALLOWED.length > 0 && String(id) === ALLOWED[0])
const CREW_HELP = [
  '🤖 <b>Ginger</b> — your roster and layover assistant. Ask me anything:',
  '',
  '✈️ <b>Roster</b> — send your roster (PDF or photo) with the caption "roster".',
  '🌤️ <b>Layover weather</b> — "weather for my next trip?" · "what should I pack for Tokyo?"',
  '🏠 <b>Together in Doha</b> — "when are we both in Doha?" · "when is our next full day together?"',
  '🗓️ <b>Schedule</b> — "where am I flying next?" · "where is Clifford on Friday?"',
  '🚐 <b>Pick-up</b> — "pick up 21:30 for Kathmandu" · "when do I report?" · "when should I wake up?"',
  '🍗 <b>Protein</b> — "protein 40" adds it to your own Trainer page',
  '🤝 <b>Split</b> — "I paid QAR 180 for groceries, split it" · "who owes who?"',
  '🎯 <b>Goals</b> — "add QAR 200 to our Japan trip" · "how are our goals?"',
  '🗺️ <b>Travel map</b> — "add Kyoto to our map, we went in April"',
  '🛍️ <b>Bring me back</b> — "bring me back matcha KitKats from Tokyo"',
  '🌍 <b>Bucket list</b> — "add Santorini to our bucket list"',
].join(String.fromCharCode(10))

// The autonomy dial (§7b): spend AT or UNDER this auto-files (🟢); OVER it asks
// first (🟡). Read at call time so a Vercel env change takes effect on redeploy.
// (threshold() now lives in lib/ginger-answer.ts, shared with the web Ask bar.)

// Cost guard: how many vision reads one chat may trigger per day. Keeps a stuck
// or spammy sender from burning your Anthropic credit. Resets each day (no cron).
const VISION_DAILY_CAP = 20

// What the Vault will actually read/file. Photos are always JPEG; documents carry
// their own mime. Anything outside this list gets a friendly "can't read that".
const VAULT_MIME = new Set(['image/jpeg', 'image/png', 'application/pdf'])
const MAX_FILE_BYTES = 8 * 1024 * 1024 // ~8 MB — reject bigger BEFORE downloading

// The /start + /help capability card. Mirrors the read tools (bot-tools.ts) and the
// action tools (bot-actions.ts) so the owner knows what to ask. Telegram HTML.
const HELP_CARD = JARVIS.personal ? ['🤖 <b>Ginger</b> — your personal money assistant. Ask me anything:', '', '💰 <b>Money</b> — "how much did I spend this month?" · "income this week?" · "who owes me?"', '✅ <b>Bills and reminders</b> — "what is due this week?"', '✈️ <b>Layover weather</b> — send your roster (PDF or photo) with the caption "roster", then ask "weather for my next trip?"', '🚐 <b>Pick-up</b> — "my pick-up is 21:30" · "her pick-up for Kathmandu is 22:00" · "when do I report?"', '🏠 <b>Together in Doha</b> — once both rosters are in, ask "when are we both in Doha?"', '🍗 <b>Food</b> — send a photo with the caption "food", or just "protein 40"', '🚨 <b>Check-in</b> — "what needs my attention today?"', '', 'I can also <b>DO</b> things — "spent QAR 32 on Grab", "got salary QAR 4500", "add task pay credit card on the 25th", or send a receipt photo.', 'Small stuff I just do (reply <code>/undo-&lt;id&gt;</code> to reverse). Bigger money stuff I propose and YOU tap ✅ Approve.'].join(String.fromCharCode(10)) :
  `🤖 <b>${jarvisName()}</b> — I run your business from your records. Ask me anything:\n\n` +
  `💰 <b>Money</b> — "cash in this week?" · "who owes me?" · "overdue invoices?"\n` +
  `🏞️ <b>Pipeline</b> — "open leads?" · "pipeline value?" · "pending vs won?"\n` +
  `✅ <b>Tasks</b> — "what's due this week?"\n` +
  `📣 <b>Content</b> — "what's scheduled?"\n` +
  `🤝 <b>People</b> — "who do I follow up with?" · "draft a follow-up for Angela"\n` +
  `🚨 <b>Triage</b> — "what needs my attention today?"\n\n` +
  `I can also <b>DO</b> things — "log QAR 45 Grab", "add task chase supplier Friday", ` +
  `"add lead Angela 8000", "mark ABC invoice paid", "move Koochester to appointment".\n` +
  `Small stuff I just do (reply <code>/undo-&lt;id&gt;</code> to reverse). Money stuff I propose ` +
  `and YOU tap ✅ Approve. I never message your customers.`

// Open this route in a browser to confirm your env is wired (reveals only WHETHER
// each value exists, never the values themselves).
export async function GET() {
  return Response.json({
    ok: true,
    botTokenSet: !!process.env.TELEGRAM_BOT_TOKEN,
    webhookSecretSet: !!process.env.TELEGRAM_WEBHOOK_SECRET,
    anthropicKeySet: !!process.env.ANTHROPIC_API_KEY,
    allowedUsers: ALLOWED.length,
  })
}

// ------------------------------------------------------------
// tg_updates dedupe — Telegram RETRIES a webhook it didn't get a fast 200 for.
// We insert the update_id once; a retry of an in-flight update is a 0-row no-op, so
// a photo (or a tap) is never processed twice. Uses upsert+ignoreDuplicates because
// a plain .insert() of a duplicate PK throws a 23505 through PostgREST.
// Returns true if this is the FIRST time we've seen this update (proceed), false if
// it's a replay (stop). When Supabase isn't configured yet we can't dedupe — proceed.
// ------------------------------------------------------------
async function isFreshUpdate(updateId: unknown): Promise<boolean> {
  if (!supabaseConfigured || updateId == null) return true
  const { data, error } = await supabase
    .from('tg_updates')
    .upsert({ update_id: Number(updateId) }, { onConflict: 'update_id', ignoreDuplicates: true })
    .select()
  if (error) {
    console.error('[CFO] tg_updates dedupe failed (proceeding):', error.message)
    return true // never let a dedupe hiccup silently drop a real message
  }
  return !!(data && data.length) // 0 rows ⇒ already seen ⇒ replay
}

export async function POST(req: Request) {
  // 1) Auth gate — Telegram sends this secret header (you set it via setWebhook).
  if (req.headers.get('x-telegram-bot-api-secret-token') !== process.env.TELEGRAM_WEBHOOK_SECRET?.trim()) {
    return new Response('forbidden', { status: 401 })
  }

  const update = await req.json().catch(() => ({}))

  // 2) Dedupe every update (messages AND button taps) before doing any work.
  if (!(await isFreshUpdate(update?.update_id))) {
    return Response.json({ ok: true, deduped: true })
  }

  // 3) Button tap? (Approve / Reject) — the HITL heart.
  if (update.callback_query) {
    return handleCallback(update.callback_query)
  }

  // 4) Otherwise a normal message.
  const msg = update.message
  if (!msg) return Response.json({ ok: true })
  return handleMessage(msg)
}

// ============================================================
// CALLBACK QUERY — the ✅/❌ button taps. This is the guarded path.
// ============================================================
async function handleCallback(cb: any): Promise<Response> {
  const cbId = cb.id
  const fromId = cb.from?.id
  const chatId = cb.message?.chat?.id
  const messageId = cb.message?.message_id
  const data: string = cb.data || ''

  // Allowlist on the TAPPER's id — fail closed, and echo the id so they can add it.
  if (!isAllowed(fromId)) {
    await answerCallbackQuery(cbId, `Not authorized (your id: ${fromId})`)
    return Response.json({ ok: true })
  }
  if (!isFullUser(fromId)) {
    await answerCallbackQuery(cbId, 'Only the owner can approve this.')
    return Response.json({ ok: true })
  }

  const [verb, idStr] = data.split(':')
  const actionId = Number(idStr)
  if (!Number.isFinite(actionId) || (verb !== 'apr' && verb !== 'rej')) {
    await answerCallbackQuery(cbId, 'Unknown button.')
    return Response.json({ ok: true })
  }

  // ---- Reject ----
  if (verb === 'rej') {
    const claimed = await claim(actionId, fromId, 'rejected')
    if (!claimed) {
      await answerCallbackQuery(cbId, 'Already handled.')
      if (chatId && messageId) await editMessageReplyMarkup(chatId, messageId)
      return Response.json({ ok: true })
    }
    await answerCallbackQuery(cbId, 'Rejected ❌')
    if (chatId && messageId) await editMessageReplyMarkup(chatId, messageId)
    await logRun(claimed.agent_key, 'rejected', { action_id: actionId, by: fromId })
    if (chatId) await sendMessage(chatId, `❌ Rejected — nothing was done.`)
    return Response.json({ ok: true })
  }

  // ---- Approve ---- CAS first (the real guarantee), then ack + strip + execute.
  const claimed = await claim(actionId, fromId, 'executing')
  if (!claimed) {
    // Lost the race / already decided / expired.
    await answerCallbackQuery(cbId, 'Already handled.')
    if (chatId && messageId) await editMessageReplyMarkup(chatId, messageId)
    return Response.json({ ok: true })
  }
  await answerCallbackQuery(cbId, 'Approved ✅ — running…')
  if (chatId && messageId) await editMessageReplyMarkup(chatId, messageId) // strip buttons (UX)

  const outcome = await executeClaimed(claimed)
  if (chatId) {
    await sendMessage(
      chatId,
      outcome.ok
        ? summarizeResult(outcome.result)
        : `⚠️ It was approved but the action failed: ${outcome.error}. It's logged in Activity — nothing half-happened.`,
    )
  }
  return Response.json({ ok: true })
}

// ============================================================
// MESSAGE — text Q&A, /start, /undo-<id>, and a calm photo placeholder.
// ============================================================
async function handleMessage(msg: any): Promise<Response> {
  const chatId = msg.chat?.id

  // Allowlist on the sender — fail closed, echo the id.
  if (!isAllowed(msg.from?.id)) {
    await sendMessage(
      chatId,
      `Not authorized. Your Telegram id is ${msg.from?.id} — add it to TELEGRAM_ALLOWED_USER_IDS, then redeploy.`,
    )
    return Response.json({ ok: true })
  }

  // Photo / document → the Vault agent. ACK-FIRST (MANDATED): the ONLY work we do
  // before returning 200 is {secret (done in POST), allowlist (just above),
  // tg_updates dedupe (done in POST)}. Everything heavy — size/mime checks, the
  // download, the hash, the vision read, the upload, the file-or-ask decision —
  // runs inside after() so Telegram gets its fast 200 and never retries (a retry
  // would duplicate the proposal). after() from next/server behaves the same in
  // `next dev` and prod (waitUntil from @vercel/functions does not).
  if ((msg.photo || msg.document) && /roster/i.test(msg.caption || '')) { after(() => runRosterPipeline(msg).catch(e => console.error('[CFO] roster pipeline threw:', e))); return Response.json({ ok: true }) }
  const crewOnly = !isFullUser(msg.from?.id)
  // "protein 40" (as a text or a photo's caption) → straight into the sender's own
  // Trainer. Only in a private chat, so food numbers never show in a group. No AI.
  const sentAt = Number(msg.date) * 1000 || Date.now()
  const grams = msg.chat?.type === 'private' ? proteinText(msg.caption || msg.text || '') : null
  const safely = (p: Promise<string>) => p.catch(e => {
    console.error('[CFO] food message failed:', e instanceof Error ? e.message : e)
    return 'I could not save that. Please try again.'
  })
  if (grams) {
    await sendMessage(chatId, await safely(telegramProtein(crewOnly ? 'crew' : 'owner', grams, sentAt)))
    return Response.json({ ok: true })
  }
  if ((msg.photo || msg.document) && crewOnly) {
    await sendMessage(chatId, '✈️ I can read rosters for you: send it again with the caption "roster".')
    return Response.json({ ok: true })
  }
  // Food photo for the owner's Trainer. Never reaches the paid photo reader.
  const foodFile = msg.photo?.length ? msg.photo[msg.photo.length - 1]?.file_id : /^image\/(jpeg|png)$/.test(msg.document?.mime_type ?? '') ? msg.document.file_id : null
  if (foodFile && isFoodCaption(msg.caption || '')) {
    await sendMessage(chatId, await safely(queueFoodPhoto(foodFile, msg.caption, sentAt)))
    return Response.json({ ok: true })
  }
  if (msg.photo || msg.document) {
    after(() =>
      runVaultPipeline(msg).catch(e => console.error('[CFO] vault pipeline threw:', e)),
    )
    return Response.json({ ok: true })
  }

  const text: string = (msg.text || '').trim()
  if (!text) return Response.json({ ok: true })

  if (text.toLowerCase() === '/start' || text.toLowerCase() === '/help') {
    await sendMessage(chatId, crewOnly ? CREW_HELP : HELP_CARD)
    return Response.json({ ok: true })
  }

  // /undo-<id>  (also accepts "/undo <id>") — owner-only soft reversal.
  const undoMatch = text.match(/^\/undo[-_\s]+(\d+)/i)
  if (undoMatch) {
    if (!isOwner(msg.from?.id)) {
      await sendMessage(chatId, 'Only the owner can undo an action.')
      return Response.json({ ok: true })
    }
    const res = await undoAction(Number(undoMatch[1]))
    await sendMessage(chatId, res.message)
    return Response.json({ ok: true })
  }

  // /<agent-key> — call ONE robot by name, on demand. Runs the exact same check()
  // the morning cron runs, so the buttons show up now instead of tomorrow 9am.
  // (/start, /help and /undo are matched above, so they never reach this.)
  const agentCmd = text.match(/^\/([a-z0-9][a-z0-9_-]*)/i)
  if (agentCmd && crewOnly) {
    await sendMessage(chatId, CREW_HELP)
    return Response.json({ ok: true })
  }
  if (agentCmd) {
    const asked = agentCmd[1].toLowerCase().replace(/_/g, '-')
    const agent = SCHEDULED.find(
      a => a.key === asked || a.key.replace(/-/g, '') === asked.replace(/-/g, ''),
    )
    if (agent) {
      await sendMessage(chatId, `🤖 Running <b>${agent.label}</b> now…`)
      after(() =>
        runAgentNow(agent, chatId).catch(e => console.error('[CFO] on-demand agent threw:', e)),
      )
      return Response.json({ ok: true })
    }
  }

  // Plain question → the tool-using loop (the course's foundational agent loop):
  // Claude picks a read tool, the SERVER runs it against your records, the grounded
  // result comes back, Claude answers. Degrade calmly with no API key.
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) {
    await sendMessage(chatId, '🤖 I can\'t think yet — add your <b>ANTHROPIC_API_KEY</b> in the N step, then redeploy.')
    return Response.json({ ok: true })
  }

  const answer = await answerWithTools(chatId, text, apiKey, crewOnly)
  await appendTurn(chatId, text, answer)
  await sendMessage(chatId, answer)
  return Response.json({ ok: true })
}

// ============================================================
// runAgentNow — fire ONE scheduled robot on demand (the /<agent-key> command).
// Same check() the cron sweeps, same claim-check funnel, same idempotency key —
// so calling it twice in a day can't create the same proposal twice. Runs inside
// after(), so Telegram already got its 200.
// ============================================================
async function runAgentNow(
  agent: (typeof SCHEDULED)[number],
  chatId: number,
): Promise<void> {
  const rows = await getRecords()
  let drafts: { idempotencyKey: string; payload: any; text: string; auto?: boolean }[] = []
  try {
    drafts = agent.check(rows, todayISO())
  } catch (e) {
    console.error(`[CFO] scheduled check "${agent.key}" threw:`, e)
    await sendMessage(chatId, `⚠️ ${agent.label} hit an error — it's logged, nothing was done.`)
    return
  }
  if (drafts.length === 0) {
    await sendMessage(chatId, `✅ <b>${agent.label}</b>: nothing needs you right now.`)
    return
  }
  let created = 0
  for (const d of drafts) {
    if (d.auto) {
      const done = await runAutopilot(agent.key, d.payload)
      if (done) {
        created++
        await sendMessage(
          chatId,
          `🟢 <b>${agent.label}</b> handled it: ${d.text}\n` +
            `Reply <code>/undo-${done.row.id}</code> within 24h to reverse.`,
        )
      }
    } else {
      const row = await proposeAndNotify({
        agentKey: agent.key,
        idempotencyKey: d.idempotencyKey,
        payload: d.payload,
        chatId,
        text: d.text,
      })
      if (row) created++
    }
  }
  if (created === 0) {
    await sendMessage(chatId, `👍 <b>${agent.label}</b>: already handled today — nothing new.`)
  }
}

// ============================================================
// answerWithTools — the Jarvis "brain + hands" loop (§7e).
//
// Claude chooses one of the read tools (get_cash_summary / list_overdue /
// search_records), the server runs it here, the result returns wrapped as
// UNTRUSTED <<<DATA…DATA>>>, and Claude answers grounded in it — never guessing a
// money number. Max 4 rounds. The `escalate` tool is the human escape hatch:
// frustrated / out-of-scope / failed-twice ⇒ we log an 'escalated' run and hand
// off, instead of inventing an answer.
// ============================================================

// ============================================================
// runVaultPipeline — the Vault agent (§7a). Runs INSIDE after(), so the webhook
// has already returned 200. Each step degrades to a calm Telegram reply — never a
// hang, never a throw that surfaces to the user. LATAR mapping: see
// agents/vault/README.md.
// ============================================================
async function runVaultPipeline(msg: any): Promise<void> {
  const chatId = msg.chat?.id

  // Pick the file: a photo (take the LARGEST size) or a document. Photos are JPEG.
  let fileId: string | undefined
  let mime = 'image/jpeg'
  let declaredSize = 0
  if (msg.photo?.length) {
    const largest = msg.photo[msg.photo.length - 1]
    fileId = largest?.file_id
    declaredSize = Number(largest?.file_size || 0)
    mime = 'image/jpeg'
  } else if (msg.document) {
    fileId = msg.document.file_id
    declaredSize = Number(msg.document.file_size || 0)
    mime = (msg.document.mime_type || '').toLowerCase() || 'application/octet-stream'
  }
  if (!fileId) return

  // ASSESS — size guard BEFORE any download (reject big files cheaply).
  if (declaredSize && declaredSize > MAX_FILE_BYTES) {
    await sendMessage(chatId, '📁 That file is over 8 MB — too big to file. Send a smaller photo or PDF.')
    return
  }
  // ASSESS — MIME allowlist. Anything else, we don't try to read.
  if (!VAULT_MIME.has(mime)) {
    await sendMessage(chatId, `📁 I can file photos (JPG/PNG) and PDFs. I can't read a "${mime}" file.`)
    return
  }

  // LOOK — fetch the temporary path, then download the bytes NOW (it expires ~1h).
  const info = await getFilePath(fileId)
  if (!info) {
    await sendMessage(chatId, '📁 I couldn\'t fetch that file from Telegram — try sending it again.')
    return
  }
  if (info.file_size && info.file_size > MAX_FILE_BYTES) {
    await sendMessage(chatId, '📁 That file is over 8 MB — too big to file. Send a smaller photo or PDF.')
    return
  }
  const bytes = await downloadFileBytes(info.file_path)
  if (!bytes || bytes.length === 0) {
    await sendMessage(chatId, '📁 That file came through empty — try sending it again.')
    return
  }
  if (bytes.length > MAX_FILE_BYTES) {
    await sendMessage(chatId, '📁 That file is over 8 MB — too big to file. Send a smaller photo or PDF.')
    return
  }

  // RECORD-guard — hash first. A file we've filed before never spends vision again.
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (supabaseConfigured) {
    const { data: existing } = await supabase
      .from('vault_files')
      .select('id, record_id')
      .eq('sha256', sha256)
      .maybeSingle()
    if (existing) {
      await sendMessage(chatId, '📁 Already filed — I recognized this exact file, so I didn\'t file it twice (no cost).')
      return
    }
  }

  // ASSESS — daily vision cap (per chat). Over the cap ⇒ friendly stop, no spend.
  const used = await bumpDailyCounter(chatId, 'vision', todayISO())
  if (used > VISION_DAILY_CAP) {
    await sendMessage(chatId, `📸 You've hit today's ${VISION_DAILY_CAP}-file reading limit. It resets tomorrow — or file this one from the app.`)
    return
  }

  // LOOK + ASSESS — ONE vision read → a small structured form (never an essay).
  // PDFs aren't image input, so readImage returns "unsure" without spending — they
  // flow to the 🟡 ask-path as a document, which is exactly right.
  const base64 = bytes.toString('base64')
  const v: VisionResult = await readImage(base64, mime)

  // ACT — upload the original to the PRIVATE vault bucket (signed-URL access only).
  let storagePath: string | null = null
  if (supabaseConfigured) {
    const ext = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : 'jpg'
    const path = `receipts/${sha256}.${ext}`
    const { error: upErr } = await supabase.storage
      .from('vault')
      .upload(path, bytes, { contentType: mime, upsert: false })
    // A duplicate-path error just means we already stored these exact bytes — fine.
    if (upErr && !/exist/i.test(upErr.message)) {
      console.error('[CFO] vault upload failed:', upErr.message)
    } else {
      storagePath = path
    }
  }

  // The immutable payload every downstream step reads (executor + /undo).
  const isExpense = typeof v.amount === 'number' && v.amount > 0 && v.kind !== 'doc'
  const payload = {
    kind: v.kind,
    amount: v.amount,
    merchant: v.merchant,
    date: v.date,
    category: v.category,
    sha256,
    storage_path: storagePath,
    mime,
    size_bytes: bytes.length,
    uploaded_by_chat_id: chatId,
    idempotencyKey: `photo:${sha256}`,
  }

  // THE DIAL (§7b) — 🟢 small + confident expense ⇒ autopilot; 🟡 otherwise ⇒ ask.
  const autopilot = isExpense && v.confidence === 'high' && (v.amount as number) <= threshold()

  // ---- 🟢 AUTOPILOT: file it, then just tell them (with a /undo escape hatch). ----
  if (autopilot) {
    const done = await runAutopilot('expense', { ...payload, auto: true })
    if (done) {
      await sendMessage(
        chatId,
        `✅ Filed ${rm(done.result.amount)} · ${done.result.category || 'expense'}` +
          `${payload.merchant ? ` · ${payload.merchant}` : ''} — reply <code>/undo-${done.row.id}</code> within 24h to reverse.`,
      )
    } else {
      // Duplicate event or a failed executor (already recorded in Activity).
      await sendMessage(chatId, '📁 That looked already handled — nothing was double-filed.')
    }
    return
  }

  // ---- 🟡 ASK-FIRST: propose + Approve/Reject buttons. ----
  const key = isExpense ? 'expense' : 'vault'
  const text = buildProposalText(v, threshold())
  const row = await proposeAndNotify({
    agentKey: key,
    idempotencyKey: payload.idempotencyKey,
    payload,
    chatId,
    text,
  })
  if (!row) {
    // A proposal with this exact file already exists — don't send a second card.
    await sendMessage(chatId, '📁 I\'m already waiting on your YES for this one — check the buttons above.')
  }
}

// The 🟡 proposal wording. Low confidence gets the "robot unsure" flag so the human
// double-checks the amount (the evaluation-loop teach); a clear over-threshold
// expense states the number; a plain document just asks to file.
function buildProposalText(v: VisionResult, limit: number): string {
  const unsure = v.confidence === 'low'
  const amt = typeof v.amount === 'number' ? rm(v.amount) : 'an unclear amount'
  const bits = [v.merchant, v.date].filter(Boolean).join(' · ')
  if (unsure) {
    return (
      `⚠️ <b>Robot unsure</b> — I couldn't read this clearly` +
      `${v.missing?.length ? ` (missing: ${v.missing.join(', ')})` : ''}. ` +
      `My best guess: ${amt}${bits ? ` · ${bits}` : ''}. Double-check, then file it?`
    )
  }
  if (typeof v.amount === 'number' && v.amount > 0) {
    return (
      `🧾 Receipt read: <b>${amt}</b>${bits ? ` · ${bits}` : ''}. ` +
      `That's over your QAR ${limit} auto-file limit — file it to Cash Out?`
    )
  }
  return `🗂️ Looks like a document${v.merchant ? ` from ${v.merchant}` : ''}. File it to your Vault?`
}
