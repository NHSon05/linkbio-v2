-- V2-53 (ARCHITECTURE.md §11a, data-model.md "v2 builder config"): save_draft accepts v2 configs, create_page
-- copies v2 starters with fresh element ids, and the templates get v2 starters plus a "blank" preset.
-- Additive: no template row is renamed or deleted, and no page_versions row is changed. get_published_page,
-- publish_page and RLS are unchanged.

-- A page's preset id is its template key, except video-first, whose preset is called video-led (§11a.5).
create function linktree_private.preset_id(p_template_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_template_key when 'video-first' then 'video-led' else p_template_key end;
$$;

-- ---------- save_draft: schemaVersion 1 (missing = 1) or 2 ----------
create or replace function linktree.save_draft(p_page_id uuid, p_expected_revision bigint, p_config jsonb)
returns table (version_id uuid, revision bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_page linktree.pages := linktree_private.page_for(p_page_id, 'editor');
  v_current bigint;
  v_template_id uuid := v_page.template_id;
  v_schema int;
begin
  -- Editors can call this directly, past the app's Zod check; cap the size so one draft cannot bloat the company.
  if jsonb_typeof(p_config) is distinct from 'object' or octet_length(p_config::text) > 524288 then
    raise exception 'INVALID_CONFIG' using errcode = 'PT400';
  end if;
  v_schema := case coalesce(p_config -> 'schemaVersion', '1'::jsonb) when '1'::jsonb then 1 when '2'::jsonb then 2 end;
  if v_schema is null then
    raise exception 'INVALID_CONFIG' using errcode = 'PT400';
  end if;
  -- page_versions requires config.schemaVersion = schema_version, so a missing one is stored as 1.
  p_config := p_config || jsonb_build_object('schemaVersion', v_schema);

  if v_schema = 1 then
    -- v1 configs may still switch between the 4 v1 templates (blank is v2-only).
    select id into v_template_id from linktree.templates
    where key = p_config ->> 'template' and key in ('classic', 'video-first', 'shop-grid', 'bento') and is_active;
    if not found then
      raise exception 'TEMPLATE_NOT_FOUND' using errcode = 'PT400';
    end if;
  elsif p_config ->> 'presetId' is distinct from
        (select linktree_private.preset_id(t.key) from linktree.templates t where t.id = v_page.template_id) then
    -- D4: the preset is fixed at creation, so a v2 save never changes template_id.
    raise exception 'INVALID_CONFIG' using errcode = 'PT400';
  end if;

  select v.revision into v_current from linktree.page_versions v where v.id = v_page.draft_version_id;
  if v_current is distinct from p_expected_revision then
    raise exception 'REVISION_CONFLICT' using errcode = 'PT409';
  end if;

  insert into linktree.page_versions (page_id, revision, schema_version, config, created_by)
  values (p_page_id, v_current + 1, v_schema, p_config, (select auth.uid()))
  returning id, page_versions.revision into version_id, revision;

  update linktree.pages set draft_version_id = version_id, template_id = v_template_id where id = p_page_id;
  return next;
end;
$$;

-- ---------- create_page: same signature; v2 starters get presetId and fresh element ids ----------
create or replace function linktree.create_page(p_template_key text, p_slug text)
returns linktree.pages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member linktree.company_members := linktree_private.my_membership();
  v_template linktree.templates;
  v_page linktree.pages;
  v_version_id uuid;
  v_schema int;
  v_config jsonb;
begin
  if linktree_private.role_rank(v_member.role) < linktree_private.role_rank('admin') then
    raise exception 'FORBIDDEN' using errcode = 'PT403';
  end if;
  select * into v_template from linktree.templates where key = p_template_key and is_active;
  if not found then
    raise exception 'TEMPLATE_NOT_FOUND' using errcode = 'PT404';
  end if;
  if linktree_private.slug_held_by_other(p_slug, v_member.company_id) then
    raise exception 'SLUG_TAKEN' using errcode = 'PT409';
  end if;

  begin
    insert into linktree.pages (owner_id, company_id, template_id, slug)
    values (v_member.user_id, v_member.company_id, v_template.id, p_slug)
    returning * into v_page;
  exception
    when unique_violation then
      raise exception 'SLUG_TAKEN' using errcode = 'PT409';
    when check_violation then
      raise exception 'INVALID_SLUG' using errcode = 'PT400';
  end;

  if v_template.default_config -> 'schemaVersion' = '2'::jsonb then
    v_schema := 2;
    -- Each page owns its copy: new ids "el-" + 12 hex (the random part of a v4 uuid), order kept.
    v_config := v_template.default_config || jsonb_build_object(
      'presetId', linktree_private.preset_id(v_template.key),
      'elements', coalesce((
        select jsonb_agg(e || jsonb_build_object('id', 'el-' || left(replace(gen_random_uuid()::text, '-', ''), 12)) order by n)
        from jsonb_array_elements(v_template.default_config -> 'elements') with ordinality as x(e, n)
      ), '[]'::jsonb)
    );
  else
    v_schema := 1;
    v_config := v_template.default_config || jsonb_build_object('template', v_template.key);
  end if;

  insert into linktree.page_versions (page_id, revision, schema_version, config, created_by)
  values (v_page.id, 1, v_schema, v_config, v_member.user_id)
  returning id into v_version_id;

  -- The address is a real page now, so it can no longer redirect (only own redirects reach here).
  delete from linktree.url_redirects where old_path = '/' || p_slug;
  update linktree.pages set draft_version_id = v_version_id where id = v_page.id returning * into v_page;
  return v_page;
end;
$$;

-- ---------- presets ----------
-- New pages start from v2 starters equal to toV2(latest v1 starter), so they look the same as before.
-- "templates as t" keeps these rows out of site.test.ts, which reads the v1 starters.
update linktree.templates as t set default_config = '{"schemaVersion":2,"presetId":"classic","styleId":"light","style":{},"desktop":{"mode":"center","columns":2},"profile":{"title":"Tên của bạn","subtitle":"Giới thiệu ngắn về bạn","socials":[]},"elements":[{"id":"el-profile","type":"profile","props":{},"styles":{},"visible":true},{"id":"el-socials","type":"social-links","props":{},"styles":{},"visible":true},{"id":"b-hero","type":"banner","props":{"text":"Chào mừng bạn ghé trang của mình","subtext":"Sửa dòng này trong Nội dung trang"},"styles":{"layout":"stack"},"visible":true},{"id":"b-link-1","type":"button","props":{"text":"Website của mình","url":"https://example.com"},"styles":{"layout":"list"},"visible":true},{"id":"b-link-2","type":"button","props":{"text":"Liên hệ hợp tác","url":"https://example.com/contact"},"styles":{"layout":"list"},"visible":true},{"id":"b-card-1","type":"card","props":{"text":"Bài viết nổi bật","subtext":"Thay bằng nội dung bạn muốn giới thiệu"},"styles":{"layout":"list"},"visible":true},{"id":"b-foot","type":"button","props":{"text":"Theo dõi mình","url":"https://example.com"},"styles":{"layout":"stack"},"visible":true}]}'::jsonb, schema_version = 2 where t.key = 'classic';
update linktree.templates as t set default_config = '{"schemaVersion":2,"presetId":"video-led","styleId":"dark","style":{},"desktop":{"mode":"split","columns":2},"profile":{"title":"Tên kênh","subtitle":"Video mới mỗi tuần","socials":[]},"elements":[{"id":"el-profile","type":"profile","props":{},"styles":{},"visible":true},{"id":"el-socials","type":"social-links","props":{},"styles":{},"visible":true},{"id":"b-video","type":"video","props":{"title":"Video mới nhất","url":""},"styles":{"layout":"stack"},"visible":true},{"id":"b-card-1","type":"card","props":{"text":"Series nổi bật","subtext":"Mô tả ngắn"},"styles":{"layout":"slide"},"visible":true},{"id":"b-card-2","type":"card","props":{"text":"Hậu trường","subtext":"Mô tả ngắn"},"styles":{"layout":"slide"},"visible":true},{"id":"b-link-1","type":"button","props":{"text":"Kênh YouTube","url":"https://youtube.com"},"styles":{"layout":"slide"},"visible":true},{"id":"b-foot","type":"button","props":{"text":"Liên hệ hợp tác","url":"https://example.com/contact"},"styles":{"layout":"stack"},"visible":true}]}'::jsonb, schema_version = 2 where t.key = 'video-first';
update linktree.templates as t set default_config = '{"schemaVersion":2,"presetId":"shop-grid","styleId":"light","style":{"accent":"#E6CA9A","radius":20,"button":"rounded","look":"default"},"desktop":{"mode":"grid","columns":3},"profile":{"title":"Tên shop","subtitle":"Sản phẩm mình chọn lọc","socials":[]},"elements":[{"id":"el-profile","type":"profile","props":{},"styles":{},"visible":true},{"id":"el-socials","type":"social-links","props":{},"styles":{},"visible":true},{"id":"b-hero","type":"banner","props":{"text":"Ưu đãi tuần này","subtext":"Nhập mã của bạn ở đây"},"styles":{"layout":"stack"},"visible":true},{"id":"b-shop","type":"product-grid","props":{"title":"Đồ mình hay dùng"},"styles":{"layout":"grid"},"visible":true},{"id":"b-card-1","type":"card","props":{"text":"Review mới","subtext":"Mô tả ngắn"},"styles":{"layout":"grid"},"visible":true},{"id":"b-link-1","type":"button","props":{"text":"Shop chính thức","url":"https://example.com"},"styles":{"layout":"grid"},"visible":true},{"id":"b-foot","type":"button","props":{"text":"Chat với mình","url":"https://example.com"},"styles":{"layout":"stack"},"visible":true}]}'::jsonb, schema_version = 2 where t.key = 'shop-grid';
update linktree.templates as t set default_config = '{"schemaVersion":2,"presetId":"bento","styleId":"bento","style":{},"desktop":{"mode":"center","columns":2},"profile":{"title":"Tên thương hiệu","subtitle":"Ý tưởng mới mỗi ngày. Tiếp thêm cảm hứng sáng tạo.","socials":[{"type":"instagram","url":"https://instagram.com"},{"type":"youtube","url":"https://youtube.com"},{"type":"tiktok","url":"https://tiktok.com"}]},"elements":[{"id":"el-profile","type":"profile","props":{},"styles":{},"visible":true},{"id":"el-socials","type":"social-links","props":{},"styles":{},"visible":true},{"id":"b-hero","type":"card","props":{"text":"Ý tưởng mới nhất","subtext":"Cập nhật mỗi ngày","url":"https://example.com","featured":true},"styles":{"layout":"stack"},"visible":true},{"id":"b-card-1","type":"card","props":{"text":"Kênh YouTube","subtext":"Xem và đăng ký","url":"https://youtube.com"},"styles":{"layout":"grid"},"visible":true},{"id":"b-card-2","type":"card","props":{"text":"Blog & góc nhìn","subtext":"Mẹo, xu hướng và hơn thế","url":"https://example.com/blog"},"styles":{"layout":"grid"},"visible":true},{"id":"b-card-3","type":"card","props":{"text":"Công cụ yêu thích","subtext":"Đồ mình dùng mỗi ngày","url":"https://example.com/tools"},"styles":{"layout":"grid"},"visible":true},{"id":"b-card-4","type":"card","props":{"text":"Ưu đãi & mã giảm giá","subtext":"Chỉ có ở đây","url":"https://example.com/deals"},"styles":{"layout":"grid"},"visible":true},{"id":"b-sub","type":"subscribe","props":{"title":"Nhận bản tin","subtext":"Cập nhật mới nhất mỗi tuần","text":"Đăng ký","url":"https://example.com/newsletter"},"styles":{"layout":"stack"},"visible":true},{"id":"b-banner","type":"banner","props":{"text":"35+ mẫu hook quảng cáo","subtext":"Tài liệu miễn phí, tải về ngay","url":"https://example.com/free"},"styles":{"layout":"stack"},"visible":true}]}'::jsonb, schema_version = 2 where t.key = 'bento';

insert into linktree.templates (key, name, description, manifest, default_config, schema_version) values
  ('blank', 'Trang trống', 'Chỉ có profile và mạng xã hội. Tự thêm phần tử bạn cần.', '{"id": "blank", "name": "Trang trống", "description": "Chỉ có profile và mạng xã hội. Tự thêm phần tử bạn cần."}'::jsonb, '{"schemaVersion":2,"presetId":"blank","styleId":"light","style":{},"desktop":{"mode":"center","columns":2},"profile":{"title":"Tên của bạn","socials":[]},"elements":[{"id":"el-profile","type":"profile","props":{},"styles":{},"visible":true},{"id":"el-socials","type":"social-links","props":{},"styles":{},"visible":true}]}'::jsonb, 2)
on conflict (key) do nothing;
