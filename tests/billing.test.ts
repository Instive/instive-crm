import {test} from 'node:test';
import assert from 'node:assert/strict';
import {invoiceDates,monthStart,money,billingMonthEligibility,validateServicePeriod,invoiceTypeLabel,reminderDue,requestUrl,safeCheckout,whatsappUrl,type BillingInvoice,type BillingClient} from '../lib/billing.ts';
const client={id:'x',workspace_id:'w',name:'ACME',contact_name:'Anna',billing_email:'billing@acme.com',billing_address:'Suite 12, Main Street',phone:'+14155552671',currency:'USD',monthly_retainer:2500,one_time_amount:1800,billing_type:'monthly' as const,billing_day:28,due_days:5,start_date:'2026-10-01',end_date:null,active:true,reminder_channel:'email' as const,remind_before_days:3,default_payment_url:'',notes:'',created_at:'',updated_at:''} satisfies BillingClient;
const invoice={id:'i',workspace_id:'w',client_id:'x',period_month:'2026-12-01',invoice_number:'INS-202612-ABCD1234',issued_on:'2026-12-28',due_on:'2027-01-02',amount:2500,currency:'USD',description:'Retainer',invoice_type:'monthly' as const,service_start:'2026-12-01',service_end:'2026-12-31',status:'unpaid' as const,paid_on:null,payment_url:'',notes:'',bill_to_name:'ACME',bill_to_address:'Suite 12, Main Street',bill_to_email:'billing@acme.com',last_reminder_on:null,reminder_count:0,share_token:'abc',share_enabled:true,created_at:''} satisfies BillingInvoice;
test('monthly invoice date moves correctly across years',()=>{
 assert.equal(monthStart('2026-12'),'2026-12-01');
 assert.deepEqual(invoiceDates('2026-12',28,5),{issued_on:'2026-12-28',due_on:'2027-01-02'});
 assert.throws(()=>invoiceDates('2026-02',30,5));
 assert.throws(()=>monthStart('2026-13'));
});
test('reminders respect due window, channel, and last reminder',()=>{
 assert.equal(reminderDue(invoice,client,'2026-12-30'),true);
 assert.equal(reminderDue(invoice,client,'2026-12-29'),false);
 assert.equal(reminderDue({...invoice,last_reminder_on:'2026-12-30'},client,'2026-12-30'),false);
 assert.equal(reminderDue({...invoice,status:'paid',paid_on:'2026-12-30'},client,'2026-12-30'),false);
 assert.equal(reminderDue(invoice,{...client,reminder_channel:'none'},'2026-12-30'),false);
});
test('public request links and checkout URLs remain separate',()=>{
 assert.equal(requestUrl('https://crm.instive.ai/','abc'),'https://crm.instive.ai/pay/abc');
 assert.equal(safeCheckout('https://pay.example.com/xyz'),'https://pay.example.com/xyz');
 assert.equal(safeCheckout('javascript:alert(1)'),null);
 assert.equal(safeCheckout('http://pay.example.com/xyz'),null);
 assert.equal(whatsappUrl('+1 (415) 555-2671','Hello'),'https://wa.me/14155552671?text=Hello');
 assert.ok(money(2500,'USD').includes('2,500'));
});

test('invoice generator explains why a first-month retainer is not automatically charged',()=>{
 const future={...client,start_date:'2026-12-31',billing_day:1};
 assert.equal(billingMonthEligibility(future,'2026-12').eligible,true);
 assert.equal(billingMonthEligibility(future,'2026-12').issued,'2026-12-31');
 assert.equal(billingMonthEligibility(future,'2027-01').eligible,true);
 const existing={...client,start_date:'2026-09-01',billing_day:1};
 assert.equal(billingMonthEligibility(existing,'2026-12').eligible,true);
 assert.equal(billingMonthEligibility({...existing,active:false},'2026-12').eligible,false);
 assert.equal(billingMonthEligibility({...existing,monthly_retainer:0},'2026-12').eligible,false);
});

test('one-time clients are excluded from recurring generation',()=>{
 const once={...client,billing_type:'one_time' as const};
 assert.equal(billingMonthEligibility(once,'2026-12').eligible,false);
 assert.ok(billingMonthEligibility(once,'2026-12').reason.includes('One-time'));
 assert.equal(invoiceTypeLabel('one_time'),'One-time');
});
test('contract end date prevents monthly generation beyond engagement',()=>{
 const short={...client,end_date:'2026-11-30'};
 assert.equal(billingMonthEligibility(short,'2026-11').eligible,true);
 assert.equal(billingMonthEligibility(short,'2026-12').eligible,false);
});
test('manual invoice issue/due and service timeline are independently configurable',()=>{
 assert.doesNotThrow(()=>validateServicePeriod('2026-12-15','2027-01-20','2026-12-18','2027-02-01'));
 assert.throws(()=>validateServicePeriod('2026-12-20','2026-12-01','2026-12-18','2027-02-01'),/end/);
 assert.throws(()=>validateServicePeriod('','', '2026-12-19','2026-12-18'),/due date/);
});
