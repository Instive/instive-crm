'use client';
import {useEffect,useMemo,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Plus,RefreshCw,Mail,MessageCircle,ExternalLink,Copy,Check,Clock,ReceiptText,PauseCircle,Download} from 'lucide-react';
import {type BillingClient,type BillingInvoice,type BillingClientDraft,currencies,newBillingClient,invoiceDates,monthStart,money,invoiceState,reminderDue,requestUrl,paymentReminder,safeCheckout,whatsappUrl,billingMonthEligibility,validateServicePeriod,invoiceTypeLabel} from '../lib/billing';

type Mode='clients'|'payments';
type Props={workspace:string;db:SupabaseClient;mode:Mode};
type NewInvoice={client_id:string;month:string;invoice_type:'monthly'|'one_time';amount:string;currency:string;description:string;payment_url:string;service_start:string;service_end:string;issued_on:string;due_on:string};
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const currentMonth=()=>today().slice(0,7);
const clean=(error:unknown)=>error instanceof Error?error.message:typeof error==='object'&&error!==null&&'message' in error?String(error.message):String(error);
function validUrl(value:string){if(!value.trim())return '';const url=safeCheckout(value.trim());if(!url)throw Error('Use a valid HTTPS payment-provider checkout link.');return url}
export default function BillingPanel({workspace,db,mode}:Props){
 const [clients,setClients]=useState<BillingClient[]>([]),[invoices,setInvoices]=useState<BillingInvoice[]>([]);
 const [loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [clientForm,setClientForm]=useState<BillingClientDraft|null>(null),[invoiceForm,setInvoiceForm]=useState<NewInvoice|null>(null);
 const [month,setMonth]=useState(currentMonth()),[filter,setFilter]=useState('All'),[invoiceMonth,setInvoiceMonth]=useState('All');
 const [editLink,setEditLink]=useState<string|null>(null),[linkValue,setLinkValue]=useState('');
 const day=today(),byId=useMemo(()=>new Map(clients.map(c=>[c.id,c])),[clients]);
 const open=clients.filter(c=>c.active);
 const outstanding=invoices.filter(i=>i.status==='unpaid');
 const overdue=outstanding.filter(i=>i.due_on<day);
 const reminderItems=outstanding.filter(i=>{const c=byId.get(i.client_id);return c&&reminderDue(i,c,day)}).sort((a,b)=>a.due_on.localeCompare(b.due_on));
 const filteredInvoices=invoices.filter(i=>(invoiceMonth==='All'||i.period_month.slice(0,7)===invoiceMonth)&&(filter==='All'||(filter==='Overdue'?i.status==='unpaid'&&i.due_on<day:i.status===filter.toLowerCase()))).sort((a,b)=>b.period_month.localeCompare(a.period_month)||a.due_on.localeCompare(b.due_on));
 const monthExisting=invoices.filter(i=>i.period_month.slice(0,7)===month);
 const monthExistingIds=new Set(monthExisting.filter(i=>i.invoice_type==='monthly').map(i=>i.client_id));
 const monthCheck=clients.map(c=>({client:c,...billingMonthEligibility(c,month)}));
 const monthReady=monthCheck.filter(x=>x.eligible&&!monthExistingIds.has(x.client.id));
 const monthSkipped=monthCheck.filter(x=>!x.eligible);
 const monthAlready=monthCheck.filter(x=>x.client.billing_type==='monthly'&&monthExistingIds.has(x.client.id));
 const formatAmounts=(rows:BillingInvoice[])=>{const sums=new Map<string,number>();for(const r of rows)sums.set(r.currency,(sums.get(r.currency)||0)+Number(r.amount));return [...sums].sort(([a],[b])=>a.localeCompare(b)).map(([currency,amount])=>money(amount,currency)).join(' · ')||'—'};
 async function reload(){
  const [c,i]=await Promise.all([
   db.from('billing_clients').select('*').eq('workspace_id',workspace).order('name').limit(1000),
   db.from('billing_invoices').select('*').eq('workspace_id',workspace).order('period_month',{ascending:false}).limit(1000)
  ]);
  if(c.error)throw c.error;if(i.error)throw i.error;
  setClients(c.data as BillingClient[]);setInvoices(i.data as BillingInvoice[]);setLoaded(true);
 }
 useEffect(()=>{setLoaded(false);setClients([]);setInvoices([]);setError('');setNotice('');
  if(workspace)void reload().catch(e=>{setError(clean(e));setLoaded(true)});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[workspace]);
 async function act(fn:()=>Promise<string>){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{const message=await fn();await reload();setNotice(message)}
  catch(e){setError(clean(e))}
  finally{setBusy(false)}
 }
 function editClient(c:BillingClient){setClientForm({id:c.id,name:c.name,contact_name:c.contact_name,billing_email:c.billing_email,billing_address:c.billing_address,phone:c.phone,currency:c.currency,monthly_retainer:c.monthly_retainer,one_time_amount:c.one_time_amount,billing_type:c.billing_type,billing_day:c.billing_day,due_days:c.due_days,start_date:c.start_date,end_date:c.end_date,active:c.active,reminder_channel:c.reminder_channel,remind_before_days:c.remind_before_days,default_payment_url:c.default_payment_url,notes:c.notes})}
 function setClient(key:keyof BillingClientDraft,value:string|number|boolean){setClientForm(f=>f?{...f,[key]:value}:null)}
 async function saveClient(){
  if(!clientForm)return;
  const f=clientForm;
  await act(async()=>{
   if(f.name.trim().length<2)throw Error('Enter a client name.');
   if(f.billing_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.billing_email.trim()))throw Error('Enter a valid billing email.');
   if(!Number.isFinite(Number(f.monthly_retainer))||Number(f.monthly_retainer)<0||!Number.isFinite(Number(f.one_time_amount))||Number(f.one_time_amount)<0)throw Error('Enter a valid payment amount.');
   if(f.end_date&&f.end_date<f.start_date)throw Error('Agreement end date must be after its start.');
   if(!Number.isInteger(Number(f.billing_day))||Number(f.billing_day)<1||Number(f.billing_day)>28)throw Error('Billing day must be between 1 and 28.');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(f.start_date))throw Error('Enter a valid start date.');
   const {id,...data}=f;
   const payload={...data,name:f.name.trim(),contact_name:f.contact_name.trim(),billing_email:f.billing_email.trim(),billing_address:f.billing_address.trim(),phone:f.phone.trim(),notes:f.notes.trim(),default_payment_url:validUrl(f.default_payment_url),monthly_retainer:Number(f.monthly_retainer),one_time_amount:Number(f.one_time_amount),end_date:f.end_date||null,billing_day:Number(f.billing_day),due_days:Number(f.due_days),remind_before_days:Number(f.remind_before_days)};
   const query=id?db.from('billing_clients').update(payload).eq('workspace_id',workspace).eq('id',id):db.from('billing_clients').insert({...payload,workspace_id:workspace});
   const result=await query.select('id').single();if(result.error)throw result.error;
   setClientForm(null);return id?'Client updated.':'Client created.';
  });
 }
 async function toggleClient(c:BillingClient){await act(async()=>{const r=await db.from('billing_clients').update({active:!c.active}).eq('workspace_id',workspace).eq('id',c.id).select('id').single();if(r.error)throw r.error;return c.active?'Client paused; existing invoices kept.':'Client reactivated.'})}
 function newInvoice(client?:BillingClient){
  const c=client||open[0];if(!c){setError('Add an active client first.');return}
  const type=c.billing_type,dates=invoiceDates(month,c.billing_day,c.due_days);
  const start=type==='one_time'?c.start_date:monthStart(month);
  const end=type==='one_time'?(c.end_date||c.start_date):new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
  const issued=type==='one_time'?day:dates.issued_on;
  const due=type==='one_time'?new Date(Date.parse(day+'T00:00:00Z')+c.due_days*86400000).toISOString().slice(0,10):dates.due_on;
  setInvoiceForm({client_id:c.id,month,invoice_type:type,amount:String(type==='one_time'?c.one_time_amount:c.monthly_retainer),currency:c.currency,
   description:type==='one_time'?'One-time service payment':'Monthly retainer · '+month,payment_url:c.default_payment_url,
   service_start:start,service_end:end,issued_on:issued,due_on:due});
 }
 function chooseInvoiceClient(id:string){
  const c=byId.get(id);if(!c)return;
  const type=c.billing_type,dates=invoiceDates(month,c.billing_day,c.due_days);
  const due=new Date(Date.parse(day+'T00:00:00Z')+c.due_days*86400000).toISOString().slice(0,10);
  const end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
  setInvoiceForm(f=>f?{...f,client_id:id,invoice_type:type,amount:String(type==='one_time'?c.one_time_amount:c.monthly_retainer),currency:c.currency,
   payment_url:c.default_payment_url,service_start:type==='one_time'?c.start_date:monthStart(month),service_end:type==='one_time'?(c.end_date||c.start_date):end,
   issued_on:type==='one_time'?day:dates.issued_on,due_on:type==='one_time'?due:dates.due_on,
   description:type==='one_time'?'One-time service payment':'Monthly retainer · '+month}:null);
 }
 function chooseInvoiceType(type:'monthly'|'one_time'){
  const c=invoiceForm&&byId.get(invoiceForm.client_id);if(!c)return;
  setInvoiceForm(f=>f?{...f,invoice_type:type,amount:String(type==='monthly'?c.monthly_retainer:c.one_time_amount),
   description:type==='monthly'?'Monthly retainer · '+f.month:'One-time service payment'}:null);
 }
 async function createInvoice(){
  const f=invoiceForm;if(!f)return;
  await act(async()=>{
   const c=byId.get(f.client_id);if(!c)throw Error('Choose a client.');
   const amount=Number(f.amount);if(!Number.isFinite(amount)||amount<0)throw Error('Enter a valid invoice amount.');
   const period=monthStart(f.month);
   validateServicePeriod(f.service_start,f.service_end,f.issued_on,f.due_on);
   if(f.invoice_type==='monthly'&&invoices.some(i=>i.client_id===f.client_id&&i.period_month===period&&i.invoice_type==='monthly'))
    throw Error('This client already has a monthly invoice for '+f.month+'. Choose One-time for an additional charge.');
   const ref='INS-'+f.month.replace('-','')+'-'+crypto.randomUUID().split('-')[0].toUpperCase();
   const r=await db.from('billing_invoices').insert({workspace_id:workspace,client_id:c.id,period_month:period,
    invoice_number:ref,invoice_type:f.invoice_type,issued_on:f.issued_on,due_on:f.due_on,
    service_start:f.service_start||null,service_end:f.service_end||null,amount,currency:f.currency,
    description:f.description.trim()||invoiceTypeLabel(f.invoice_type)+' payment',payment_url:validUrl(f.payment_url)}).select('id').single();
   if(r.error)throw r.error;
   setInvoiceForm(null);setInvoiceMonth(f.month);setFilter('All');
   return invoiceTypeLabel(f.invoice_type)+' invoice created for '+f.month+'.';
  });
 }
 async function generateMonthly(){await act(async()=>{
  const period=monthStart(month);
  const r=await db.rpc('generate_retainer_invoices',{p_workspace:workspace,p_period:period});
  if(r.error)throw r.error;
  const n=(r.data||[]).length;
  setInvoiceMonth(month);setFilter('All');
  if(n)return n+' invoice'+(n===1?'':'s')+' created for '+month+'. Showing that month below.';
  const already=monthAlready.length,skipped=monthSkipped.length;
  return 'No NEW invoice created for '+month+'. '+already+' client'+(already===1?' already has':'s already have')+' an invoice; '+skipped+' client'+(skipped===1?' is':'s are')+' not eligible. See the reasons below.';
 })}
 async function changeStatus(i:BillingInvoice,status:'paid'|'unpaid'|'void'){
  if(status==='void'&&!window.confirm('Void '+i.invoice_number+'? This keeps an audit record but disables its payment request.'))return;
  let paidOn:string|null=null;
  if(status==='paid'){
   const entered=window.prompt('Date payment received (YYYY-MM-DD)',day);
   if(entered===null)return;const parsed=new Date(entered+'T00:00:00.000Z');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(entered)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==entered||entered>day){setError('Enter an actual payment date, not a future date.');return}
   if(!window.confirm('Confirm payment was actually received for '+i.invoice_number+'? No payment provider is being checked.'))return;
   paidOn=entered;
  }
  if(status==='unpaid'&&!window.confirm('Undo paid status for '+i.invoice_number+'?'))return;
  await act(async()=>{
   const r=await db.from('billing_invoices').update({status,paid_on:paidOn}).eq('workspace_id',workspace).eq('id',i.id).eq('status',i.status).select('id').maybeSingle();
   if(r.error)throw r.error;if(!r.data)throw Error('Invoice changed elsewhere; refresh and retry.');
   return status==='paid'?'Payment recorded manually.':status==='void'?'Invoice voided.':'Payment status reversed.';
  });
 }
 async function downloadInvoice(i:BillingInvoice){
  if(busy)return;
  const c=byId.get(i.client_id);
  if(!c){setError('The billing client could not be found.');return}
  setBusy(true);setError('');setNotice('');
  try{
   const {createInvoicePdf}=await import('../lib/invoice-pdf');
   const bytes=await createInvoicePdf(i,c);
   const copy=new Uint8Array(bytes.byteLength);copy.set(bytes);
   const blob=new Blob([copy],{type:'application/pdf'});
   const url=URL.createObjectURL(blob);
   const anchor=document.createElement('a');anchor.href=url;
   anchor.download=i.invoice_number.replace(/[^a-zA-Z0-9_-]/g,'_')+'.pdf';
   document.body.appendChild(anchor);anchor.click();anchor.remove();
   window.setTimeout(()=>URL.revokeObjectURL(url),15000);
   setNotice('Invoice PDF prepared.');
  }catch(err){setError(clean(err))}
  finally{setBusy(false)}
 }
 async function saveLink(i:BillingInvoice){await act(async()=>{
  const url=validUrl(linkValue);
  const r=await db.from('billing_invoices').update({payment_url:url}).eq('workspace_id',workspace).eq('id',i.id).eq('status','unpaid').select('id').maybeSingle();
  if(r.error)throw r.error;if(!r.data)throw Error('Invoice is no longer unpaid.');
  setEditLink(null);return url?'External checkout link saved.':'Checkout link cleared.';
 })}
 async function toggleSharing(i:BillingInvoice){await act(async()=>{
  const r=await db.from('billing_invoices').update({share_enabled:!i.share_enabled}).eq('workspace_id',workspace).eq('id',i.id).select('id').single();if(r.error)throw r.error;
  return i.share_enabled?'Public payment request disabled.':'Public payment request enabled.';
 })}
 function linkFor(i:BillingInvoice){return requestUrl(window.location.origin,i.share_token)}
 async function copyLink(i:BillingInvoice){
  try{await navigator.clipboard.writeText(linkFor(i));setNotice('Private invoice link copied.')}
  catch{setError('Could not copy. Open the request link and copy it from the browser.')}
 }
 function compose(i:BillingInvoice,c:BillingClient){
  const reminder=paymentReminder(i,c,linkFor(i));
  if(c.reminder_channel==='none'){setError('Choose a client reminder channel first.');return}
  if(c.reminder_channel==='email'){
   if(!c.billing_email){setError('Add a billing email to this client first.');return}
   const uri='mailto:'+encodeURIComponent(c.billing_email)+'?subject='+encodeURIComponent(reminder.subject)+'&body='+encodeURIComponent(reminder.message);
   window.location.href=uri;
  }else{
   const uri=whatsappUrl(c.phone,reminder.message);
   if(!uri){setError('Add an international-format WhatsApp number for this client.');return}
   window.open(uri,'_blank','noopener,noreferrer');
  }
  setNotice('Reminder prepared in your messaging app. Mark it sent only after sending.');
 }
 async function markReminder(i:BillingInvoice){
  if(!window.confirm('Confirm you actually sent a payment reminder for '+i.invoice_number+' today?'))return;
  await act(async()=>{
   const r=await db.from('billing_invoices').update({last_reminder_on:day,reminder_count:i.reminder_count+1}).eq('workspace_id',workspace).eq('id',i.id).eq('reminder_count',i.reminder_count).eq('status','unpaid').select('id').maybeSingle();
   if(r.error)throw r.error;if(!r.data)throw Error('Invoice changed. Refresh before recording a reminder.');
   return 'Reminder recorded.';
  });
 }
 const input=(label:string,value:string,onChange:(value:string)=>void,type='text')=><label className="field"><span>{label}</span><input type={type} value={value} onChange={e=>onChange(e.target.value)}/></label>;
 return <section className="billing-page">
  <div className="heading"><div><div className="eyebrow">CLIENT REVENUE</div><h1>{mode==='clients'?'Clients':'Payments'}</h1><p>{mode==='clients'?'Retainers, billing terms and payment contacts.':'Invoices, payment requests and reminders.'}</p></div>
   <div className="actions"><button className="secondary" disabled={busy} onClick={()=>void act(async()=>{await reload();return 'Billing refreshed.'})}><RefreshCw size={16}/>Refresh</button>
   {mode==='clients'?<button className="primary" onClick={()=>setClientForm(newBillingClient())}><Plus size={16}/>Add client</button>:<button className="primary" disabled={!open.length} onClick={()=>newInvoice()}><Plus size={16}/>Create invoice</button>}</div>
  </div>
  {error&&<div className="billing-alert billing-error" role="alert">{error}</div>}
  {notice&&<div className="billing-alert" role="status">{notice}</div>}
  {!loaded?<div className="panel pad">Loading billing records…</div>:<>
   <div className="billing-stats">
    <div className="billing-stat"><span>Active clients</span><strong>{open.length}</strong><small>Paying clients</small></div>
    <div className="billing-stat"><span>Unpaid</span><strong>{outstanding.length}</strong><small>{formatAmounts(outstanding)}</small></div>
    <div className="billing-stat"><span>Overdue</span><strong>{overdue.length}</strong><small>{formatAmounts(overdue)}</small></div>
    <div className="billing-stat"><span>Reminders due</span><strong>{reminderItems.length}</strong><small>Review before sending</small></div>
   </div>
   {mode==='clients'?<div className="billing-client-grid">
    {clients.map(c=><article className="panel billing-client-card" key={c.id}>
     <div className="billing-card-head"><div><h2>{c.name}</h2><small>{c.contact_name||c.billing_email||'Billing contact not set'}</small></div><span className={'billing-status '+(c.active?'status-paid':'status-void')}>{c.active?'Active':'Paused'}</span></div>
     <strong className="billing-retainer">{money(Number(c.billing_type==='one_time'?c.one_time_amount:c.monthly_retainer),c.currency)}<small>{c.billing_type==='one_time'?' one-time':' / month'}</small></strong>
     <p>{c.billing_type==='monthly'?'Monthly · bills on day '+c.billing_day:'One-time · invoice when ready'} · Due in {c.due_days} days</p>
     <p>Reminders: {c.reminder_channel==='none'?'Off':c.reminder_channel==='email'?'Email':'WhatsApp'} · {c.remind_before_days} days before due</p>
     <p>Agreement: {c.start_date} – {c.end_date||'Ongoing'}</p>
     {c.billing_address?.trim()?<p className="billing-client-address"><strong>Billing address:</strong> {c.billing_address}</p>:<button className="secondary billing-add-address" onClick={()=>editClient(c)}>+ Add billing address</button>}
     <div className="actions"><button className="secondary" onClick={()=>editClient(c)}>Edit</button><button className="secondary" onClick={()=>newInvoice(c)} disabled={busy}>Invoice</button><button className="secondary" onClick={()=>void toggleClient(c)} disabled={busy}>{c.active?'Pause':'Reactivate'}</button></div>
    </article>)}
    {!clients.length&&<div className="panel pad">No billing clients yet. Add the first client to set a monthly retainer.</div>}
   </div>:<>
    <div className="panel billing-toolbar"><label className="field"><span>Billing month</span><input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label><button className="secondary" disabled={busy||!open.some(c=>c.billing_type==='monthly')} onClick={()=>void generateMonthly()}><ReceiptText size={16}/>Generate monthly invoices</button><small>Monthly clients only · {monthReady.length} ready · {monthAlready.length} already invoiced · {monthSkipped.length} skipped. No duplicates.</small></div>
    {monthSkipped.length>0&&<div className="panel billing-month-info"><strong>Why some clients are skipped for {month}</strong>{monthSkipped.map(x=><p key={x.client.id}><b>{x.client.name}</b>: {x.reason}.</p>)}</div>}
    {monthExisting.length>0&&<div className="panel billing-month-info billing-month-existing"><strong>{monthExisting.length} invoice{monthExisting.length===1?'':'s'} already exist for {month}</strong><button className="secondary" onClick={()=>{setInvoiceMonth(month);setFilter('All')}}>Show {month} invoices</button></div>}
    {reminderItems.length>0&&<section className="panel billing-reminders"><h2><Clock size={17}/> Payment reminders</h2><p>Open the client's message, send it manually, then record it.</p>
     {reminderItems.slice(0,8).map(i=>{const c=byId.get(i.client_id)!;return <div className="billing-reminder-row" key={i.id}><div><strong>{c.name} · {money(Number(i.amount),i.currency)}</strong><small>Due {i.due_on} · {invoiceState(i,day)}</small></div><div className="actions"><button className="secondary" disabled={busy||!i.share_enabled} onClick={()=>compose(i,c)}>{c.reminder_channel==='whatsapp'?<MessageCircle size={15}/>:<Mail size={15}/>}Prepare {c.reminder_channel==='whatsapp'?'WhatsApp':'email'}</button><button className="secondary" disabled={busy} onClick={()=>void markReminder(i)}><Check size={15}/>Mark sent</button></div></div>})}
     {reminderItems.length>8&&<p>{reminderItems.length-8} more reminders in the invoice list.</p>}
    </section>}
    <div className="panel billing-invoices">
     <div className="billing-list-head"><h2>Invoices <span className="count">{filteredInvoices.length}</span></h2><div className="actions"><label className="field"><span>Month</span><select value={invoiceMonth} onChange={e=>setInvoiceMonth(e.target.value)}><option value="All">All months</option>{Array.from(new Set([month,...invoices.map(i=>i.period_month.slice(0,7))])).sort().reverse().map(m=><option key={m} value={m}>{m}</option>)}</select></label><label className="field"><span>Status</span><select value={filter} onChange={e=>setFilter(e.target.value)}>{['All','Unpaid','Overdue','Paid','Void'].map(s=><option key={s}>{s}</option>)}</select></label></div></div>
     <div className="tablewrap"><table><thead><tr><th>Invoice</th><th>Client</th><th>Amount</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {filteredInvoices.map(i=>{const c=byId.get(i.client_id),state=invoiceState(i,day);return <tr key={i.id}>
       <td><strong>{i.invoice_number}</strong><small>{invoiceTypeLabel(i.invoice_type)} · {i.description}</small>{(i.service_start||i.service_end)&&<small>Service: {i.service_start||'—'} – {i.service_end||'—'}</small>}</td>
       <td>{c?.name||'Client removed'}</td><td><strong>{money(Number(i.amount),i.currency)}</strong></td><td>{i.due_on}</td>
       <td><span className={'billing-status '+(state==='Paid'?'status-paid':state==='Overdue'?'status-overdue':state==='Void'?'status-void':'status-unpaid')}>{state}</span></td>
       <td><div className="billing-table-actions"><button className="secondary" disabled={busy} onClick={()=>void downloadInvoice(i)}><Download size={14}/>Download PDF</button>
        {i.share_enabled&&<><a href={requestUrl(typeof window==='undefined'?'https://crm.instive.ai':window.location.origin,i.share_token)} target="_blank" rel="noopener noreferrer" className="secondary"><ExternalLink size={14}/>View request</a><button className="secondary" onClick={()=>void copyLink(i)}><Copy size={14}/>Copy link</button></>}
        {i.status==='unpaid'&&<><button className="secondary" onClick={()=>{setEditLink(i.id);setLinkValue(i.payment_url)}}>Checkout URL</button><button className="primary" disabled={busy} onClick={()=>void changeStatus(i,'paid')}><Check size={14}/>Mark paid</button></>}
        {i.status==='paid'&&<button className="secondary" disabled={busy} onClick={()=>void changeStatus(i,'unpaid')}>Undo paid</button>}
        {i.status==='unpaid'&&<button className="secondary" disabled={busy} onClick={()=>void changeStatus(i,'void')}>Void</button>}
        {i.status!=='void'&&<button className="secondary" disabled={busy} onClick={()=>void toggleSharing(i)}>{i.share_enabled?'Disable link':'Enable link'}</button>}
       </div>
       {editLink===i.id&&<div className="billing-link-editor"><label className="field"><span>External provider checkout URL (HTTPS)</span><input type="url" placeholder="https://payment-provider.example/checkout/..." value={linkValue} onChange={e=>setLinkValue(e.target.value)}/></label><div className="actions"><button className="primary" disabled={busy} onClick={()=>void saveLink(i)}>Save</button><button className="secondary" onClick={()=>setEditLink(null)}>Cancel</button></div><small>Client invoice link is a request page. Online payment needs a separate provider checkout link.</small></div>}
       </td></tr>})}
      </tbody></table></div>
     {!filteredInvoices.length&&<div className="empty"><p>No invoices match this filter.</p></div>}
    </div>
    <p className="billing-footnote">Payments are confirmed manually. Checkout uses your chosen provider. For GST/VAT-compliant tax invoices, use your accounting software.</p>
   </>}
  </>}
  {clientForm&&<div className="overlay modaloverlay" onClick={()=>setClientForm(null)}><section className="modal billing-modal" onClick={e=>e.stopPropagation()}><div className="drawerhead"><h2>{clientForm.id?'Edit billing client':'Add billing client'}</h2><button className="iconbtn" onClick={()=>setClientForm(null)}>×</button></div>
   <form className="modalbody" onSubmit={e=>{e.preventDefault();void saveClient()}}>
    <div className="formgrid">
     {input('Client/company name',clientForm.name,v=>setClient('name',v))}
     {input('Contact name',clientForm.contact_name,v=>setClient('contact_name',v))}
     {input('Billing email',clientForm.billing_email,v=>setClient('billing_email',v),'email')}
     <label className="field billing-address"><span>Billing address (optional · shown under Bill To on PDF)</span><textarea rows={3} maxLength={600} placeholder="Street, city, state, PIN/postal code, country" value={clientForm.billing_address} onChange={e=>setClient('billing_address',e.target.value)}/></label>
     {input('Phone / WhatsApp (country code)',clientForm.phone,v=>setClient('phone',v),'tel')}
     <label className="field"><span>Payment type</span><select value={clientForm.billing_type} onChange={e=>setClient('billing_type',e.target.value)}><option value="monthly">Monthly retainer</option><option value="one_time">One-time payment</option></select></label>
     {clientForm.billing_type==='monthly'
      ?input('Monthly retainer',String(clientForm.monthly_retainer),v=>setClient('monthly_retainer',Number(v)),'number')
      :input('One-time fee',String(clientForm.one_time_amount),v=>setClient('one_time_amount',Number(v)),'number')}
     <label className="field"><span>Currency</span><select value={clientForm.currency} onChange={e=>setClient('currency',e.target.value)}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
     {clientForm.billing_type==='monthly'&&input('Billing day (1–28)',String(clientForm.billing_day),v=>setClient('billing_day',Number(v)),'number')}
     {input('Payment due after (days)',String(clientForm.due_days),v=>setClient('due_days',Number(v)),'number')}
     {input('Agreement start date',clientForm.start_date,v=>setClient('start_date',v),'date')}
     {input('Agreement end date (optional)',clientForm.end_date||'',v=>setClient('end_date',v),'date')}
     <label className="field"><span>Client reminder channel</span><select value={clientForm.reminder_channel} onChange={e=>setClient('reminder_channel',e.target.value)}><option value="email">Email</option><option value="whatsapp">WhatsApp</option><option value="none">None</option></select></label>
     {input('Remind days before due',String(clientForm.remind_before_days),v=>setClient('remind_before_days',Number(v)),'number')}
     {input('Default checkout URL (optional)',clientForm.default_payment_url,v=>setClient('default_payment_url',v),'url')}
    </div>
    <label className="field"><span>Notes</span><textarea rows={2} value={clientForm.notes} onChange={e=>setClient('notes',e.target.value)}/></label>
    <label className="billing-check"><input type="checkbox" checked={clientForm.active} onChange={e=>setClient('active',e.target.checked)}/>Active client (monthly invoices generated only for monthly retainers)</label>
    <div className="actions"><button className="primary" disabled={busy}>Save client</button><button type="button" className="secondary" onClick={()=>setClientForm(null)}>Cancel</button></div>
    {error&&<p className="billing-error">{error}</p>}
   </form></section></div>}
  {invoiceForm&&<div className="overlay modaloverlay" onClick={()=>setInvoiceForm(null)}><section className="modal billing-modal" onClick={e=>e.stopPropagation()}><div className="drawerhead"><h2>Create invoice</h2><button className="iconbtn" onClick={()=>setInvoiceForm(null)}>×</button></div>
   <form className="modalbody" onSubmit={e=>{e.preventDefault();void createInvoice()}}>
    <label className="field"><span>Client</span><select value={invoiceForm.client_id} onChange={e=>chooseInvoiceClient(e.target.value)}>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <div className="formgrid">
     <label className="field"><span>Invoice type</span><select value={invoiceForm.invoice_type} onChange={e=>chooseInvoiceType(e.target.value as 'monthly'|'one_time')}><option value="monthly">Monthly retainer</option><option value="one_time">One-time payment</option></select></label>
     {input('Billing month',invoiceForm.month,v=>setInvoiceForm(f=>{
      if(!f)return null;
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(v))return {...f,month:v};
      const c=byId.get(f.client_id),dates=c?invoiceDates(v,c.billing_day,c.due_days):null;
      const end=new Date(Date.UTC(Number(v.slice(0,4)),Number(v.slice(5,7)),0)).toISOString().slice(0,10);
      return {...f,month:v,
        ...(f.invoice_type==='monthly'&&dates?{
          issued_on:dates.issued_on,due_on:dates.due_on,service_start:monthStart(v),service_end:end,
          description:'Monthly retainer · '+v
        }:{}),
      };
    }),'month')}
     {input('Amount',invoiceForm.amount,v=>setInvoiceForm(f=>f?{...f,amount:v}:null),'number')}
     <label className="field"><span>Currency</span><select value={invoiceForm.currency} onChange={e=>setInvoiceForm(f=>f?{...f,currency:e.target.value}:null)}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
     {input('Service from',invoiceForm.service_start,v=>setInvoiceForm(f=>f?{...f,service_start:v}:null),'date')}
     {input('Service until',invoiceForm.service_end,v=>setInvoiceForm(f=>f?{...f,service_end:v}:null),'date')}
     {input('Invoice issue date',invoiceForm.issued_on,v=>setInvoiceForm(f=>f?{...f,issued_on:v}:null),'date')}
     {input('Payment due date',invoiceForm.due_on,v=>setInvoiceForm(f=>f?{...f,due_on:v}:null),'date')}
     {input('External checkout URL (optional)',invoiceForm.payment_url,v=>setInvoiceForm(f=>f?{...f,payment_url:v}:null),'url')}
    </div>
    {input('Description',invoiceForm.description,v=>setInvoiceForm(f=>f?{...f,description:v}:null))}
    <small>Choose the actual service dates and payment deadline. One-time invoices do not recur automatically.</small>
    <div className="actions"><button className="primary" disabled={busy}>Create invoice</button><button type="button" className="secondary" onClick={()=>setInvoiceForm(null)}>Cancel</button></div>
    {error&&<p className="billing-error">{error}</p>}
   </form></section></div>}
 </section>;
}
