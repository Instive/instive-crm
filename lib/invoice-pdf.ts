import {PDFDocument,StandardFonts,rgb,type PDFFont,type PDFPage,type RGB} from 'pdf-lib';
import type {BillingClient,BillingInvoice} from './billing.ts';

const WIDTH=595.28,HEIGHT=841.89,LEFT=48,RIGHT=547.28;
const NAVY=rgb(0.075,0.135,0.205);
const BLUE=rgb(0.105,0.192,0.280);
const GOLD=rgb(0.961,0.698,0.263);
const TEXT=rgb(0.102,0.161,0.222);
const MUTED=rgb(0.412,0.478,0.542);
const LINE=rgb(0.856,0.889,0.915);
const PALE=rgb(0.960,0.968,0.980);
const WHITE=rgb(1,1,1);

export const ISSUER={
 name:'Instive AI Technologies Pvt. Ltd.',
 address:['63, Kesar Bagh','Patiala, Punjab - 147001'],
 email:'hello@instiveai.com',
} as const;

/** WinAnsi-compatible text for embedded PDF standard fonts.
 * Replace currency and typographic characters rather than producing corrupted glyphs. */
export function invoicePdfText(value:unknown){
 const str=String(value??'').replace(/\r\n?/g,'\n').replace(/₹/g,'INR ').replace(/€/g,'EUR ').replace(/£/g,'GBP ')
  .replace(/[–—−]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/•/g,'-').replace(/\t/g,' ');
 return str.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x0A\x20-\x7E]/g,'?').trim();
}
export function invoiceMoney(amount:number,currency:string){
 const n=Number(amount);
 if(!Number.isFinite(n))throw Error('Invalid invoice total.');
 return String(currency||'').toUpperCase()+' '+new Intl.NumberFormat('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
}
function dateLabel(date:string|null|undefined){
 if(!date)return 'Not specified';
 const parsed=new Date(date+'T00:00:00Z');
 return Number.isFinite(parsed.getTime())?parsed.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}):invoicePdfText(date);
}
function draw(page:PDFPage,value:string,x:number,y:number,size:number,font:PDFFont,color:RGB=TEXT){
 page.drawText(invoicePdfText(value)||' ',{x,y,size,font,color});
}
function right(page:PDFPage,value:string,rightEdge:number,y:number,size:number,font:PDFFont,color:RGB=TEXT){
 const val=invoicePdfText(value);draw(page,val,rightEdge-font.widthOfTextAtSize(val,size),y,size,font,color);
}
export function wrapInvoiceText(value:string,font:PDFFont,size:number,maxWidth:number):string[]{
 const safe=invoicePdfText(value);
 const paragraphs=safe.split('\n'),output:string[]=[];
 for(const paragraph of paragraphs){
  if(!paragraph.trim()){output.push('');continue}
  let line='';
  for(const word of paragraph.split(/\s+/)){
   const candidate=line?line+' '+word:word;
   if(font.widthOfTextAtSize(candidate,size)<=maxWidth){line=candidate;continue}
   if(line){output.push(line);line=''}
   if(font.widthOfTextAtSize(word,size)<=maxWidth){line=word;continue}
   let segment='';
   for(const ch of word){
    if(segment&&font.widthOfTextAtSize(segment+ch,size)>maxWidth){output.push(segment);segment=''}
    segment+=ch;
   }
   line=segment;
  }
  if(line)output.push(line);
 }
 return output.length?output:[''];
}
function paragraph(page:PDFPage,content:string,x:number,start:number,width:number,font:PDFFont,size=10,leading=16,color:RGB=TEXT){
 const lines=wrapInvoiceText(content,font,size,width);
 let y=start;
 for(const line of lines){if(line)draw(page,line,x,y,size,font,color);y-=leading}
 return y;
}
function footer(page:PDFPage,number:number,font:PDFFont,bold:PDFFont){
 page.drawLine({start:{x:LEFT,y:66},end:{x:RIGHT,y:66},thickness:1,color:LINE});
 draw(page,'Thank you for your business.',LEFT,46,10,bold,TEXT);
 draw(page,'Questions? '+ISSUER.email,LEFT,31,8.5,font,MUTED);
 right(page,'PAGE '+number,RIGHT,37,8,bold,MUTED);
}
function continuedPage(doc:PDFDocument,font:PDFFont,bold:PDFFont,number:number){
 const page=doc.addPage([WIDTH,HEIGHT]);
 page.drawRectangle({x:0,y:HEIGHT-99,width:WIDTH,height:99,color:NAVY});
 draw(page,'INVOICE / CONTINUED',LEFT,HEIGHT-62,19,bold,WHITE);
 draw(page,'SERVICE DESCRIPTION',LEFT,HEIGHT-130,9,bold,MUTED);
 footer(page,number,font,bold);
 return page;
}

/** Creates a finished A4 invoice client-side. Existing bill-to snapshots
 * take priority so later client-profile edits do not silently rewrite invoices. */
export async function createInvoicePdf(invoice:BillingInvoice,client:BillingClient):Promise<Uint8Array>{
 if(!invoice?.invoice_number||!client?.name)throw Error('Invoice and billing client are required.');
 const doc=await PDFDocument.create();
 doc.setTitle('Invoice '+invoicePdfText(invoice.invoice_number));
 doc.setAuthor(ISSUER.name);
 doc.setSubject('Professional services invoice');
 doc.setCreator('Instive CRM');
 const normal=await doc.embedFont(StandardFonts.Helvetica);
 const bold=await doc.embedFont(StandardFonts.HelveticaBold);
 let page=doc.addPage([WIDTH,HEIGHT]);
 const line=(x1:number,y1:number,x2:number,y2:number,color=LINE,thickness=1)=>page.drawLine({start:{x:x1,y:y1},end:{x:x2,y:y2},color,thickness});
 // Brand header.
 page.drawRectangle({x:0,y:HEIGHT-171,width:WIDTH,height:171,color:NAVY});
 page.drawRectangle({x:LEFT,y:HEIGHT-73,width:32,height:32,color:GOLD});
 draw(page,'I',LEFT+10,HEIGHT-65,23,bold,NAVY);
 draw(page,'INSTIVE',LEFT+44,HEIGHT-56,18,bold,WHITE);
 draw(page,'AI TECHNOLOGIES',LEFT+45,HEIGHT-73,8.5,normal,rgb(.72,.81,.89));
 draw(page,'INVOICE',LEFT,HEIGHT-126,30,bold,WHITE);
 draw(page,'Professional services',LEFT,HEIGHT-149,10,normal,rgb(.73,.82,.90));
 const status=(invoice.status==='paid'?'PAID':invoice.status==='void'?'VOID':'PAYMENT DUE');
 right(page,status,RIGHT,HEIGHT-128,10,bold,invoice.status==='paid'?GOLD:WHITE);
 // Metadata row.
 draw(page,'INVOICE NUMBER',LEFT,HEIGHT-208,9,bold,MUTED);
 draw(page,invoice.invoice_number,LEFT,HEIGHT-232,12,bold,TEXT);
 draw(page,'ISSUE DATE',244,HEIGHT-208,9,bold,MUTED);
 draw(page,dateLabel(invoice.issued_on),244,HEIGHT-232,11,bold,TEXT);
 draw(page,'DUE DATE',405,HEIGHT-208,9,bold,MUTED);
 draw(page,dateLabel(invoice.due_on),405,HEIGHT-232,11,bold,TEXT);
 line(LEFT,HEIGHT-252,RIGHT,HEIGHT-252);
 // Billed by and billed to blocks.
 const fromY=HEIGHT-290;
 draw(page,'FROM',LEFT,fromY,9,bold,BLUE);
 draw(page,ISSUER.name,LEFT,fromY-25,11.5,bold,TEXT);
 let fromLine=fromY-48;
 for(const addressLine of ISSUER.address){draw(page,addressLine,LEFT,fromLine,10,normal,MUTED);fromLine-=16}
 draw(page,ISSUER.email,LEFT,fromLine,10,normal,BLUE);
 const toX=305,toWidth=RIGHT-toX;
 draw(page,'BILL TO',toX,fromY,9,bold,BLUE);
 const name=invoice.bill_to_name?.trim()||client.name;
 let toY=paragraph(page,name,toX,fromY-25,toWidth,bold,11.5,16,TEXT)-9;
 const address=invoice.bill_to_address?.trim()||client.billing_address?.trim()||'Billing address not provided';
 toY=paragraph(page,address,toX,toY,toWidth,normal,9.5,14,MUTED)-4;
 const billingEmail=invoice.bill_to_email?.trim()||client.billing_email?.trim();
 if(billingEmail)toY=paragraph(page,billingEmail,toX,toY,toWidth,normal,9.5,14,BLUE);
 const headerY=Math.min(HEIGHT-424,Math.min(fromLine-43,toY-28));
 // Services details table.
 page.drawRectangle({x:LEFT,y:headerY-13,width:RIGHT-LEFT,height:35,color:PALE});
 draw(page,'DESCRIPTION',LEFT+15,headerY,9,bold,MUTED);
 right(page,'AMOUNT',RIGHT-15,headerY,9,bold,MUTED);
 let y=headerY-43;
 const desc=invoice.description?.trim()|| (invoice.invoice_type==='one_time'?'One-time professional services':'Monthly professional services retainer');
 const service=invoice.service_start||invoice.service_end
  ?'Service period: '+dateLabel(invoice.service_start)+' - '+dateLabel(invoice.service_end)
  :'Billing period: '+dateLabel(invoice.period_month);
 const detailLines=[
 ...wrapInvoiceText(desc,normal,10.5,333),
 '',
 ...wrapInvoiceText(service,normal,9,333)
 ];
 const total=invoiceMoney(Number(invoice.amount),invoice.currency);
 let n=1;
 right(page,total,RIGHT-15,y,10.5,bold,TEXT);
 for(const item of detailLines){
  if(y<205){
   page=continuedPage(doc,normal,bold,++n);
   y=HEIGHT-164;
  }
  if(item)draw(page,item,LEFT+15,y,item.startsWith('Service period:')||item.startsWith('Billing period:')?9:10.5,normal,item.startsWith('Service period:')||item.startsWith('Billing period:')?MUTED:TEXT);
  y-=16;
 }
 // Totals are on the last page (and never collide with the footer).
 if(y<173){page=continuedPage(doc,normal,bold,++n);y=HEIGHT-180}
 line(LEFT,y,RIGHT,y);
 y-=34;
 draw(page,'Subtotal',322,y,10,normal,MUTED);
 right(page,total,RIGHT-14,y,11,bold,TEXT);
 y-=17;
 page.drawRectangle({x:300,y:y-69,width:RIGHT-300,height:65,color:rgb(.948,.968,.977)});
 page.drawRectangle({x:300,y:y-69,width:3,height:65,color:GOLD});
 draw(page,'TOTAL DUE',316,y-27,10,bold,NAVY);
 right(page,total,RIGHT-14,y-27,15,bold,NAVY);
 const noteY=Math.max(102,y-108);
 draw(page,'PAYMENT INFORMATION',LEFT,noteY,9,bold,BLUE);
 paragraph(page,'Payment can be made using the payment request link provided by Instive AI. Please quote the invoice number with your payment.',LEFT,noteY-19,470,normal,9,14,MUTED);
 for(const [index,p] of doc.getPages().entries())footer(p,index+1,normal,bold);
 return doc.save({useObjectStreams:false});
}
