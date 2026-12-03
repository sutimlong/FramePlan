import { describe, expect, it, vi } from 'vitest'

// 模擬 supabase 查詢的行為：建立查詢不會送出請求，要等到 then（或 await）才會
const { rpc, send } = vi.hoisted(() => {
  const send = vi.fn()
  const rpc = vi.fn(() => ({
    then(onfulfilled?: (value: unknown) => unknown, onrejected?: (reason: unknown) => unknown) {
      send()
      return Promise.resolve({ data: null, error: null }).then(onfulfilled, onrejected)
    },
  }))
  return { rpc, send }
})

vi.mock('../supabase', () => ({ supabase: { rpc } }))

import { sendHeartbeat } from '../auth'

describe('sendHeartbeat', () => {
  it('真的把上線回報送出去，而不是只建立查詢', () => {
    sendHeartbeat()
    expect(rpc).toHaveBeenCalledWith('heartbeat')
    expect(send).toHaveBeenCalledTimes(1)
  })
})
