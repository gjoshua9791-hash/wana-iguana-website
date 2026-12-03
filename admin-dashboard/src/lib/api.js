/**
 * Calls to the dashboard's own server. The browser never talks to Supabase
 * directly and never sees a database password: the server does that part.
 */

export const SIGNED_OUT_EVENT = 'wana:signed-out'

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export async function api(method, path, body) {
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Could not reach the dashboard server. Is it running?')
  }
  const data = await res.json().catch(() => null)
  if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
  if (!res.ok) throw new ApiError(res.status, data?.message ?? `Request failed (${res.status}).`)
  return data
}

export const get = path => api('GET', path)
export const post = (path, body = {}) => api('POST', path, body)
export const patch = (path, body) => api('PATCH', path, body)
export const put = (path, body) => api('PUT', path, body)
export const del = path => api('DELETE', path)
