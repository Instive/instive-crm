-- Extend the bearer-token payment request with service timeline and invoice type.
-- Permissions remain read-only and the response contains no billing contact details.
drop function if exists public.public_payment_request(uuid);
create function public.public_payment_request(p_token uuid)
returns table(
 invoice_number text,client_name text,period_month date,issued_on date,due_on date,
 amount numeric,currency text,description text,status text,payment_url text,
 invoice_type text,service_start date,service_end date
)
language sql stable security definer set search_path='' as $$
 select i.invoice_number,c.name,i.period_month,i.issued_on,i.due_on,i.amount,i.currency,
  i.description,i.status,
  case when i.status='unpaid' then i.payment_url else '' end,
  i.invoice_type,i.service_start,i.service_end
 from public.billing_invoices i
 join public.billing_clients c on c.workspace_id=i.workspace_id and c.id=i.client_id
 where i.share_token=p_token and i.share_enabled and i.status<>'void'
 limit 1;
$$;
revoke all on function public.public_payment_request(uuid) from public,anon,authenticated;
grant execute on function public.public_payment_request(uuid) to anon,authenticated;
comment on function public.public_payment_request(uuid) is 'Token-gated read-only invoice details, includes service dates, excludes contact details and private notes.';
