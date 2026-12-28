-- Store client invoice billing address and capture recipient data on invoice creation.
alter table public.billing_clients add column if not exists billing_address text not null default '';
alter table public.billing_invoices
 add column if not exists bill_to_name text not null default '',
 add column if not exists bill_to_address text not null default '',
 add column if not exists bill_to_email text not null default '';

update public.billing_invoices i set
 bill_to_name=c.name,bill_to_address=c.billing_address,bill_to_email=c.billing_email
from public.billing_clients c
where i.workspace_id=c.workspace_id and i.client_id=c.id and i.bill_to_name='';

create or replace function public.billing_invoice_capture_recipient()
returns trigger language plpgsql security invoker set search_path='' as $$
declare recipient record;
begin
 select c.name,c.billing_address,c.billing_email into recipient
 from public.billing_clients c where c.workspace_id=new.workspace_id and c.id=new.client_id;
 if not found then raise exception 'Billing client not found for invoice'; end if;
 if btrim(new.bill_to_name)='' then new.bill_to_name:=recipient.name; end if;
 if btrim(new.bill_to_address)='' then new.bill_to_address:=recipient.billing_address; end if;
 if btrim(new.bill_to_email)='' then new.bill_to_email:=recipient.billing_email; end if;
 return new;
end;$$;
drop trigger if exists billing_invoice_capture_recipient_before_insert on public.billing_invoices;
create trigger billing_invoice_capture_recipient_before_insert
before insert on public.billing_invoices for each row
execute function public.billing_invoice_capture_recipient();
revoke all on function public.billing_invoice_capture_recipient() from public,anon,authenticated;
