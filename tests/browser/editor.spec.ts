import { expect, test, type Page } from "@playwright/test";
const headers = {
  "access-control-allow-origin": "http://127.0.0.1:4173",
  "access-control-allow-credentials": "true",
};
async function setup(page: Page, categoryFields = {}, level = 1) {
  const writes: { path: string; body: any }[] = [];
  await page.route("http://127.0.0.1:8080/**", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          ...headers,
          "access-control-allow-methods": "GET, POST, PUT, OPTIONS",
          "access-control-allow-headers": "Accept, Content-Type, X-CSRF-Token",
        },
      });
    let data: any = {};
    if (path.endsWith("/auth/session"))
      data = {
        user: { ID: 1, NOME: "Editor", NIVEL: level },
        csrf_token: "csrf-editor",
      };
    else if (path.endsWith("/editor"))
      data = {
        title: "Especialidade de Modelagem e Fabricação de Sabão",
        source: "Texto original",
        media: false,
        base_version: "version-1",
        exists: true,
        ...categoryFields,
      };
    else if (path.endsWith("/visits")) data = { counted: true };
    else if (request.method() !== "GET") {
      writes.push({ path, body: request.postDataJSON() });
      data = path.endsWith("/media")
        ? { url: "https://api.mda.wiki.br/media/wiki/nova.png" }
        : path.endsWith("/ai/page-suggestion")
          ? { source: "Texto atualizado", sources: [{ url: "https://example.org/manual", title: "Manual oficial" }] }
          : { slug: "Teste", revision: 2 };
    } else
      data = {
        id: "teste",
        slug: decodeURIComponent(path.split("/").at(-1)!),
        title: "Teste",
        html: "<p>Artigo salvo.</p>",
        description: "",
        canonical_url: "https://mda.wiki.br/Teste/",
      };
    return route.fulfill({ headers, json: { data } });
  });
  return writes;
}

test("Markdown editor remounts through SPA navigation and fits mobile", async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown");
  await expect(editor).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Voltar", exact: true }).click();
  await page.goBack();
  await expect(editor).toHaveCount(1);
  await expect(editor).toHaveText("Texto original");
});

test("Markdown editor grows with long content without internal scrolling", async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown");
  const scroller = page.locator(".markdown-editor .cm-scroller");
  await expect(editor).toHaveText("Texto original");
  await editor.fill(Array.from({ length: 100 }, (_, index) => `Linha ${index + 1}`).join("\n"));
  await expect.poll(() => scroller.evaluate(element => element.clientHeight)).toBeGreaterThan(844);
  await expect.poll(() => scroller.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  const actions = page.locator("#frm_edit .form-actions");
  await expect(actions).toHaveCSS("position", "sticky");
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => actions.evaluate(element => element.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(844);
  await expect(actions.getByRole("button", { name: "Salvar", exact: true })).toBeInViewport();
  await editor.fill("Texto curto");
  await expect.poll(() => scroller.evaluate(element => element.clientHeight)).toBeLessThan(844);
});

test("Salvar escurece e mantém o texto branco no hover", async ({ page }) => {
  await setup(page);
  await page.goto("/Teste/editar");
  const save = page.getByRole("button", { name: "Salvar", exact: true });
  await expect(save).toHaveCSS("background-color", "rgb(34, 121, 152)");
  await save.hover();
  await expect(save).toHaveCSS("background-color", "rgb(27, 96, 122)");
  await expect(save).toHaveCSS("color", "rgb(255, 255, 255)");
});

test("a tela de imagem substitui o arquivo e mostra a versão anterior", async ({
  page,
}) => {
  const original = "http://127.0.0.1:4173/assets/ico_classe_dbv.svg";
  const updated = "http://127.0.0.1:4173/assets/ico_classe_avt.svg";
  const payloads: unknown[] = [];
  await page.route("http://127.0.0.1:8080/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS") {
      return route.fulfill({
        status: 204,
        headers: {
          ...headers,
          "access-control-allow-methods": "GET, PUT, OPTIONS",
          "access-control-allow-headers": "Accept, Content-Type, X-CSRF-Token",
        },
      });
    }
    if (path.endsWith("/auth/session")) {
      return route.fulfill({
        headers,
        json: {
          data: {
            user: { ID: 1, NOME: "Editor", NIVEL: 1 },
            csrf_token: "csrf-editor",
          },
        },
      });
    }
    if (request.method() === "PUT") {
      expect(path).toBe("/v1/images/Teste");
      expect(request.headers()["x-csrf-token"]).toBe("csrf-editor");
      payloads.push(request.postDataJSON());
    }
    const data = {
      slug: "Teste",
      title: "Teste",
      url: payloads.length === 2 ? null : payloads.length ? updated : original,
      version: payloads.length ? "2" : "1",
      meta: { extension: "svg", width: 80, height: 40, size_bytes: 170 },
      pages: [{ id: "10", slug: "Artigo", title: "Artigo" }],
      history: payloads.length
        ? [{ id: "1", url: original, created_at: "2026-11-22 12:00:00" }]
        : [],
    };
    return route.fulfill({ headers, json: { data } });
  });
  await page.goto("/imagem%40Teste/editar");
  await expect(page).toHaveURL(/\/i\/Teste$/);
  await expect(
    page.getByRole("button", { name: "Substituir Imagem" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Propriedades" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Artigo" })).toHaveAttribute(
    "href",
    "/Artigo/",
  );
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "nova.png",
      mimeType: "image/png",
      buffer: Buffer.from("image"),
    });
  await expect(
    page.getByRole("img", { name: "Teste", exact: true }),
  ).toHaveAttribute("src", updated);
  expect(payloads).toEqual([
    {
      base_version: "1",
      data: "data:image/png;base64," + Buffer.from("image").toString("base64"),
    },
  ]);
  await page
    .getByRole("navigation", { name: "Ações da imagem" })
    .getByRole("link", { name: "Histórico" })
    .click();
  await expect(page).toHaveURL(/\/i\/Teste\/historico$/);
  await expect(page.getByRole("img", { name: "Versão 1" })).toHaveAttribute(
    "src",
    original,
  );
  await expect(page.getByRole("link", { name: "Visualizar" })).toHaveAttribute(
    "target",
    "_blank",
  );
  await expect(page.getByRole("button", { name: "Restaurar" })).toBeVisible();
  await page.getByRole("link", { name: "Voltar para a imagem" }).click();
  const toolbar = page.getByRole("navigation", { name: "Ações da imagem" });
  await toolbar.getByRole("button", { name: "Excluir imagem" }).click();
  const confirmation = page.getByRole("dialog", { name: "Excluir imagem" });
  await confirmation.getByRole("button", { name: "Cancelar" }).click();
  expect(payloads).toHaveLength(1);
  await toolbar.getByRole("button", { name: "Excluir imagem" }).click();
  await confirmation.getByRole("button", { name: "Excluir imagem" }).click();
  await expect(toolbar.getByRole("button", { name: "Enviar imagem" })).toBeVisible();
  expect(payloads[1]).toEqual({ clear: true, base_version: "2" });
});

test("categories can be selected, added as free text, and removed", async ({ page }) => {
  const writes = await setup(page, {
    categories: [{ slug: "Especialidades", title: "Especialidades" }],
    category_options: [
      { slug: "Especialidades", title: "Especialidades" },
      { slug: "Atividades-Recreativas", title: "Atividades Recreativas" },
    ],
  });
  await page.setViewportSize({ width: 1535, height: 1000 });
  await page.goto("/Teste/editar");
  const sidebar = page.locator(".article-layout > .page-relations");
  await expect(sidebar.getByRole("heading", { name: "Categorias 1" })).toBeVisible();
  await expect(sidebar.locator(".relation-blue .category-tags")).toContainText("Especialidades");
  const sidebarIsPositioned = (direction: "right" | "below") =>
    sidebar.evaluate((element, direction) => {
      const article = element.parentElement?.querySelector(".article-card");
      if (!article) return false;
      const articleBox = article.getBoundingClientRect();
      const sidebarBox = element.getBoundingClientRect();
      return direction === "right"
        ? sidebarBox.left >= articleBox.right
        : sidebarBox.top >= articleBox.bottom;
    }, direction);

  await expect.poll(() => sidebarIsPositioned("right")).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => sidebarIsPositioned("below")).toBe(true);
  await page.setViewportSize({ width: 1535, height: 1000 });
  const input = page.getByRole("textbox", { name: "Nome da categoria" });
  await page.getByRole("button", { name: "Remover Especialidades" }).click();
  await input.fill("atividades");
  await page.getByRole("button", { name: "Atividades Recreativas", exact: true }).click();
  await input.fill("Categoria nova");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "Remover Categoria nova" })).toBeVisible();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page).toHaveURL(/\/Teste\/$/);
  expect(writes.find((write) => write.path.endsWith("/pages/Teste"))?.body).toMatchObject({
    source: "Texto original",
    categories: ["Atividades-Recreativas", "Categoria nova"],
  });
});

test("the editor saves one card of each template type and repeatable positions", async ({ page }) => {
  const writes = await setup(page, { templates: [], category_options: [] });
  await page.goto("/Teste/editar");
  const selector = page.getByLabel("Tipo de template");
  const add = page.getByRole("button", { name: "Adicionar template", exact: true });
  await selector.selectOption("person");
  await add.click();
  await expect(selector.locator('option[value="person"]')).toHaveCount(0);
  const person = page.locator(".relation-panel").filter({ has: page.getByRole("button", { name: "Remover Pessoa", exact: true }) });
  await expect(person.getByLabel("Nome", { exact: true })).toHaveCount(0);
  await expect(person.getByRole("button", { name: "Adicionar feito" })).toHaveCount(0);
  await expect(person.getByLabel("Nascimento", { exact: true })).toHaveAttribute("type", "number");
  const birthFormat = person.getByRole("group", { name: "Formato de Nascimento" });
  await birthFormat.getByRole("button", { name: "Mês/Ano", exact: true }).click();
  await expect(person.getByLabel("Nascimento", { exact: true })).toHaveAttribute("type", "month");
  await birthFormat.getByRole("button", { name: "Data", exact: true }).click();
  await expect(birthFormat.getByRole("button", { name: "Data", exact: true })).toHaveAttribute("aria-pressed", "true");
  await person.getByLabel("Nascimento", { exact: true }).fill("1827-11-26");
  await person.getByRole("button", { name: "Adicionar cargo" }).click();
  await person.getByRole("button", { name: "Adicionar cargo" }).click();
  await person.getByLabel("Cargo", { exact: true }).first().fill("Cargo A");
  await person.getByLabel("Cargo", { exact: true }).last().fill("Cargo B");
  await selector.selectOption("adventurer_honor");
  await add.click();
  await page.getByLabel("Especialidade obsoleta").check();
  const adventurer = page.locator(".relation-panel").filter({
    has: page.getByRole("button", { name: "Remover Especialidade de Aventureiros" }),
  });
  await adventurer.getByLabel("Área").selectOption({ label: "Atividades Comunitárias" });
  await expect(adventurer.getByLabel("Esquema de cores")).toHaveCount(0);
  await adventurer.getByLabel("Ícone (nome da imagem)").fill("Sample");
  await adventurer.getByLabel("Código").fill("005");
  await expect(adventurer.getByLabel("Código")).toHaveValue("5");
  await selector.selectOption("pathfinder_honor");
  await add.click();
  const pathfinder = page.locator(".relation-panel").filter({
    has: page.getByRole("button", { name: "Remover Especialidade de Desbravadores" }),
  });
  await expect(pathfinder.getByLabel("Ano", { exact: true })).toHaveValue(String(new Date().getFullYear()));
  await expect(pathfinder.getByLabel("Esquema de cores")).toHaveCount(0);
  await pathfinder.getByLabel("Área").selectOption("AA");
  await pathfinder.getByLabel("Nível").selectOption("3");
  await expect(pathfinder.getByLabel("Área").locator('option[value="AP"]')).toHaveText("Atividades Profissionais");
  await pathfinder.getByLabel("Código").fill("005");
  await expect(pathfinder.getByLabel("Código")).toHaveValue("5");
  await pathfinder.getByLabel("Mestrado").check();
  await expect(pathfinder.getByLabel("Nível")).toHaveCount(0);
  const origin = pathfinder.getByLabel("Instituição de origem");
  await expect(origin.locator("option")).toHaveText([
    "Não informada",
    "Associação Geral",
    "Divisão Centro-Leste Africana",
    "Divisão Centro-Oeste Africana",
    "Divisão Euro-Africana",
    "Divisão Euro-Asiática",
    "Divisão Interamericana",
    "Divisão Intereuropeia",
    "Divisão Norte-Americana",
    "Divisão Sul do Pacífico",
    "Divisão Sul-Africana - Oceano Índico",
    "Divisão Sul-Americana",
    "Divisão Sul-Asiática",
    "Divisão Trans-Européia",
    "Divisão Ásia Pacífico Norte",
    "Divisão Ásia Pacífico Sul",
  ]);
  await pathfinder.getByRole("button", { name: "Remover Especialidade de Desbravadores" }).click();
  await expect(selector.locator('option[value="pathfinder_honor"]')).toHaveCount(1);
  await selector.selectOption("pathfinder_honor");
  await add.click();
  const adventurerOrigin = adventurer.getByLabel("Instituição de origem");
  await expect(adventurerOrigin).toHaveValue("");
  await expect(adventurerOrigin.locator("option")).toHaveText(await origin.locator("option").allTextContents());
  await adventurerOrigin.selectOption("Divisão Sul-Americana");
  await origin.selectOption("Divisão Sul do Pacífico");
  await pathfinder.getByLabel("Área").selectOption("AA");
  await pathfinder.getByLabel("Nível").selectOption("3");
  await pathfinder.getByLabel("Ícone (nome da imagem)").fill("Sample");
  await pathfinder.getByLabel("Código").fill("5");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page).toHaveURL(/\/Teste\/$/);
  expect(writes.find(write => write.path.endsWith("/pages/Teste"))?.body.templates).toMatchObject([
    { template: "person", meta: { birth_date: "1827-11-26", positions: [{ title: "Cargo A" }, { title: "Cargo B" }] } },
    { template: "adventurer_honor", meta: { is_obsolete: true, area_code: "AC", code: 5, origin_institution: "Divisão Sul-Americana" } },
    { template: "pathfinder_honor", meta: { origin_institution: "Divisão Sul do Pacífico" } },
  ]);
});

test("Markdown editor indents alphabetical requirements and sends the format to the API", async ({ page }) => {
  const writes = await setup(page, { format: "markdown", source: "1. Primeiro\n2. Segundo" });
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown");
  await expect(editor).toBeVisible();
  await editor.press("Control+End");
  await page.getByRole("group", { name: "Formatação Markdown" }).getByLabel("Listas", { exact: true }).click();
  await page.getByRole("button", { name: "Lista alfabética" }).click();
  await page.keyboard.insertText("Subitem");
  await editor.press("Enter");
  await page.keyboard.insertText("Próximo");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page).toHaveURL(/\/Teste\/$/);
  expect(writes[0]?.body).toMatchObject({
    format: "markdown",
    source: "1. Primeiro\n2. Segundo\n   a. Subitem\n   b. Próximo",
  });
});

test("Markdown toolbar inserts links and galleries through dialogs without saving the article", async ({ page }) => {
  const writes = await setup(page, { format: "markdown", source: "Acampamento" });
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown");
  await editor.press("Control+End");
  await page.getByRole("button", { name: "Negrito", exact: true }).click();
  await page.keyboard.insertText("Texto");
  await expect(editor).toHaveText("Acampamento**Texto**");
  await page.getByRole("button", { name: "Desfazer", exact: true }).click();
  await page.getByRole("button", { name: "Refazer", exact: true }).click();
  await expect(editor).toHaveText("Acampamento**Texto**");
  await editor.fill("Acampamento");
  await editor.press("Control+a");
  await page.getByRole("button", { name: "Link", exact: true }).click();
  const linkDialog = page.getByRole("dialog", { name: "Inserir link" });
  await expect(linkDialog.getByLabel("Página ou endereço")).toBeFocused();
  await linkDialog.getByLabel("Página ou endereço").fill("/Acampamento");
  await linkDialog.getByRole("button", { name: "Inserir", exact: true }).click();
  await expect(linkDialog).toHaveCount(0);
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText("[Acampamento](/Acampamento)");

  await page.getByLabel("Inserir", { exact: true }).click();
  await page.getByRole("button", { name: "Galeria", exact: true }).click();
  const galleryDialog = page.getByRole("dialog", { name: "Inserir galeria" });
  const first = galleryDialog.getByRole("group", { name: "Imagem 1" });
  await first.getByLabel("Nome da imagem").fill("Barraca");
  await first.getByLabel("Legenda").fill("Barraca");
  await first.getByLabel("Destino do clique").fill("/Acampamento");
  await galleryDialog.getByRole("button", { name: "Adicionar imagem" }).click();
  await galleryDialog.getByRole("group", { name: "Imagem 2" }).getByLabel("Nome da imagem").fill("/i/Mochila");
  await galleryDialog.getByRole("button", { name: "Inserir", exact: true }).click();
  await expect(galleryDialog).toHaveCount(0);
  await expect(editor).toBeFocused();
  expect(writes).toHaveLength(0);

  await page.getByLabel("Layout", { exact: true }).click();
  await page.getByRole("button", { name: "Centralizar", exact: true }).click();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]?.body.source).toContain(":::galeria\n[![Barraca](/i/Barraca)Barraca](/Acampamento)\n![");
  expect(writes[0]?.body.source).toContain(":::alinhamento{lado=centro}\nTexto\n:::");
});

test("Markdown editor continues alphabetical markers after z", async ({ page }) => {
  const writes = await setup(page, { format: "markdown", source: "1. Basquete\n   z. Roubar a bola" });
  await page.goto("/Teste/editar");
  const editor = page.getByLabel("Código Markdown");
  await editor.press("Control+End");
  await editor.press("Enter");
  await page.keyboard.insertText("Faltas coletivas");
  await editor.press("Enter");
  await page.keyboard.insertText("Armadilha");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page).toHaveURL(/\/Teste\/$/);
  expect(writes[0]?.body).toMatchObject({ source: "1. Basquete\n   z. Roubar a bola\n   aa. Faltas coletivas\n   ab. Armadilha" });
});

test("AI suggestions can be reviewed and applied to the Markdown editor before saving", async ({ page }) => {
  const writes = await setup(page, { format: "markdown", ai_available: true }, 5);
  await page.goto("/Teste/editar");
  await page.getByRole("button", { name: "Sugerir com IA", exact: true }).click();
  await page.getByLabel("O que a IA deve fazer?").fill("Atualize a introdução.");
  await page.getByLabel("Pesquisar fontes na web").check();
  await page.getByRole("button", { name: "Gerar sugestão" }).click();
  await expect(page.getByRole("link", { name: "Manual oficial" })).toHaveAttribute("href", "https://example.org/manual");
  expect(writes).toEqual([{
    path: "/v1/ai/page-suggestion",
    body: {
      slug: "Teste",
      title: "Especialidade de Modelagem e Fabricação de Sabão",
      source: "Texto original",
      prompt: "Atualize a introdução.",
      search: true,
    },
  }]);
  await page.getByRole("button", { name: "Aplicar ao editor" }).click();
  await expect(page.getByLabel("Código Markdown")).toHaveText("Texto atualizado");
  expect(writes).toHaveLength(1);
});

test("the editor hides AI when unavailable even for an admin", async ({ page }) => {
  await setup(page, { format: "markdown", ai_available: false }, 5);
  await page.goto("/Teste/editar");
  await expect(page.getByLabel("Código Markdown")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sugerir com IA" })).toHaveCount(0);
});

for (const state of ["missing", "blank", "published"] as const) {
  test(`article with a namesake disambiguation and ${state} content`, async ({ page }) => {
    await setup(page, { title: "Natação", source: "", exists: state !== "missing" });
    let groupRequests = 0;
    await page.route("http://127.0.0.1:8080/**", (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      if (path === "/v1/disambiguations/Natação") {
        groupRequests++;
        return route.fulfill({ headers, json: { data: {
          name: "Natação", slug: "Natação",
          pages: [{ slug: "Especialidade-de-Natação", title: "Especialidade de Natação" }],
        } } });
      }
      if (!["/v1/pages/Natação", "/v1/view/Natação"].includes(path)) return route.fallback();
      if (state === "missing") {
        return route.fulfill({ status: 404, headers, json: { error: { code: "not_found" } } });
      }
      return route.fulfill({ headers, json: { data: {
        id: "natacao", slug: "Natação", title: "Natação", description: "",
        html: state === "blank" ? "<p>&nbsp;<br></p>" : "<p>Conteúdo próprio da Natação.</p>",
        canonical_url: "https://mda.wiki.br/Nata%C3%A7%C3%A3o/",
      } } });
    });

    await page.goto("/Nata%C3%A7%C3%A3o/");
    if (state === "published") {
      await expect(page.getByText("Conteúdo próprio da Natação.")).toBeVisible();
      expect(groupRequests).toBe(0);
    } else {
      await expect(page.getByRole("link", { name: "Especialidade de Natação" })).toBeVisible();
      await expect(page).toHaveURL(/\/Nata%C3%A7%C3%A3o\/$/);
    }

    await page.getByRole("link", { name: "Editar Página" }).click();
    await expect(page).toHaveURL(/\/Nata%C3%A7%C3%A3o\/editar$/);
    await expect(page.getByLabel("Código Markdown")).toBeVisible();
    await expect(page.getByLabel("Código Markdown")).toHaveText("");
  });
}
