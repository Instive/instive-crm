-- Preserve existing monthly retainers and invoices; add nonrecurring billing and explicit service timelines.
alter table public.billing_clients
  add column billing_type text not null default 'monthly',
  add column one_time_amount numeric(12,2) not null default 0,
  add column end_date date;
alter table public.billing_clients
  add constraint billing_clients_billing_type_check check(billing_type in ('monthly','one_time')),
  add constraint billing_clients_one_time_amount_check check(one_time_amount>=0),
  add constraint billing_clients_contract_dates_check check(end_date is null or end_date>=start_date);

alter table public.billing_invoices
  add column invoice_type text not null default 'monthly',
  add column service_start date,
  add column service_end date;
alter table public.billing_invoices
  add constraint billing_invoices_invoice_type_check check(invoice_type in ('monthly','one_time')),
  add constraint billing_invoices_service_dates_check check(service_start is null or service_end is null or service_start<=service_end);

-- Preserve the monthly idempotency guarantee, while permitting multiple one-time
-- invoices in the same calendar month (even alongside a recurring invoice).
alter table public.billing_invoices drop constraint billing_invoices_workspace_id_client_id_period_month_key;
create unique index billing_invoices_one_monthly_per_client
  on public.billing_invoices(workspace_id,client_id,period_month)
  where invoice_type='monthly';
create index billing_invoices_by_type_and_issue
  on public.billing_invoices(workspace_id,invoice_type,issued_on desc);

create or replace function public.generate_retainer_invoices(p_workspace uuid,p_period date)
returns table(invoice_id uuid,invoice_number text)
language plpgsql security invoker set search_path='' as $$
declare
 v_month date;
 v_last date;
begin
 if not public.is_member(p_workspace) then
   raise exception 'Workspace not accessible' using errcode='42501';
 end if;
 if p_period is null or p_period<date '2020-01-01' or p_period>=date '2100-01-01' then
   raise exception 'Invalid billing month';
 end if;
 v_month:=date_trunc('month',p_period)::date;
 v_last:=(v_month+interval '1 month - 1 day')::date;
 return query
 insert into public.billing_invoices
 (workspace_id,client_id,period_month,invoice_number,issued_on,due_on,
  amount,currency,description,payment_url,invoice_type,service_start,service_end)
 select c.workspace_id,c.id,v_month,
   'INS-'||to_char(v_month,'YYYYMM')||'-'||upper(substr(replace(c.id::text,'-',''),1,8)),
   greatest(make_date(extract(year from v_month)::int,extract(month from v_month)::int,c.billing_day),c.start_date),
   greatest(make_date(extract(year from v_month)::int,extract(month from v_month)::int,c.billing_day),c.start_date)+c.due_days,
   c.monthly_retainer,c.currency,'Monthly retainer · '||to_char(v_month,'Mon YYYY'),
   c.default_payment_url,'monthly',
   greatest(c.start_date,v_month),least(coalesce(c.end_date,v_last),v_last)
 from public.billing_clients c
 where c.workspace_id=p_workspace and c.active and c.billing_type='monthly' and c.monthly_retainer>0
  and c.start_date<=v_last
  and (c.end_date is null or c.end_date>=v_month)
  and (c.end_date is null or greatest(make_date(extract(year from v_month)::int,extract(month from v_month)::int,c.billing_day),c.start_date)<=c.end_date)
 on conflict do nothing
 returning public.billing_invoices.id,public.billing_invoices.invoice_number;
end; $$;
revoke all on function public.generate_retainer_invoices(uuid,date) from public,anon;
grant execute on function public.generate_retainer_invoices(uuid,date) to authenticated;
