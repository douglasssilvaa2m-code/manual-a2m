import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const secret = Deno.env.get("PUSH_DISPATCH_SECRET") ?? "";
const pub = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const priv = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const subject = Deno.env.get("VAPID_SUBJECT") ?? "";
const url = Deno.env.get("SUPABASE_URL") ?? "";
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});
}
async function equalSecret(a: string, b: string) {
  const enc = new TextEncoder();
  const [aa, bb] = await Promise.all([a,b].map(x=>crypto.subtle.digest("SHA-256",enc.encode(x))));
  const u = new Uint8Array(aa), v = new Uint8Array(bb);
  let diff = 0; for(let i=0;i<u.length;i++) diff |= u[i]^v[i];
  return diff===0;
}
function safeEndpoint(value: string) {
  try {
    const u=new URL(value);
    return u.protocol==="https:" && !u.username && !u.password && !u.port &&
      (["fcm.googleapis.com","android.googleapis.com"].includes(u.hostname) ||
       ["push.apple.com","notify.windows.com","push.services.mozilla.com","push.microsoft.com"].some(h=>u.hostname===h||u.hostname.endsWith("."+h)));
  } catch { return false; }
}
Deno.serve(async req => {
  if (req.method !== "POST") return reply(405,{error:"method"});
  if (!secret || !await equalSecret(req.headers.get("x-a2m-dispatch")??"",secret))
    return reply(401,{error:"unauthorized"});
  if (!pub || !priv || !subject || !url || !service) return reply(503,{error:"configuration"});
  try { webpush.setVapidDetails(subject,pub,priv); }
  catch { return reply(503,{error:"vapid"}); }
  const sb=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:jobs,error}=await sb.rpc("a2m_push_claim");
  if(error) { console.error("Falha ao consultar fila",error.code); return reply(500,{error:"queue"}); }
  let sent=0,failed=0;
  // Não inclua endpoint, tokens, dados pessoais ou mensagem original em logs/payload.
  const items=jobs??[];
  for (let i=0;i<items.length;i+=5) {
    await Promise.all(items.slice(i,i+5).map(async (j: any)=>{
      let result="retry";
      if(!safeEndpoint(j.endpoint)) result="failed";
      else {
        const title=j.notice_id.startsWith("csat:")?"CSAT atualizado":
          j.kind==="prod"?"Produtividade atualizada":j.kind==="goal"?"Metas atualizadas":
          j.kind==="manual"?"Manual atualizado":"Novo comunicado";
        try {
          await webpush.sendNotification({endpoint:j.endpoint,keys:{p256dh:j.p256dh,auth:j.auth_key}},
            JSON.stringify({title,body:"Abra o Manual A2M para consultar a atualização.",tag:j.job_id}),
            {TTL:86400,urgency:"normal",timeout:8000});
          result="sent";sent++;
        } catch(e) {
          const status=Number((e as {statusCode?:number}).statusCode??0);
          result=(status===404||status===410)?"expired":(status===400||status===413)?"failed":"retry";
        }
      }
      if(result!=="sent")failed++;
      const {error:finishError}=await sb.rpc("a2m_push_finish",{p_job:j.job_id,p_lease:j.job_lease,p_result:result});
      if(finishError)console.error("Falha ao registrar envio",finishError.code);
    }));
  }
  return reply(200,{claimed:items.length,sent,pending_or_failed:failed});
});
