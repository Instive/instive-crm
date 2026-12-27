-- Instive client retainers and payment requests. Applied in production 2026-12-27.
-- Requires the workspace and is_member functions from 001_crm.sql.
create table public.billing_clients (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(length(btrim(name)) between 2 and 180),
 contact_name text not null default '',
 billing_email text not null default '',
 phone text not null default '',
 currency text not null default 'USD' check(currency in ('USD','GBP','EUR','INR','AUD','AED','CAD','SGD')),
 monthly_retainer numeric(12,2) not null default 0 check(monthly_retainer>=0),
 billing_day smallint not null default 1 check(billing_day between 1 and 28),
 due_days smallint not null default 7 check(due_days between 0 and 45),
 start_date date not null default current_date,
 active boolean not null default true,
 reminder_channel text not null default 'email' check(reminder_channel in ('email','whatsapp','none')),
 remind_before_days smallint not null default 3 check(remind_before_days between 0 and 14),
 default_payment_url text not null default '' check(default_payment_url='' or default_payment_url ~ '^https://[^ ]+$'),
 notes text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(workspace_id,id)
);
create unique index billing_clients_workspace_name_unique on public.billing_clients(workspace_id,lower(btrim(name)));
create index billing_clients_by_workspace on public.billing_clients(workspace_id,active,name);

create table public.billing_invoices (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 client_id uuid not null,
 period_month date not null check(extract(day from period_month)=1),
 invoice_number text not null check(length(invoice_number) between 5 and 60),
 issued_on date not null,
 due_on date not null check(due_on >= issued_on),
 amount numeric(12,2) not null check(amount >= 0),
 currency text not null check(currency in ('USD','GBP','EUR','INR','AUD','AED','CAD','SGD')),
 description text not null default '',
 status text not null default 'unpaid' check(status in ('unpaid','paid','void')),
 paid_on date,
 payment_url text not null default '' check(payment_url='' or payment_url ~ '^https://[^ ]+$'),
 notes text not null default '',
 last_reminder_on date,
 reminder_count integer not null default 0 check(reminder_count >= 0),
 share_token uuid not null unique default gen_random_uuid(),
 share_enabled boolean not null default true,
 created_at timestamptz not null default now(),
 foreign key(workspace_id,client_id) references public.billing_clients(workspace_id,id) on delete cascade,
 unique(workspace_id,id),
 unique(workspace_id,client_id,period_month),
 unique(workspace_id,invoice_number),
 check ((status='paid' and paid_on is not null) or (status<>'paid' and paid_on is null))
);
create index billing_invoices_due on public.billing_invoices(workspace_id,status,due_on);
create index billing_invoices_client on public.billing_invoices(workspace_id,client_id,period_month desc);

alter table public.billing_clients enable row level security;
alter table public.billing_invoices enable row level security;
create policy billing_clients_members on public.billing_clients for all to authenticated
 using(public.is_member(workspace_id)) with check(public.is_member(workspace_id));
create policy billing_invoices_members on public.billing_invoices for all to authenticated
 using(public.is_member(workspace_id)) with check(public.is_member(workspace_id));
grant select,insert,update,delete on public.billing_clients,public.billing_invoices to authenticated;

-- Authenticated owner-initiated monthly generation. No payment is collected.
create function public.generate_retainer_invoices(p_workspace uuid,p_period date)
returns table(invoice_id uuid,invoice_number text)
language plpgsql security invoker set search_path='' as $$
declare v_month date;
begin
 if not public.is_member(p_workspace) then
   raise exception 'Workspace not accessible' using errcode='42501';
 end if;
 if p_period is null or p_period<date '2020-01-01' or p_period>=date '2100-01-01' then
   raise exception 'Invalid billing month';
 end if;
 v_month:=date_trunc('month',p_period)::date;
 return query
  insert into public.billing_invoices
  (workspace_id,client_id,period_month,invoice_number,issued_on,due_on,amount,currency,description,payment_url)
  select c.workspace_id,c.id,v_month,
   'INS-'||to_char(v_month,'YYYYMM')||'-'||upper(substr(replace(c.id::text,'-',''),1,8)),
   make_date(extract(year from v_month)::int,extract(month from v_month)::int,c.billing_day),
   make_date(extract(year from v_month)::int,extract(month from v_month)::int,c.billing_day)+c.due_days,
   c.monthly_retainer,c.currency,'Monthly retainer · '||to_char(v_month,'Mon YYYY'),c.default_payment_url
  from public.billing_clients c
  where c.workspace_id=p_workspace and c.active and c.monthly_retainer>0
    and c.start_date<=make_date(extract(year from v_month)::int,extract(month from v_month)::int,c.billing_day)
  on conflict (workspace_id,client_id,period_month) do nothing
  returning public.billing_invoices.id,public.billing_invoices.invoice_number;
end; $$;
revoke all on function public.generate_retainer_invoices(uuid,date) from public,anon;
grant execute on function public.generate_retainer_invoices(uuid,date) to authenticated;

-- Intentionally public, read-only bearer-token invoice preview. No customer email,
-- internal notes, bank details, or workspace identifiers are exposed.
create function public.public_payment_request(p_token uuid)
returns table(invoice_number text,client_name text,period_month date,issued_on date,due_on date,amount numeric,currency text,description text,status text,payment_url text)
language sql stable security definer set search_path='' as $$
 select i.invoice_number,c.name,i.period_month,i.issued_on,i.due_on,i.amount,i.currency,i.description,i.status,
   case when i.status='unpaid' then i.payment_url else '' end
 from public.billing_invoices i
 join public.billing_clients c on c.workspace_id=i.workspace_id and c.id=i.client_id
 where i.share_token=p_token and i.share_enabled=true and i.status<>'void'
 limit 1;
$$;
revoke all on function public.public_payment_request(uuid) from public,anon,authenticated;
grant execute on function public.public_payment_request(uuid) to anon,authenticated;
comment on function public.public_payment_request(uuid) is
 'Intentional read-only public invoice preview via random UUID bearer token. Never include client email or internal notes.';
