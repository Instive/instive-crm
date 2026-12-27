import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {createClient} from '@supabase/supabase-js';
import {money,safeCheckout} from '../../../lib/billing';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Payment request · Instive AI',robots:{index:false,follow:false},description:'Secure invoice summary and externally hosted payment link.'};
type PublicInvoice={invoice_number:string;client_name:string;period_month:string;issued_on:string;due_on:string;amount:number;currency:string;description:string;status:string;payment_url:string;invoice_type:'monthly'|'one_time';service_start:string|null;service_end:string|null};
export default async function PaymentRequest({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token))notFound();
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)return <div className="payment-public"><div className="payment-paper"><h1>Payment request unavailable</h1><p>Please contact Instive AI.</p></div></div>;
 const supabase=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await supabase.rpc('public_payment_request',{p_token:token});
 const record=Array.isArray(data)?data[0] as PublicInvoice|undefined:undefined;
 if(error||!record)notFound();
 const checkout=safeCheckout(record.payment_url||'');
 return <div className="payment-public"><article className="payment-paper">
  <header className="payment-brand"><span className="payment-mark">I</span><span><strong>Instive AI</strong><small>Payment request</small></span></header>
  <div className="payment-public-status">{record.status==='paid'?'Payment recorded':'Awaiting payment'}</div>
  <h1>{money(record.amount,record.currency)}</h1>
  <p className="payment-lead">{record.description||'Professional services'}</p>
  <dl className="payment-facts">
   <div><dt>Bill to</dt><dd>{record.client_name}</dd></div>
   <div><dt>Invoice</dt><dd>{record.invoice_number}</dd></div>
   <div><dt>Issued</dt><dd>{record.issued_on}</dd></div>
   <div><dt>Due</dt><dd>{record.due_on}</dd></div>
   <div><dt>Payment type</dt><dd>{record.invoice_type==='one_time'?'One-time payment':'Monthly retainer'}</dd></div>
   {record.invoice_type==='monthly'&&<div><dt>Billing month</dt><dd>{record.period_month.slice(0,7)}</dd></div>}
   {(record.service_start||record.service_end)&&<div><dt>Service period</dt><dd>{record.service_start||'—'} – {record.service_end||'—'}</dd></div>}
  </dl>
  {record.status==='paid'?<p className="payment-explainer">This invoice is marked as paid in Instive AI's records.</p>:
   checkout?<><a className="payment-pay-btn" href={checkout} target="_blank" rel="noopener noreferrer">Continue to secure checkout ↗</a><p className="payment-explainer">Payment is handled by the external provider. Instive AI never requests card details on this page.</p></>:
   <p className="payment-explainer">A checkout link has not been added yet. Please contact your Instive AI representative to arrange payment.</p>}
  <footer className="payment-foot">Questions? Reply to the email or message that shared this request.</footer>
 </article></div>
}
