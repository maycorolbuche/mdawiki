# MDAWiki frontend

Vue 3, TypeScript, Vite, Vue Router, Bootstrap 5 e HTML estático para GitHub Pages. Logo, ícones, tipografia e composição dos artigos preservam o visual do legado. Todas as páginas do aplicativo usam o novo frontend e a API PHP independente.

Inclui login/logout, cadastro/ativação, recuperação/redefinição de senha, perfil/foto, alteração de senha/e-mail, editor de código wiki e HTML, prévia, envio/troca/remoção de imagens, histórico/comparação/restauração, busca, categorias/listas, estatísticas, usuários administrativos, reprocessamento e doação pelo PayPal. Não há navegação ou formulários enviados ao PHP antigo.

## Dicionário de rotas

Rotas do frontend em `mda.wiki.br`. Os valores entre `< >` são parâmetros. O `slug` é o nome usado na URL do artigo ou da imagem. As rotas da API PHP estão no [repositório mdawiki-api](https://github.com/maycorolbuche/mdawiki-api).

### Inicial e artigos

| Rota | Descrição |
| --- | --- |
| `/` | Página inicial. O atalho `/p/inicio` abre a mesma tela. |
| `/<slug>/` | Exibe um artigo, inclusive páginas de categoria. A rota genérica também trata páginas inexistentes. |
| `/<slug>/editar` | Abre o editor do artigo, inclusive para criar um artigo novo. |
| `/<slug>/historico` | Abre o histórico com visualização, comparação e restauração de revisões, conforme as permissões do usuário. |

### Páginas do sistema (`/p`)

| Rota | Descrição |
| --- | --- |
| `/p/login` | Entrar na conta. Aceita `?redirect=<rota>` para voltar ao destino após o login. |
| `/p/cadastro` | Criar conta. |
| `/p/ativar-conta` | Ativar a conta com o código recebido por e-mail. |
| `/p/esqueci-minha-senha` | Solicitar a recuperação de senha. |
| `/p/redefinir-senha` | Definir uma nova senha a partir do link de recuperação. |
| `/p/perfil` | Editar os dados e a foto da própria conta. |
| `/p/alterar-senha` | Alterar a senha da conta conectada. |
| `/p/alterar-email` | Alterar o e-mail da conta conectada. |
| `/p/busca` | Pesquisar no wiki. Aceita `?q=<termo>` ou `/p/busca/<termo>`. |
| `/p/listas` | Redireciona para `/l` ou para a lista correspondente ao parâmetro legado `type`. |
| `/p/criar` | Informar o título de um artigo novo e abrir seu editor. |
| `/p/estatisticas` | Consultar contagens de páginas, imagens, categorias e acessos, entre outros dados. |
| `/p/usuarios` | Consultar o diretório de usuários com filtros e visualização de dados, conforme as permissões. |
| `/p/atualizar` | Consultar páginas para reprocessamento e acionar a atualização, conforme as permissões. |
| `/p/doacao` | Abrir a página de doação com acesso ao PayPal. |

### Administração (`/a`)

As rotas abaixo exigem uma conta com o papel `admin`.

| Rota | Descrição |
| --- | --- |
| `/a` | Menu de administração. |
| `/a/users` | Gerenciar usuários e seus papéis. |
| `/a/pages` | Consultar, filtrar e excluir páginas definitivamente. |
| `/a/images` | Consultar a galeria de imagens e ordenar por tamanho ou cadastro. |
| `/a/files` | Verificar imagens sem artigo, arquivos órfãos e arquivos ausentes, com ações de limpeza. |

### Imagens (`/i`) e perfis públicos (`/u`)

| Rota | Descrição |
| --- | --- |
| `/i/<slug>` | Exibe a imagem, suas propriedades e as páginas que a utilizam. |
| `/i/<slug>/historico` | Exibe as revisões da imagem e as ações disponíveis para cada revisão. |
| `/u/<id-publico>` | Exibe o perfil público de um usuário identificado pelo ID público. |

### Listas públicas (`/l`)

| Rota | Descrição | Atalho legado |
| --- | --- | --- |
| `/l` | Abre o índice das listas públicas. | `/@Listas` |
| `/l/categorias` | Lista as categorias. | `/@Categorias` |
| `/l/paginas` | Lista todas as páginas públicas. | `/@Páginas` |
| `/l/imagens` | Lista as imagens públicas, com links para `/i/<slug>`. | `/@Imagens` |
| `/l/videos` | Lista os vídeos usados nas páginas públicas. | `/@Vídeos` |
| `/l/links-inexistentes` | Lista destinos de links internos ainda inexistentes. | `/@Links_Inexistentes` |
| `/l/paginas-sem-categoria` | Lista páginas públicas sem categoria vinculada. | `/@Páginas_Sem_Categoria` |
| `/l/imagens-inexistentes` | Lista imagens públicas sem arquivo vinculado. | `/@Imagens_Inexistentes` |

Outros endereços de catálogo existentes são `/@Documentação`, `/@Redirecionamentos` e `/@Imagens_sem_Página`.

### Endereços legados

| Rota legada | Destino |
| --- | --- |
| `/page@Inicio` | `/p/inicio` |
| `/page@Criar` | `/p/criar` |
| `/page@Acesso` | `/p/login` |
| `/page@Cadastre-se` | `/p/cadastro` |
| `/page@EsqueciMinhaSenha` | `/p/esqueci-minha-senha` |
| `/page@RedefinirSenha` | `/p/redefinir-senha` |
| `/page@AtivaConta` | `/p/ativar-conta` |
| `/page@Perfil` | `/p/perfil` |
| `/page@AlterarSenha` | `/p/alterar-senha` |
| `/page@AlterarEmail` | `/p/alterar-email` |
| `/page@Busca` | `/p/busca` |
| `/page@Listas` | `/p/listas` |
| `/page@Estatisticas`, `/page@Estatísticas` | `/p/estatisticas` |
| `/page@Usuarios`, `/page@Usuários` | `/p/usuarios` |
| `/page@Atualizar` | `/p/atualizar` |
| `/page@Doacao`, `/page@Doação` | `/p/doacao` |
| `/imagem@<slug>` | `/i/<slug>` |
| `/imagem@<slug>/historico` | `/i/<slug>/historico` |
| `/imagem@<slug>/<outra-acao>` | `/i/<slug>` |

O roteador aceita variantes codificadas dos caminhos estáticos com acentos ou `@` (como `/page%40Acesso`). Os redirecionamentos `/page@…` preservam a query, o fragmento e um segmento adicional quando presente.

### Arquivos públicos da publicação

| URL | Descrição |
| --- | --- |
| `/sitemap.xml` | Sitemap de artigos públicos gerado pelo build. |
| `/404.html` | Página de fallback do GitHub Pages para URLs sem HTML estático publicado. |
| `/ads.txt` | Declaração do publisher do AdSense. |

## Desenvolvimento

```sh
npm ci
npm run dev -- --port 5174
```

No servidor de desenvolvimento, o navegador usa `/api` na mesma origem do front para manter o cookie e o token CSRF na mesma sessão. O Vite encaminha as chamadas para `API_PROXY_TARGET`, quando definido, ou para `VITE_API_BASE_URL`. O padrão fica em `config/public.json`. Para uma API PHP local, use `VITE_API_BASE_URL=http://127.0.0.1:8080` no front e `APP_ENV=local` e `SESSION_SECURE=false` na API para testes em HTTP. Em produção, o build usa `VITE_API_BASE_URL`, `VITE_SITE_URL` e `VITE_BASE_PATH`.

## Publicação

**Publique/configure primeiro a nova API e importe as imagens**, seguindo o [guia do backend](https://github.com/maycorolbuche/mdawiki-api/blob/main/docs/deployment.md). Contas precisam de APP_KEY estável, e-mail configurado, banco com permissão de escrita e armazenamento persistente. O frontend não armazena senhas nem tokens de sessão em localStorage; usa cookie HttpOnly e CSRF da API.

Use domínio próprio do mesmo site da API, por exemplo `mda.wiki.br` com `api.mda.wiki.br`. Autenticação a partir de `github.io` pode ser bloqueada pelas políticas de cookies de terceiros.

O workflow publica após alterações na `main`, por execução manual nessa branch e pelo agendamento diário às **03h17 no horário de São Paulo**. Na execução agendada, o workflow compara o conteúdo exportado pela API com a impressão digital incluída na publicação atual. Se forem iguais, pula a compilação e a publicação. Se houver mudanças, gera e publica o pacote completo com o mesmo conteúdo usado na comparação. A build consulta a API pública e gera HTML/metatags por artigo, páginas estáticas do sistema e um `404.html` que mantém a URL e consulta a API para conteúdo novo. A atualização da tela independe da próxima build; metatags do código-fonte publicado aguardam o deploy. O HTTP inicial de rotas ainda não geradas permanece 404 no GitHub Pages. As páginas de conta têm noindex e não recebem dados pessoais na build; edição e histórico carregam informações somente após autenticação.

O conteúdo é sanitizado tanto no build quanto no navegador, com CSS restrito, proteção de links e vídeos somente de embeds YouTube isolados. Fontes são empacotadas. O frontend não depende de jQuery ou do Bootstrap antigo.

## Validação

`npm run typecheck`, `npm test` e `npm run test:browser`. Para build de testes: `BUILD_FIXTURE=tests/fixtures/pages.json npm run build`. O deploy nunca usa fixtures. Os testes de navegador cobrem também login, edição/conflito, restauração, busca e perfil; as capturas desktop/mobile ficam no artefato `browser-layout` do Actions.

## Google Analytics e AdSense

`config/google.json` mantém o publisher AdSense do legado: `ca-pub-4184100205220975`. A build publica a metatag de verificação e `public/ads.txt` com o mesmo publisher. O script de anúncios automáticos é inserido uma única vez no head e permanece disponível na navegação SPA; os formatos e posições continuam definidos no painel AdSense, como no legado (não havia slots fixos no código).

O Analytics legado `UA-75685104-1` é Universal Analytics, encerrado pelo Google. Para ativar a coleta atual, informe o **ID de medição GA4** (`G-...`) em uma destas opções:

- GitHub → Settings → Secrets and variables → Actions → Variables: `VITE_GOOGLE_ANALYTICS_ID`; depois execute uma nova build.
- Desenvolvimento/configuração local: `VITE_GOOGLE_ANALYTICS_ID` no `.env`.
- Configuração versionada: `analyticsId` em `config/google.json`.

Sem ID GA4, o AdSense funciona independentemente e o Analytics permanece desativado. IDs `UA-...` são rejeitados com uma mensagem explícita na build.

A navegação é acompanhada manualmente por `page_view`, incluindo a abertura inicial e as mudanças de rota. Para evitar duplicação, em **GA4 → Administrador → Fluxos de dados → Web → Medição otimizada → Visualizações de página → Configurações avançadas**, desative **Alterações de página com base em eventos do histórico do navegador**. A configuração do código já usa `send_page_view: false` para a abertura inicial. Como no header legado, as telas de edição não enviam visualizações. Query strings e fragmentos (como tokens de acesso e recuperação) não entram nos parâmetros de URL enviados pelo nosso código.

A inicialização automática só ocorre em build de produção e no domínio configurado em `SITE_URL`. Servidor Vite, localhost e prévias em outro domínio não enviam métricas nem carregam anúncios reais. Bloqueio dos scripts por extensões não interrompe a wiki.

Referências oficiais: [migração do Universal Analytics](https://support.google.com/analytics/answer/11583528?hl=pt-BR), [pageviews manuais e eventos de histórico](https://developers.google.com/analytics/devguides/collection/ga4/views), [ads.txt](https://support.google.com/adsense/answer/12171612?hl=pt-BR).

### Prévia da base migrada

No `.env` local do frontend, use `VITE_API_BASE_URL` com o endereço da API de testes em `dev`. O Vite encaminha as chamadas pelo proxy local. Ao receber um artigo com `read_only`, a interface exibe a URL canônica retornada pela API e oculta edição e histórico. Essa prévia é para validar a leitura e exportação antes da migração dos demais fluxos.
