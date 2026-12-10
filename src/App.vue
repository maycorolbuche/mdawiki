<script setup lang="ts">
import { inject, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { userRole, type SessionClient } from "./services/session";
import { menuSections } from "./config/navigation";
import HeaderAccount from "./components/HeaderAccount.vue";
import HeaderSearch from "./components/HeaderSearch.vue";
const route = useRoute();
const router = useRouter();
const session = inject<SessionClient>("session")!;
onMounted(() => {
  void session.initialize().catch(() => {});
});
async function logout() {
  await session.logout();
  await router.push("/");
}
const menuOpen = ref(false);
const collapsed = ref(false);
const sidebarPreference = "mdawiki.sidebar.collapsed";
onMounted(() => {
  try {
    collapsed.value = localStorage.getItem(sidebarPreference) === "true";
  } catch {
    /* Storage can be disabled by the browser. */
  }
});
watch(collapsed, (value) => {
  try {
    localStorage.setItem(sidebarPreference, String(value));
  } catch {
    /* Keep the menu usable without storage. */
  }
});
const base = import.meta.env.BASE_URL;
watch(
  () => route.path,
  () => {
    menuOpen.value = false;
  },
);
</script>

<template>
  <a class="visually-hidden-focusable skip-link" href="#conteudo"
    >Ir para o conteúdo</a
  >
  <main v-if="route.meta.authLayout" id="conteudo" tabindex="-1">
    <RouterView />
  </main>
  <div v-else class="wiki-shell" :class="{ 'menu-collapsed': collapsed }">
    <header class="site-header">
      <div class="header-brand">
        <RouterLink to="/" aria-label="MDAWiki — Página inicial">
          <img
            :src="`${base}assets/logo_mdawiki_initials.svg`"
            height="44"
            alt="MDAWiki"
          />
        </RouterLink>
        <button
          class="menu-toggle desktop-menu-toggle"
          type="button"
          aria-label="Menu do site"
          :aria-expanded="!collapsed"
          aria-controls="site-menu"
          @click="collapsed = !collapsed"
        >
          <span aria-hidden="true"><i class="bi bi-list"></i></span>
        </button>
        <button
          class="menu-toggle mobile-menu-toggle"
          type="button"
          aria-label="Menu do site"
          :aria-expanded="menuOpen"
          aria-controls="site-menu"
          @click="menuOpen = !menuOpen"
        >
          <span aria-hidden="true"><i class="bi bi-list"></i></span>
        </button>
      </div>
      <div class="header-tools">
        <RouterLink
          class="compact-topbar-logo"
          to="/"
          aria-label="MDAWiki — Página inicial"
          ><img
            :src="`${base}assets/logo_mdawiki_initials.svg`"
            height="44"
            alt="MDAWiki"
        /></RouterLink>
        <a
          class="facebook-link"
          href="https://www.facebook.com/mdawiki"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="MDAWiki no Facebook"
          ><i class="bi bi-facebook" aria-hidden="true"></i
        ></a>
        <HeaderSearch />
        <HeaderAccount />
      </div>
    </header>
    <Transition name="menu-backdrop"
      ><button
        v-if="menuOpen"
        class="menu-backdrop"
        aria-label="Fechar menu"
        @click="menuOpen = false"
    /></Transition>
    <div class="desktop-menu-backdrop" aria-hidden="true" />
    <aside
      id="site-menu"
      class="site-menu"
      :class="{ 'is-open': menuOpen }"
      aria-label="Menu do site"
    >
      <nav>
        <RouterLink
          class="donation-link"
          to="/p/doacao"
          aria-label="Faça uma Doação"
          title="Faça uma Doação"
          ><span class="menu-symbol" aria-hidden="true"
            ><i class="bi bi-cash-stack"></i></span
          ><span class="menu-text">Faça uma Doação</span></RouterLink
        >
        <section
          v-for="section in menuSections"
          :key="section.title"
          class="menu-section"
        >
          <h2>{{ section.title }}</h2>
          <template v-for="item in section.items" :key="item.title">
            <details v-if="item.children" class="menu-group">
              <summary
                :aria-label="`${section.title} — ${item.title}`"
                :title="`${section.title} — ${item.title}`"
              >
                <img
                  :src="`${base}assets/ico_${item.icon}.svg`"
                  alt=""
                  width="20"
                  height="20"
                /><span class="menu-text">{{ item.title }}</span
                ><span class="menu-caret" aria-hidden="true">▾</span>
              </summary>
              <ul>
                <li v-for="child in item.children" :key="child.slug">
                  <RouterLink :to="`/${encodeURIComponent(child.slug)}/`">{{
                    child.title
                  }}</RouterLink>
                </li>
              </ul>
            </details>
            <RouterLink
              v-else-if="item.legacy"
              class="menu-link"
              to="/l/categorias"
              :aria-label="item.title"
              :title="item.title"
              ><span class="menu-grid-icon" aria-hidden="true"
                ><i class="bi bi-grid-3x3-gap-fill"></i></span
              ><span class="menu-text">{{ item.title }}</span></RouterLink
            >
            <RouterLink
              v-else
              class="menu-link"
              :to="`/${encodeURIComponent(item.slug!)}/`"
              :aria-label="item.title"
              :title="item.title"
              ><img
                :src="`${base}assets/ico_${item.icon}.svg`"
                alt=""
                width="20"
                height="20"
              /><span class="menu-text">{{ item.title }}</span></RouterLink
            >
          </template>
        </section>
        <section class="menu-section">
          <h2>Sistema</h2>
          <RouterLink
            class="menu-link"
            to="/p/materiais-para-desenvolvedores"
            aria-label="Materiais para Desenvolvedores, Plus"
            title="Materiais para Desenvolvedores"
          >
            <span class="menu-symbol" aria-hidden="true"
              ><i class="bi bi-code-slash"></i
            ></span>
            <span class="menu-text text-wrap"
              >Materiais para Desenvolvedores
              <span class="badge text-bg-warning">Plus</span></span
            >
          </RouterLink>
          <RouterLink
            v-if="session.state.user"
            class="menu-link"
            to="/p/criar"
            aria-label="Nova página"
            title="Nova página"
            ><span class="menu-symbol" aria-hidden="true"
              ><i class="bi bi-file-earmark-plus"></i></span
            ><span class="menu-text">Nova página</span></RouterLink
          >
          <RouterLink
            class="menu-link"
            to="/l"
            aria-label="Listas"
            title="Listas"
            ><span class="menu-symbol" aria-hidden="true"
              ><i class="bi bi-files"></i></span
            ><span class="menu-text">Listas</span></RouterLink
          >
          <RouterLink
            v-if="session.state.user"
            class="menu-link"
            to="/p/perfil"
            aria-label="Meu perfil"
            title="Meu perfil"
            ><span class="menu-symbol" aria-hidden="true"
              ><i class="bi bi-person-fill"></i></span
            ><span class="menu-text">Meu perfil</span></RouterLink
          >
          <RouterLink
            v-if="session.state.user?.role === 'admin'"
            class="menu-link"
            to="/a"
            ><span class="menu-symbol" aria-hidden="true"
              ><i class="bi bi-gear-fill"></i></span
            ><span class="menu-text">Administração</span></RouterLink
          >
          <RouterLink
            v-if="userRole(session.state.user) === 'admin'"
            class="menu-link"
            to="/p/usuarios"
            aria-label="Usuários"
            title="Usuários"
            ><img
              :src="`${base}assets/ico_pessoas.svg`"
              alt=""
              width="20"
              height="20"
            /><span class="menu-text">Usuários</span></RouterLink
          >
          <RouterLink
            v-if="userRole(session.state.user) === 'admin'"
            class="menu-link"
            to="/p/atualizar"
            aria-label="Atualizar páginas"
            title="Atualizar páginas"
            ><span class="menu-symbol" aria-hidden="true"
              ><i class="bi bi-arrow-clockwise"></i></span
            ><span class="menu-text">Atualizar páginas</span></RouterLink
          >
        </section>
        <div class="mobile-account-links">
          <template v-if="session.state.user"
            ><RouterLink to="/p/perfil">Meu perfil</RouterLink
            ><RouterLink to="/p/alterar-email">Alterar e-mail</RouterLink
            ><RouterLink to="/p/alterar-senha">Alterar senha</RouterLink
            ><RouterLink to="/p/plus">Plus</RouterLink
            ><button @click="logout">Sair</button></template
          ><template v-else
            ><RouterLink to="/p/login">Login</RouterLink
            ><RouterLink to="/p/cadastro">Cadastre-se</RouterLink></template
          >
        </div>
      </nav>
    </aside>
    <main id="conteudo" class="main-content" tabindex="-1"><RouterView /></main>
    <footer class="site-footer">
      MDAWiki · A Wikipedia dos Desbravadores e Aventureiros ·
      <a href="mailto:contato@mda.wiki.br">contato@mda.wiki.br</a>
    </footer>
  </div>
</template>

<style scoped>
.mobile-account-links {
  flex-wrap: wrap;
}
</style>
