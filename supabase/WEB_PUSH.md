# Notificações Web Push — Manual A2M

O Manual continua exibindo a Central de Notificações. A nova opção **Ativar notificações do dispositivo** entrega alertas também ao Windows/Android/iOS (em iOS 16.4+ instale a PWA na tela de início). Não são enviados valores, nomes de clientes ou textos de comunicados; a tela de bloqueio recebe apenas o tipo genérico do aviso. O clique abre a Central; os indicadores continuam protegidos pelo login.

## 1. Banco de dados
Abra o projeto Supabase do Manual, SQL Editor > New query, e execute `configurar_web_push.sql`. A Central de Notificações já deve estar configurada; para avisos de CSAT, mantenha a configuração do trigger de CSAT existente.

## 2. Gere as chaves localmente
No PowerShell, com Node.js e npm instalados, execute:
```powershell
npx --yes web-push@3.6.7 generate-vapid-keys --json
-join ((1..2) | ForEach-Object { [guid]::NewGuid().ToString('N') })
```
Guarde a chave pública, a chave privada e o segredo aleatório. Não compartilhe a chave privada nem o segredo. Mantenha a mesma dupla VAPID para não invalidar inscrições existentes.

## 3. Configure a função de envio
No Supabase, Edge Functions > Secrets, adicione:
- `VAPID_PUBLIC_KEY`: publicKey.
- `VAPID_PRIVATE_KEY`: privateKey.
- `VAPID_SUBJECT`: `mailto:douglas.silva@a2massessoria.com.br`.
- `PUSH_DISPATCH_SECRET`: segredo aleatório gerado no passo anterior.

Crie a Edge Function **a2m-push-dispatch** pelo editor do Dashboard, copie o arquivo `functions/a2m-push-dispatch/index.ts` e publique. Desative **Verify JWT** para esta função (a própria função exige o cabeçalho secreto `x-a2m-dispatch` e rejeita qualquer chamada sem ele). A função usa as variáveis de ambiente padrão do Supabase para consultar a fila; não inclua a chave service_role no HTML.

## 4. Ative o cron
No SQL Editor, cole `agendar_web_push.sql`. Substitua os dois placeholders pela chave VAPID pública e pelo segredo PUSH_DISPATCH_SECRET (o mesmo da Edge Function). Execute. O segredo será guardado no Vault; o cron verifica a fila a cada minuto e chama a função somente se houver pendências.

## 5. Teste
- No Windows, abra o Manual em Edge/Chrome e recarregue (Ctrl+F5). Abra a Central e clique em **Ativar notificações do dispositivo**. Autorize o navegador.
- Confira Windows > Configurações > Sistema > Notificações. Permita alertas do navegador/app.
- Publique um novo CSAT da competência completa ou envie um comunicado autorizado. Aguarde até um minuto na condição normal; atrasos/retries podem ocorrer. Confira a Central e o dispositivo.
- Valide com dois logins em dispositivos distintos: um operador não deve receber o CSAT de outro. A opção de desativar e o logout revogam a inscrição local. Fechar a janela não é o mesmo que sair da conta. O navegador/sistema precisa permitir Web Push em segundo plano.

No SQL Editor, confira a fila sem mostrar endpoints ou segredos:
```sql
select state,count(*) from a2m_push_private.queue group by state;
```
`sent` significa aceito pelo provedor de push, não prova que o usuário viu o aviso. Para inspecionar falhas consulte os logs da Edge Function. Notificações anteriores à ativação permanecem na Central e não são reenviadas. A entrega externa depende de suporte e permissões do dispositivo.

## Segurança e limites
A alteração não modifica os indicadores nem suas permissões. O destinatário é calculado usando os mesmos critérios de audiência da Central; visitantes não recebem Web Push. A fila usa leases e tentativas limitadas; o provedor pode atrasar ou descartar alertas. O envio é genérico na tela bloqueada. A inscrição só é criada com o consentimento do usuário. A chave VAPID privada e o segredo de disparo nunca devem ser publicados no repositório. A entrega real depende da implantação e teste no projeto Supabase.
