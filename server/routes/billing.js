import express from 'express'
import { env } from '../config/env.js'
import { sameSecret } from '../middleware/admin.js'
import { asyncHandler } from '../middleware/errors.js'
import { supabase } from '../supabaseClient.js'
import { nextPlusUntil, transferIds } from '../lib/plus.js'
import { writeAuditLog } from '../services/auditService.js'
import { logger } from '../lib/logger.js'

const router = express.Router()
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// RevenueCat webhook. The app identifies purchasers with Purchases.logIn(user.id), so app_user_id is our user id.
router.post(
  '/revenuecat',
  asyncHandler(async (req, res) => {
    if (!env.REVENUECAT_WEBHOOK_AUTH) return res.status(503).json({ message: 'Billing not configured', code: 'BILLING_DISABLED' })
    if (!sameSecret(req.headers.authorization, env.REVENUECAT_WEBHOOK_AUTH)) {
      return res.status(401).json({ message: 'Unauthorized', code: 'UNAUTHORIZED' })
    }

    const event = req.body?.event

    // A purchase moved to another account: the old ids lose Plus, the new ids get the latest end date.
    const transfer = transferIds(event)
    if (transfer) {
      const ours = (ids) => ids.filter((id) => UUID_RE.test(id)).map((id) => id.toLowerCase())
      const from = ours(transfer.from)
      const to = ours(transfer.to)
      if (!from.length || !to.length) return res.json({ ok: true, ignored: true })
      const { data: rows, error: readError } = await supabase.from('users').select('id, plus_until').in('id', [...from, ...to])
      if (readError) throw readError
      const until = (ids) => Math.max(0, ...(rows || []).filter((r) => ids.includes(r.id) && r.plus_until).map((r) => Date.parse(r.plus_until) || 0))
      const moved = until(from)
      if (moved > Date.now()) {
        for (const id of to) {
          if (until([id]) >= moved) continue
          const { error } = await supabase.from('users').update({ plus_until: new Date(moved).toISOString() }).eq('id', id)
          if (error) throw error
        }
      }
      const { error: clearError } = await supabase.from('users').update({ plus_until: null }).in('id', from)
      if (clearError) throw clearError
      await writeAuditLog({
        actorId: to[0],
        action: 'billing.transfer',
        resourceType: 'user',
        resourceId: to[0],
        metadata: { from, to, plusUntil: moved > Date.now() ? new Date(moved).toISOString() : null },
        requestId: req.requestId
      }).catch((err) => logger.warn('billing audit skipped', { message: err.message }))
      return res.json({ ok: true })
    }

    const userId = event?.app_user_id
    // Anonymous ids ($RCAnonymousID:…) are acknowledged and ignored.
    if (!event?.type || !UUID_RE.test(String(userId || ''))) return res.json({ ok: true, ignored: true })
    const { data: current, error: readError } = await supabase.from('users').select('plus_until').eq('id', userId).maybeSingle()
    if (readError) throw readError
    const plusUntil = nextPlusUntil(event, current?.plus_until ?? null)
    // Events that don't change access (or arrive after a later change) are acknowledged and ignored.
    if (plusUntil === undefined) return res.json({ ok: true, ignored: true })

    const { error } = await supabase.from('users').update({ plus_until: plusUntil }).eq('id', userId)
    if (error) throw error
    await writeAuditLog({
      actorId: userId,
      action: `billing.${String(event.type).toLowerCase()}`,
      resourceType: 'user',
      resourceId: userId,
      metadata: { productId: event.product_id || null, store: event.store || null, plusUntil },
      requestId: req.requestId
    }).catch((err) => logger.warn('billing audit skipped', { message: err.message }))
    return res.json({ ok: true })
  })
)

export default router
