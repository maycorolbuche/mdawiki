import { createApp, createSSRApp } from 'vue'
import { createRouter, createMemoryHistory, createWebHistory } from 'vue-router'
import App from './App.vue'
import ArticleView from './components/ArticleView.vue'
import HomeView from './components/HomeView.vue'
import type { Snapshot } from './types/page'
import { encodedRoutes, legacySystemRoutes, loginDestination } from './config/routes'
import publicLists from '../config/public-lists.json'
import { createSession } from './services/session'
const AdminView = () => import('./components/AdminView.vue')
const AccountView = () => import('./components/AccountView.vue')
const PublicProfileView = () => import('./components/PublicProfileView.vue')
const ImageView = () => import('./components/ImageView.vue')
const WorkspaceView = () => import('./components/WorkspaceView.vue')
const DisambiguationView = () => import('./components/DisambiguationView.vue')
const DeveloperMaterialsView = () => import('./components/DeveloperMaterialsView.vue')
const DirectoryView = () => import('./components/DirectoryView.vue')

export function createApplication(snapshot: Snapshot, server = false, hydrate = true) {
  const router = createRouter({
    history: server ? createMemoryHistory(snapshot.basePath) : createWebHistory(snapshot.basePath),
    routes: encodedRoutes([
      { path: '/', alias: '/p/inicio', component: HomeView },
      ...[
        ['login','login'],['cadastro','register'],['esqueci-minha-senha','forgot'],['redefinir-senha','reset'],['ativar-conta','activate'],['perfil','profile'],['alterar-senha','password'],['alterar-email','email'],['plus','plus'],
      ].map(([path, action]) => ({
        path: `/p/${path}/:extra?`,
        component: AccountView,
        meta: { action, authLayout: ['login', 'register', 'forgot'].includes(action) },
      })),
      { path: '/p/materiais-para-desenvolvedores', component: DeveloperMaterialsView },
      { path: '/p/busca/:term?', component: DirectoryView, meta: { action: 'search' } },
      { path: '/l', component: DirectoryView, meta: { action: 'list-index' } },
      ...publicLists.map(list => ({ path: `/l/${list.slug}`, component: DirectoryView,
        meta: { action: 'public-list', catalogType: list.type, title: list.title } })),
      { path: '/p/listas', redirect: to => {
        const list = publicLists.find(item => item.type === to.query.type)
        return list ? `/l/${list.slug}` : '/l'
      } },
      { path: '/@Listas', redirect: '/l' },
      ...publicLists.map(list => ({ path: `/@${list.legacy}`, redirect: `/l/${list.slug}` })),
      { path: '/p/criar', component: DirectoryView, meta: { action: 'create' } },
      ...[['Documentação','documentacao'],['Imagens_sem_Página','imagens_sem_pagina']].map(([path, catalogType]) => ({ path: `/@${path}`, component: DirectoryView, meta: { action: 'catalog', catalogType } })),
      { path: '/p/usuarios', component: DirectoryView, meta: { action: 'users' } },
      { path: '/p/atualizar', component: DirectoryView, meta: { action: 'rebuild' } },
      { path: '/p/doacao', component: DirectoryView, meta: { action: 'donate' } },
      ...legacySystemRoutes(),
      { path: '/a', component: AdminView },
      { path: '/a/estatisticas', component: AdminView, meta: { adminStatistics: true } },
      { path: '/a/non-existent-images', component: AdminView, meta: { adminMissingImages: true } },
      { path: '/a/images', component: AdminView, meta: { adminImages: true } },
      { path: '/a/subscribers', component: AdminView, meta: { adminSubscribers: true } },
      { path: '/a/comments', component: AdminView, meta: { adminComments: true } },
      { path: '/a/non-existent-pages', component: AdminView, meta: { adminMissingPages: true } },
      { path: '/a/uncategorized-pages', component: AdminView, meta: { adminUncategorizedPages: true } },
      { path: '/a/pages', component: AdminView, meta: { adminPages: true } },
      { path: '/a/users', component: AdminView, meta: { adminUsers: true } },
      { path: '/a/disambiguations', component: AdminView, meta: { adminDisambiguations: true } },
      { path: '/d/:slug', component: DisambiguationView },
      { path: '/a/files', component: AdminView, meta: { adminFiles: true } },
      { path: '/u/:publicId', component: PublicProfileView },
      { path: '/i/:slug', component: ImageView },
      { path: '/i/:slug/historico', component: ImageView, meta: { imageHistory: true } },
      { path: '/imagem@:slug/:action?', redirect: to => '/i/' + encodeURIComponent(String(to.params.slug)) + (to.params.action === 'historico' ? '/historico' : '') },
      { path: '/:slug/editar', component: WorkspaceView, meta: { action: 'editor' } },
      { path: '/:slug/historico', component: WorkspaceView, meta: { action: 'history' } },
      { path: '/:slug(.*)', component: ArticleView },
    ]),
    scrollBehavior(to, from, saved) {
      if (saved) return saved
      if (to.hash) return { el: to.hash, top: 80 }
      if (to.path !== from.path) return { top: 0 }
    },
  })
  router.beforeEach((to, from) => {
    if (to.meta.action !== 'login' || to.query.redirect !== undefined || !from.matched.length) return
    const redirect = loginDestination(router, from.fullPath)
    if (redirect) return { path: to.path, query: { ...to.query, redirect }, hash: to.hash }
  })
  const app = server || hydrate ? createSSRApp(App) : createApp(App)
  app.provide('snapshot', snapshot)
  const session = createSession(snapshot)
  app.provide('session', session)
  app.use(router)
  return { app, router, session }
}

