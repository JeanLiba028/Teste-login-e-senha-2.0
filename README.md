# Gestão N2

Sistema em português para a escala de suporte N2. O painel mantém o azul da planilha, as cores individuais, as jornadas, a distribuição por plantonista e as abas operacionais. O calendário começa no domingo e exibe seis semanas. A demonstração local e a aplicação conectada usam os mesmos cálculos.

## Desenvolvimento

Use Node.js 22.12 ou superior. Abra esta pasta no VS Code e execute:

```sh
npm ci
npm run dev
```

Copie `.env.example` para `.env.local` para conectar um projeto Supabase. Preencha a URL e a chave pública `publishable` ou `anon`. Sem as duas variáveis, o Vite usa a demonstração de `importacao/exemplo.json`. Importe planilhas privadas pelo painel, em **Importar escala**.

- `src/auth/` contém login, recuperação e troca de senha inicial.
- `src/Workspace.jsx` coordena o painel e a sincronização. `src/backend.js` centraliza o acesso aos dados.
- `supabase/functions/convidar/` contém a função de login por usuário e cadastro administrativo.
- `tests/` cobre as regras da escala e as permissões da função de cadastro.

## Segurança e publicação

Mantenha `.env.local`, chaves privadas e exportações de planilhas fora do Git. O arquivo `supabase.public.json` contém somente dados públicos do projeto usado no GitHub Pages. A chave administrativa pertence ao ambiente da Edge Function.

Em projetos novos, aplique `schema.sql`, `primeiro-acesso.sql`, `avisos.sql`, `seguranca.sql`, `plantao-manual.sql` e `sessoes.sql`, nessa ordem. Em uma instalação existente, aplique os scripts pendentes antes de publicar o site. Os registros novos de auditoria guardam o evento de alteração de foto sem copiar o conteúdo da imagem.

Publique a função a partir da pasta do projeto:

```sh
npx supabase functions deploy convidar --project-ref SEU_PROJECT_REF
```

`supabase/config.toml` conserva a etapa de login sem sessão. O servidor valida a sessão e a função de administrador antes de cadastrar uma conta. Para permitir outro site além de `https://jeanliba028.github.io`, configure `N2_ALLOWED_ORIGINS` nos segredos da Edge Function com as origens completas, separadas por vírgula.

Antes de publicar a interface:

```sh
npm run check:repo
npm test
npm audit
npm run build:pages
```

O painel guarda a sessão apenas na aba atual. Depois de fechar a aba, trocar a senha ou reativar uma conta, entre novamente. A migração `sessoes.sql` restringe o acesso a sessões registradas no Supabase Auth e invalida as sessões anteriores a alterações de senha ou de situação do perfil.

O GitHub Actions publica `dist/` na [página do Gestão N2](https://jeanliba028.github.io/Teste-login-e-senha-2.0/). Em janela anônima, confira se o site exige login. Entre com uma conta administradora para conferir o cadastro. Entre com uma conta de colaborador e verifique o acesso de consulta. No primeiro acesso de uma conta recém-criada, confirme a troca de senha temporária.

## Definir um plantão

Como administrador, clique em **Definir** numa vaga, abra um plantão existente ou use **Novo Plantão**. Em **Manual**, escolha o plantonista. Em **Sugestão automática**, confira os nomes propostos pelo placar antes de salvar. Se preferir outro nome, selecione **Manual**. Aos sábados, você pode atribuir duas pessoas.

Aos domingos, depois de escolher um plantonista, deixe o sistema calcular a folga ou escolha **Definir manualmente** e informe outra data. A data salva aparece na escala e no calendário. Para retomar o cálculo, selecione **Calcular automaticamente** e salve.
