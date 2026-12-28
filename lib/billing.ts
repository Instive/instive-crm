export type BillingClient={
 id:string;workspace_id:string;name:string;contact_name:string;billing_email:string;billing_address:string;phone:string;
 currency:string;monthly_retainer:number;one_time_amount:number;billing_type:'monthly'|'one_time';billing_day:number;due_days:number;start_date:string;end_date:string|null;
 active:boolean;reminder_channel:'email'|'whatsapp'|'none';remind_before_days:number;
 default_payment_url:string;notes:string;created_at:string;updated_at:string
};
export type BillingInvoice={
 id:string;workspace_id:string;client_id:string;period_month:string;invoice_number:string;
 issued_on:string;due_on:string;amount:number;currency:string;description:string;invoice_type:'monthly'|'one_time';service_start:string|null;service_end:string|null;
 status:'unpaid'|'paid'|'void';paid_on:string|null;payment_url:string;notes:string;bill_to_name:string;bill_to_address:string;bill_to_email:string;
 last_reminder_on:string|null;reminder_count:number;share_token:string;share_enabled:boolean;created_at:string
};
export type BillingClientDraft=Pick<BillingClient,'name'|'contact_name'|'billing_email'|'billing_address'|'phone'|'currency'|'monthly_retainer'|'one_time_amount'|'billing_type'|'billing_day'|'due_days'|'start_date'|'end_date'|'active'|'reminder_channel'|'remind_before_days'|'default_payment_url'|'notes'> & {id?:string};
export const currencies=['USD','GBP','EUR','INR','AUD','AED','CAD','SGD'] as const;
export const newBillingClient=():BillingClientDraft=>({
 name:'',contact_name:'',billing_email:'',billing_address:'',phone:'',currency:'USD',monthly_retainer:0,one_time_amount:0,billing_type:'monthly',billing_day:1,due_days:7,
 start_date:new Date().toISOString().slice(0,10),end_date:null,active:true,reminder_channel:'email',remind_before_days:3,
 default_payment_url:'',notes:''
});
export function isoDayUTC(date:Date){return date.toISOString().slice(0,10)}
export function monthStart(month:string){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Choose a valid billing month.');
 return month+'-01';
}
export function invoiceDates(month:string,billingDay:number,dueDays:number){
 const base=monthStart(month);
 if(!Number.isInteger(billingDay)||billingDay<1||billingDay>28||!Number.isInteger(dueDays)||dueDays<0||dueDays>45)throw Error('Invalid billing terms.');
 const issue=base.slice(0,8)+String(billingDay).padStart(2,'0');
 const due=new Date(issue+'T00:00:00.000Z');due.setUTCDate(due.getUTCDate()+dueDays);
 return {issued_on:issue,due_on:isoDayUTC(due)};
}
export function money(amount:number,currency:string){
 try{return new Intl.NumberFormat('en-US',{style:'currency',currency,maximumFractionDigits:2}).format(amount)}
 catch{return currency+' '+Number(amount).toFixed(2)}
}
export function invoiceState(i:BillingInvoice,day:string){
 return i.status==='paid'?'Paid':i.status==='void'?'Void':i.due_on<day?'Overdue':'Unpaid';
}
export function reminderDue(i:BillingInvoice,c:BillingClient,day:string){
 if(i.status!=='unpaid'||c.reminder_channel==='none'||i.last_reminder_on===day)return false;
 const today=new Date(day+'T00:00:00.000Z'),due=new Date(i.due_on+'T00:00:00.000Z');
 const days=Math.round((due.getTime()-today.getTime())/86400000);
 return Number.isFinite(days)&&days<=c.remind_before_days;
}
export function requestUrl(origin:string,token:string){return origin.replace(/\/+$/,'')+'/pay/'+encodeURIComponent(token)}
export function paymentReminder(i:BillingInvoice,c:BillingClient,url:string){
 const who=c.contact_name.trim()?c.contact_name.trim().split(/\s+/)[0]:'there';
 const lines=[
 'Hi '+who+',',
 '',
 'A quick reminder about invoice '+i.invoice_number+' for '+money(i.amount,i.currency)+'.',
 'Due: '+i.due_on+'.',
 'Payment request: '+url,
 '',
 'If you have already paid, please ignore this reminder and share the payment reference.',
 'Thanks, Instive AI'
 ];
 return {subject:'Payment reminder: '+i.invoice_number+' · Instive AI',message:lines.join('\n')};
}
export function safeCheckout(value:string){
 try{const u=new URL(value);return u.protocol==='https:'&&Boolean(u.hostname)&&!u.username&&!u.password?u.href:null}catch{return null}
}
export function whatsappUrl(phone:string,text:string){
 const n=phone.replace(/\D/g,'');
 return n.length>=8&&n.length<=15?'https://wa.me/'+n+'?text='+encodeURIComponent(text):null;
}

/** Match the database's recurring generation rule without charging for
 * a partial first month implicitly. An invoice can always be created
 * manually for the initial partial period if the user agrees the amount. */
export function billingMonthEligibility(client:BillingClient,month:string){
 const regular=invoiceDates(month,client.billing_day,client.due_days).issued_on;
 const first=monthStart(month);
 const after=new Date(first+'T00:00:00Z');after.setUTCMonth(after.getUTCMonth()+1);after.setUTCDate(0);
 const end=isoDayUTC(after);
 const issued=client.start_date>regular?client.start_date:regular;
 if(!client.active)return {eligible:false,reason:'Client paused',issued};
 if(client.billing_type!=='monthly')return {eligible:false,reason:'One-time client — create invoice manually',issued};
 if(Number(client.monthly_retainer)<=0)return {eligible:false,reason:'Monthly retainer is zero',issued};
 if(client.start_date>end)return {eligible:false,reason:'Contract starts after '+month,issued};
 if(client.end_date&&client.end_date<first)return {eligible:false,reason:'Contract ended before '+month,issued};
 if(client.end_date&&issued>client.end_date)return {eligible:false,reason:'Contract ended before billing date',issued};
 return {eligible:true,reason:'Ready to bill',issued};
}
export function validateServicePeriod(start:string,end:string,issued:string,due:string){
 const valid=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(new Date(d+'T00:00:00Z').getTime())&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
 if(!valid(issued)||!valid(due)||due<issued)throw Error('Choose valid issue and due dates (due date must not precede issue date).');
 if(start&&!valid(start)||end&&!valid(end))throw Error('Choose valid service period dates.');
 if(start&&end&&end<start)throw Error('Service period end cannot precede start.');
}
export function invoiceTypeLabel(t:'monthly'|'one_time'){return t==='one_time'?'One-time':'Monthly'}

