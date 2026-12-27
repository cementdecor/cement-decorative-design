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
  v_v2_img_id uuid;
  v_v2_img_2_id uuid;
  v_comment_id uuid;
  v_slide_ids uuid[];
  v_slide_1_id uuid;
  v_slide_2_id uuid;
  v_deleted_pub text;
  v_primary_pub text;
  v_hero_slot uuid;
  v_count bigint;
  v_role text;
  v_display text;
  v_tags text[];
  v_cols text[];
  v_idx integer;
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

  -- -------------------------------------------------------------------------
  -- 9. Phase V2.1 security & integrity checks (003_v2_hero_multi_images_inquiries.sql)
  -- -------------------------------------------------------------------------

  -- Admin creates multi-image design atomically via RPC
  select public.create_design_with_slides(
    'V2 Multi Slide Design',
    'Testing multi-image slides',
    v_cat_id,
    array['Relief', 'Classic'],
    true,
    '[
      {"cloudinary_public_id":"cement-designs/v2-test-1","width":1200,"height":900},
      {"cloudinary_public_id":"cement-designs/v2-test-2","width":900,"height":1200}
    ]'::jsonb
  ) into v_v2_img_id;

  select public.create_design_with_slides(
    'V2 Second Design',
    'Testing hero distinctness',
    v_cat_id,
    array['Modern'],
    false,
    '[{"cloudinary_public_id":"cement-designs/v2-test-single","width":800,"height":800}]'::jsonb
  ) into v_v2_img_2_id;

  select array_agg(id order by sort_order asc)
    into v_slide_ids
  from public.design_images
  where image_id = v_v2_img_id;

  if array_length(v_slide_ids, 1) <> 2 then
    raise exception 'Expected 2 slides for v2 design, got %', array_length(v_slide_ids, 1);
  end if;

  v_slide_1_id := v_slide_ids[1];
  v_slide_2_id := v_slide_ids[2];

  -- Reject duplicate non-null hero slot IDs
  begin
    update public.site_settings
    set hero_image_1_id = v_v2_img_id,
        hero_image_2_id = v_v2_img_id
    where id = 1;
    raise exception 'Duplicate hero slot IDs were allowed!';
  exception when check_violation then
    null;
  end;

  -- Valid hero assignment succeeds
  update public.site_settings
  set hero_image_1_id = v_v2_img_id,
      hero_image_2_id = v_v2_img_2_id,
      hero_image_3_id = null
  where id = 1;

  -- reorder_design_slides rejects partial & duplicate ID lists
  begin
    perform public.reorder_design_slides(v_v2_img_id, array[v_slide_1_id]);
    raise exception 'Partial slide ID list was accepted by reorder_design_slides!';
  exception when invalid_parameter_value then
    null;
  end;

  begin
    perform public.reorder_design_slides(v_v2_img_id, array[v_slide_1_id, v_slide_1_id]);
    raise exception 'Duplicate slide ID list was accepted by reorder_design_slides!';
  exception when invalid_parameter_value then
    null;
  end;

  -- reorder_design_slides syncs images primary columns
  perform public.reorder_design_slides(v_v2_img_id, array[v_slide_2_id, v_slide_1_id]);
  select cloudinary_public_id into v_primary_pub from public.images where id = v_v2_img_id;
  if v_primary_pub <> 'cement-designs/v2-test-2' then
    raise exception 'reorder_design_slides failed to sync primary asset, got %', v_primary_pub;
  end if;

  -- Reject deleting last remaining slide on single-slide design
  select id into v_slide_1_id from public.design_images where image_id = v_v2_img_2_id;
  begin
    perform public.delete_design_slide(v_slide_1_id);
    raise exception 'Deleting final remaining slide was allowed!';
  exception when invalid_parameter_value then
    null;
  end;

  -- Delete primary slide on 2-slide design -> promotes remaining slide & returns deleted_public_id
  select deleted_public_id, new_primary_public_id
    into v_deleted_pub, v_primary_pub
  from public.delete_design_slide(v_slide_2_id);

  if v_deleted_pub <> 'cement-designs/v2-test-2' or v_primary_pub <> 'cement-designs/v2-test-1' then
    raise exception 'Unexpected delete_design_slide result: deleted=%, new_primary=%', v_deleted_pub, v_primary_pub;
  end if;

  -- Verify 10-slide cap (add 9 more -> total 10 OK, 11th rejected)
  for v_idx in 1..9 loop
    insert into public.design_images (image_id, cloudinary_public_id, width, height, sort_order)
    values (v_v2_img_2_id, 'cement-designs/v2-cap-' || v_idx::text, 800, 800, v_idx);
  end loop;

  begin
    insert into public.design_images (image_id, cloudinary_public_id, width, height, sort_order)
    values (v_v2_img_2_id, 'cement-designs/v2-cap-overflow', 800, 800, 9);
    raise exception 'Inserting an 11th slide was allowed!';
  exception when invalid_parameter_value then
    null;
  end;

  -- Normal user A & B boundaries for V2 tables/columns/RPCs
  perform set_config('request.jwt.claim.sub', v_user_a_id::text, true);
  insert into public.inquiries (user_id, image_id) values (v_user_a_id, v_v2_img_id);

  begin
    insert into public.inquiries (user_id, image_id) values (v_user_b_id, v_v2_img_id);
    raise exception 'User A inserted inquiry for User B!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.design_images (image_id, cloudinary_public_id, width, height, sort_order)
    values (v_v2_img_id, 'cement-designs/user-hack', 100, 100, 5);
    raise exception 'User A inserted design_images row!';
  exception when insufficient_privilege then
    null;
  end;

  update public.images set is_featured = false where id = v_v2_img_id;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'Normal user A updated images.is_featured!';
  end if;

  update public.site_settings set hero_image_3_id = v_v2_img_id where id = 1;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'Normal user A updated site_settings hero slot!';
  end if;

  begin
    perform public.create_design_with_slides(
      'Hack', '', v_cat_id, '{}'::text[], false,
      '[{"cloudinary_public_id":"cement-designs/hack-rpc","width":100,"height":100}]'::jsonb
    );
    raise exception 'User A called create_design_with_slides!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.reorder_design_slides(v_v2_img_id, array[v_slide_1_id]);
    raise exception 'User A called reorder_design_slides!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.delete_design_slide(v_slide_1_id);
    raise exception 'User A called delete_design_slide!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.add_design_slides(
      v_v2_img_id,
      '[{"cloudinary_public_id":"cement-designs/hack-add","width":100,"height":100}]'::jsonb
    );
    raise exception 'User A called add_design_slides!';
  exception when insufficient_privilege then
    null;
  end;

  -- User B cannot read User A's inquiry
  perform set_config('request.jwt.claim.sub', v_user_b_id::text, true);
  select count(*) into v_count from public.inquiries where user_id = v_user_a_id;
  if v_count <> 0 then
    raise exception 'User B read User A inquiry!';
  end if;

  -- Anon checks: can read design_images & call get_popular_image_ids(10), blocked from inquiries & admin RPCs
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  set local role anon;

  select count(*) into v_count from public.design_images where image_id = v_v2_img_id;
  if v_count <> 1 then
    raise exception 'Anon could not read public design_images!';
  end if;

  select count(*) into v_count from public.get_popular_image_ids(10) where image_id = v_v2_img_id;
  if v_count <> 1 then
    raise exception 'get_popular_image_ids(10) did not return inquired design for anon!';
  end if;

  begin
    perform * from public.inquiries limit 1;
    raise exception 'Anon could read inquiries!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.design_images (image_id, cloudinary_public_id, width, height, sort_order)
    values (v_v2_img_id, 'cement-designs/anon-hack', 100, 100, 5);
    raise exception 'Anon inserted design_images!';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.create_design_with_slides(
      'Anon Hack', '', v_cat_id, '{}'::text[], false,
      '[{"cloudinary_public_id":"cement-designs/anon-rpc","width":100,"height":100}]'::jsonb
    );
    raise exception 'Anon called create_design_with_slides!';
  exception when insufficient_privilege then
    null;
  end;

  -- Deleting parent images row cascades design_images + inquiries and nulls hero_image_*_id
  reset role;
  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  delete from public.images where id = v_v2_img_id;

  select count(*) into v_count from public.design_images where image_id = v_v2_img_id;
  if v_count <> 0 then
    raise exception 'design_images did not cascade delete with parent images row!';
  end if;

  select hero_image_1_id into v_hero_slot from public.site_settings where id = 1;
  if v_hero_slot is not null then
    raise exception 'hero_image_1_id was not nulled on parent image delete!';
  end if;

  reset role;
  select count(*) into v_count from public.inquiries where image_id = v_v2_img_id;
  if v_count <> 0 then
    raise exception 'inquiries did not cascade delete with parent images row!';
  end if;

  raise notice 'ALL PHASE 2 & V2.1 RLS & SECURITY CHECKS PASSED!';
end $$;

rollback;
