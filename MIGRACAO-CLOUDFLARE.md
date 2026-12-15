# Migração do Bíblia Estúdios para a Cloudflare

Este ramo (`cloudflare-migracao`) deixa o site pronto para rodar na Cloudflare Workers,
sem depender do Lovable para hospedagem. O site continua funcionando no Lovable também.

## O que mudou no código

- **Suporte por email**: o formulário de `/suporte` agora chama a função do Supabase
  `send-support-email`, que lê `RESEND_API_KEY` e `ADMIN_EMAIL` dos segredos do Supabase.
  Funciona igual no Lovable e na Cloudflare.
- **IA (chat de suporte, narração "Ouvir" e "Melhorar notícia")**: tudo passa pela
  função do Supabase `biblia-ai`, que lê `GEMINI_API_KEY` dos segredos do Supabase
  (no chat e na notícia, usa `OPENROUTER_API_KEY` se não houver Gemini).
  O site em si não guarda nenhuma chave secreta: a Cloudflare não precisa de segredos.
- **Endereço do site**: links do boletim, canonical e og:url usam `VITE_SITE_URL`.
- **wrangler.jsonc**: `keep_vars` para não apagar variáveis do painel a cada deploy,
  e logs ligados.
- O Bíblia Estúdios Notícias (abrir Gmail com cópia oculta) não depende do Lovable.

## Variáveis

| Nome | Onde | Obrigatória |
|---|---|---|
| `RESEND_API_KEY` | Segredos do Supabase (Edge Functions) | Sim, para o suporte por email |
| `ADMIN_EMAIL` | Segredos do Supabase (Edge Functions) | Sim, para o suporte por email |
| `GEMINI_API_KEY` | Segredos do Supabase (Edge Functions) | Sim, para chat, Ouvir e Melhorar notícia |
| `GEMINI_CHAT_MODEL` / `GEMINI_TTS_MODEL` | Segredos do Supabase | Não, têm padrão |
| `VITE_SITE_URL` | Cloudflare, Build, variáveis de build | Recomendado |

O endereço e a chave pública (anon) do Supabase já estão no código, não precisam ser colados.

## Configuração do deploy (Workers Builds)

- Nome do Worker: `biblia-estudios` (igual ao `wrangler.jsonc`)
- Comando de build: `npm run build`
- Comando de deploy: `npx wrangler deploy`
- Ramo de produção: `cloudflare-migracao` para testar; depois do merge, `main`.

## Depois de publicar

- Supabase, Authentication, URL Configuration: adicionar o novo endereço em
  Redirect URLs (com `/**` no final), senão o login com Google e a troca de senha
  voltam para o endereço antigo.
- `public/sitemap.xml` e `public/robots.txt` ainda citam o endereço do Lovable;
  atualizar quando o domínio final estiver definido.
