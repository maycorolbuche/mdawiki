import { expect, test, type Page } from "@playwright/test";
const headers = {
  "access-control-allow-origin": "http://127.0.0.1:4173",
  "access-control-allow-credentials": "true",
};
const user = {
  ID: 1,
  NOME: "Editor",
  APELIDO: "Editor",
  EMAIL: "editor@example.test",
  NIVEL: 1,
};
test("static login has noindex and never embeds a session or private source", async ({
  request,
}) => {
  const response = await request.get("/p/login/");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain("noindex,follow");
  expect(html).not.toContain("csrf_token");
  expect(html).not.toContain("SENHA");
  expect(html).not.toContain("login-email");
});
async function mock(
  page: Page,
  handle: (path: string, method: string, data: any, query: URLSearchParams) => any,
  authenticated = false,
  account = user,
) {
  await page.route("http://127.0.0.1:8080/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace("/v1", ""),
      method = request.method();
    if (method === "OPTIONS")
      return route.fulfill({
        headers: {
          ...headers,
          "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
          "access-control-allow-headers": "Accept, Content-Type, X-CSRF-Token",
        },
        status: 204,
      });
    if (path === "/auth/session")
      return route.fulfill({
        headers,
        json: {
          data: {
            user: authenticated ? account : null,
            csrf_token: "csrf-original",
          },
        },
      });
    if (method !== "GET")
      expect(request.headers()["x-csrf-token"]).toMatch(/^csrf-/);
    const result = await handle(path, method, request.postDataJSON(), url.searchParams);
    return route.fulfill({
      headers,
      status: result?.status || 200,
      json: result?.error ? { error: result.error } : { data: result },
    });
  });
}

for (const path of ["/p/login/", "/p/cadastro/", "/p/esqueci-minha-senha/"]) {
  test(`signed-in users can sign out before opening the form at ${path}`, async ({ page }) => {
    let signedOut = false;
    await mock(page, (endpoint, method) => {
      if (endpoint === "/auth/logout") {
        expect(method).toBe("POST");
        signedOut = true;
        return { user: null, csrf_token: "csrf-guest" };
      }
      return {};
    }, true);
    await page.goto(path);
    await expect(page.getByRole("status")).toHaveText("Você já está conectado.");
    await expect(page.getByLabel("E-mail", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page.getByLabel("E-mail", { exact: true })).toBeVisible();
    expect(signedOut).toBe(true);
  });
}

test("login shows field validation above the form before submitting credentials", async ({ page }) => {
  let attempts = 0;
  await mock(page, (path) => {
    if (path === "/auth/login") {
      attempts++;
      return {
        status: 401,
        error: { code: "invalid_credentials", message: "E-mail ou senha inválidos." },
      };
    }
    return {};
  });
  await page.goto("/p/login/");
  await expect(page).toHaveTitle("Login — MDAWiki");
  const email = page.getByLabel("E-mail", { exact: true });
  const password = page.getByLabel("Senha", { exact: true });
  const submit = page.getByRole("button", { name: "Entrar", exact: true });
  const alert = page.getByRole("alert");

  await submit.click();
  await expect(alert).toHaveText("Informe o e-mail.");
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");

  await email.fill("email-invalido");
  await email.press("Enter");
  await expect(alert).toHaveText("Informe um e-mail válido.");

  await email.fill(user.EMAIL);
  await expect(alert).toHaveCount(0);
  await submit.click();
  await expect(alert).toHaveText("Informe a senha.");
  await expect(password).toBeFocused();
  expect(attempts).toBe(0);

  await password.fill("senha-incorreta");
  await submit.click();
  await expect(alert).toHaveText("E-mail ou senha inválidos.");
  expect(attempts).toBe(1);
});

for (const [path, signedIn, fieldCount] of [
  ["/p/login/", false, 1],
  ["/p/cadastro/", false, 2],
  ["/p/redefinir-senha/", false, 2],
  ["/p/alterar-senha/", true, 3],
] as const) {
  test(`password visibility is independent for every field at ${path}`, async ({ page }) => {
    await mock(page, () => ({}), signedIn);
    await page.goto(path);
    const toggles = page.getByRole("button", { name: /^Mostrar/ });
    const hiddenFields = page.locator('input[type="password"]');
    await expect(toggles).toHaveCount(fieldCount);
    await expect(hiddenFields).toHaveCount(fieldCount);
    if (path === "/p/login/" || path === "/p/cadastro/") {
      const controls = page.locator(".login-fields .form-control, .login-fields .password-toggle");
      const heights = await controls.evaluateAll(elements =>
        elements.map(element => element.getBoundingClientRect().height),
      );
      expect(heights).toEqual(Array(heights.length).fill(48));
    }

    for (let index = 0; index < fieldCount; index++) {
      const show = toggles.nth(index);
      const fieldId = await show.getAttribute("aria-controls");
      const field = page.locator(`input[id="${fieldId}"]`);
      await field.fill("Senha123!");
      await show.click();
      await expect(field).toHaveAttribute("type", "text");
      await expect(field).toHaveValue("Senha123!");
      await expect(hiddenFields).toHaveCount(fieldCount - 1);
      await page.getByRole("button", { name: /^Ocultar/ }).click();
      await expect(field).toHaveAttribute("type", "password");
      await expect(field).toHaveValue("Senha123!");
    }
    await expect(page).toHaveURL(path);
  });
}

test("password recovery uses the login layout and confirms the request", async ({ page }) => {
  await mock(page, (path, method, data) => {
    if (path === "/auth/forgot") {
      expect(method).toBe("POST");
      expect(data.email).toBe(user.EMAIL);
      return { message: "Confira seu e-mail." };
    }
    return {};
  });
  await page.goto("/p/login/");
  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await expect(page.getByRole("heading", { name: "Recuperar senha" })).toBeVisible();
  const submit = page.getByRole("button", { name: "Enviar instruções" });
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText("Informe o e-mail.");
  await page.getByLabel("E-mail", { exact: true }).fill(user.EMAIL);
  await submit.click();
  await expect(page.getByRole("status")).toHaveText("Confira seu e-mail.");
  await page.getByRole("link", { name: "Voltar ao login" }).click();
  await expect(page).toHaveTitle("Login — MDAWiki");
});

test("registration opens activation with the signup email and an empty code", async ({
  page,
}) => {
  const email = "cadastro@example.test";
  await mock(page, (path, method, data) => {
    if (path === "/auth/register") {
      expect(method).toBe("POST");
      expect(data.email).toBe(email);
      expect(data.password).toBe("Abc1!2");
      return { message: "Confira seu e-mail." };
    }
    return {};
  });
  await page.goto("/p/cadastro/");
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voltar ao login" })).toBeVisible();
  await page.getByLabel("Nome", { exact: true }).fill("Pessoa Teste");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("abc123");
  await page.getByLabel("Confirme a senha").fill("abc123");
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Use pelo menos 6 caracteres, com uma letra maiúscula, um número e um símbolo.",
  );
  await page.getByLabel("Senha", { exact: true }).fill("Abc1!2");
  await page.getByLabel("Confirme a senha").fill("Abc1!2");
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(page).toHaveURL(/\/p\/ativar-conta\?email=/);
  await expect(page.getByLabel("E-mail do cadastro")).toHaveValue(email);
  const code = page.getByLabel("Código de ativação");
  await expect(code).toHaveValue("");
  await expect(code).toBeFocused();
});

test("activation shows success and first login opens the profile", async ({
  page,
}) => {
  await mock(page, (path) => {
    if (path === "/auth/login")
      return { user, csrf_token: "csrf-rotated", first_login: true };
    if (path === "/profile") return user;
    return {};
  });
  await page.goto("/p/ativar-conta/?email=editor%40example.test&code=001234");
  await page.getByRole("button", { name: "Ativar conta", exact: true }).click();
  await expect(page).toHaveURL(/\/p\/login$/);
  await expect(page.getByRole("status")).toHaveText(
    "Usuário registrado com sucesso! Faça login para continuar.",
  );
  await page.getByLabel("E-mail", { exact: true }).fill(user.EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill("abc123");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL("/p/perfil");
});

test("header login returns to the previous page with its query after the first login", async ({
  page,
}) => {
  await mock(page, (path) => {
    if (path === "/auth/login")
      return { user, csrf_token: "csrf-rotated", first_login: false };
    return { items: [] };
  });
  await page.goto("/p/busca/?q=Teste");
  await page
    .getByRole("navigation", { name: "Conta" })
    .getByRole("link", { name: "Login", exact: true })
    .click();
  await expect(page).toHaveURL(/\/p\/login\?redirect=/);
  await page.reload();
  await page.getByLabel("E-mail", { exact: true }).fill(user.EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill("valid-password");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL("/p/busca/?q=Teste");
});

test("first login opens the profile and shows a one-time prompt", async ({ page }) => {
  let signedIn = false;
  await mock(page, (path) => {
    if (path === "/auth/login") {
      signedIn = true;
      return { user, csrf_token: "csrf-rotated", first_login: true };
    }
    if (path === "/profile") return user;
    return {};
  });
  await page.route("**/v1/auth/session", async (route) => {
    if (!signedIn) return route.fallback();
    return route.fulfill({ headers, json: { data: { user, csrf_token: "csrf-rotated" } } });
  });
  await page.goto("/p/login/?redirect=/Teste");
  await page.getByLabel("E-mail", { exact: true }).fill(user.EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill("valid-password");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL("/p/perfil");
  await expect(page.getByRole("status").filter({ hasText: "Complete seus dados." })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Nome de Exibição")).toBeVisible();
  await expect(page.getByText("Complete seus dados.")).toHaveCount(0);
});

test("login opens the new editor and saves through API with rotated CSRF", async ({
  page,
}) => {
  let saved: any;
  await mock(page, (path, method, data) => {
    if (path === "/auth/login") {
      expect(data.email).toBe("editor@example.test");
      return { user, csrf_token: "csrf-rotated" };
    }
    if (path.endsWith("/editor"))
      return {
        title: "Teste",
        source: "# Original",
        base_version: "v1",
        exists: true,
      };
    if (path === "/pages/Teste" && method === "PUT") {
      saved = data;
      return { slug: "Teste", revision: 2 };
    }
    if (path === "/view/Teste")
      return {
        id: "teste",
        slug: "Teste",
        title: "Teste",
        html: "<p>Conteúdo salvo.</p>",
        description: "Teste",
        canonical_url: "https://mda.wiki.br/Teste/",
      };
    return {};
  });
  await page.goto("/page%40Acesso/?redirect=%2FTeste%2Feditar");
  await page.getByLabel("E-mail", { exact: true }).fill("editor@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("valid-password");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByLabel("Código Markdown", { exact: true })).toHaveText(
    "# Original",
  );
  await page.getByLabel("Código Markdown", { exact: true }).fill("# Alterado");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.locator(".wiki-content")).toContainText("Conteúdo salvo.");
  expect(saved).toEqual({
    title: "Teste",
    source: "# Alterado",
    format: "markdown",
    base_version: "v1",
  });
  await expect(page).toHaveURL(/\/Teste\/$/);
});

test("conflict keeps the edited source visible and never overwrites silently", async ({
  page,
}) => {
  await mock(
    page,
    (path) =>
      path.endsWith("/editor")
        ? { title: "Teste", source: "Original", base_version: "v1" }
        : {
            status: 409,
            error: {
              code: "edit_conflict",
              message: "Outra edição foi salva.",
            },
          },
    true,
  );
  await page.goto("/Teste/editar");
  await page
    .getByLabel("Código Markdown", { exact: true })
    .fill("Minha edição");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Outra edição");
  await expect(page.getByLabel("Código Markdown", { exact: true })).toHaveText(
    "Minha edição",
  );
});

test("history compares and restores an actual selected revision through API", async ({
  page,
}) => {
  let restored = false;
  await mock(
    page,
    (path, method, data) => {
      if (path.endsWith("/restore")) {
        expect(data).toEqual({ revision: 1, base_version: "v2" });
        restored = true;
        return { slug: "Teste", revision: 3 };
      }
      if (path === "/view/Teste")
        return {
          id: "teste",
          slug: "Teste",
          title: "Teste",
          html: restored ? "<p>Antigo</p>" : "<p>Novo</p>",
        };
      return {
        title: "Teste",
        base_version: "v2",
        next_cursor: null,
        revisions: [
          {
            id: 2,
            source: "Novo\n",
            author: "Editor",
            created_at: "2026-11-17 12:00:00",
          },
          {
            id: 1,
            source: "Antigo\n",
            author: "Editor",
            created_at: "2026-11-17 11:00:00",
          },
        ],
      };
    },
    true,
  );
  await page.goto("/Teste/historico");
  const toolbar = page.getByRole("navigation", { name: "Ações da página" });
  await expect(
    toolbar.getByRole("link", { name: "Voltar", exact: true }),
  ).toBeVisible();
  await expect(toolbar.getByRole("button")).toHaveCount(0);
  await page.getByRole("button", { name: "Comparar versões" }).click();
  await expect(
    page.getByRole("dialog", { name: "Comparar versões" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/history-compare-modal.png" });
  await expect(page.getByLabel("Modo de visualização")).toHaveValue("split");
  await expect(page.locator("td.added")).toContainText("Novo");
  await expect(page.locator("td.removed")).toContainText("Antigo");
  await page
    .getByRole("dialog", { name: "Comparar versões" })
    .getByRole("button", { name: "Fechar", exact: true })
    .last()
    .click();
  await page
    .locator("tbody tr")
    .last()
    .getByRole("button", { name: "Visualizar", exact: true })
    .click();
  await expect(page.getByRole("dialog", { name: "Revisão 1" })).toContainText(
    "Antigo",
  );
  await page.getByRole("dialog", { name: "Revisão 1" }).press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  page.on("dialog", (dialog) => dialog.accept());
  await page
    .locator("tbody tr")
    .last()
    .getByRole("button", { name: "Restaurar" })
    .click();
  await expect(page).toHaveURL(/\/Teste\/$/);
  await expect(page.locator(".wiki-content")).toContainText("Antigo");
  expect(restored).toBe(true);
});

test("top search stays inside SPA and uses the new search endpoint", async ({
  page,
}) => {
  let queried = false;
  const image =
    "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2280%22 height=%2280%22/%3E";
  await mock(page, (path) => {
    if (path !== "/search") return { items: [], next_offset: null };
    queried = true;
    return {
      items: [
        {
          id: "flor",
          slug: "Floricultura",
          title: "Floricultura",
          description: "Artigo encontrado sobre Floricultura.",
          image,
        },
        {
          id: "jardim",
          slug: "Jardim",
          title: "Jardim",
          description: "Uma referência à floricultura.",
        },
      ],
      next_offset: null,
    };
  });
  await page.goto("/page%40Busca/");
  await page.getByLabel("Localizar na MDAWiki").fill("floricultura");
  await page.getByLabel("Localizar na MDAWiki").press("Enter");
  const results = page.locator(".directory-list");
  const title = results.getByRole("link", {
    name: "Floricultura",
    exact: true,
  });
  await expect(title).toHaveAttribute("href", "/Floricultura/");
  await expect(title.locator("strong")).toHaveText("Floricultura");
  await expect(results.locator("li").first().locator("p strong")).toHaveText(
    "Floricultura",
  );
  await expect(results.locator("li").first().locator("img")).toHaveAttribute(
    "src",
    image,
  );
  await expect(results.locator("li").last().locator("img")).toHaveCount(0);
  expect(queried).toBe(true);
  expect(new URL(page.url()).hostname).toBe("127.0.0.1");
});

test("anonymous editor offers login without returning or showing source", async ({
  page,
}) => {
  await mock(page, () => ({
    status: 401,
    error: {
      code: "login_required",
      message: "Entre na sua conta para continuar.",
    },
  }));
  await page.goto("/Teste/editar");
  await expect(
    page.getByRole("link", { name: "Fazer login para continuar" }),
  ).toBeVisible();
  await expect(page.locator(".wiki-editor")).toHaveCount(0);
});

test("password change shows a Bootstrap alert and focuses the invalid field", async ({ page }) => {
  let submitted = false;
  await mock(page, (path, method) => {
    if (path === "/profile/password" && method === "POST") {
      submitted = true;
      return { message: "Senha alterada." };
    }
    return {};
  }, true);
  await page.goto("/p/alterar-senha/");
  const currentPassword = page.getByLabel("Senha atual", { exact: true });
  const alert = page.getByRole("alert");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(alert).toHaveClass(/alert-warning/);
  await expect(alert).toHaveText("Preencha o campo “Senha atual”.");
  await expect(currentPassword).toBeFocused();
  await expect(currentPassword).toHaveAccessibleDescription("Preencha o campo “Senha atual”.");
  expect(submitted).toBe(false);
  await currentPassword.fill("senha-antiga");
  await expect(alert).toHaveCount(0);
  await page.getByLabel("Nova senha", { exact: true }).fill("Nova123!");
  await page.getByLabel("Confirme a senha").fill("Nova123!");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Senha alterada.");
  expect(submitted).toBe(true);
});

test("Plus shows the returned order and opens Mercado Pago test checkout", async ({ page }) => {
  let checkoutRequested = false;
  await mock(page, (path, method, data) => {
    if (path !== "/plus") return {};
    if (method === "POST") {
      expect(data).toEqual({ plan: "plus-3m" });
      checkoutRequested = true;
      return { checkout_url: "https://sandbox.mercadopago.com.br/checkout/fixture" };
    }
    return {
      test_mode: true,
      plans: [{ code: "plus-3m", name: "Plus por 3 meses", duration_months: 3, price_cents: 1990, currency: "BRL" }],
      orders: [{ id: 42, name: "Plus por 3 meses", amount_cents: 1990, currency: "BRL", status: "pending", created_at: "2026-12-10T12:00:00Z" }],
    };
  }, true);
  await page.route("https://sandbox.mercadopago.com.br/**", route => route.fulfill({ body: "Checkout de teste" }));
  await page.goto("/p/plus?pedido=42");
  await expect(page.getByRole("status").filter({ hasText: "Pedido 42" })).toHaveText(/Aguardando confirmação/);
  await expect(page.getByRole("table")).toContainText("Aguardando confirmação");
  await page.getByRole("button", { name: "Contratar", exact: true }).click();
  await expect(page).toHaveURL("https://sandbox.mercadopago.com.br/checkout/fixture");
  expect(checkoutRequested).toBe(true);
});

test("profile saves account fields through API and administration denies ordinary users", async ({
  page,
}) => {
  let changed = false;
  await mock(
    page,
    (path, method, data) => {
      if (path === "/profile") {
        if (method === "PUT") {
          expect(data.NOME).toBe("Nome novo");
          expect(data.APELIDO).toBe("Editor Wiki");
          expect(data.TIPO_CLUBE).toBe("adventurers");
          changed = true;
        }
        return { ...user, ENVIA_EMAIL: "S", TIPO_CLUBE: "pathfinders" };
      }
      return {
        status: 403,
        error: {
          code: "permission_denied",
          message: "Acesso restrito a administradores.",
        },
      };
    },
    true,
  );
  await page.goto("/page%40Perfil/");
  const nameInput = page.getByLabel("Nome", { exact: true });
  await expect(nameInput).toHaveCSS("border-radius", "0px");
  await expect(nameInput).toHaveCSS("border-top-color", "rgb(222, 226, 230)");
  await page.keyboard.press("Tab");
  await nameInput.focus();
  await expect(nameInput).toHaveCSS("border-top-color", "rgb(86, 126, 177)");
  await expect(nameInput).toHaveCSS("box-shadow", "none");
  await nameInput.fill("Nome novo");
  const displayName = page.getByLabel("Nome de Exibição", { exact: true });
  const save = page.getByRole("button", { name: "Salvar", exact: true });
  await expect(save).toHaveCSS("border-radius", "0px");
  await expect(save).toHaveCSS("background-color", "rgb(34, 121, 152)");
  const saveBounds = (await save.boundingBox())!;
  const biographyBounds = (await page.getByLabel("Biografia").boundingBox())!;
  expect(saveBounds.x + saveBounds.width).toBeCloseTo(biographyBounds.x + biographyBounds.width, 0);
  for (const value of ["", "   "]) {
    await displayName.fill(value);
    await save.click();
    expect(await displayName.evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);
    expect(changed).toBe(false);
  }
  await displayName.fill("Editor Wiki");
  const clubType = page.getByLabel("Tipo de clube", { exact: true });
  await expect(clubType).toHaveValue("pathfinders");
  const club = page.getByLabel("Clube", { exact: true });
  const association = page.getByLabel("Associação / Missão", { exact: true });
  await expect(club).toBeEnabled();
  await expect(association).toBeEnabled();
  await clubType.selectOption("");
  await expect(club).toBeDisabled();
  await expect(association).toBeDisabled();
  await clubType.selectOption("adventurers");
  await expect(club).toBeEnabled();
  await expect(association).toBeEnabled();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Dados salvos.");
  expect(changed).toBe(true);
  await page.goto("/page%40Usuarios/");
  await expect(page.getByRole("alert")).toContainText("Acesso restrito");
  await expect(page.locator("tbody tr")).toHaveCount(0);
});

test("published article editor and history open directly without hydration errors", async ({ page, request }) => {
  const path = "/Especialidade_de_C%C3%A3es";
  for (const action of ["editar", "historico"]) {
    const response = await request.get(`${path}/${action}/`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain("noindex,follow");
    expect(html).not.toContain("Conteúdo publicado na build.");
    expect(html).not.toContain("csrf_token");
  }
  const mismatches: string[] = [];
  page.on("console", message => { if (/hydration.*mismatch/i.test(message.text())) mismatches.push(message.text()); });
  await mock(page, endpoint => {
    if (endpoint.endsWith("/editor")) return { title: "Especialidade de Cães", source: "Rascunho", base_version: "v1" };
    if (endpoint.endsWith("/history")) return { title: "Especialidade de Cães", revisions: [] };
    return {};
  }, true);
  expect((await page.goto(`${path}/editar`))?.status()).toBe(200);
  await expect(page.getByLabel("Código Markdown")).toHaveText("Rascunho");
  expect((await page.goto(`${path}/historico`))?.status()).toBe(200);
  await expect(page.getByText("Ainda não há revisões registradas.")).toBeVisible();
  expect(mismatches).toEqual([]);
});

test("editor toolbar previews unsaved source in a modal without saving and fits mobile", async ({
  page,
}) => {
  let saved = false,
    previewed = "";
  await mock(
    page,
    (path, method, data) => {
      if (path.endsWith("/editor"))
        return { title: "Teste", source: "Original", base_version: "v1" };
      if (path.endsWith("/preview")) {
        previewed = data.source;
        return {
          html: "<p><strong>Minha edição</strong></p><script>window.bad = true</script>",
        };
      }
      if (method === "PUT") saved = true;
      return {};
    },
    true,
  );
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown", { exact: true });
  await editor.fill("Minha edição");
  const toolbar = page.getByRole("navigation", { name: "Ações da página" });
  await expect(
    toolbar.getByRole("link", { name: "Voltar", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Voltar", exact: true }),
  ).toHaveCount(1);
  const formActions = page.locator("#frm_edit .form-actions");
  await expect(formActions.getByRole("button")).toHaveText(["Visualizar", "Salvar"]);
  const formPreview = formActions.getByRole("button", { name: "Visualizar", exact: true });
  await expect(formPreview).toHaveClass(/btn-warning/);
  await toolbar
    .getByRole("button", { name: "Visualizar página", exact: true })
    .click();
  const modal = page.getByRole("dialog", {
    name: "Visualizar página",
    exact: true,
  });
  await expect(modal.locator(".wiki-content strong")).toHaveText(
    "Minha edição",
  );
  expect(previewed).toBe("Minha edição");
  expect(saved).toBe(false);
  expect(await page.evaluate(() => (window as any).bad)).toBeUndefined();
  await page.screenshot({ path: "test-results/editor-preview-desktop.png" });
  await modal.press("Escape");
  await expect(editor).toHaveText("Minha edição");
  await expect(
    toolbar.getByRole("button", { name: "Visualizar página" }),
  ).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await formPreview.click();
  await expect(modal.locator(".wiki-content strong")).toBeVisible();
  const box = (await modal.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/editor-preview-mobile.png" });
  await modal
    .getByRole("button", { name: "Fechar", exact: true })
    .last()
    .click();
  await expect(editor).toHaveText("Minha edição");
  expect(saved).toBe(false);
});

test("preview failure stays in modal and retry preserves the unsaved editor", async ({
  page,
}) => {
  let fail = true;
  await mock(
    page,
    (path) =>
      path.endsWith("/editor")
        ? { title: "Teste", source: "Original", base_version: "v1" }
        : fail
          ? { status: 503, error: { message: "Prévia indisponível." } }
          : { html: "<p>Recuperada</p>" },
    true,
  );
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown", { exact: true });
  await editor.fill("Não salvar");
  await page.getByRole("button", { name: "Visualizar página" }).click();
  const modal = page.getByRole("dialog", { name: "Visualizar página" });
  await expect(modal.getByRole("alert")).toContainText("Prévia indisponível");
  fail = false;
  await modal.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(modal.locator(".wiki-content")).toContainText("Recuperada");
  await modal.press("Escape");
  await expect(editor).toHaveText("Não salvar");
});

test("history modal switches between merged and side-by-side differences without losing revisions", async ({
  page,
}) => {
  await mock(
    page,
    () => ({
      title: "Teste",
      base_version: "v2",
      next_cursor: null,
      revisions: [
        {
          id: 2,
          source: "Comum\r\nNovo\r\nExtra\r\nFinal\r\n",
          categories: [
            { key: "igual", title: "Igual" },
            { key: "nova", title: "Nova categoria" },
          ],
          author: "Editor",
          created_at: "2026-11-19",
        },
        {
          id: 1,
          source: "Comum\nAntigo\nFinal\n",
          categories: [
            { key: "igual", title: "Igual" },
            { key: "antiga", title: "Categoria antiga" },
          ],
          author: "Editor",
          created_at: "2026-11-18",
        },
      ],
    }),
    true,
  );
  await page.goto("/Teste/historico");
  await page.getByRole("button", { name: "Comparar versões" }).click();
  const modal = page.getByRole("dialog", { name: "Comparar versões" });
  const mode = modal.getByLabel("Modo de visualização");
  await expect(mode).toHaveValue("split");
  const categories = modal.getByRole("region", { name: "Categorias" });
  await expect(categories.locator(".removed")).toHaveText(
    "Categoria antiga · Removida",
  );
  await expect(categories.locator(".added")).toHaveText(
    "Nova categoria · Adicionada",
  );
  await expect(categories.getByText("Igual", { exact: true })).toHaveCount(2);
  const table = modal.getByRole("table");
  await expect(table.getByRole("columnheader").first()).toContainText(
    "Anterior — Revisão 1",
  );
  await expect(table.getByRole("columnheader").last()).toContainText(
    "Nova — Revisão 2",
  );
  await expect(table.locator("td.removed")).toHaveText("Antigo\n");
  await expect(table.locator("td.added")).toHaveText(["Novo\n", "Extra\n"]);
  await expect(table.locator("tbody tr")).toHaveCount(4);
  await expect(
    table.locator("tbody tr").nth(2).locator("td").first(),
  ).toHaveClass(/empty-diff-cell/);
  await page.screenshot({ path: "test-results/history-split-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await expect(table).toBeVisible();
  await page.screenshot({ path: "test-results/history-split-mobile.png" });
  await mode.selectOption("merged");
  await expect(categories).toBeVisible();
  await expect(modal.locator(".revision-diff .removed")).toHaveText("Antigo\n");
  await expect(modal.locator(".revision-diff .added")).toHaveText(
    "Novo\nExtra\n",
  );
  await modal.press("Escape");
  await expect(page.getByLabel("Versão anterior 1")).toBeChecked();
  await expect(page.getByLabel("Versão nova 2")).toBeChecked();
});

test("revision modals show the matching author, avatar and timestamp in both comparison modes", async ({
  page,
}) => {
  const old = {
    id: 1,
    source: "Antigo",
    author: "Autora anterior",
    author_photo: "/assets/ico_classe_dbv.svg",
    created_at: "2026-11-18 09:15:22",
  };
  const current = {
    id: 2,
    source: "Novo",
    author: "Autor novo",
    author_photo: "/assets/user.png",
    created_at: "2026-11-19 18:30:45",
  };
  await mock(
    page,
    () => ({
      title: "Teste",
      base_version: "v2",
      next_cursor: null,
      revisions: [current, old],
    }),
    true,
  );
  await page.goto("/Teste/historico");
  await page
    .locator("tbody tr")
    .last()
    .getByRole("button", { name: "Visualizar", exact: true })
    .click();
  const revision = page.getByRole("dialog", { name: "Revisão 1", exact: true });
  await expect(revision.locator(".revision-metadata")).toContainText(
    old.author,
  );
  await expect(revision.locator(".revision-metadata")).toContainText(
    "18/11/2026 09:15:22",
  );
  await expect(revision.locator(".history-author-avatar")).toHaveAttribute(
    "src",
    old.author_photo,
  );
  await revision.press("Escape");
  await page.getByRole("button", { name: "Comparar versões" }).click();
  const modal = page.getByRole("dialog", { name: "Comparar versões" });
  await modal.getByLabel("Modo de visualização").selectOption("merged");
  const earlier = modal.getByRole("region", {
    name: "Dados da revisão anterior",
  });
  const later = modal.getByRole("region", { name: "Dados da revisão nova" });
  await expect(earlier).toContainText(old.author);
  await expect(earlier).toContainText("18/11/2026 09:15:22");
  await expect(earlier.locator("img")).toHaveAttribute("src", old.author_photo);
  await expect(later).toContainText(current.author);
  await expect(later).toContainText("19/11/2026 18:30:45");
  await modal.getByLabel("Modo de visualização").selectOption("split");
  const columns = modal.getByRole("columnheader");
  await expect(columns.first()).toContainText(old.author);
  await expect(columns.first()).toContainText("18/11/2026 09:15:22");
  await expect(columns.first().locator("img")).toHaveAttribute(
    "src",
    old.author_photo,
  );
  await expect(columns.last()).toContainText(current.author);
  await expect(columns.last()).toContainText("19/11/2026 18:30:45");
  await expect(columns.last().locator("img")).toHaveAttribute(
    "src",
    current.author_photo,
  );
  await page.screenshot({ path: "test-results/history-metadata-split.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
});

test("unchanged save stays in editor and explains that no revision was created", async ({
  page,
}) => {
  await mock(
    page,
    (path, method) =>
      path.endsWith("/editor")
        ? { title: "Teste", source: "Original", base_version: "v1" }
        : { unchanged: true, slug: "Teste", revision: 1, base_version: "v1" },
    true,
  );
  await page.goto("/Teste/editar");
  await expect(page.getByLabel("Código Markdown", { exact: true })).toHaveText(
    "Original",
  );
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(
    "Não foram detectadas alterações na página. Nenhuma revisão foi criada.",
  );
  await expect(page).toHaveURL(/\/Teste\/editar$/);
  await expect(page.getByLabel("Código Markdown", { exact: true })).toHaveText(
    "Original",
  );
});

test("history compares a title-only edit in the modal in both modes", async ({ page }) => {
  await mock(page, () => ({
    title: "Título novo",
    base_version: "v3",
    next_cursor: null,
    revisions: [
      { id: 3, title: "Título novo", source: "Mesmo conteúdo" },
      { id: 2, title: "Título anterior", source: "Mesmo conteúdo" },
      { id: 1, title: "Título anterior", source: "Mesmo conteúdo" },
    ],
  }), true);
  await page.goto("/Titulo-novo/historico");
  const table = page.locator(".article-body table");
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(table.getByText("Título alterado", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Comparar versões" }).click();
  const titles = page.getByRole("region", { name: "Título alterado" });
  await expect(titles.locator(".removed")).toHaveText("Título anterior");
  await expect(titles.locator(".added")).toHaveText("Título novo");
  await page.getByLabel("Modo de visualização").selectOption("merged");
  await expect(titles.locator(".removed")).toHaveText("Título anterior");
  await expect(titles.locator(".added")).toHaveText("Título novo");
});

test("history shows category changes and counts Unicode source characters", async ({
  page,
}) => {
  await mock(
    page,
    () => ({
      title: "Teste",
      base_version: "v2",
      next_cursor: null,
      revisions: [
        {
          id: 2,
          source: "Ação🙂",
          categories: [{ key: "nova", title: "Nova categoria" }],
          author: "Editor",
          created_at: "2026-11-19 12:00:00",
        },
        {
          id: 1,
          source: "",
          categories: [{ key: "antiga", title: "Categoria antiga" }],
          author: "Editor",
          created_at: "2026-11-18 12:00:00",
        },
      ],
    }),
    true,
  );
  await page.goto("/Teste/historico");
  const table = page.locator(".article-body table");
  await expect(table.getByRole("columnheader")).toHaveText([
    "Comparar",
    "Revisão",
    "Autor",
    "Categorias",
    "Caracteres",
    "Data",
    "Ações",
  ]);
  await expect(
    table.locator("tbody tr").first().locator(".history-category-added"),
  ).toContainText("Nova categoria");
  await expect(
    table.locator("tbody tr").first().locator(".history-category-removed"),
  ).toContainText("Categoria antiga");
  await expect(
    table
      .locator("tbody tr")
      .last()
      .locator(".history-category-added, .history-category-removed"),
  ).toHaveCount(0);
  await expect(table.locator(".history-character-count")).toHaveText([
    "5",
    "0",
  ]);
});

test("delete confirmation saves blank source only after confirming and cancellation retains draft", async ({
  page,
}) => {
  const writes: any[] = [];
  await mock(
    page,
    (path, method, data) => {
      if (path.endsWith("/editor"))
        return {
          title: "Teste",
          source: "Original",
          base_version: "v1",
          exists: true,
        };
      if (method === "PUT") {
        writes.push(data);
        return { slug: "Teste", revision: 2 };
      }
      return {
        id: "teste",
        slug: "Teste",
        title: "Teste",
        html: "",
        description: "",
        canonical_url: "",
      };
    },
    true,
  );
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown", { exact: true });
  await editor.fill("Rascunho");
  const remove = page
    .getByRole("navigation", { name: "Ações da página" })
    .getByRole("button", { name: "Excluir página" });
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Excluir página" });
  await expect(dialog).toContainText("Deseja excluir o conteúdo de Teste?");
  await expect(
    dialog.getByRole("button", { name: "Cancelar", exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Excluir página", exact: true }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(editor).toHaveText("Rascunho");
  expect(writes).toHaveLength(0);
  await remove.click();
  await dialog.press("Escape");
  await expect(editor).toHaveText("Rascunho");
  expect(writes).toHaveLength(0);
  await remove.click();
  await dialog
    .getByRole("button", { name: "Excluir página", exact: true })
    .click();
  await expect(page).toHaveURL(/\/Teste\/$/);
  expect(writes).toEqual([
    { title: "Teste", source: "", format: "markdown", base_version: "v1" },
  ]);
});

test("delete conflict leaves the editor draft and confirmation available for cancellation", async ({
  page,
}) => {
  await mock(
    page,
    (path) =>
      path.endsWith("/editor")
        ? {
            title: "Teste",
            source: "Original",
            base_version: "v1",
            exists: true,
          }
        : {
            status: 409,
            error: {
              code: "edit_conflict",
              message: "Outra edição foi salva.",
            },
          },
    true,
  );
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown", { exact: true });
  await editor.fill("Preservar rascunho");
  await page
    .getByRole("button", { name: "Excluir página", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Excluir página" });
  await dialog
    .getByRole("button", { name: "Excluir página", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("Outra edição");
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(editor).toHaveText("Preservar rascunho");
});

test("Atualizar reprocessa o artigo e recarrega seus vínculos", async ({
  page,
}) => {
  let rebuilds = 0;
  await mock(
    page,
    (path, method) => {
      if (path === "/pages/Teste/rebuild" && method === "POST") {
        rebuilds++;
        return { revision: 2 };
      }
      return {
        id: "12",
        slug: "Teste",
        title: "Teste",
        html: rebuilds
          ? "<p>Conteúdo reprocessado.</p>"
          : "<p>Conteúdo original.</p>",
        categories: rebuilds
          ? [{ id: "16", slug: "Categoria", title: "Categoria regenerada" }]
          : [],
        canonical_url: "https://mda.wiki.br/Teste/",
      };
    },
    true,
    { ...user, NIVEL: 5 },
  );
  await page.goto("/Teste/");
  await expect(page.getByText("Editor", { exact: true })).toBeVisible();
  await expect(page.getByText("Conteúdo original.")).toBeVisible();
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByText("Conteúdo reprocessado.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Categoria regenerada" }),
  ).toBeVisible();
  expect(rebuilds).toBe(1);
});

test("a página inexistente oferece dois botões de criação e abre o formulário vazio", async ({
  page,
}) => {
  await mock(
    page,
    (path) => {
      if (path === "/pages/Esd/editor") {
        return {
          slug: "Esd",
          title: "Esd",
          source: "",
          base_version: "",
          exists: false,
          format: "wiki",
          media: false,
        };
      }
      return {
        status: 404,
        error: { code: "not_found", message: "Página não encontrada." },
      };
    },
    true,
  );
  await page.goto("/Esd/");
  await expect(page.getByRole("heading", { name: "Esd" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Criar Página", exact: true }),
  ).toHaveCount(2);
  await page
    .locator(".article-body")
    .getByRole("link", { name: "Criar Página" })
    .click();
  await expect(page).toHaveURL(/\/Esd\/editar$/);
  await expect(
    page.getByRole("textbox", { name: "Título da página" }),
  ).toHaveValue("Esd");
});

test("changing a new page title follows its identifier and preserves the draft for a free address", async ({ page }) => {
  let saves = 0;
  await mock(page, (path, method, _data, query) => {
    if (method === "PUT") saves++;
    if (query.has("title")) {
      const destinations = new Map([
        ["PAginà-abdS", null],
        ["Pagina abdsf Téste", "Pagina-abdsf-Téste"],
        ["Outro artigo", "Outro-artigo"],
      ]);
      return { slug: destinations.get(query.get("title")!) };
    }
    if (path === "/pages/Outro-artigo/editor") {
      return { slug: "Outro-artigo", title: "Outro artigo", source: "Conteúdo existente", base_version: "v1", exists: true };
    }
    return { title: "Pagina abds", source: "", base_version: "", exists: false };
  }, true);
  await page.goto("/Pagina-abds/editar");
  const title = page.getByRole("textbox", { name: "Título da página" });
  const source = page.getByRole("textbox", { name: "Código Markdown" });
  await title.fill("PAginà-abdS");
  const checked = page.waitForResponse(response => new URL(response.url()).searchParams.has("title"));
  await title.press("Tab");
  await checked;
  await expect(page).toHaveURL("/Pagina-abds/editar");

  await source.fill("Meu rascunho");
  await title.fill("Pagina abdsf Téste");
  await title.press("Tab");
  await expect(page).toHaveURL("/Pagina-abdsf-T%C3%A9ste/editar");
  await expect(title).toHaveValue("Pagina abdsf Téste");
  await expect(source).toHaveText("Meu rascunho");

  await title.fill("Outro artigo");
  const dismissed = new Promise<void>(resolve => {
    page.once("dialog", async dialog => {
      await dialog.dismiss();
      resolve();
    });
  });
  await title.press("Tab");
  await dismissed;
  await expect(source).toHaveText("Meu rascunho");
  await expect(page).toHaveURL("/Pagina-abdsf-T%C3%A9ste/editar");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page).toHaveURL("/Outro-artigo/editar");
  await expect(source).toHaveText("Conteúdo existente");
  await expect(title).toHaveValue("Outro artigo");
  expect(saves).toBe(0);
});

test("an existing page keeps its address while typing and reports a rename conflict on save", async ({ page }) => {
  let saves = 0;
  await mock(page, (path, method, data) => {
    if (path === "/pages/Original/editor") {
      return { title: "Original", source: "Texto", base_version: "v1", exists: true };
    }
    if (path === "/pages/Original" && method === "PUT") {
      saves++;
      expect(data.title).toBe("Outro artigo");
      return { status: 409, error: { code: "page_name_taken", message: "Já existe uma página com esse nome." } };
    }
    return {};
  }, true);
  await page.goto("/Original/editar");
  const title = page.getByRole("textbox", { name: "Título da página" });
  await title.fill("Outro artigo");
  await title.press("Tab");
  expect(saves).toBe(0);
  await expect(page).toHaveURL("/Original/editar");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Já existe uma página com esse nome.");
  await expect(title).toHaveValue("Outro artigo");
  expect(saves).toBe(1);
});

test("o endereço /i/ mostra upload para imagem que ainda não existe", async ({
  page,
}) => {
  await mock(
    page,
    (path) =>
      path === "/images/Esd"
        ? {
            status: 404,
            error: {
              code: "image_not_found",
              message: "Imagem não encontrada.",
            },
          }
        : {
            status: 404,
            error: { code: "not_found", message: "Página não encontrada." },
          },
    true,
  );
  await page.goto("/i/Esd");
  await expect(
    page.getByRole("heading", { name: "Imagem não encontrada" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Enviar imagem" }),
  ).toBeVisible();
});

test("o histórico abre o perfil público do autor", async ({ page }) => {
  const id = "f".repeat(32);
  await mock(
    page,
    (path) => {
      if (path === "/pages/Teste/history")
        return {
          title: "Teste",
          base_version: "v1",
          next_cursor: null,
          revisions: [
            {
              id: 1,
              source: "Texto",
              author: "Autora Wiki",
              author_profile_id: id,
              author_plus_active: true,
            },
          ],
        };
      if (path === "/public-users/" + id)
        return {
          name: "Autora Wiki",
          display_name: "Autora",
          plus_active: true,
          city: "Campinas",
          state_code: "SP",
          birth_date: "1990-01-02",
          club: "Clube de teste",
          club_type: "adventurers",
          photo: "/assets/ico_classe_dbv.svg",
        };
      return {};
    },
    true,
  );
  await page.goto("/Teste/historico");
  const author = page.getByRole("link", { name: /Autora Wiki/ });
  await expect(author.getByTitle("Plus")).toBeVisible();
  await author.click();
  await expect(page).toHaveURL(new RegExp("/u/" + id + "$"));
  await expect(page.getByRole("heading", { name: "Autora Wiki" })).toHaveText(
    "Autora Wiki",
  );
  await expect(page.locator(".profile-header").getByTitle("Plus")).toBeVisible();
  await expect(page.getByText("Campinas — SP")).toBeVisible();
  await expect(page.getByRole("main").getByText("Aventureiros", { exact: true })).toBeVisible();
  await expect(page.getByText("02/01/1990")).toBeVisible();
});

test("administrators can remove a missing image with no revisions from the menu", async ({
  page,
}) => {
  let removed = false;
  await mock(
    page,
    (path, method, data) => {
      if (path !== "/admin/non-existent-images") return {};
      if (method === "POST") {
        expect(data).toEqual({ id: 21 });
        removed = true;
        return { removed: true };
      }
      return {
        items: [{ id: 21, slug: "Ausente", title: "Ausente", revisions: 0 }],
        next_offset: null,
      };
    },
    true,
    { ...user, NIVEL: 5, role: "admin" } as typeof user & { role: string },
  );
  await page.goto("/a/");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Imagens inexistentes", exact: true })
    .click();
  const row = page.getByRole("row").filter({ hasText: "Ausente" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await row.getByRole("button", { name: "Remover" }).click();
  expect(removed).toBe(false);
  page.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: "Remover" }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(
    "Imagem “Ausente” removida.",
  );
  expect(removed).toBe(true);
});

test("administrators can sort missing pages by reference count or name", async ({
  page,
}) => {
  await mock(page, () => ({}), true, {
    ...user,
    NIVEL: 5,
    role: "admin",
  } as typeof user & { role: string });
  await page.route(
    "http://127.0.0.1:8080/v1/admin/non-existent-pages?**",
    (route) => {
      const params = new URL(route.request().url()).searchParams;
      const order = params.get("order");
      const byTitle = params.get("sort") === "title";
      const items = [
        {
          id: "/primeira",
          slug: "Primeira",
          title: "Primeira",
          reference_count: 12,
        },
        {
          id: "/segunda",
          slug: "Segunda",
          title: "Segunda",
          reference_count: 1,
        },
      ];
      return route.fulfill({
        headers,
        json: {
          data: {
            items: (byTitle ? order === "desc" : order === "asc")
              ? items.reverse()
              : items,
            page: 1,
            page_size: 30,
            total: 2,
          },
        },
      });
    },
  );
  await page.goto("/a/");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Páginas inexistentes", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Páginas inexistentes" }),
  ).toBeVisible();
  const first = page.locator("tbody tr").first();
  await expect(first.getByRole("link")).toHaveText("Primeira");
  await expect(first.getByRole("cell", { name: "12" })).toBeVisible();
  await page
    .getByRole("button", { name: "Ordenar referências da menor para a maior" })
    .click();
  await expect(first.getByRole("link")).toHaveText("Segunda");
  await page
    .getByRole("button", { name: "Ordenar referências da maior para a menor" })
    .click();
  await expect(first.getByRole("link")).toHaveText("Primeira");
  await page.getByRole("button", { name: "Ordenar nomes de A a Z" }).click();
  await expect(
    page.getByRole("columnheader", { name: /Ordenar nomes/ }),
  ).toHaveAttribute("aria-sort", "ascending");
  await expect(first.getByRole("link")).toHaveText("Primeira");
  await page.getByRole("button", { name: "Ordenar nomes de Z a A" }).click();
  await expect(first.getByRole("link")).toHaveText("Segunda");
});

test("administrators open the uncategorized page grid from the menu", async ({
  page,
}) => {
  await mock(page, () => ({}), true, {
    ...user,
    NIVEL: 5,
    role: "admin",
  } as typeof user & { role: string });
  await page.route("http://127.0.0.1:8080/v1/admin/pages?**", (route) => {
    expect(
      new URL(route.request().url()).searchParams.get("uncategorized"),
    ).toBe("1");
    return route.fulfill({
      headers,
      json: {
        data: {
          items: [
            {
              id: 1,
              slug: "Artigo-Sem-Categoria",
              title: "Artigo sem categoria",
              characters: 42,
              categories: [],
            },
          ],
          page: 1,
          page_size: 30,
          total: 1,
        },
      },
    });
  });
  await page.goto("/a/");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Páginas sem categoria", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Páginas sem categoria" }),
  ).toBeVisible();
  const grid = page.getByRole("table");
  await expect(
    grid.getByRole("link", { name: "Artigo sem categoria" }),
  ).toHaveAttribute("href", "/Artigo-Sem-Categoria/");
  await expect(grid.getByRole("cell", { name: "42" })).toBeVisible();
});

test("statistics are linked from administration and loaded by the admin endpoint", async ({ page, request }) => {
  await mock(page, (path) => path === "/admin/statistics" ? { pages: 321, images: 123, views: 999 } : {}, true,
    { ...user, NIVEL: 5, role: "admin" } as typeof user & { role: string });
  expect((await request.get("/p/estatisticas/")).status()).toBe(404);
  await page.goto("/a/");
  await page.getByRole("link", { name: "Estatísticas", exact: true }).click();
  await expect(page).toHaveURL(/\/a\/estatisticas$/);
  await expect(page.getByRole("heading", { name: "Estatísticas" })).toBeVisible();
  await expect(page.locator(".statistics-list dd")).toHaveText(["321", "123", "999"]);
});

test("ordinary users cannot load the administration statistics", async ({ page }) => {
  let requested = false;
  await mock(page, (path) => {
    if (path === "/admin/statistics") requested = true;
    return {};
  }, true);
  await page.goto("/a/estatisticas/");
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText("Acesso negado.");
  await expect(alert).toHaveCSS("border-left-width", "4px");
  await expect(alert).toHaveCSS("border-right-width", "0px");
  await expect(alert).toHaveCSS("border-radius", "0px");
  await expect(page.locator(".statistics-list")).toHaveCount(0);
  expect(requested).toBe(false);
});

test("administrators confirm before removing missing page references", async ({ page }) => {
  let removed = false;
  await mock(page, (path, method, data) => {
    if (path !== "/admin/non-existent-pages") return {};
    if (method === "POST") {
      expect(data).toEqual({ href: "/alvo-ausente" });
      removed = true;
      return { updated_pages: 2 };
    }
    return {
      items: removed ? [] : [{ id: "/alvo-ausente", slug: "Alvo-ausente", title: "Alvo ausente", reference_count: 3 }],
      total: removed ? 0 : 1, page: 1, page_size: 30,
    };
  }, true, { ...user, NIVEL: 5, role: "admin" } as typeof user & { role: string });
  await page.goto("/a/non-existent-pages/");
  const remove = page.getByRole("button", { name: "Remover referências a Alvo ausente" });
  const dialog = page.getByRole("dialog", { name: "Remover referências" });
  await remove.click();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  expect(removed).toBe(false);
  await remove.click();
  await dialog.getByRole("button", { name: "Remover referências", exact: true }).click();
  await expect(page.getByText("Referências removidas de 2 páginas.")).toBeVisible();
  await expect(remove).toHaveCount(0);
});

test.describe("Horário local dos comentários", () => {
  test.use({ timezoneId: "America/New_York" });

  test("visitors can read a comment thread and signed-in readers can reply", async ({ page }) => {
    const thread = {
      id: "1", author: "Leitor Plus", photo: null, profile_id: "a".repeat(32),
      plus: true, body: "Comentário de exemplo: (http://127.0.0.1:4173/Teste/), exemplo.org e leitor@example.org. <b>Texto</b>", reply_to: null, deleted: false, edited: true,
      created_at: "2026-12-10T15:00:00Z", can_edit: false, can_delete: false,
      replies: [] as object[],
    };
    let authenticated = false;
    const article = {
      id: "1", slug: "Teste", title: "Teste", html: "<p>Artigo de teste.</p>",
      canonical_url: "https://mda.wiki.br/Teste/",
    };
    await mock(page, (path, method, data) => {
      if (path.endsWith("/comments")) {
        if (method === "POST") {
          expect(data).toEqual({ action: "new", body: "Minha resposta", parent_id: "1" });
          thread.replies.push({ ...thread, id: "2", body: data.body, author: user.NOME, plus: false, edited: false, replies: [] });
          return { id: "2" };
        }
        return { items: [thread], next: null };
      }
      return { ...article, is_public: true };
    });
    await page.route("http://127.0.0.1:8080/v1/auth/session", route =>
      route.fulfill({ headers, json: { data: { user: authenticated ? user : null, csrf_token: "csrf-comments" } } }),
    );
    await page.goto("/Teste/?comment=1#comentario-1");
    const comments = page.getByRole("region", { name: "Comentários" });
    await expect(comments.getByText("Comentário de exemplo")).toBeVisible();
    const internal = comments.getByRole("link", { name: "http://127.0.0.1:4173/Teste/" });
    await expect(internal).toHaveAttribute("href", "http://127.0.0.1:4173/Teste/");
    await expect(internal).not.toHaveAttribute("target");
    const external = comments.getByRole("link", { name: "exemplo.org", exact: true });
    await expect(external).toHaveAttribute("href", "https://exemplo.org/");
    await expect(external).toHaveAttribute("target", "_blank");
    await expect(external).toHaveAttribute("rel", "noopener noreferrer");
    await expect(comments.getByRole("link", { name: "leitor@example.org" })).toHaveAttribute("href", "mailto:leitor@example.org");
    await expect(comments.getByText("<b>Texto</b>")).toBeVisible();
    await expect(comments.getByText("Editado")).toBeVisible();
    await expect(comments.locator("time")).toHaveText("10/12/2026 10:00:00");
    await expect(comments.getByRole("link", { name: "Entre para comentar" })).toBeVisible();
    await expect(comments.getByRole("button", { name: "Responder" })).toHaveCount(0);
    authenticated = true;
    await page.reload();
    await comments.getByRole("button", { name: "Responder" }).click();
    await comments.getByLabel("Escreva sua resposta").fill("Minha resposta");
    await comments.getByRole("button", { name: "Publicar resposta" }).click();
    await expect(comments.getByText("Minha resposta")).toBeVisible();
  });
});

test("administrators can confirm deletion of a disambiguation", async ({ page }) => {
  const deletions: unknown[] = [];
  await mock(page, (path, method, data) => {
    if (path !== "/admin/disambiguations") return {};
    if (method === "GET") return [{ id: 7, name: "Líder", slug: "Líder", terms: ["LD1"] }];
    deletions.push(data);
    return { deleted: true };
  }, true, { ...user, NIVEL: 5, role: "admin" } as typeof user & { role: string });
  await page.goto("/a/disambiguations/");
  const row = page.getByRole("row").filter({ hasText: "Líder" });
  await row.getByRole("button", { name: "Excluir", exact: true }).click();
  const confirmation = page.getByRole("region", { name: "Confirmar exclusão" });
  await confirmation.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(row).toBeVisible();
  expect(deletions).toEqual([]);
  await row.getByRole("button", { name: "Excluir", exact: true }).click();
  await confirmation.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByText("Desambiguação excluída.")).toBeVisible();
  expect(deletions).toEqual([{ action: "delete", id: 7 }]);
});
