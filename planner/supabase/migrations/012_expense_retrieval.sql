-- Run in a single transaction. Keep the index outside PostgREST's exposed schemas.
create extension if not exists vector with schema extensions;
create schema expense_search;
revoke all on schema expense_search from public, anon, authenticated;
grant usage on schema expense_search to authenticated;

create function expense_search.words(input text) returns text[]
language sql immutable set search_path = '' as $$
  select array(select distinct word
    from regexp_split_to_table(regexp_replace(lower(input), '[^[:alnum:][:space:]]', '', 'g'), '\s+') word
    where word <> '' and word <> all(string_to_array(
      'i my the a an this last month week and or on much how what why spent spend spending expenses for me about did was is to of in compare show find',' ')))
$$;

-- Version 1 of the same domain concepts as retrieval.ts. No remote embedding calls.
create function expense_search.concepts(words text[]) returns extensions.vector
language sql immutable set search_path = '' as $$
  select array(select case when words && string_to_array(group_words,' ') then 0.9 else 0 end
    from unnest(array[
      'commute ride transport bus metro taxi cab uber ola auto train petrol fuel',
      'groceries grocery milk bread vegetables fruit rice supermarket',
      'dining restaurant lunch dinner breakfast takeaway delivery swiggy zomato',
      'cafe coffee latte espresso cappuccino mocha starbucks',
      'tea chai',
      'medical doctor health medicine pharmacy hospital',
      'recurring subscription subscriptions netflix spotify streaming',
      'education tuition books school college',
      'want wants optional discretionary treats',
      'need needs essential essentials necessary'
    ]) with ordinality as groups(group_words,n) order by n)::real[]::extensions.vector
$$;

create table expense_search.documents (
  expense_id uuid primary key references public.expenses(id) on delete cascade on update cascade,
  user_id uuid not null,
  words text[] not null,
  embedding extensions.vector(10) not null
);
alter table expense_search.documents enable row level security;
revoke all on expense_search.documents from public, anon, authenticated;
grant select on expense_search.documents to authenticated;
create policy read_own_documents on expense_search.documents for select to authenticated
  using (user_id = (select auth.uid()));

create function expense_search.refresh_document() returns trigger
language plpgsql security definer set search_path = '' as $$
declare tokens text[];
begin
  if new.deleted_at is not null then
    delete from expense_search.documents where expense_id = new.id;
    return new;
  end if;
  tokens := expense_search.words(new.description || ' ' || left(coalesce(new.note,''),512));
  insert into expense_search.documents values (new.id,new.user_id,tokens,expense_search.concepts(tokens))
    on conflict (expense_id) do update set user_id=excluded.user_id, words=excluded.words, embedding=excluded.embedding;
  return new;
end $$;
revoke all on function expense_search.refresh_document() from public, anon, authenticated;

create trigger index_expense_insert after insert on public.expenses
  for each row when (new.deleted_at is null) execute function expense_search.refresh_document();
create trigger index_expense_change after update on public.expenses for each row
  when (row(old.description,left(old.note,512),old.user_id,old.deleted_at)
    is distinct from row(new.description,left(new.note,512),new.user_id,new.deleted_at))
  execute function expense_search.refresh_document();

with source as materialized (
  select id,user_id,expense_search.words(description || ' ' || left(coalesce(note,''),512)) tokens
  from public.expenses where deleted_at is null
)
insert into expense_search.documents select id,user_id,tokens,expense_search.concepts(tokens) from source;

-- Exact scan of the owner's filtered period. No approximate global ANN prefilter.
-- Never use a similarity cutoff to exclude rows needed for financial aggregation.
create function public.expense_evidence(
  first_day date, last_day date, scope_category text, search_text text, item_only boolean, min_score float
) returns table(id uuid,description text,amount numeric,category text,expense_date date,kind text,kind_source text,similarity float)
language sql stable security invoker set search_path = '' as $$
  with q as materialized (
    select w,expense_search.concepts(w) v from (select expense_search.words(left(search_text,512)) w) s
  ), scored as (
    select e.id,e.description,e.amount,e.category,e.expense_date,e.kind,e.kind_source,
      coalesce((
        (select count(*) from unnest(q.w) word where word=any(d.words))
        - (q.v operator(extensions.<#>) d.embedding)
      ) / nullif(sqrt((cardinality(q.w) - (q.v operator(extensions.<#>) q.v)) *
          (cardinality(d.words) - (d.embedding operator(extensions.<#>) d.embedding))),0),0) score
    from public.expenses e
    left join expense_search.documents d on d.expense_id=e.id and d.user_id=e.user_id
    cross join q
    where e.user_id=(select auth.uid()) and e.deleted_at is null and last_day-first_day between 0 and 365
      and e.expense_date between first_day and last_day and (scope_category is null or e.category=scope_category)
  )
  select * from scored where not item_only or score>=greatest(0.01,min_score)
    or octet_length(description)<>length(description)
    or trim(regexp_replace(regexp_replace(lower(description),'[^[:alnum:][:space:]]','','g'),'\s+',' ','g'))=search_text
  order by expense_date,id
$$;
revoke all on function public.expense_evidence(date,date,text,text,boolean,float) from public,anon;
grant execute on function public.expense_evidence(date,date,text,text,boolean,float) to authenticated;
