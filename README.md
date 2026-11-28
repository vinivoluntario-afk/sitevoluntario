# Vitrine da Loja

Uma vitrine digital genérica para produtos de diferentes tipos de loja, responsiva e sem dependências: HTML, CSS e JavaScript.

## Abrir no computador

Abra `index.html` no navegador. Entre em **Área da loja** com o acesso de demonstração:

- Usuário: `lojista`
- Senha: `vitrine123`

Cadastre produtos pela área do vendedor. Cada rótulo usado nos produtos cria uma categoria automaticamente. Configure o nome, a apresentação e o WhatsApp da loja. As fotos são reduzidas no navegador antes de serem guardadas.

## Publicar gratuitamente

Os arquivos podem ser publicados em hospedagem estática, como GitHub Pages, Netlify ou Cloudflare Pages. Envie todos os arquivos desta pasta para o serviço escolhido e publique como um site estático. O endereço gerado pode ser compartilhado ou substituído por um domínio próprio.

## Fazer os clientes verem os itens

O site agora aceita um banco Supabase compartilhado. Sem configurá-lo, continua em modo de demonstração local: os itens não chegam aos aparelhos dos clientes. Para conectar:

1. Crie um projeto Supabase e, em **Authentication → Providers**, deixe habilitado apenas o provedor de e-mail. Desative o cadastro público de novos usuários.
2. Em **SQL Editor**, execute:

```sql
create table if not exists public.site_menu (
  id smallint primary key check (id = 1),
  payload jsonb not null default '{"shopName":"Sua Loja","shopDescription":"","whatsapp":"","items":[]} '
);

alter table public.site_menu enable row level security;
revoke all on table public.site_menu from public, anon, authenticated;
grant select on public.site_menu to anon, authenticated;
grant insert, update on public.site_menu to authenticated;

drop policy if exists "Anyone can read the menu" on public.site_menu;
create policy "Anyone can read the menu" on public.site_menu
  for select to anon, authenticated using (true);

drop policy if exists "Signed in admins can add the menu" on public.site_menu;
create policy "Signed in admins can add the menu" on public.site_menu
  for insert to authenticated with check (id = 1);

drop policy if exists "Signed in admins can update the menu" on public.site_menu;
create policy "Signed in admins can update the menu" on public.site_menu
  for update to authenticated using (id = 1) with check (id = 1);

insert into public.site_menu (id) values (1) on conflict (id) do nothing;
```

3. Em **Authentication → Users**, crie o usuário administrativo com e-mail e senha. O vendedor usará esse e-mail e senha na área do vendedor.
4. Copie a **Project URL** e a chave pública **anon** (ou **publishable**) em **Project Settings → API Keys** para os campos `supabaseUrl` e `supabaseAnonKey` em `cloud-config.js`.
5. Publique todos os arquivos desta pasta em um serviço de hospedagem estática. A URL pública do site pode ser compartilhada com os clientes.

Com a conexão ativa, qualquer visitante pode ler a vitrine e as alterações feitas pelo usuário autenticado são salvas no banco compartilhado. A chave pública no navegador é esperada; a proteção de escrita vem das políticas RLS acima e de manter o cadastro público desativado. Nunca coloque a `service_role` key no site. As fotos desta versão ficam no próprio registro da vitrine, reduzidas no navegador; para muitos produtos/fotos, configure também o Supabase Storage.

O usuário e senha de demonstração `lojista` / `vitrine123` só funcionam sem configuração de nuvem. Com o Supabase ativo, o site pede o e-mail e a senha do usuário administrativo criado no painel.
