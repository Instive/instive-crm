import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {createInvoicePdf,invoicePdfText,invoiceMoney,ISSUER,billingAddressForPdf} from '../lib/invoice-pdf.ts';
import type {BillingClient,BillingInvoice} from '../lib/billing.ts';
const client:BillingClient={
 id:'client',workspace_id:'ws',name:'Quiet Space Studio',contact_name:'Nishtha',
 billing_email:'accounts@quietspace.example',billing_address:'Level 1, 45 Business Road\nBengaluru, Karnataka 560001',
 phone:'',currency:'INR',monthly_retainer:10000,one_time_amount:0,billing_type:'monthly',
 billing_day:1,due_days:7,start_date:'2026-12-01',end_date:null,active:true,
 reminder_channel:'email',remind_before_days:3,default_payment_url:'',notes:'',created_at:'',updated_at:''
};
const invoice:BillingInvoice={
 id:'invoice',workspace_id:'ws',client_id:'client',period_month:'2026-12-01',
 invoice_number:'INS-202612-TEST2026',issued_on:'2026-12-01',due_on:'2026-12-08',
 amount:10000,currency:'INR',description:'Website design and development - December retainer',
 invoice_type:'monthly',service_start:'2026-12-01',service_end:'2026-12-31',
 status:'unpaid',paid_on:null,payment_url:'',notes:'',
 bill_to_name:'Quiet Space Studio',bill_to_address:'Level 1, 45 Business Road\nBengaluru, Karnataka 560001',
 bill_to_email:'accounts@quietspace.example',
 last_reminder_on:null,reminder_count:0,share_token:'a',share_enabled:true,created_at:''
};
test('professional PDF is valid and A4 with metadata',async()=>{
 const bytes=await createInvoicePdf(invoice,client);
 assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');
 const doc=await PDFDocument.load(bytes);
 assert.equal(doc.getPageCount(),1);
 assert.equal(doc.getTitle(),'Invoice INS-202612-TEST2026');
 const {width,height}=doc.getPage(0).getSize();
 assert.ok(Math.abs(width-595.28)<1);
 assert.ok(Math.abs(height-841.89)<1);
});
test('invoice PDF accepts long descriptions and preserves all detail pages',async()=>{
 const bytes=await createInvoicePdf({...invoice,description:'Custom integration services. '.repeat(160)},client);
 const doc=await PDFDocument.load(bytes);
 assert.ok(doc.getPageCount()>1);
});
test('typographic invoice strings and rupee signs are printable',()=>{
 assert.equal(invoicePdfText('₹10,000 — A “retainer”'),'INR 10,000 - A "retainer"');
 assert.equal(invoiceMoney(10000,'INR'),'INR 10,000.00');
 assert.ok(ISSUER.name.includes('Instive'));
});

test('saved invoice middle dot renders as a dash, never as a question mark',()=>{
 assert.equal(invoicePdfText('Monthly retainer · 2026-12'),'Monthly retainer - 2026-12');
 assert.equal(invoicePdfText('Monthly retainer • 2026-12'),'Monthly retainer - 2026-12');
});
test('missing billing address is omitted rather than replaced by placeholder text',async()=>{
 const withoutAddress={...client,billing_address:''};
 const withoutSnapshot={...invoice,bill_to_address:''};
 assert.equal(billingAddressForPdf(withoutSnapshot,withoutAddress),'');
 const bytes=await createInvoicePdf(withoutSnapshot,withoutAddress);
 assert.ok(bytes.length>500);
});
