// Far beyond anything the app sends (a photo is 4 MB at most); the rest of such an upload isn't worth reading.
const GIVE_UP_AFTER = 16 * 1024 * 1024

/**
 * Middleware for the Supabase function: an answer goes out only once the request has been read to its end.
 *
 * Supabase never delivers an answer while part of an upload is unread (more than about 64 KB of it; seen on the live
 * project on 25 Dec 2026). A photo over the size limit is refused before it is read, so the app would wait for over a
 * minute and then say there is no connection, instead of getting the refusal at once. Render's Node reads the rest by
 * itself. A request that was read, or that brought nothing, is answered straight away.
 */
export function answerAfterUpload(req, res, next) {
  const end = res.end
  let answered = false
  // Reading the rest can still fail, for example when the person goes away. Nobody is waiting for it.
  req.on('error', () => {})
  res.end = (...answer) => {
    if (answered) return res
    answered = true
    if (req.readableEnded || req.destroyed) return end.apply(res, answer)
    let read = 0
    const send = () => {
      req.off('data', count).off('end', send).off('close', send)
      end.apply(res, answer)
    }
    const count = (chunk) => {
      read += chunk.length
      if (read <= GIVE_UP_AFTER) return
      req.pause()
      send()
    }
    req.on('data', count).on('end', send).on('close', send).resume()
    return res
  }
  next()
}
