<script setup lang="ts">
import PlusBadge from "./PlusBadge.vue";
import { clubTypes } from "../services/club-types";
import {
  computed,
  defineAsyncComponent,
  inject,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import type { SessionClient } from "../services/session";
import { RequestError } from "../services/session";
import { loginDestination } from "../config/routes";
import WorkspaceModal from "./WorkspaceModal.vue";
const AvatarCropModal = defineAsyncComponent(
  () => import("./AvatarCropModal.vue"),
);
const cropSource = ref("");
const photoDialog = ref(false);
const photoInput = ref<HTMLInputElement>();
const brokenPhoto = ref("");
const accountTabs = [
  { action: "profile", path: "/p/perfil", label: "Perfil" },
  { action: "email", path: "/p/alterar-email", label: "Alterar e-mail" },
  { action: "password", path: "/p/alterar-senha", label: "Alterar senha" },
  { action: "plus", path: "/p/plus", label: "Plus" },
];
function closeCrop() {
  if (cropSource.value) URL.revokeObjectURL(cropSource.value);
  cropSource.value = "";
}
onBeforeUnmount(closeCrop);
const route = useRoute(),
  router = useRouter(),
  api = inject<SessionClient>("session")!;
const plusExpiration = computed(() => {
  const expires = api.state.plus?.expires_at;
  return expires
    ? new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      }).format(new Date(expires))
    : "";
});
const base = import.meta.env.BASE_URL;
const showPassword = ref(false);
const sessionCheckFailed = ref(false);
const authValidation = ref<{ field: string; message: string } | null>(null);
const action = computed(() => String(route.meta.action));
const setsPassword = computed(() =>
  ["register", "reset", "password"].includes(action.value),
);
const passwordRequirements =
  "Use pelo menos 6 caracteres, com uma letra maiúscula, um número e um símbolo.";
const titles: Record<string, string> = {
  login: "Login",
  register: "Criar conta",
  forgot: "Recuperar senha",
  reset: "Redefinir senha",
  activate: "Ativar conta",
  profile: "Meu perfil",
  password: "Alterar senha",
  email: "Alterar e-mail",
  plus: "Plus",
};
const activationCode = ref<HTMLInputElement | null>(null);
const form = reactive<Record<string, any>>({}),
  busy = ref(false),
  loading = ref(false),
  error = ref(""),
  message = ref(""),
  loginRequired = ref(false);
const personal = [
  ["NOME", "Nome"],
  ["APELIDO", "Nome de Exibição"],
  ["DATA_NASC", "Data de nascimento"],
  ["CIDADE", "Cidade"],
  ["ESTADO", "Estado"],
  ["TIPO_CLUBE", "Tipo de clube"],
  ["CLUBE", "Clube"],
  ["ASSOCIACAO", "Associação / Missão"],
] as const;
const hasClubType = computed(() =>
  clubTypes.some(([value]) => value === form.TIPO_CLUBE),
);
const protectedAction = computed(() =>
  ["profile", "password", "email", "plus"].includes(action.value),
);
const accountHeader = computed(() =>
  protectedAction.value && api.state.confirmed ? api.state.user : null,
);
const publicProfilePath = computed(() => {
  const id = accountHeader.value?.PUBLIC_ID;
  return id && /^[a-f0-9]{32}$/.test(id) ? "/u/" + id : undefined;
});
const avatar = computed(() => {
  const url = accountHeader.value?.photo;
  return url && url !== brokenPhoto.value ? url : undefined;
});
let accountLoad = 0;

async function checkAuthSession() {
  sessionCheckFailed.value = false;
  try {
    await api.initialize();
    sessionCheckFailed.value = !api.state.confirmed;
  } catch {
    sessionCheckFailed.value = true;
  }
}

async function signOut() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await api.logout();
    message.value = "";
  } catch (e) {
    if (api.state.confirmed) error.value = (e as Error).message;
    else await checkAuthSession();
  } finally {
    busy.value = false;
  }
}

async function load() {
  const currentLoad = ++accountLoad;
  const title = titles[action.value];
  if (!title) return;
  closeCrop();
  photoDialog.value = false;
  loading.value = false;
  showPassword.value = false;
  authValidation.value = null;
  Object.keys(form).forEach((k) => delete form[k]);
  error.value = "";
  message.value = "";
  loginRequired.value = false;
  form.email = String(route.query.email || "");
  form.token = String(route.query.token || "");
  form.code = String(route.query.code || "");
  if (
    action.value === "login" &&
    window.history.state?.accountActivated === true
  ) {
    message.value =
      "Usuário registrado com sucesso! Faça login para continuar.";
    const { accountActivated, ...state } = window.history.state;
    window.history.replaceState(state, "");
  }
  document.title = `${title} — MDAWiki`;
  document
    .querySelector('meta[name="robots"]')
    ?.setAttribute("content", "noindex,follow");
  if (route.meta.authLayout) return checkAuthSession();
  if (!protectedAction.value) return;
  loading.value = true;
  try {
    await api.initialize();
    if (currentLoad !== accountLoad) return;
    if (!api.state.user) {
      loginRequired.value = true;
      return;
    }
    if (action.value === "profile") {
      const profile = await api.request("/profile");
      if (currentLoad !== accountLoad) return;
      Object.assign(form, profile);
      form.TIPO_CLUBE = profile.TIPO_CLUBE ?? "";
      api.state.user.photo = profile.photo ?? undefined;
    }
  } catch (e) {
    if (currentLoad !== accountLoad) return;
    error.value = (e as Error).message;
    loginRequired.value = e instanceof RequestError && e.status === 401;
  } finally {
    if (currentLoad === accountLoad) loading.value = false;
  }
}
onMounted(load);
watch(() => route.fullPath, load);
watch(
  [activationCode, busy],
  ([input, pending]) => {
    if (!pending) input?.focus();
  },
  { flush: "post" },
);
function clearAuthValidation(event: Event) {
  if ((event.target as HTMLInputElement).id === authValidation.value?.field) {
    authValidation.value = null;
  }
}

function submitAuthForm(event: SubmitEvent) {
  if (busy.value || !api.state.confirmed || api.state.user) return;
  const formElement = event.currentTarget as HTMLFormElement;
  const invalid = formElement.querySelector<HTMLInputElement>("input:invalid");
  if (!invalid) {
    authValidation.value = null;
    return submit();
  }

  error.value = "";
  const requiredMessages: Record<string, string> = {
    name: "Informe o nome.",
    email: "Informe o e-mail.",
    password: "Informe a senha.",
    password_confirmation: "Confirme a senha.",
  };
  authValidation.value = {
    field: invalid.id,
    message: invalid.validity.valueMissing
      ? requiredMessages[invalid.name]
      : invalid.validity.typeMismatch
        ? "Informe um e-mail válido."
        : passwordRequirements,
  };
  invalid.focus();
}

async function submit() {
  if (busy.value) return;
  const currentLoad = accountLoad;
  const submittedAction = action.value;
  busy.value = true;
  error.value = "";
  message.value = "";
  try {
    if (setsPassword.value) {
      const password = form.password;
      if (
        [...password].length < 6 ||
        new TextEncoder().encode(password).length > 1024 ||
        !/\p{Lu}/u.test(password) ||
        !/\p{Nd}/u.test(password) ||
        !/[\p{P}\p{S}]/u.test(password)
      ) {
        error.value = passwordRequirements;
        return;
      }
      if (password !== form.password_confirmation) {
        error.value = "A confirmação de senha está diferente.";
        return;
      }
    }
    const endpoint = {
      login: "/auth/login",
      register: "/auth/register",
      forgot: "/auth/forgot",
      reset: "/auth/reset",
      activate: "/auth/activate",
      profile: "/profile",
      password: "/profile/password",
      email: "/profile/email",
    }[submittedAction];
    if (!endpoint) return;
    const payload = { ...form };
    if (
      submittedAction === "profile" &&
      payload.TIPO_CLUBE &&
      !clubTypes.some(([value]) => value === payload.TIPO_CLUBE)
    ) {
      delete payload.TIPO_CLUBE;
    }
    const result = await api.request(
      endpoint,
      submittedAction === "profile" ? "PUT" : "POST",
      payload,
    );
    if (submittedAction === "profile" && api.state.user)
      Object.assign(api.state.user, result);
    if (currentLoad !== accountLoad) return;
    if (submittedAction === "register") {
      await router.replace({
        path: "/p/ativar-conta",
        query: { email: String(form.email).trim() },
      });
      return;
    }
    message.value = result.message || "Dados salvos.";
    if (action.value === "login") {
      await router.replace(
        loginDestination(router, route.query.redirect) ?? "/",
      );
    }
    if (action.value === "activate") {
      await router.replace({
        path: "/p/login",
        state: { accountActivated: true },
      });
    }
    if (action.value === "reset") await router.push("/p/login");
    form.password = "";
    form.password_confirmation = "";
    form.current_password = "";
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function resend() {
  busy.value = true;
  error.value = "";
  try {
    const result = await api.request("/auth/resend", "POST", {
      email: form.email,
    });
    message.value = result.message;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function photo(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  photoDialog.value = false;
  error.value = "";
  message.value = "";
  if (file.size > 5000000) {
    error.value = "A imagem deve ter até 5 MB.";
    return;
  }
  if (
    ![
      "image/png",
      "image/jpeg",
      "image/gif",
      "image/webp",
      "image/svg+xml",
    ].includes(file.type)
  ) {
    error.value = "Escolha uma imagem PNG, JPEG, GIF, WebP ou SVG.";
    return;
  }
  closeCrop();
  cropSource.value = URL.createObjectURL(file);
}
function updatePhoto(url: string | null) {
  if (action.value === "profile") form.photo = url;
  if (api.state.user) api.state.user.photo = url ?? undefined;
  brokenPhoto.value = "";
}

async function removePhoto() {
  if (busy.value || !window.confirm("Remover a foto do perfil?")) return;
  busy.value = true;
  error.value = "";
  message.value = "";
  try {
    await api.request("/profile/photo", "POST", { clear: true });
    updatePhoto(null);
    photoDialog.value = false;
    message.value = "Foto removida.";
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

async function savePhoto(data: string) {
  const selected = cropSource.value;
  busy.value = true;
  error.value = "";
  try {
    const result = await api.request("/profile/photo", "POST", { data });
    updatePhoto(result.url);
    if (selected !== cropSource.value) return;
    message.value = "Foto atualizada.";
    closeCrop();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div v-if="route.meta.authLayout" class="login-page">
    <div class="login-layout">
      <aside class="login-brand">
        <img
          :src="`${base}assets/logo_mdawiki_initials.svg`"
          alt="MDAWiki"
          class="login-logo"
        />
        <p>A enciclopédia dos Desbravadores e Aventureiros</p>
        <i class="bi bi-compass login-compass" aria-hidden="true"></i>
      </aside>

      <section class="login-panel" aria-labelledby="login-title">
        <RouterLink class="login-back" to="/">
          <i class="bi bi-arrow-left" aria-hidden="true"></i>
          Voltar ao início
        </RouterLink>

        <h1 id="login-title" :class="{ 'visually-hidden': action === 'login' }">
          {{ titles[action] }}
        </h1>
        <template v-if="!api.state.confirmed">
          <p v-if="!sessionCheckFailed" class="login-intro" role="status">
            Verificando sessão…
          </p>
          <template v-else>
            <p class="login-feedback login-feedback--error" role="alert">
              Não foi possível verificar sua sessão.
            </p>
            <button
              class="btn login-submit"
              type="button"
              @click="checkAuthSession"
            >
              Tentar novamente
            </button>
          </template>
        </template>
        <template v-else-if="api.state.user">
          <p class="login-feedback login-feedback--warning" role="status">
            Você já está conectado.
          </p>
          <p
            v-if="error"
            class="login-feedback login-feedback--error"
            role="alert"
          >
            {{ error }}
          </p>
          <button
            class="btn login-submit w-100"
            type="button"
            :disabled="busy"
            @click="signOut"
          >
            {{ busy ? "Saindo…" : "Sair da conta" }}
          </button>
        </template>
        <template v-else>
          <p class="login-intro">
            {{
              action === "forgot"
                ? "Informe o e-mail da sua conta para receber as instruções de redefinição."
                : action === "register"
                  ? "Crie sua conta para colaborar com a wiki."
                  : "Acesse sua conta para colaborar com a wiki."
            }}
          </p>

          <p
            v-if="message"
            class="login-feedback login-feedback--success"
            role="status"
          >
            {{ message }}
          </p>
          <p
            v-if="authValidation"
            id="auth-validation"
            class="login-feedback login-feedback--warning"
            role="alert"
          >
            {{ authValidation.message }}
          </p>
          <p
            v-else-if="error"
            class="login-feedback login-feedback--error"
            role="alert"
          >
            {{ error }}
          </p>

          <form novalidate @submit.prevent="submitAuthForm">
            <fieldset
              :disabled="busy"
              class="login-fields"
              @input="clearAuthValidation"
            >
              <div v-if="action === 'register'">
                <label for="auth-name" class="form-label">Nome</label>
                <input
                  id="auth-name"
                  v-model="form.name"
                  name="name"
                  class="form-control"
                  required
                  maxlength="150"
                  autocomplete="name"
                  :aria-invalid="
                    authValidation?.field === 'auth-name' || undefined
                  "
                  :aria-describedby="
                    authValidation?.field === 'auth-name'
                      ? 'auth-validation'
                      : undefined
                  "
                />
              </div>
              <div>
                <label for="login-email" class="form-label">E-mail</label>
                <input
                  id="login-email"
                  v-model="form.email"
                  name="email"
                  :aria-invalid="
                    authValidation?.field === 'login-email' || undefined
                  "
                  :aria-describedby="
                    authValidation?.field === 'login-email'
                      ? 'auth-validation'
                      : undefined
                  "
                  type="email"
                  class="form-control"
                  required
                  maxlength="150"
                  :autocomplete="action === 'login' ? 'username' : 'email'"
                />
              </div>

              <div v-if="action !== 'forgot'">
                <label for="login-password" class="form-label">Senha</label>
                <div class="input-group">
                  <input
                    id="login-password"
                    v-model="form.password"
                    name="password"
                    :aria-invalid="
                      authValidation?.field === 'login-password' || undefined
                    "
                    :aria-describedby="
                      authValidation?.field === 'login-password'
                        ? 'auth-validation'
                        : action === 'register'
                          ? 'auth-password-requirements'
                          : undefined
                    "
                    :type="showPassword ? 'text' : 'password'"
                    class="form-control"
                    required
                    maxlength="1024"
                    :autocomplete="
                      action === 'login' ? 'current-password' : 'new-password'
                    "
                  />
                  <button
                    type="button"
                    class="btn login-password-toggle"
                    :aria-label="
                      showPassword ? 'Ocultar senha' : 'Mostrar senha'
                    "
                    @click="showPassword = !showPassword"
                  >
                    <i
                      :class="showPassword ? 'bi bi-eye-slash' : 'bi bi-eye'"
                      aria-hidden="true"
                    ></i>
                  </button>
                </div>
                <p
                  v-if="action === 'register'"
                  id="auth-password-requirements"
                  class="form-text mb-0"
                >
                  {{ passwordRequirements }}
                </p>
              </div>

              <div v-if="action === 'register'">
                <label for="auth-password-confirmation" class="form-label"
                  >Confirme a senha</label
                >
                <input
                  id="auth-password-confirmation"
                  v-model="form.password_confirmation"
                  name="password_confirmation"
                  type="password"
                  class="form-control"
                  required
                  maxlength="1024"
                  autocomplete="new-password"
                  :aria-invalid="
                    authValidation?.field === 'auth-password-confirmation' ||
                    undefined
                  "
                  :aria-describedby="
                    authValidation?.field === 'auth-password-confirmation'
                      ? 'auth-validation'
                      : undefined
                  "
                />
              </div>

              <div v-if="action === 'login'" class="login-options">
                <label class="login-remember">
                  <input
                    v-model="form.remember"
                    class="form-check-input"
                    type="checkbox"
                  />
                  Manter conectado por 30 dias
                </label>
                <RouterLink to="/p/esqueci-minha-senha"
                  >Esqueci minha senha</RouterLink
                >
              </div>

              <button class="btn login-submit" type="submit">
                {{
                  busy
                    ? "Aguarde…"
                    : action === "login"
                      ? "Entrar"
                      : action === "forgot"
                        ? "Enviar instruções"
                        : titles.register
                }}
              </button>
            </fieldset>
          </form>

          <p v-if="action === 'login'" class="login-register">
            Ainda não tem conta?
            <RouterLink to="/p/cadastro">Criar conta</RouterLink>
          </p>
          <p v-else class="login-register">
            <RouterLink to="/p/login">Voltar ao login</RouterLink>
          </p>
        </template>
      </section>
    </div>
  </div>
  <section
    v-else
    class="card article-card"
    :class="{ 'overflow-hidden': accountHeader }"
  >
    <template v-if="accountHeader">
      <header class="profile-header account-profile-header">
        <div class="d-flex align-items-center gap-4 flex-wrap">
          <button
            type="button"
            class="account-photo-trigger"
            aria-label="Gerenciar foto do perfil"
            :disabled="busy"
            @click="
              error = '';
              photoDialog = true;
            "
          >
            <img
              v-if="avatar"
              :src="avatar"
              alt="Sua foto"
              class="profile-avatar profile-photo"
              @error="brokenPhoto = avatar || ''"
            />
            <span
              v-else
              class="profile-avatar d-inline-grid place-avatar"
              aria-hidden="true"
            >
              <i class="bi bi-person-fill"></i>
            </span>
            <span class="account-photo-icon" aria-hidden="true"
              ><i class="bi bi-camera-fill"></i
            ></span>
          </button>
          <div>
            <h1 class="border-0 p-0 mb-1">
              <PlusBadge v-if="api.state.plus?.active && (!accountHeader.APELIDO || accountHeader.APELIDO === accountHeader.NOME)" />{{ accountHeader.NOME }}
            </h1>
            <p
              v-if="
                accountHeader.APELIDO &&
                accountHeader.APELIDO !== accountHeader.NOME
              "
              class="mb-0"
            >
              <PlusBadge v-if="api.state.plus?.active" />{{ accountHeader.APELIDO }}
            </p>
          </div>
        </div>
        <nav
          class="nav nav-tabs account-tabs"
          aria-label="Configurações da conta"
        >
          <RouterLink
            v-for="tab in accountTabs"
            :key="tab.action"
            :to="tab.path"
            class="nav-link"
            :class="{ active: action === tab.action }"
          >
            {{ tab.label }}
          </RouterLink>
          <RouterLink
            v-if="publicProfilePath"
            :to="publicProfilePath"
            class="nav-link ms-auto"
          >
            <i class="bi bi-person-vcard me-1" aria-hidden="true"></i>Ver perfil
            público
          </RouterLink>
        </nav>
      </header>
    </template>
    <div class="article-body">
      <h1 v-if="!accountHeader">{{ titles[action] }}</h1>
      <h2 v-else class="article-title mb-3">{{ titles[action] }}</h2>
      <p v-if="loading" role="status">Carregando…</p>
      <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
      <p v-if="message" class="alert alert-success" role="status">
        {{ message }}
      </p>
      <p v-if="loginRequired">
        Entre para acessar sua conta.
        <RouterLink
          :to="{ path: '/p/login', query: { redirect: route.fullPath } }"
          >Fazer login</RouterLink
        >
      </p>
      <p v-if="action === 'activate'">
        Confira seu e-mail e informe o código de 6 dígitos. Você também pode
        abrir esta tela pelo link enviado.
      </p>
      <template v-if="action === 'plus'">
        <div v-if="!loading && accountHeader" class="row g-3">
          <section class="col-12 col-lg-6" aria-labelledby="plus-subscription">
            <div class="card h-100">
              <div class="card-body">
                <h3 id="plus-subscription" class="h5 card-title">Seu plano</h3>
                <p v-if="api.state.plus?.active" class="mb-0">
                  <span class="badge text-bg-success">Ativo</span>
                  <span v-if="plusExpiration" class="d-block mt-2">
                    Vigência até {{ plusExpiration }} (horário de Brasília).
                  </span>
                </p>
                <p v-else class="mb-0">Sem plano ativo.</p>
              </div>
            </div>
          </section>
          <section class="col-12 col-lg-6" aria-labelledby="plus-purchase">
            <div class="card h-100">
              <div class="card-body">
                <h3 id="plus-purchase" class="h5 card-title">
                  Contratar o Plus
                </h3>
                <p>Use a MDAWiki sem anúncios com o plano Plus.</p>
                <p class="mb-0">
                  A contratação online ainda não está disponível.
                </p>
              </div>
            </div>
          </section>
        </div>
      </template>
      <form
        v-else-if="
          !loading && !loginRequired && (!protectedAction || accountHeader)
        "
        @submit.prevent="submit"
      >
        <fieldset
          :disabled="busy"
          class="account-fields"
          :class="{ 'account-profile-fields': action === 'profile' }"
        >
          <label v-if="['reset', 'email'].includes(action)"
            >{{ action === "email" ? "Novo e-mail" : "E-mail"
            }}<input
              v-model="form.email"
              type="email"
              class="form-control"
              required
              :maxlength="action === 'email' ? 50 : 150"
              autocomplete="email"
          /></label>
          <label v-if="action === 'password'"
            >Senha atual<input
              v-model="form.current_password"
              type="password"
              class="form-control"
              required
              autocomplete="current-password"
          /></label>
          <label v-if="setsPassword"
            >Nova senha<input
              v-model="form.password"
              type="password"
              class="form-control"
              required
              minlength="6"
              aria-describedby="password-requirements"
              maxlength="1024"
              autocomplete="new-password"
          /></label>
          <p
            v-if="setsPassword"
            id="password-requirements"
            class="form-text mb-0"
          >
            {{ passwordRequirements }}
          </p>
          <label v-if="setsPassword"
            >Confirme a senha<input
              v-model="form.password_confirmation"
              type="password"
              class="form-control"
              required
              minlength="6"
              maxlength="1024"
              autocomplete="new-password"
          /></label>
          <label v-if="action === 'activate'"
            >E-mail do cadastro<input
              v-model="form.email"
              type="email"
              class="form-control"
              autocomplete="email"
          /></label>
          <label v-if="action === 'activate'"
            >Código de ativação<input
              ref="activationCode"
              v-model.trim="form.code"
              class="form-control"
              required
              inputmode="numeric"
              maxlength="20"
              pattern="[0-9]{6}|[a-f0-9]{20}"
              autocomplete="one-time-code"
          /></label>
          <label v-if="action === 'email'"
            >Código recebido por e-mail<input
              v-model="form.code"
              class="form-control"
              maxlength="32"
              autocomplete="one-time-code"
          /></label>
          <template v-if="action === 'profile'">
            <label v-for="[key, label] in personal" :key="key">
              {{ label }}
              <select
                v-if="key === 'TIPO_CLUBE'"
                v-model="form.TIPO_CLUBE"
                :aria-label="label"
                class="form-select"
              >
                <option value=""></option>
                <option
                  v-for="[value, name] in clubTypes"
                  :key="value"
                  :value="value"
                >
                  {{ name }}
                </option>
              </select>
              <input
                v-else
                v-model="form[key]"
                :type="key === 'DATA_NASC' ? 'date' : 'text'"
                :required="key === 'NOME' || key === 'APELIDO'"
                :pattern="key === 'APELIDO' ? '.*\\S.*' : undefined"
                :disabled="
                  (key === 'CLUBE' || key === 'ASSOCIACAO') && !hasClubType
                "
                class="form-control"
                :maxlength="
                  key === 'ESTADO'
                    ? 2
                    : ['APELIDO', 'CLUBE', 'ASSOCIACAO'].includes(key)
                      ? 50
                      : 150
                "
              />
            </label>
            <label class="account-profile-wide"
              >Biografia<textarea
                v-model="form.BIOGRAFIA"
                class="form-control"
                rows="5"
                maxlength="10000"
              />
            </label>
          </template>
          <button class="btn btn-primary" type="submit">
            {{
              busy
                ? "Aguarde…"
                : action === "activate"
                  ? "Ativar conta"
                  : action === "email" && !form.code
                    ? "Enviar código"
                    : "Salvar"
            }}
          </button>
        </fieldset>
      </form>
      <button
        v-if="action === 'activate'"
        type="button"
        class="btn btn-outline-primary mt-4"
        :disabled="busy || !form.email"
        @click="resend"
      >
        Reenviar código de ativação
      </button>
      <nav v-if="!accountHeader" class="account-navigation">
        <RouterLink to="/p/login">Login</RouterLink
        ><RouterLink to="/p/cadastro">Criar conta</RouterLink
        ><RouterLink to="/p/esqueci-minha-senha">Esqueci minha senha</RouterLink
        ><template v-if="api.state.user"
          ><RouterLink to="/p/perfil">Perfil</RouterLink
          ><RouterLink to="/p/alterar-senha">Alterar senha</RouterLink
          ><RouterLink to="/p/alterar-email"
            >Alterar e-mail</RouterLink
          ></template
        >
      </nav>
    </div>
  </section>
  <WorkspaceModal
    v-if="photoDialog && accountHeader"
    title="Foto do perfil"
    class="account-photo-dialog"
    :busy="busy"
    @close="photoDialog = false"
  >
    <div class="text-center">
      <img
        v-if="avatar"
        :src="avatar"
        alt="Sua foto"
        class="profile-avatar account-photo-preview"
      />
      <span
        v-else
        class="profile-avatar account-photo-preview d-inline-grid place-avatar"
        aria-hidden="true"
      >
        <i class="bi bi-person-fill"></i>
      </span>
    </div>
    <p v-if="error" class="alert alert-danger mt-3 mb-0" role="alert">
      {{ error }}
    </p>
    <input
      ref="photoInput"
      type="file"
      hidden
      aria-label="Foto"
      accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
      @change="photo"
    />
    <template #footer>
      <button
        type="button"
        class="btn btn-primary"
        :disabled="busy"
        @click="photoInput?.click()"
      >
        <i class="bi bi-upload" aria-hidden="true"></i>
        {{ accountHeader.photo ? "Trocar foto" : "Adicionar foto" }}
      </button>
      <button
        v-if="accountHeader.photo"
        type="button"
        class="btn btn-outline-danger"
        :disabled="busy"
        @click="removePhoto"
      >
        <i class="bi bi-trash" aria-hidden="true"></i> Remover foto
      </button>
    </template>
  </WorkspaceModal>
  <AvatarCropModal
    v-if="cropSource"
    :source="cropSource"
    :busy="busy"
    :error="error"
    @close="closeCrop"
    @confirm="savePhoto"
  />
</template>

<style scoped>
.account-profile-header {
  padding-bottom: 0;
}

.account-tabs {
  --bs-nav-tabs-border-width: 0;
  --bs-nav-tabs-link-active-bg: #fff;
  --bs-nav-tabs-link-active-color: #253951;
  gap: 0.25rem;
  margin-top: clamp(1.25rem, 3vw, 2rem);
}

.account-tabs .nav-link {
  padding-inline: clamp(0.375rem, 2vw, 1rem);
  white-space: nowrap;
  color: #e6edf5;
  text-decoration: none;
}

.account-tabs .nav-link:not(.active):hover {
  color: #fff;
  background: rgb(255 255 255 / 15%);
}

.account-tabs .nav-link.active {
  color: var(--bs-nav-tabs-link-active-color);
}

.account-tabs .nav-link:focus-visible {
  outline-offset: -3px;
}

.account-profile-header + .article-body {
  border-top: 0;
  border-top-left-radius: 0;
  border-top-right-radius: 0;
}

.account-profile-fields {
  max-width: none;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
}

.account-profile-wide {
  grid-column: 1 / -1;
}

.account-photo-trigger {
  position: relative;
  flex: none;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
}

.account-photo-icon {
  position: absolute;
  right: 0;
  bottom: 0;
  display: grid;
  width: 2rem;
  height: 2rem;
  place-items: center;
  border: 2px solid #fff;
  border-radius: 50%;
  background: #253951;
  color: #fff;
}

.account-photo-dialog {
  width: min(30rem, calc(100vw - 24px));
}

.account-photo-preview {
  width: min(14rem, 62vw);
  height: auto;
  aspect-ratio: 1;
}

.login-page {
  --login-ink: #252039;
  --login-accent: #593690;
  display: grid;
  min-height: 100svh;
  place-items: center;
  padding: clamp(1rem, 4vw, 3.5rem);
  background:
    radial-gradient(ellipse at 12% 0%, #241538, transparent 55%), #241538;
  color: var(--login-ink);
  font-size: 1rem;
}

.login-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.82fr) minmax(0, 1fr);
  width: min(100%, 64rem);
  overflow: hidden;
  border: 1px solid #e7e1ee;
  border-radius: 1.5rem;
  background: #fff;
  box-shadow: 0 1.5rem 4rem #2c184619;
}

.login-brand {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1.5rem;
  overflow: hidden;
  padding: clamp(2rem, 5vw, 3.75rem);
  background:
    radial-gradient(ellipse at 100% 100%, #604184, transparent 72%), #241538;
  color: #fff;
}

.login-logo {
  display: block;
  width: min(9rem, 100%);
  padding: 0.65rem 0.85rem;
}

.login-brand p {
  max-width: 16ch;
  margin: 0;
  font-size: clamp(1.5rem, 3.2vw, 2.75rem);
  font-weight: 750;
  line-height: 1.17;
  letter-spacing: -0.035em;
}

.login-compass {
  position: absolute;
  z-index: -1;
  right: -2.25rem;
  bottom: -5rem;
  color: #fff;
  opacity: 0.13;
  font-size: clamp(11rem, 23vw, 19rem);
  transform: rotate(-16deg);
}

.login-panel {
  padding: clamp(1.5rem, 5vw, 3.75rem);
}

.login-back {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 2rem;
}

.login-page a {
  color: var(--login-accent);
  font-weight: 650;
  text-underline-offset: 0.2em;
}

.login-panel h1 {
  margin-bottom: 0.65rem;
  font-size: clamp(1.75rem, 4vw, 2.5rem);
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -0.035em;
}

.login-intro {
  margin-bottom: 1.75rem;
  color: #625b70;
}

.login-feedback {
  padding: 0.85rem 1rem;
  border-inline-start: 0.25rem solid var(--login-feedback-border);
  background: var(--login-feedback-bg);
  color: var(--login-feedback-text);
}

.login-feedback--warning {
  --login-feedback-bg: #faf6e3;
  --login-feedback-text: #6b511e;
  --login-feedback-border: #efb43f;
}

.login-feedback--error {
  --login-feedback-bg: #fcebed;
  --login-feedback-text: #842431;
  --login-feedback-border: #d65566;
}

.login-feedback--success {
  --login-feedback-bg: #eaf6ed;
  --login-feedback-text: #23533a;
  --login-feedback-border: #459a65;
}

.login-fields {
  display: grid;
  gap: 1.2rem;
  min-width: 0;
}

.login-fields .form-label {
  font-weight: 650;
}

.login-fields .form-control,
.login-password-toggle {
  min-height: 3rem;
  border-color: #c6bdcf;
}

.login-password-toggle {
  --bs-btn-color: #514665;
  --bs-btn-bg: #f8f5fb;
  --bs-btn-border-color: #c6bdcf;
  --bs-btn-hover-color: #33224c;
  --bs-btn-hover-bg: #ede5f5;
  --bs-btn-hover-border-color: #a69ab3;
  min-width: 3rem;
}

.login-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.875rem;
}

.login-remember {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.login-remember input {
  flex: none;
  margin-top: 0;
}

.login-submit {
  --bs-btn-color: #fff;
  --bs-btn-bg: #593690;
  --bs-btn-border-color: #593690;
  --bs-btn-hover-color: #fff;
  --bs-btn-hover-bg: #472674;
  --bs-btn-hover-border-color: #472674;
  --bs-btn-active-color: #fff;
  --bs-btn-active-bg: #3b205f;
  --bs-btn-active-border-color: #3b205f;
  --bs-btn-disabled-color: #fff;
  --bs-btn-disabled-bg: #593690;
  --bs-btn-disabled-border-color: #593690;
  min-height: 3rem;
  font-weight: 700;
}

.login-page :is(a, button, input):focus-visible {
  outline: 2px solid #593690;
  outline-offset: 2px;
}

.login-register {
  margin: 1.65rem 0 0;
  padding-top: 1.25rem;
  border-top: 1px solid #e7e1ee;
  color: #625b70;
}

@media (max-width: 720px) {
  .login-layout {
    grid-template-columns: minmax(0, 1fr);
    max-width: 32rem;
  }

  .login-brand {
    gap: 1rem;
    padding: 1.5rem;
  }

  .login-brand p {
    max-width: 24ch;
  }

  .login-compass {
    bottom: -4rem;
  }
}
</style>
