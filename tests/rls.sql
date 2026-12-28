\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@x.com'),('00000000-0000-0000-0000-00000000000b','b@x.com');
create function public.must_fail(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'SHOULD HAVE FAILED: %', q;
end $$;
create function public.check(ok boolean, name text) returns void language plpgsql as $$
begin if not coalesce(ok,false) then raise exception 'CHECK FAILED: %', name; end if; raise notice 'PASS %', name; end $$;

select public.check((select count(*) from profiles) = 2, 'profile trigger');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into meetings (id,title,status) values ('10000000-0000-0000-0000-000000000001','m','live');
insert into tasks (meeting_id,agent_key,title,command,status) values ('10000000-0000-0000-0000-000000000001','editor','t','c','queued');
insert into memory (content) values ('secret of A');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.check((select count(*) from memory)=0 and (select count(*) from tasks)=0 and (select count(*) from profiles)=1, 'B cannot read A');
update memory set content='hacked'; delete from tasks;
select public.must_fail($q$insert into tasks (meeting_id,agent_key,title,command,status) values ('10000000-0000-0000-0000-000000000001','editor','t','c','queued')$q$);
select public.must_fail($q$insert into memory (user_id,content) values ('00000000-0000-0000-0000-00000000000a','x')$q$);
select public.must_fail($q$update profiles set email='a@x.com'$q$);
select public.must_fail($q$insert into usage_counters values (auth.uid(), current_date, 'ai', -100)$q$);
select public.must_fail($q$select bump_usage(auth.uid(),'ai',1000)$q$);
select public.check(true, 'B cannot write into A, edit profile, or touch usage');
set role anon;
select public.must_fail($q$select * from memory$q$);
select public.check(true, 'anon has no access');
reset role; reset request.jwt.claim.sub;
select public.check((select content from memory)='secret of A' and (select count(*) from tasks)=1, 'A data untouched');
set role service_role;
select public.check(bump_usage('00000000-0000-0000-0000-00000000000a','ai',2), 'usage 1');
select public.check(bump_usage('00000000-0000-0000-0000-00000000000a','ai',2), 'usage 2');
select public.check(not bump_usage('00000000-0000-0000-0000-00000000000a','ai',2), 'limit blocks 3rd');
select public.check(not bump_usage('00000000-0000-0000-0000-00000000000a','image',0), 'zero limit blocks');
