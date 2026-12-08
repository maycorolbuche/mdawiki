import { createApplication } from './app'
import type { Snapshot } from './types/page'
import publicConfig from '../config/public.json'
import googleConfig from '../config/google.json'
import { installGoogleServices } from './services/google'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import '@fontsource/open-sans/latin-300.css'
import '@fontsource/open-sans/latin-400.css'
import '@fontsource/open-sans/latin-600.css'
import '@fontsource/open-sans/latin-700.css'
import './styles/main.css'
import './styles/article-legacy.css'

const defaults: Snapshot = {
  page: null, pages: [],
  apiBaseUrl: import.meta.env.DEV ? '/api' : (import.meta.env.VITE_API_BASE_URL || publicConfig.apiBaseUrl),
  siteUrl: import.meta.env.VITE_SITE_URL || publicConfig.siteUrl, basePath: import.meta.env.BASE_URL,
}
let snapshot = defaults
const payload = document.getElementById('page-data')?.textContent
if (payload && !payload.includes('<!--page-data-->')) snapshot = JSON.parse(payload)
const { app, router, session } = createApplication(snapshot, false, Boolean(payload && !payload.includes('<!--page-data-->')))
await router.isReady()
app.mount('#app')



// Do not collect production metrics or show real ads on local/dev previews.
if (import.meta.env.PROD && window.location.origin === new URL(snapshot.siteUrl).origin) {
  installGoogleServices(router, session, { enabled: true, adsenseClient: googleConfig.adsenseClient,
    analyticsId: (import.meta.env.VITE_GOOGLE_ANALYTICS_ID || googleConfig.analyticsId).trim(),
  })
}

