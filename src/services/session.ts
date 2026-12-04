import { reactive, watch } from 'vue'
import { createPageCache } from './page-cache'
import { createHomeCache } from './home-cache'
import type { MissingPage, Snapshot } from '../types/page'
export type UserRole = 'reader' | 'user' | 'admin'
export interface User { ID: number; NOME: string; APELIDO: string; EMAIL: string; NIVEL: number; role?: UserRole; photo?: string; [key: string]: unknown }
export function userRole(user: User | null): UserRole | null {
  if (!user) return null
  return user.role ?? (Number(user.NIVEL) === 5 ? 'admin' : Number(user.NIVEL) === 0 ? 'reader' : 'user')
}
export class RequestError extends Error { constructor(public status: number, public code: string, message: string, public readonly page?: MissingPage) { super(message) } }
export function createSession(snapshot: Snapshot) {
  const state = reactive({ user: null as User | null, csrf: '', ready: false })
  const articles = createPageCache(snapshot.apiBaseUrl)
  const homeCache = createHomeCache(snapshot.apiBaseUrl)
  watch(() => state.user?.ID, () => articles.clearPrivate(), { flush: 'sync' })
  let initialization: Promise<void> | undefined
  async function request(path: string, method = 'GET', body?: unknown, timeout = 30000): Promise<any> {
    if (method !== 'GET' && !state.csrf) await initialize()
    const response = await fetch(snapshot.apiBaseUrl.replace(/\/$/, '') + '/v1' + path, {
      method, credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(timeout),
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(method === 'GET' ? {} : { 'X-CSRF-Token': state.csrf }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    let payload: any
    try { payload = await response.json() } catch { throw new RequestError(response.status, 'invalid_response', 'A API retornou uma resposta inválida.') }
    if (!response.ok) {
      if (response.status === 401) state.user = null
      if (payload.error?.code === 'csrf_failed') { state.csrf = ''; initialization = undefined }
      throw new RequestError(response.status, payload.error?.code || 'request_failed', payload.error?.message || 'Não foi possível concluir a solicitação.', payload.error?.page)
    }
    const data = payload.data
    if (data && typeof data.csrf_token === 'string') { state.csrf = data.csrf_token; state.user = data.user || null }
    return data
  }
  function initialize(): Promise<void> {
    return initialization ??= request('/auth/session').then(() => { state.ready = true }).catch(error => { state.ready = true; initialization = undefined; throw error })
  }
  async function logout() { await request('/auth/logout', 'POST', {}); state.user = null }
  return { state, request, initialize, logout, articles, homeCache }
}
export type SessionClient = ReturnType<typeof createSession>
