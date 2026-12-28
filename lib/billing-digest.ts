import type {BillingClient,BillingInvoice} from './billing.ts';
import {money} from './billing.ts';

export type OwnerBillingItem={
 invoice_number:string;client_name:string;amount:number;currency:string;
 due_on:string;invoice_type:'monthly'|'one_time';last_reminder_on:string|null;
 reminder_channel:string;reminder_count:number;
};
export function dayInKolkata(now:Date){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const extract=(type:string)=>parts.find(p=>p.type===type)?.value||'';
 return extract('year')+'-'+extract('month')+'-'+extract('day');
}
export function pendingOwnerReminders(clients:BillingClient[],invoices:BillingInvoice[],day:string){
 const clientsById=new Map(clients.map(c=>[c.id,c]));
 const items:OwnerBillingItem[]=[];
 for(const invoice of invoices){
  const c=clientsById.get(invoice.client_id);
  if(!c||invoice.status!=='unpaid')continue;
  const before=new Date(day+'T00:00:00Z').getTime();
  const due=new Date(invoice.due_on+'T00:00:00Z').getTime();
  const days=Math.round((due-before)/86400000);
  if(!Number.isFinite(days)||days>Number(c.remind_before_days))continue;
  items.push({invoice_number:invoice.invoice_number,client_name:c.name,amount:Number(invoice.amount),
   currency:invoice.currency,due_on:invoice.due_on,invoice_type:invoice.invoice_type,
   last_reminder_on:invoice.last_reminder_on,reminder_channel:c.reminder_channel,
   reminder_count:Number(invoice.reminder_count)});
 }
 return items.sort((a,b)=>a.due_on.localeCompare(b.due_on)||a.client_name.localeCompare(b.client_name));
}
export function ownerBillingDigest(day:string,created:OwnerBillingItem[],due:OwnerBillingItem[],link:string){
 const label=(x:OwnerBillingItem)=>x.client_name+' · '+x.invoice_number+' · '+money(x.amount,x.currency)+' · Due '+x.due_on+
  ' · '+(x.invoice_type==='one_time'?'One-time':'Monthly')+
  ' · Client reminder: '+(x.last_reminder_on===day?'already logged today':x.reminder_channel);
 const lines=[
 'Instive AI billing — '+day,'',
 ...(created.length?['NEW INVOICES ('+created.length+')',...created.map(label),'']:[]),
 ...(due.length?['PAYMENTS TO FOLLOW UP ('+due.length+')',...due.map(label),'']:[]),
 'Verify actual payment with the provider/bank before marking paid.',
 'Client reminders are NOT sent by this email job.',
 'Open CRM Payments: '+link,
 ];
 const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
 return {
  subject:'Instive billing · '+day+' · '+created.length+' new / '+due.length+' due',
  text:lines.join('\n'),
  html:'<div style="max-width:640px;margin:auto;font:14px/1.6 Arial,sans-serif;color:#14202e"><h2>Instive billing · '+esc(day)+'</h2>'+
    (created.length?'<h3>New invoices ('+created.length+')</h3><ul>'+created.map(v=>'<li>'+esc(label(v))+'</li>').join('')+'</ul>':'')+
    (due.length?'<h3>Payments to follow up ('+due.length+')</h3><ul>'+due.map(v=>'<li>'+esc(label(v))+'</li>').join('')+'</ul>':'')+
    '<p>Verify payment before marking paid. This job does not email clients.</p>'+
    '<p><a href="'+esc(link)+'">Open Instive CRM Payments</a></p></div>'
 };
}
