-- rls_security.sql
-- Security & RLS verification suite for Cement Decorative Design.
-- Wrapped in BEGIN ... ROLLBACK so running it leaves zero test data behind.
-- Raises an exception immediately if any security check fails.

begin;

do $$
declare
  v_admin_id uuid := gen_random_uuid();
  v_user_a_id uuid := gen_random_uuid();
  v_user_b_id uuid := gen_random_uuid();
  v_user_c_id uuid := gen_random_uuid();
  v_cat_id uuid;
  v_img_id uuid;
  v_comment_id uuid;
  v_count bigint;
  v_role text;
  v_display text;
  v_tags text[];
  v_cols text[];
begin
  -- 1. Verify 5 default categories were seeded
  select count(*) into v_count from public.categories;
  if v_count < 5 then
    raise exception 'Expected at least 5 seeded categories, got %', v_count;
  end if;

  select id into v_cat_id from public.categories where slug = 'ceiling-design';
  if v_cat_id is null then
    raise exception 'Missing seeded category ceiling-design';
  end if;

  -- 2. Verify public_comments exposes ONLY non-PII columns
  select array_agg(column_name order by ordinal_position)
    into v_cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'public_comments';

  if v_cols <> array['id', 'image_id', 'display_name', 'body', 'created_at'] then
    raise exception 'Unexpected public_comments columns: %', v_cols;
  end if;

  -- 3. Create synthetic users in auth.users and verify signup trigger
  insert into auth.users (id, email, raw_user_meta_data, aud, role)
  values
    (v_admin_id, 'admin-test@example.com', '{"full_name":"Luffy Admin"}'::jsonb, 'authenticated', 'authenticated'),
    (v_user_a_id, 'usera-test@example.com', '{"full_name":"Test User A"}'::jsonb, 'authenticated', 'authenticated'),
    (v_user_b_id, 'userb-test@example.com', '{}'::jsonb, 'authenticated', 'authenticated'),
    (v_user_c_id, 'userc-test@example.com', '{"full_name":"leak@example.com"}'::jsonb, 'authenticated', 'authenticated');

  select role, display_name into v_role, v_display from public.profiles where id = v_user_a_id;
  if v_role <> 'user' or v_display <> 'Test User A' then
    raise exception 'Unexpected profile A values: role=%, display_name=%', v_role, v_display;
  end if;

  select display_name into v_display from public.profiles where id = v_user_b_id;
  if v_display <> 'Guest' then
    raise exception 'Expected fallback Guest for empty metadata, got %', v_display;
  end if;

  select display_name into v_display from public.profiles where id = v_user_c_id;
  if v_display <> 'Guest' then
    raise exception 'Expected fallback Guest when metadata looks like email, got %', v_display;
  end if;

  -- SQL Editor / postgres role promotion must succeed
  update public.profiles set role = 'admin' where id = v_admin_id;
  select role into v_role from public.profiles where id = v_admin_id;
  if v_role <> 'admin' then
    raise exception 'Expected postgres role update to promote admin';
  end if;

  -- 4. Admin inserts image, ensures comments start enabled in test txn, and verifies lowercase tag normalization
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  update public.site_settings set comments_enabled = true where id = 1;

  insert into public.images (cloudinary_public_id, width, height, title, description, category_id, tags)
  values ('cement-designs/test-ceiling-1', 1200, 1600, 'Lotus Medallion', 'Handcrafted ceiling', v_cat_id, array['Ceiling', ' Floral ', 'ceiling'])
  returning id, tags into v_img_id, v_tags;

  if v_tags <> array['ceiling', 'floral'] then
    raise exception 'Expected normalized lowercase tags {ceiling,floral}, got %', v_tags;
  end if;

  -- 5. Normal user A actions & security boundaries
  perform set_config('request.jwt.claim.sub', v_user_a_id::text, true);

  -- Cannot read user B's profile
  select count(*) into v_count from public.profiles where id = v_user_b_id;
  if v_count <> 0 then
    raise exception 'User A could read User B profile!';
  end if;

  -- Cannot escalate own role
  begin
    update public.profiles set role = 'admin' where id = v_user_a_id;
    raise exception 'User A was allowed to change own role!';
  exception when insufficient_privilege then
    null;
  end;

  -- Cannot write catalog tables
  begin
    insert into public.categories (name, slug, sort_order) values ('Hack', 'hack', 99);
    raise exception 'User A was allowed to insert category!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.images (cloudinary_public_id, width, height, category_id)
    values ('cement-designs/hack', 100, 100, v_cat_id);
    raise exception 'User A was allowed to insert image!';
  exception when insufficient_privilege then
    null;
  end;

  -- Can favorite own, cannot favorite for User B
  insert into public.favorites (user_id, image_id) values (v_user_a_id, v_img_id);
  begin
    insert into public.favorites (user_id, image_id) values (v_user_b_id, v_img_id);
    raise exception 'User A inserted favorite for User B!';
  exception when insufficient_privilege then
    null;
  end;

  -- Valid comment succeeds; empty & over-length fail
  insert into public.comments (image_id, user_id, body)
  values (v_img_id, v_user_a_id, 'Beautiful work!')
  returning id into v_comment_id;

  begin
    insert into public.comments (image_id, user_id, body) values (v_img_id, v_user_a_id, '   ');
    raise exception 'Blank comment was allowed!';
  exception when check_violation then
    null;
  end;

  begin
    insert into public.comments (image_id, user_id, body) values (v_img_id, v_user_a_id, repeat('x', 501));
    raise exception 'Over-length comment (>500) was allowed!';
  exception when check_violation then
    null;
  end;

  -- Valid feedback succeeds; over-length fails; user cannot read feedback
  insert into public.feedback (user_id, message) values (v_user_a_id, 'Great portfolio!');

  begin
    insert into public.feedback (user_id, message) values (v_user_a_id, repeat('y', 1001));
    raise exception 'Over-length feedback (>1000) was allowed!';
  exception when check_violation then
    null;
  end;

  select count(*) into v_count from public.feedback;
  if v_count <> 0 then
    raise exception 'Normal user A could read feedback table!';
  end if;

  -- 6. Normal user B cannot read/update/delete User A's comment
  perform set_config('request.jwt.claim.sub', v_user_b_id::text, true);

  select count(*) into v_count from public.comments where id = v_comment_id;
  if v_count <> 0 then
    raise exception 'User B could read User A private comment row!';
  end if;

  update public.comments set body = 'Tampered' where id = v_comment_id;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'User B updated User A comment!';
  end if;

  delete from public.comments where id = v_comment_id;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'User B deleted User A comment!';
  end if;

  -- 7. Anon role checks
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  set local role anon;

  -- Anon can read catalog, public_comments, and get_site_stats()
  select count(*) into v_count from public.images where id = v_img_id;
  if v_count <> 1 then
    raise exception 'Anon could not read public images!';
  end if;

  select count(*) into v_count from public.public_comments where id = v_comment_id;
  if v_count <> 1 then
    raise exception 'Anon could not read public_comments!';
  end if;

  select total_designs into v_count from public.get_site_stats();
  if v_count < 1 then
    raise exception 'get_site_stats() failed for anon!';
  end if;

  -- Anon blocked from private tables & writes
  begin
    perform * from public.profiles limit 1;
    raise exception 'Anon could read profiles!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform * from public.feedback limit 1;
    raise exception 'Anon could read feedback!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform * from public.comments limit 1;
    raise exception 'Anon could read raw comments table!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.feedback (user_id, message) values (v_user_a_id, 'Anon spam');
    raise exception 'Anon could insert feedback!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.comments (image_id, user_id, body) values (v_img_id, v_user_a_id, 'Anon spam');
    raise exception 'Anon could insert comment!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    delete from public.public_comments where id = v_comment_id;
    raise exception 'Anon could delete via public_comments!';
  exception when insufficient_privilege or object_not_in_prerequisite_state or feature_not_supported or read_only_sql_transaction then
    null;
  end;

  -- 8. Admin can read feedback, toggle site_settings.comments_enabled, and delete any comment
  reset role;
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  select count(*) into v_count from public.feedback where user_id = v_user_a_id;
  if v_count <> 1 then
    raise exception 'Admin could not read feedback!';
  end if;

  -- Normal user cannot modify site_settings
  perform set_config('request.jwt.claim.sub', v_user_a_id::text, true);
  update public.site_settings set comments_enabled = false where id = 1;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'Normal user was allowed to update site_settings!';
  end if;

  -- Admin disables comments globally
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  update public.site_settings set comments_enabled = false where id = 1;

  -- Normal user cannot insert comment while comments_enabled = false
  perform set_config('request.jwt.claim.sub', v_user_a_id::text, true);
  begin
    insert into public.comments (image_id, user_id, body) values (v_img_id, v_user_a_id, 'Blocked comment');
    raise exception 'User A inserted comment while comments_enabled = false!';
  exception when insufficient_privilege then
    null;
  end;

  -- Anon sees 0 rows in public_comments while comments_enabled = false
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  set local role anon;

  select count(*) into v_count from public.public_comments where id = v_comment_id;
  if v_count <> 0 then
    raise exception 'Anon still saw public_comments while comments_enabled = false!';
  end if;

  -- Admin restores comments_enabled = true and can delete user comment
  reset role;
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  update public.site_settings set comments_enabled = true where id = 1;

  delete from public.comments where id = v_comment_id;
  get diagnostics v_count = row_count;
  if v_count <> 1 then
    raise exception 'Admin could not delete user comment!';
  end if;

  reset role;
  raise notice 'ALL PHASE 2 RLS & SECURITY CHECKS PASSED!';
end $$;

rollback;
