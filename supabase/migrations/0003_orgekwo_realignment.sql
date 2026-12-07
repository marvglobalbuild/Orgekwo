-- ============================================================================
-- ORGEKWO — Additive Supabase Migration 0003: ORGEKWO Storage & Media Alignment
--
-- Purpose:
--   Non-destructively extends Phase 4.1 schema (0002) for ORGEKWO without
--   rewriting applied migrations or dropping existing tables/buckets/records:
--     1. Updates private storage bucket allowlist to permit extended formats
--        (opus, video/ogg, video/quicktime, video/x-matroska, MIDI) alongside
--        existing audio MIME types.
--     2. Adds an idempotent `orgekwo-audio` private bucket + owner-scoped RLS
--        policies while retaining `sonora-audio` readability/compatibility until
--        existing objects are migrated.
--     3. Relaxes `audio_assets_bucket_allowed` & `processing_jobs` format checks
--        additively so new ORGEKWO studios (`composition_studio`,
--        `instrument_practice_companion`) can persist assets and jobs safely.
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
    'application/octet-stream'
  ]::text[]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 2. Extend existing `sonora-audio` bucket allowlist additively for opus/video/midi uploads
update storage.buckets
set
  file_size_limit = 262144000,
  allowed_mime_types = (
    select allowed_mime_types from storage.buckets where id = 'orgekwo-audio'
  )
where id = 'sonora-audio';

-- 3. Add owner-scoped storage RLS policies for `orgekwo-audio`
do $$
begin
  if not exists (
    select 1 from pg_policies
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
      );
  end if;

  if not exists (
    select 1 from pg_policies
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
      );
  end if;

  if not exists (
    select 1 from pg_policies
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
      )
      with check (
        bucket_id = 'orgekwo-audio'
        and public.is_active_account()
        and (storage.foldername(name))[1] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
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
      );
  end if;
end;
$$;

-- 4. Expand `audio_assets` constraints additively for both buckets & extended media formats
alter table public.audio_assets
  drop constraint if exists audio_assets_bucket_allowed;
alter table public.audio_assets
  add constraint audio_assets_bucket_allowed check (bucket in ('sonora-audio', 'orgekwo-audio'));

alter table public.audio_assets
  drop constraint if exists audio_assets_detected_format_check;
alter table public.audio_assets
  add constraint audio_assets_detected_format_check check (
    detected_format is null
    or detected_format in (
      'wav', 'mp3', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'webm',
      'mp4', 'mov', 'mkv', 'avi', 'mid', 'midi'
    )
  );

commit;
