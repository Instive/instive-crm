import {NextRequest,NextResponse} from 'next/server';
import {createClient} from '@supabase/supabase-js';
import {timingSafeEqual} from 'node:crypto';
import type {BillingClient,BillingInvoice} from '../../../../lib/billing';
import {dayInKolkata,pendingOwnerReminders,ownerBillingDigest,type OwnerBillingItem} from '../../../../lib/billing-digest';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const WORKSPACE='98ceaaae-d8c8-4e81-aac1-62336675593e';
const OWNER='tahilbansal1@gmail.com';
const fail=(error:string,status:number)=>NextResponse.json({error},{status,headers:{'Cache-Control':'no-store'}});
function authorized(req:NextRequest){
 const expected=process.env.CRON_SECRET;
 const header=req.headers.get('authorization')||'';
 if(!expected||!header.startsWith('Bearer '))return false;
 const actual=header.slice('Bearer '.length);
 const a=Buffer.from(actual),b=Buffer.from(expected);
 return a.length===b.length&&timingSafeEqual(a,b);
}
function row(i:BillingInvoice,clients:Map<string,BillingClient>):OwnerBillingItem|null{
 const c=clients.get(i.client_id);if(!c)return null;
 return {invoice_number:i.invoice_number,client_name:c.name,amount:Number(i.amount),currency:i.currency,
  due_on:i.due_on,invoice_type:i.invoice_type,last_reminder_on:i.last_reminder_on,
  reminder_channel:c.reminder_channel,reminder_count:Number(i.reminder_count)};
}
export async function GET(request:NextRequest){
 if(!authorized(request))return fail('Unauthorized',401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL;
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SECRET_KEY;
 if(!url||!key)return fail('Server billing database is not configured',503);
 const today=dayInKolkata(new Date());
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  // This RPC uses a monthly-only partial unique index; retries never create duplicates.
  const generated=await db.rpc('generate_due_retainer_invoices',{p_workspace:WORKSPACE,p_today:today});
  if(generated.error)throw generated.error;
  const newIds=new Set<string>((generated.data||[]).map((r:{invoice_id:string})=>r.invoice_id));
  const [cc,ii,dd]=await Promise.all([
   db.from('billing_clients').select('*').eq('workspace_id',WORKSPACE).limit(1000),
   db.from('billing_invoices').select('*').eq('workspace_id',WORKSPACE).eq('status','unpaid').limit(1000),
   db.from('billing_owner_digest_deliveries').select('provider_message_id').eq('workspace_id',WORKSPACE).eq('digest_date',today).maybeSingle(),
  ]);
  if(cc.error||ii.error||dd.error)throw cc.error||ii.error||dd.error;
  const clients=cc.data as BillingClient[],invoices=ii.data as BillingInvoice[];
  const byClient=new Map(clients.map(c=>[c.id,c]));
  const recent=invoices.filter(i=>newIds.has(i.id)).map(i=>row(i,byClient)).filter((x):x is OwnerBillingItem=>x!==null);
  const due=pendingOwnerReminders(clients,invoices,today);
  if(dd.data)return NextResponse.json({date:today,created:recent.length,reminders:due.length,email:'previously_sent'});
  if(!recent.length&&!due.length)return NextResponse.json({date:today,created:0,reminders:0,email:'no_action'});
  const apiKey=process.env.RESEND_API_KEY;
  const to=process.env.BILLING_REMINDER_TO||OWNER;
  const from=process.env.BILLING_FROM_EMAIL;
  if(!apiKey||!from)return NextResponse.json({date:today,created:recent.length,reminders:due.length,email:'not_configured',next_step:'Verify instive.ai in Resend and set RESEND_API_KEY and BILLING_FROM_EMAIL'},{status:200});
  if(to!==OWNER)throw Error('Owner recipient is not configured for the approved address.');
  const crm=process.env.BILLING_CRM_URL||'https://instive-crm.vercel.app';
  const digest=ownerBillingDigest(today,recent,due,crm);
  const sent=await fetch('https://api.resend.com/emails',{
   method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':'instive-billing-'+WORKSPACE+'-'+today},
   body:JSON.stringify({from,to:[to],subject:digest.subject,text:digest.text,html:digest.html}),
   signal:AbortSignal.timeout(15000)
  });
  const content=await sent.json() as {id?:string;message?:string;error?:string};
  if(!sent.ok||!content.id){
   console.error('Owner billing digest was not accepted',sent.status,content.message||content.error);
   return fail('Email sending failed; invoices remain saved',502);
  }
  const logged=await db.from('billing_owner_digest_deliveries').upsert({
   workspace_id:WORKSPACE,digest_date:today,provider_message_id:content.id
  },{onConflict:'workspace_id,digest_date',ignoreDuplicates:true});
  if(logged.error)throw logged.error;
  return NextResponse.json({date:today,created:recent.length,reminders:due.length,email:'sent'});
 }catch(e){
  console.error('Instive billing scheduler failed',e instanceof Error?e.message:'Unknown error');
  return fail('Billing job failed; check server logs',500);
 }
}
