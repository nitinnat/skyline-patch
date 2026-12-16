// On the laptop, the game's rights take two secrets together. One is a cookie, which the browser sends to every port
// of localhost, so any other local server this browser visits is handed it. The other is this key: it is kept in
// localStorage, which only this origin (scheme, host and port) can read, and sent in a header by the game's own
// requests, so no other port ever sees it and the cookie alone opens nothing. A script running on this origin could
// read it, as it could act with the cookie; the content security policy is what keeps such a script out.
const KEY = 'garden.laptop-key'
export const KEY_HEADER = 'X-Garden-Laptop'

export const laptopKey = () => window.localStorage.getItem(KEY)
export const keepLaptopKey = (key: string) => window.localStorage.setItem(KEY, key)

// An <img> or a download link cannot send the header, so on the laptop its URL carries a pass instead, which the
// server hands this page with its access and which stops working after twelve hours. A phone gets none and needs none.
let readPass: string | undefined

export const keepReadPass = (pass: string | undefined) => {
  readPass = pass
}

export const privateUrl = (url: string) => (readPass ? `${url}${url.includes('?') ? '&' : '?'}pass=${readPass}` : url)
