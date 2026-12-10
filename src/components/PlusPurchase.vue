<script setup lang="ts">
import { computed, inject, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import type { SessionClient } from "../services/session";

type Plan = { code: string; name: string; duration_months: number; price_cents: number; currency: string };
type Order = {
  id: number | string; name: string; amount_cents: number; currency: string; status: string;
  created_at: string; starts_at: string | null; ends_at: string | null; revoked_at: string | null;
};

const api = inject<SessionClient>("session")!;
const route = useRoute();
const plans = ref<Plan[]>([]);
const orders = ref<Order[]>([]);
const testMode = ref(false);
const loading = ref(true);
const pendingPlan = ref("");
const error = ref("");
const returnedOrder = computed(() => orders.value.find(order => String(order.id) === route.query.pedido));
const statusLabels: Record<string, string> = {
  pending: "Aguardando confirmação", approved: "Confirmado", cancelled: "Cancelado", refunded: "Estornado",
};
const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(cents / 100);
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

async function load(refreshSession = false) {
  loading.value = true;
  error.value = "";
  try {
    const result = await api.request("/plus");
    plans.value = result.plans;
    orders.value = result.orders;
    testMode.value = result.test_mode;
    if (refreshSession) await api.refresh();
  } catch (failure) {
    error.value = (failure as Error).message || "Não foi possível consultar as contratações.";
  } finally {
    loading.value = false;
  }
}

async function checkout(plan: Plan) {
  if (pendingPlan.value) return;
  pendingPlan.value = plan.code;
  error.value = "";
  try {
    const result = await api.request("/plus", "POST", { plan: plan.code });
    const url = new URL(result.checkout_url);
    if (url.protocol !== "https:" || !["sandbox.mercadopago.com", "sandbox.mercadopago.com.br", "www.mercadopago.com", "www.mercadopago.com.br"].includes(url.hostname)) {
      throw new Error("Endereço do checkout de teste inválido.");
    }
    window.location.assign(url.href);
  } catch (failure) {
    error.value = (failure as Error).message || "Não foi possível abrir o checkout.";
    pendingPlan.value = "";
  }
}

onMounted(() => void load(Boolean(route.query.pedido)));
</script>

<template>
  <section aria-labelledby="plus-purchase" class="mt-4">
    <h3 id="plus-purchase" class="h5">Contratar o Plus</h3>
    <p>Use a MDAWiki sem anúncios com o plano Plus.</p>
    <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
    <p v-if="testMode" class="alert alert-info">Ambiente de teste. Use os dados de teste do Mercado Pago.</p>
    <p v-if="returnedOrder" class="alert alert-info" role="status">
      Pedido {{ returnedOrder.id }}: {{ statusLabels[returnedOrder.status] || returnedOrder.status }}.
    </p>
    <p v-if="loading" role="status">Consultando contratações…</p>
    <p v-else-if="!plans.length && !error">A contratação online ainda não está disponível.</p>
    <div v-if="plans.length" class="row g-3">
      <div v-for="plan in plans" :key="plan.code" class="col-sm-6">
        <article class="card h-100">
          <div class="card-body">
            <h4 class="h6">{{ plan.name }}</h4>
            <p>{{ money(plan.price_cents, plan.currency) }} por {{ plan.duration_months }} {{ plan.duration_months === 1 ? "mês" : "meses" }}</p>
            <div class="form-actions">
              <button class="btn btn-primary" type="button" :disabled="Boolean(pendingPlan)" @click="checkout(plan)">
                {{ pendingPlan === plan.code ? "Abrindo checkout…" : api.state.plus?.active ? "Renovar" : "Contratar" }}
              </button>
            </div>
          </div>
        </article>
      </div>
    </div>
  </section>
  <section v-if="orders.length || error" class="mt-4" aria-labelledby="plus-orders">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
      <h3 id="plus-orders" class="h5 mb-0">Histórico de contratações</h3>
      <button class="btn btn-outline-primary btn-sm" type="button" :disabled="loading" @click="load(true)">Atualizar situação</button>
    </div>
    <div v-if="orders.length" class="table-responsive">
      <table class="table align-middle">
        <thead><tr><th scope="col">Plano</th><th scope="col">Valor</th><th scope="col">Situação</th><th scope="col">Vigência</th></tr></thead>
        <tbody>
          <tr v-for="order in orders" :key="order.id">
            <td>{{ order.name }}<small class="d-block text-body-secondary">Pedido {{ order.id }} · {{ date.format(new Date(order.created_at)) }}</small></td>
            <td>{{ money(order.amount_cents, order.currency) }}</td>
            <td>{{ order.revoked_at && order.status === 'approved' ? 'Revogado' : statusLabels[order.status] || order.status }}</td>
            <td>{{ order.starts_at && order.ends_at ? `${date.format(new Date(order.starts_at))} – ${date.format(new Date(order.ends_at))}` : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
