import { reactive, watch } from 'vue'
import { createPageCache } from './page-cache'
import { createHomeCache } from './home-cache'
import type { MissingPage, Snapshot } from '../types/page'
export type UserRole = 'reader' | 'user' | 'admin'
export interface PlusStatus {
  active: boolean
  expires_at: string | null
  refresh_after_seconds: number | null
}
export interface User { ID: number; PUBLIC_ID?: string | null; NOME: string; APELIDO: string; EMAIL: string; NIVEL: number; role?: UserRole; photo?: string; [key: string]: unknown }
export function userRole(user: User | null): UserRole | null {
  if (!user) return null
  return user.role ?? (Number(user.NIVEL) === 5 ? 'admin' : Number(user.NIVEL) === 0 ? 'reader' : 'user')
}
export class RequestError extends Error { constructor(public status: number, public code: string, message: string, public readonly page?: MissingPage) { super(message) } }
export function createSession(snapshot: Snapshot) {
  const state = reactive({ user: null as User | null, csrf: '', ready: false, confirmed: false, plus: null as PlusStatus | null })
  const articles = createPageCache(snapshot.apiBaseUrl)
  const homeCache = createHomeCache(snapshot.apiBaseUrl)
  watch(() => state.user?.ID, () => articles.clearPrivate(), { flush: 'sync' })
  let initialization: Promise<void> | undefined
  let sessionVersion = 0
  async function request(path: string, method = 'GET', body?: unknown, timeout = 30000): Promise<any> {
    if (method !== 'GET' && !state.csrf) await initialize()
    const version = sessionVersion
    const response = await fetch(snapshot.apiBaseUrl.replace(/\/$/, '') + '/v1' + path, {
      method, credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(timeout),
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(method === 'GET' ? {} : { 'X-CSRF-Token': state.csrf }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    let payload: any
    try { payload = await response.json() } catch { throw new RequestError(response.status, 'invalid_response', 'A API retornou uma resposta inválida.') }
    if (!response.ok) {
      if (response.status === 401 && version === sessionVersion && path !== '/auth/login') {
        state.user = null
        state.plus = null
        state.confirmed = false
        initialization = undefined
      }
      if (payload.error?.code === 'csrf_failed') { state.csrf = ''; initialization = undefined }
      throw new RequestError(response.status, payload.error?.code || 'request_failed', payload.error?.message || 'Não foi possível concluir a solicitação.', payload.error?.page)
    }
    const data = payload.data
    if (data && typeof data.csrf_token === 'string' && (path !== '/auth/session' || version === sessionVersion)) {
      state.csrf = data.csrf_token
      state.user = data.user || null
      state.plus = state.user ? data.plus ?? null : null
      state.confirmed = true
      if (path !== '/auth/session') sessionVersion++
    }
    return data
  }
  function initialize(): Promise<void> {
    if (state.confirmed && state.ready) return Promise.resolve()
    return refresh()
  }
  function refresh(): Promise<void> {
    const version = sessionVersion
    return initialization ??= request('/auth/session').then(() => {}).catch(error => {
      if (version === sessionVersion) state.confirmed = false
      throw error
    }).finally(() => {
      state.ready = true
      initialization = undefined
    })
  }
  async function logout() { await request('/auth/logout', 'POST', {}); state.user = null; state.plus = null }
  return { state, request, initialize, refresh, logout, articles, homeCache }
}
export type SessionClient = ReturnType<typeof createSession>
