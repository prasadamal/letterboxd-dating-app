import { useId } from 'react'
import { markSvgBody } from '../../scripts/brand/logo.mjs'

// The twin-ticket mark and the lowercase "twotickets" wordmark (drawn from scripts/brand/logo.mjs).
export function BrandMark() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  return (
    <div className="brand-wrap">
      <svg className="brand-mark" viewBox="0 0 512 512" aria-hidden="true" dangerouslySetInnerHTML={{ __html: markSvgBody({ id: `bm${id}` }) }} />
      <span className="brand-name">twotickets</span>
    </div>
  )
}
