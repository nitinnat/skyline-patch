// One request id for each wish to buy. Every send of a buy that has not been answered yet carries the same id: a
// second tap, or a tap again after the answer was lost or the buy was refused. The server charges an id once and
// answers its repeats with the piece it bought, so only a buy that was answered starts a new request.
export function oncePerWish<Out>(buy: (itemKey: string, requestId: string) => Promise<Out>) {
  const unanswered = new Map<string, string>()
  return async (itemKey: string): Promise<Out> => {
    const requestId = unanswered.get(itemKey) ?? crypto.randomUUID()
    unanswered.set(itemKey, requestId)
    const bought = await buy(itemKey, requestId)
    if (unanswered.get(itemKey) === requestId) unanswered.delete(itemKey)
    return bought
  }
}
