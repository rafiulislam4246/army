import { fingerprint, snapshot } from '@/lib/state'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      let last = fingerprint()

      const send = (chunk: string) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(chunk))
        } catch {
          closed = true
        }
      }

      send(`data: ${JSON.stringify(snapshot())}\n\n`)

      const poll = setInterval(() => {
        if (closed) return
        const fp = fingerprint()
        if (fp === last) return
        last = fp
        send(`data: ${JSON.stringify(snapshot())}\n\n`)
      }, 1000)

      const ping = setInterval(() => send(': ping\n\n'), 25000)

      const stop = () => {
        if (closed) return
        closed = true
        clearInterval(poll)
        clearInterval(ping)
        try {
          controller.close()
        } catch {
          // already closed by the runtime
        }
      }

      request.signal.addEventListener('abort', stop)
    },
  })

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  })
}
