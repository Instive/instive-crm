-- Internal, server-only scheduled owner billing operations.
create or replace function public.generate_due_retainer_invoices(p_workspace uuid,p_today date)
returns table(invoice_id uuid,invoice_number text)
language plpgsql security invoker set search_path='' as $$
declare v_month date;v_month_end date;
begin
 if p_today is null or p_today<date '2020-01-01' or p_today>=date '2100-01-01' then raise exception 'Invalid billing date'; end if;
 if p_workspace is null then raise exception 'Workspace is required'; end if;
 v_month:=date_trunc('month',p_today)::date;
 v_month_end:=(v_month+interval '1 month - 1 day')::date;
 return query
 insert into public.billing_invoices
 (workspace_id,client_id,period_month,invoice_number,issued_on,due_on,amount,currency,description,payment_url,invoice_type,service_start,service_end)
 select c.workspace_id,c.id,v_month,
  'INS-'||to_char(v_month,'YYYYMM')||'-'||upper(substr(replace(c.id::text,'-',''),1,8)),
  p_today,p_today+c.due_days,c.monthly_retainer,c.currency,
  'Monthly retainer · '||to_char(v_month,'Mon YYYY'),c.default_payment_url,
  'monthly',greatest(c.start_date,v_month),least(coalesce(c.end_date,v_month_end),v_month_end)
 from public.billing_clients c
 where c.workspace_id=p_workspace and c.active and c.billing_type='monthly' and c.monthly_retainer>0
  and c.start_date<=p_today and (c.end_date is null or c.end_date>=p_today)
  and greatest(make_date(extract(year from v_month)::int,extract(month from v_month)::int,c.billing_day),c.start_date)<=p_today
 on conflict do nothing returning public.billing_invoices.id,public.billing_invoices.invoice_number;
end;$$;
revoke all on function public.generate_due_retainer_invoices(uuid,date) from public,anon,authenticated;
grant execute on function public.generate_due_retainer_invoices(uuid,date) to service_role;

create table public.billing_owner_digest_deliveries(
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 digest_date date not null,
 provider_message_id text not null,
 created_at timestamptz not null default now(),
 primary key(workspace_id,digest_date)
);
alter table public.billing_owner_digest_deliveries enable row level security;
revoke all on public.billing_owner_digest_deliveries from anon,authenticated;
grant select,insert on public.billing_owner_digest_deliveries to service_role;
