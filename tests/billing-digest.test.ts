import {test} from 'node:test';import assert from 'node:assert/strict';
import {dayInKolkata,pendingOwnerReminders,ownerBillingDigest} from '../lib/billing-digest.ts';
import type {BillingClient,BillingInvoice} from '../lib/billing.ts';
const c:BillingClient={id:'client',workspace_id:'w',name:'Foo Services',contact_name:'',billing_email:'',billing_address:'',phone:'',currency:'INR',monthly_retainer:10000,one_time_amount:0,billing_type:'monthly',billing_day:1,due_days:7,start_date:'2026-09-01',end_date:null,active:true,reminder_channel:'none',remind_before_days:3,default_payment_url:'',notes:'',created_at:'',updated_at:''};
const i:BillingInvoice={id:'invoice',workspace_id:'w',client_id:'client',period_month:'2027-01-01',invoice_number:'INS-202701-AA55',issued_on:'2027-01-01',due_on:'2027-01-08',amount:10000,currency:'INR',description:'Retainer',invoice_type:'monthly',service_start:'2027-01-01',service_end:'2027-01-31',status:'unpaid',paid_on:null,payment_url:'',notes:'',bill_to_name:'Foo Services',bill_to_address:'',bill_to_email:'',last_reminder_on:null,reminder_count:0,share_token:'random',share_enabled:true,created_at:''};
test('the cron date is in IST even when server time is UTC',()=>{
 assert.equal(dayInKolkata(new Date('2026-12-28T03:30:00.000Z')),'2026-12-28');
 assert.equal(dayInKolkata(new Date('2026-12-31T20:00:00.000Z')),'2027-01-01');
});
test('owner reminders include overdue payments even for clients with no outbound channel',()=>{
 assert.equal(pendingOwnerReminders([c],[i],'2027-01-04').length,0);
 assert.equal(pendingOwnerReminders([c],[i],'2027-01-05').length,1);
 assert.equal(pendingOwnerReminders([c],[i],'2027-01-15').length,1);
 assert.equal(pendingOwnerReminders([c],[{...i,status:'paid',paid_on:'2027-01-07'}],'2027-01-15').length,0);
 assert.equal(pendingOwnerReminders([c],[{...i,status:'void'}],'2027-01-15').length,0);
});
test('owner email is concise and escapes untrusted client names',()=>{
 const record=pendingOwnerReminders([{...c,name:'<Acme & Co>'}],[i],'2027-01-06')[0];
 const email=ownerBillingDigest('2027-01-06',[],[record],'https://instive-crm.vercel.app');
 assert.equal(email.subject,'Instive billing · 2027-01-06 · 0 new / 1 due');
 assert.ok(email.html.includes('&lt;Acme &amp; Co&gt;'));
 assert.ok(!email.html.includes('<Acme & Co>'));
 assert.ok(email.text.includes('Client reminders are NOT sent'));
});
