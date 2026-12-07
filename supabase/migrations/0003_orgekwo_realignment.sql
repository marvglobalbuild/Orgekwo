-- ============================================================================
-- ORGEKWO — Additive Supabase Migration 0003: ORGEKWO Storage & Media Alignment
--
-- Purpose:
--   Non-destructively extends Phase 4.1 schema (0002) for ORGEKWO without
--   rewriting applied migrations (0001/0002) or dropping existing tables/buckets/records:
--     1. Provisions private `orgekwo-audio` bucket (250 MiB limit for video + audio + MIDI)
--        and extends `sonora-audio` bucket additively without removing existing MusicXML types.
--     2. Adds owner-scoped storage RLS policies for `orgekwo-audio` matching 0002's
--        strict path-validation (`is_valid_user_audio_path`) and `owner_id` guards.
--     3. Updates `public.audio_assets` constraints (`bucket`, `mime_type`, `size_bytes`,
--        `detected_format`) and `audio_assets` INSERT/UPDATE RLS policies additively so
--        assets in both `sonora-audio` and `orgekwo-audio` across all supported audio,
--        video, and MIDI formats are accepted without invalidating historical rows.
--
-- IMPORTANT: Review against live Supabase database state before applying.
-- ============================================================================

begin;

-- 1. Ensure `orgekwo-audio` private bucket exists alongside `sonora-audio`
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'orgekwo-audio',
  'orgekwo-audio',
  false,
  262144000,
  array[
    'audio/wav',
    'audio/x-wav',
    'audio/wave',
    'audio/vnd.wave',
    'audio/mpeg',
    'audio/mp3',
    'audio/flac',
    'audio/x-flac',
    'audio/mp4',
    'audio/x-m4a',
    'audio/m4a',
    'audio/aac',
    'audio/aacp',
    'audio/ogg',
    'application/ogg',
    'video/ogg',
    'audio/opus',
    'audio/ogg;codecs=opus',
    'audio/webm',
    'video/webm',
    'video/mp4',
    'application/mp4',
    'video/quicktime',
    'video/x-matroska',
    'video/matroska',
    'audio/x-matroska',
    'video/x-msvideo',
    'video/avi',
    'video/msvideo',
    'audio/midi',
    'audio/x-midi',
    'application/x-midi',
    'audio/mid',
    'application/octet-stream',
    'application/vnd.recordare.musicxml+xml',
    'application/vnd.recordare.musicxml',
    'application/xml'
  ]::text[]
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 2. Extend existing `sonora-audio` bucket allowlist additively (preserving MusicXML & audio types)
update storage.buckets
set
  file_size_limit = 262144000,
  allowed_mime_types = (
    select allowed_mime_types from storage.buckets where id = 'orgekwo-audio'
  )
where id = 'sonora-audio';

-- 3. Add owner-scoped storage RLS policies for `orgekwo-audio` matching 0002 security invariants
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'orgekwo_audio_objects_select_own'
  ) then
    create policy orgekwo_audio_objects_select_own
      on storage.objects
      for select
      to authenticated
      using (
        bucket_id = 'orgekwo-audio'
        and public.is_active_account()
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.is_valid_user_audio_path(auth.uid(), name)
      );
  end if;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'orgekwo_audio_objects_insert_own'
  ) then
    create policy orgekwo_audio_objects_insert_own
      on storage.objects
      for insert
      to authenticated
      with check (
        bucket_id = 'orgekwo-audio'
        and public.is_active_account()
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.is_valid_user_audio_path(auth.uid(), name)
        and owner_id = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'orgekwo_audio_objects_update_own'
  ) then
    create policy orgekwo_audio_objects_update_own
      on storage.objects
      for update
      to authenticated
      using (
        bucket_id = 'orgekwo-audio'
        and public.is_active_account()
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.is_valid_user_audio_path(auth.uid(), name)
        and owner_id = auth.uid()::text
      )
      with check (
        bucket_id = 'orgekwo-audio'
        and public.is_active_account()
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.is_valid_user_audio_path(auth.uid(), name)
        and owner_id = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'orgekwo_audio_objects_delete_own'
  ) then
    create policy orgekwo_audio_objects_delete_own
      on storage.objects
      for delete
      to authenticated
      using (
        bucket_id = 'orgekwo-audio'
        and public.is_active_account()
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.is_valid_user_audio_path(auth.uid(), name)
      );
  end if;
end;
$$;

-- 4. Expand `public.audio_assets` constraints additively for both buckets, 250 MiB limit & extended media formats
alter table public.audio_assets
  drop constraint if exists audio_assets_bucket_allowed;
alter table public.audio_assets
  add constraint audio_assets_bucket_allowed check (bucket in ('sonora-audio', 'orgekwo-audio'));

alter table public.audio_assets
  drop constraint if exists audio_assets_size_bytes_bounds;
alter table public.audio_assets
  add constraint audio_assets_size_bytes_bounds check (size_bytes > 0 and size_bytes <= 262144000);

alter table public.audio_assets
  drop constraint if exists audio_assets_mime_type_valid;
alter table public.audio_assets
  add constraint audio_assets_mime_type_valid check (
    lower(trim(mime_type)) in (
      'audio/wav',
      'audio/x-wav',
      'audio/wave',
      'audio/vnd.wave',
      'audio/mpeg',
      'audio/mp3',
      'audio/flac',
      'audio/x-flac',
      'audio/mp4',
      'audio/x-m4a',
      'audio/m4a',
      'audio/aac',
      'audio/aacp',
      'audio/ogg',
      'application/ogg',
      'video/ogg',
      'audio/opus',
      'audio/ogg;codecs=opus',
      'audio/webm',
      'video/webm',
      'video/mp4',
      'application/mp4',
      'video/quicktime',
      'video/x-matroska',
      'video/matroska',
      'audio/x-matroska',
      'video/x-msvideo',
      'video/avi',
      'video/msvideo',
      'audio/midi',
      'audio/x-midi',
      'application/x-midi',
      'audio/mid',
      'application/octet-stream'
    )
  );

alter table public.audio_assets
  drop constraint if exists audio_assets_detected_format_allowed;
alter table public.audio_assets
  drop constraint if exists audio_assets_detected_format_check;
alter table public.audio_assets
  add constraint audio_assets_detected_format_allowed check (
    detected_format is null
    or detected_format in (
      'wav', 'mp3', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'webm',
      'mp4', 'mov', 'mkv', 'avi', 'mid', 'midi'
    )
  );

-- 5. Update `audio_assets` INSERT/UPDATE RLS policies in place so authenticated users can register rows in either bucket
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'audio_assets' and policyname = 'audio_assets_insert_own'
  ) then
    alter policy audio_assets_insert_own
      on public.audio_assets
      with check (
        public.is_active_account()
        and user_id = auth.uid()
        and bucket in ('sonora-audio', 'orgekwo-audio')
        and public.is_valid_user_audio_path(auth.uid(), object_path)
      );
  end if;

  if exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'audio_assets' and policyname = 'audio_assets_update_own'
  ) then
    alter policy audio_assets_update_own
      on public.audio_assets
      with check (
        public.is_active_account()
        and user_id = auth.uid()
        and bucket in ('sonora-audio', 'orgekwo-audio')
        and public.is_valid_user_audio_path(auth.uid(), object_path)
      );
  end if;
end;
$$;

commit;
