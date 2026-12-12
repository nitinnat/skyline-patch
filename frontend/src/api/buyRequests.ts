const RETRY_WINDOW_MS = 30_000

// One request id for each wish to buy. Every send of a buy that has not been answered yet carries the same id: a
// second tap, or a tap again soon after the answer was lost or the buy was refused. The server charges an id once
// and answers its repeats with the piece it bought, so a buy that was answered starts a new request. So does a buy
// made long after a failed one: by then it is a new wish, and the old id could answer it with a piece already paid for.
export function oncePerWish<Out>(buy: (itemKey: string, requestId: string) => Promise<Out>) {
  const unanswered = new Map<string, { requestId: string; retryUntil: number }>()
  return async (itemKey: string): Promise<Out> => {
    const kept = unanswered.get(itemKey)
    const requestId = kept && Date.now() < kept.retryUntil ? kept.requestId : crypto.randomUUID()
    unanswered.set(itemKey, { requestId, retryUntil: Infinity })
    try {
      const bought = await buy(itemKey, requestId)
      if (unanswered.get(itemKey)?.requestId === requestId) unanswered.delete(itemKey)
      return bought
    } catch (error) {
      if (unanswered.get(itemKey)?.requestId === requestId)
        unanswered.set(itemKey, { requestId, retryUntil: Date.now() + RETRY_WINDOW_MS })
      throw error
    }
  }
}
