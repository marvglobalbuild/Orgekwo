-- ============================================================================
-- ORGEKWO / TheoryLab — 0004 Music Quiz and Examination Studio Migration
--
-- Strictly additive migration preserving 0001, 0002, and 0003 intact.
-- Implements:
--   1. Expanded question_type enum & assessment studio metadata columns.
--   2. Snapshot completeness (audio_data, rubric, grading config, option order).
--   3. Concurrency-safe attempt uniqueness & trusted RPC-only attempt lifecycle.
--   4. Hardened RLS isolating platform exams (admin-only), class exams (owner
--      lecturer + enrolled students), and cross-lecturer question authorship.
--   5. Deterministic objective + music-theory auto-grading (enharmonic/spelling/
--      octave/interval/chord/rhythm/partial-credit rules) + manual marking workflow.
--   6. Strict closed + attempts-exhausted explanation release gate.
--   7. Immutable assessment_grading_audit_log and reporting analytics RPC.
--
-- Target: PostgreSQL 15+ (Supabase)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Expand question_type enum pre-transaction (preserving all 0001 types)
-- ----------------------------------------------------------------------------

alter type public.question_type add value if not exists 'single_choice';
alter type public.question_type add value if not exists 'multiple_response';
alter type public.question_type add value if not exists 'true_false';
alter type public.question_type add value if not exists 'short_answer';
alter type public.question_type add value if not exists 'written_theory';
alter type public.question_type add value if not exists 'numeric_structured';
alter type public.question_type add value if not exists 'notation_interpretation';
alter type public.question_type add value if not exists 'listening_aural';
alter type public.question_type add value if not exists 'written_explanation';
alter type public.question_type add value if not exists 'manual_response';

begin;

-- ----------------------------------------------------------------------------
-- 1. Account-status & trusted-caller authorization helpers (fail closed)
-- ----------------------------------------------------------------------------

create or replace function public.is_active_account()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select
    auth.uid() is not null
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.account_status = 'active'
    );
$$;

create or replace function public.is_trusted_service_role()
returns boolean
language sql
stable
security invoker
set search_path = pg_catalog
as $$
  select
    (
      pg_catalog.session_user = 'postgres'
      and pg_catalog.current_user = 'postgres'
      and nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '') is null
      and coalesce(
        nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
        nullif((pg_catalog.current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '')
      ) is distinct from 'authenticated'
      and coalesce(
        nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
        nullif((pg_catalog.current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '')
      ) is distinct from 'anon'
    )
    or (
      coalesce(
        nullif(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
        nullif((pg_catalog.current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '')
      ) = 'service_role'
      and nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '') is null
      and pg_catalog.current_user in ('service_role', 'postgres')
    );
$$;

revoke all on function public.is_active_account() from public, anon;
grant execute on function public.is_active_account() to authenticated, service_role;

revoke all on function public.is_trusted_service_role() from public, anon;
grant execute on function public.is_trusted_service_role() to authenticated, service_role;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

revoke all on function public.is_lecturer() from public, anon;
grant execute on function public.is_lecturer() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Additive columns on questions, question_answer_keys, assessments,
--    assessment_attempts, assessment_responses, assessment_attempt_snapshots
-- ----------------------------------------------------------------------------

alter table public.questions
  add column if not exists topic text not null default 'general',
  add column if not exists grading_instructions text,
  add column if not exists marking_mode text not null default 'auto',
  add column if not exists partial_credit_enabled boolean not null default false,
  add column if not exists grading_config jsonb not null default '{}'::jsonb,
  add column if not exists is_platform_approved boolean not null default false;

alter table public.questions
  drop constraint if exists questions_topic_nonempty,
  add constraint questions_topic_nonempty check (char_length(trim(topic)) between 1 and 120),
  drop constraint if exists questions_marking_mode_valid,
  add constraint questions_marking_mode_valid check (marking_mode in ('auto', 'manual', 'hybrid')),
  drop constraint if exists questions_grading_config_object,
  add constraint questions_grading_config_object check (jsonb_typeof(grading_config) = 'object');

update public.questions
set marking_mode = 'manual'
where question_type::text in ('free_response', 'written_explanation', 'manual_response')
  and marking_mode = 'auto';

alter table public.question_answer_keys
  add column if not exists rubric text;

alter table public.question_answer_keys
  drop constraint if exists question_answer_keys_has_solution,
  add constraint question_answer_keys_has_solution check (
    correct_option_id is not null
    or (
      case
        when jsonb_typeof(accepted_answers) = 'array' then jsonb_array_length(accepted_answers) > 0
        else false
      end
    )
    or (rubric is not null and char_length(trim(rubric)) > 0)
  );

alter table public.assessments
  add column if not exists instructions text not null default '',
  add column if not exists learning_objectives jsonb not null default '[]'::jsonb,
  add column if not exists randomize_questions boolean not null default false,
  add column if not exists shuffle_options boolean not null default false,
  add column if not exists feedback_release_policy text not null default 'strict_after_close_and_attempts',
  add column if not exists admin_explanations_released boolean not null default false;

alter table public.assessments
  drop constraint if exists assessments_learning_objectives_array,
  add constraint assessments_learning_objectives_array check (jsonb_typeof(learning_objectives) = 'array'),
  drop constraint if exists assessments_feedback_policy_valid,
  add constraint assessments_feedback_policy_valid check (
    feedback_release_policy in ('strict_after_close_and_attempts', 'immediate_scores_only', 'manual_release')
  );

alter table public.assessment_attempts
  add column if not exists manual_review_required boolean not null default false,
  add column if not exists expires_at timestamptz,
  add column if not exists last_saved_at timestamptz;

do $$
declare
  dup_count integer := 0;
begin
  select count(*) into dup_count
  from (
    select assessment_id, user_id
    from public.assessment_attempts
    where status::text = 'in_progress'
    group by assessment_id, user_id
    having count(*) > 1
  ) duplicates;

  if dup_count > 0 then
    raise exception 'Cannot create uq_assessment_attempts_user_active: % duplicate in_progress (assessment_id, user_id) group(s) exist.', dup_count;
  end if;
end $$;

create unique index if not exists uq_assessment_attempts_user_active
  on public.assessment_attempts (assessment_id, user_id)
  where status = 'in_progress';

create index if not exists idx_assessments_status_window
  on public.assessments (status, class_id, level, available_from, due_at);

create index if not exists idx_questions_topic_level_status
  on public.questions (topic, level, status, is_platform_approved);

alter table public.assessment_responses
  add column if not exists grading_rule_version text,
  add column if not exists graded_by uuid references public.profiles(id) on delete set null,
  add column if not exists graded_at timestamptz,
  add column if not exists is_flagged boolean not null default false,
  add column if not exists manual_status text not null default 'not_applicable';

alter table public.assessment_responses
  drop constraint if exists assessment_responses_manual_status_valid,
  add constraint assessment_responses_manual_status_valid check (
    manual_status in ('not_applicable', 'pending', 'draft', 'finalized')
  ),
  drop constraint if exists assessment_responses_payload_object,
  add constraint assessment_responses_payload_object check (
    response_payload is null or jsonb_typeof(response_payload) = 'object'
  );

alter table public.assessment_attempt_snapshots
  add column if not exists topic_snapshot text not null default 'general',
  add column if not exists audio_data jsonb,
  add column if not exists rubric_snapshot text,
  add column if not exists explanation_snapshot text,
  add column if not exists marking_mode_snapshot text not null default 'auto',
  add column if not exists partial_credit_enabled_snapshot boolean not null default false,
  add column if not exists grading_config_snapshot jsonb not null default '{}'::jsonb,
  add column if not exists option_order jsonb not null default '[]'::jsonb;

alter table public.assessment_attempt_snapshots
  drop constraint if exists assessment_attempt_snapshots_marking_mode_valid,
  add constraint assessment_attempt_snapshots_marking_mode_valid check (
    marking_mode_snapshot in ('auto', 'manual', 'hybrid')
  );

-- ----------------------------------------------------------------------------
-- 3. Immutable Grading, Explanation Release & Deadline Audit Logs
-- ----------------------------------------------------------------------------

create table if not exists public.assessment_grading_audit_log (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.assessment_attempts(id) on delete cascade,
  response_id uuid references public.assessment_responses(id) on delete cascade,
  event_type text not null check (
    event_type in ('auto_grade', 'manual_draft', 'manual_finalize', 'regrade', 'explanation_release')
  ),
  actor_id uuid,
  actor_role text not null,
  actor_display_snapshot text not null default '',
  previous_points numeric(6,2),
  new_points numeric(6,2),
  previous_status text,
  new_status text,
  grading_rule_version text,
  reason text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

alter table public.assessment_grading_audit_log
  add column if not exists actor_display_snapshot text not null default '';

alter table public.assessment_grading_audit_log
  drop constraint if exists assessment_grading_audit_log_actor_id_fkey;

create index if not exists idx_grading_audit_attempt
  on public.assessment_grading_audit_log (attempt_id, created_at desc);

alter table public.assessment_grading_audit_log enable row level security;

revoke all on table public.assessment_grading_audit_log from public, anon, authenticated, service_role;
grant select on table public.assessment_grading_audit_log to authenticated, service_role;

create or replace function public.prevent_grading_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'assessment_grading_audit_log is append-only and cannot be modified.';
end;
$$;

drop trigger if exists trg_assessment_grading_audit_immutable on public.assessment_grading_audit_log;
create trigger trg_assessment_grading_audit_immutable
  before update or delete on public.assessment_grading_audit_log
  for each row
  execute function public.prevent_grading_audit_mutation();

create table if not exists public.assessment_deadline_audit_log (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  assessment_title_snapshot text not null,
  actor_id uuid,
  actor_role text not null check (actor_role in ('administrator', 'service_role')),
  actor_display_snapshot text not null default '',
  previous_due_at timestamptz,
  new_due_at timestamptz,
  reason text not null check (char_length(btrim(reason)) > 0),
  txid bigint not null default pg_catalog.txid_current(),
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists idx_deadline_audit_assessment
  on public.assessment_deadline_audit_log (assessment_id, created_at desc);

create index if not exists idx_deadline_audit_tx
  on public.assessment_deadline_audit_log (assessment_id, txid);

alter table public.assessment_deadline_audit_log enable row level security;

revoke all on table public.assessment_deadline_audit_log from public, anon, authenticated, service_role;
grant select on table public.assessment_deadline_audit_log to authenticated, service_role;

drop policy if exists assessment_deadline_audit_select_admin on public.assessment_deadline_audit_log;
create policy assessment_deadline_audit_select_admin
  on public.assessment_deadline_audit_log
  for select
  to authenticated
  using (public.is_active_account() and public.is_admin());

drop policy if exists assessment_deadline_audit_select_deadline_role on public.assessment_deadline_audit_log;
drop policy if exists assessment_deadline_audit_insert_deadline_role on public.assessment_deadline_audit_log;

create or replace function public.prevent_deadline_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  raise exception 'assessment_deadline_audit_log is append-only and cannot be modified.';
end;
$$;

drop trigger if exists trg_assessment_deadline_audit_immutable on public.assessment_deadline_audit_log;
create trigger trg_assessment_deadline_audit_immutable
  before update or delete on public.assessment_deadline_audit_log
  for each row
  execute function public.prevent_deadline_audit_mutation();

-- ----------------------------------------------------------------------------
-- 4. Hardened Authorization Helper Functions
-- ----------------------------------------------------------------------------

create or replace function public.is_platform_question(target_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select exists (
    select 1
    from public.questions q
    where q.id = target_question_id
      and q.is_platform_approved = true
      and q.status = 'published'::public.content_status
  );
$$;

create or replace function public.is_attempt_lecturer(target_attempt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select
    public.is_active_account()
    and public.is_lecturer()
    and exists (
      select 1
      from public.assessment_attempts aa
      join public.assessments a on a.id = aa.assessment_id
      where aa.id = target_attempt_id
        and a.class_id is not null
        and public.is_class_lecturer(a.class_id)
    );
$$;

create or replace function public.can_access_assessment(target_assessment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select
    public.is_active_account()
    and exists (
      select 1
      from public.assessments a
      where a.id = target_assessment_id
        and (
          public.is_admin()
          or (
            public.is_lecturer()
            and a.class_id is not null
            and public.is_class_lecturer(a.class_id)
            and a.created_by = auth.uid()
          )
          or (
            a.status = 'published'::public.content_status
            and (
              (a.class_id is not null and public.is_active_class_member(a.class_id))
              or (a.class_id is null)
            )
          )
        )
    );
$$;

create or replace function public.can_read_question(target_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select
    public.is_active_account()
    and exists (
      select 1
      from public.questions q
      where q.id = target_question_id
        and (
          public.is_admin()
          or (public.is_lecturer() and q.created_by = auth.uid())
          or (
            public.is_lecturer()
            and q.is_platform_approved = true
            and q.status = 'published'::public.content_status
          )
          or (
            q.status = 'published'::public.content_status
            and exists (
              select 1
              from public.assessment_questions aq
              join public.assessments a on a.id = aq.assessment_id
              where aq.question_id = q.id
                and a.status = 'published'::public.content_status
                and public.can_access_assessment(a.id)
            )
          )
        )
    );
$$;

create or replace function public.is_attempt_explanation_released(target_attempt_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  att public.assessment_attempts%rowtype;
  assess public.assessments%rowtype;
  completed_count integer := 0;
begin
  if auth.uid() is null or not public.is_active_account() then
    return false;
  end if;

  if public.is_admin() or public.is_attempt_lecturer(target_attempt_id) then
    return true;
  end if;

  select * into att
  from public.assessment_attempts
  where id = target_attempt_id;

  if not found or att.user_id <> auth.uid() then
    return false;
  end if;

  if att.status::text <> 'graded' then
    return false;
  end if;

  select * into assess
  from public.assessments
  where id = att.assessment_id;

  if not found then
    return false;
  end if;

  -- Explicit release allowed only for open-ended assessments lacking a close date/attempt limit
  if assess.admin_explanations_released = true then
    return true;
  end if;

  -- Strict policy: exam must be closed (due_at <= now()) AND all permitted attempts finished
  if assess.due_at is null or now() < assess.due_at then
    return false;
  end if;

  if assess.max_attempts is null then
    return false;
  end if;

  select count(*)::integer into completed_count
  from public.assessment_attempts aa
  where aa.assessment_id = assess.id
    and aa.user_id = att.user_id
    and aa.status::text in ('submitted', 'graded', 'expired');

  return completed_count >= assess.max_attempts;
end;
$$;

revoke all on function public.is_platform_question(uuid) from public;
grant execute on function public.is_platform_question(uuid) to authenticated;

revoke all on function public.is_attempt_explanation_released(uuid) from public;
grant execute on function public.is_attempt_explanation_released(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Deterministic PL/pgSQL Music Theory & Assessment Grading Engine
--    Version tag: 'orgekwo-v1' (mirrored in src/lib/music/assessment-grading.ts)
-- ----------------------------------------------------------------------------

create or replace function public.normalize_assessment_text(raw_text text)
returns text
language sql
immutable
as $$
  select trim(
    regexp_replace(
      replace(
        replace(
          replace(
            replace(coalesce(raw_text, ''), '♯', '#'),
            '♭', 'b'
          ),
          '𝄪', '##'
        ),
        '𝄫', 'bb'
      ),
      '\s+', ' ', 'g'
    )
  );
$$;

create or replace function public.parse_music_pitch(
  raw_token text,
  require_octave boolean default true
)
returns table (
  is_valid boolean,
  letter text,
  accidental text,
  octave integer,
  pitch_class integer,
  midi integer
)
language plpgsql
immutable
as $$
declare
  cleaned text;
  m text[];
  l text;
  acc text;
  oct_text text;
  oct_val integer;
  base_semis integer;
  acc_offset integer := 0;
  i integer;
  ch text;
begin
  cleaned := replace(public.normalize_assessment_text(raw_token), ' ', '');
  cleaned := regexp_replace(cleaned, '^([A-Ga-g])(?:x)', '\1##');
  m := regexp_match(cleaned, '^([A-Ga-g])(#{1,2}|b{1,2})?([0-9])?$');

  if m is null then
    return query select false, null::text, null::text, null::integer, null::integer, null::integer;
    return;
  end if;

  l := upper(m[1]);
  acc := coalesce(m[2], '');
  oct_text := m[3];

  if require_octave and oct_text is null then
    return query select false, null::text, null::text, null::integer, null::integer, null::integer;
    return;
  end if;

  base_semis := case l
    when 'C' then 0
    when 'D' then 2
    when 'E' then 4
    when 'F' then 5
    when 'G' then 7
    when 'A' then 9
    when 'B' then 11
  end;

  for i in 1..char_length(acc) loop
    ch := substr(acc, i, 1);
    if ch = '#' then
      acc_offset := acc_offset + 1;
    elsif ch = 'b' then
      acc_offset := acc_offset - 1;
    end if;
  end loop;

  oct_val := case when oct_text is not null then oct_text::integer else null end;

  return query select
    true,
    l,
    acc,
    oct_val,
    ((base_semis + acc_offset) % 12 + 12) % 12,
    case when oct_val is not null then ((oct_val + 1) * 12 + base_semis + acc_offset) else null end;
end;
$$;

create or replace function public.normalize_interval_token(raw_token text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text;
  dir text := '';
  q text;
  num_text text;
  m text[];
begin
  cleaned := lower(public.normalize_assessment_text(raw_token));
  if cleaned = '' then
    return '';
  end if;

  if cleaned ~ '\b(ascending|asc|up)\b' then
    dir := ':asc';
    cleaned := trim(regexp_replace(cleaned, '\b(ascending|asc|up)\b', '', 'g'));
  elsif cleaned ~ '\b(descending|desc|down)\b' then
    dir := ':desc';
    cleaned := trim(regexp_replace(cleaned, '\b(descending|desc|down)\b', '', 'g'));
  end if;

  -- Compact symbolic match e.g. M3, m3, P5, A4, d5
  m := regexp_match(
    public.normalize_assessment_text(
      regexp_replace(raw_token, '\s*(ascending|descending|asc|desc|up|down)\s*', '', 'gi')
    ),
    '^([PMmAd])(1[0-5]|[1-9])$'
  );
  if m is not null then
    return case m[1]
      when 'P' then 'perfect'
      when 'M' then 'major'
      when 'm' then 'minor'
      when 'A' then 'augmented'
      when 'd' then 'diminished'
    end || ':' || m[2] || dir;
  end if;

  cleaned := regexp_replace(cleaned, '(\d+)(st|nd|rd|th)\b', '\1', 'g');
  cleaned := regexp_replace(cleaned, '\bunison\b', '1', 'g');
  cleaned := regexp_replace(cleaned, '\boctave\b', '8', 'g');
  cleaned := replace(cleaned, 'perf ', 'perfect ');
  cleaned := replace(cleaned, 'maj ', 'major ');
  cleaned := replace(cleaned, 'min ', 'minor ');
  cleaned := replace(cleaned, 'aug ', 'augmented ');
  cleaned := replace(cleaned, 'dim ', 'diminished ');
  cleaned := trim(regexp_replace(cleaned, '\s+', ' ', 'g'));

  m := regexp_match(cleaned, '^(perfect|major|minor|augmented|diminished)\s+(1[0-5]|[1-9])$');
  if m is not null then
    return m[1] || ':' || m[2] || dir;
  end if;

  return cleaned || dir;
end;
$$;

create or replace function public.normalize_rhythm_pattern(raw_token text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text;
begin
  cleaned := lower(public.normalize_assessment_text(raw_token));
  cleaned := regexp_replace(cleaned, '[,;|]+', ' ', 'g');
  cleaned := regexp_replace(cleaned, '\bwhole\b', 'w', 'g');
  cleaned := regexp_replace(cleaned, '\bhalf\b', 'h', 'g');
  cleaned := regexp_replace(cleaned, '\bquarter\b', 'q', 'g');
  cleaned := regexp_replace(cleaned, '\beighth\b', 'e', 'g');
  cleaned := regexp_replace(cleaned, '\bsixteenth\b', 's', 'g');
  cleaned := trim(regexp_replace(cleaned, '\s+', ' ', 'g'));
  return cleaned;
end;
$$;

create or replace function public.compare_music_answer(
  submitted_value text,
  expected_value text,
  grading_config jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
immutable
as $$
declare
  domain text := coalesce(grading_config->>'musicDomain', 'text');
  allow_enharmonic boolean := coalesce((grading_config->>'allowEnharmonic')::boolean, false);
  require_octave boolean := coalesce((grading_config->>'requireOctave')::boolean, true);
  require_inversion boolean := coalesce((grading_config->>'requireInversion')::boolean, false);
  sub_norm text := lower(public.normalize_assessment_text(submitted_value));
  exp_norm text := lower(public.normalize_assessment_text(expected_value));
  sub_p record;
  exp_p record;
  sub_tokens text[];
  exp_tokens text[];
  sub_norm_set text[];
  exp_norm_set text[];
  tok text;
  p record;
begin
  if sub_norm = '' or exp_norm = '' then
    return false;
  end if;

  if domain in ('pitch', 'note') then
    select * into sub_p from public.parse_music_pitch(submitted_value, require_octave);
    select * into exp_p from public.parse_music_pitch(expected_value, require_octave);
    if sub_p.is_valid and exp_p.is_valid then
      if allow_enharmonic then
        if require_octave then
          return sub_p.midi = exp_p.midi;
        end if;
        return sub_p.pitch_class = exp_p.pitch_class;
      else
        if require_octave then
          return sub_p.letter = exp_p.letter
            and sub_p.accidental = exp_p.accidental
            and sub_p.octave = exp_p.octave;
        end if;
        return sub_p.letter = exp_p.letter
          and sub_p.accidental = exp_p.accidental;
      end if;
    end if;
    return sub_norm = exp_norm;
  end if;

  if domain = 'interval' then
    return public.normalize_interval_token(submitted_value)
         = public.normalize_interval_token(expected_value);
  end if;

  if domain = 'rhythm' then
    return public.normalize_rhythm_pattern(submitted_value)
         = public.normalize_rhythm_pattern(expected_value);
  end if;

  if domain = 'chord' then
    sub_tokens := regexp_split_to_array(trim(regexp_replace(public.normalize_assessment_text(submitted_value), '[,;|]+', ' ', 'g')), '\s+');
    exp_tokens := regexp_split_to_array(trim(regexp_replace(public.normalize_assessment_text(expected_value), '[,;|]+', ' ', 'g')), '\s+');

    if coalesce(array_length(sub_tokens, 1), 0) >= 2 and coalesce(array_length(exp_tokens, 1), 0) >= 2 then
      sub_norm_set := '{}'::text[];
      foreach tok in array sub_tokens loop
        select * into p from public.parse_music_pitch(tok, false);
        if p.is_valid then
          if allow_enharmonic then
            sub_norm_set := array_append(sub_norm_set, p.pitch_class::text);
          else
            sub_norm_set := array_append(sub_norm_set, p.letter || p.accidental);
          end if;
        end if;
      end loop;

      exp_norm_set := '{}'::text[];
      foreach tok in array exp_tokens loop
        select * into p from public.parse_music_pitch(tok, false);
        if p.is_valid then
          if allow_enharmonic then
            exp_norm_set := array_append(exp_norm_set, p.pitch_class::text);
          else
            exp_norm_set := array_append(exp_norm_set, p.letter || p.accidental);
          end if;
        end if;
      end loop;

      if array_length(sub_norm_set, 1) = array_length(sub_tokens, 1)
         and array_length(exp_norm_set, 1) = array_length(exp_tokens, 1) then
        if require_inversion and sub_norm_set[1] <> exp_norm_set[1] then
          return false;
        end if;
        return (
          select coalesce(array_agg(distinct v order by v), '{}'::text[])
          from unnest(sub_norm_set) as v
        ) = (
          select coalesce(array_agg(distinct v order by v), '{}'::text[])
          from unnest(exp_norm_set) as v
        );
      end if;
    end if;

    return sub_norm = exp_norm;
  end if;

  if domain = 'key_signature' then
    return replace(sub_norm, ' major', ' maj') = replace(exp_norm, ' major', ' maj')
      or sub_norm = exp_norm;
  end if;

  return sub_norm = exp_norm;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Integrity & Freeze Triggers
-- ----------------------------------------------------------------------------

create or replace function public.protect_question_platform_approval()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
begin
  if not public.is_trusted_service_role() then
    if auth.uid() is null or not public.is_active_account() then
      raise exception 'Active authenticated account required to modify questions.';
    end if;
    if not public.is_admin() then
      if tg_op = 'INSERT' then
        new.is_platform_approved := false;
        new.created_by := auth.uid();
      elsif tg_op = 'UPDATE' then
        if new.is_platform_approved is distinct from old.is_platform_approved then
          raise exception 'Only administrators may approve platform library questions.';
        end if;
        if new.created_by is distinct from old.created_by then
          raise exception 'Question author cannot be reassigned.';
        end if;
      end if;
    end if;
  end if;

  -- Validate publish readiness when publishing a question
  if new.status::text = 'published' and (tg_op = 'INSERT' or old.status::text is distinct from 'published') then
    if tg_op = 'INSERT' then
      raise exception 'Create questions in draft status before adding options/answer keys and publishing.';
    end if;

    if new.marking_mode <> 'manual'
       and new.question_type::text not in ('free_response', 'written_explanation', 'manual_response') then
      if not exists (
        select 1 from public.question_answer_keys ak
        where ak.question_id = new.id
      ) then
        raise exception 'Published objective questions must define a question_answer_keys entry.';
      end if;
    end if;

    if new.question_type::text in ('single_choice', 'multiple_choice', 'multiple_response', 'true_false') then
      if not exists (
        select 1 from public.question_options qo
        where qo.question_id = new.id
      ) then
        raise exception 'Published choice questions must define at least one answer option.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_questions_protect_platform_approval on public.questions;
create trigger trg_questions_protect_platform_approval
  before insert or update on public.questions
  for each row
  execute function public.protect_question_platform_approval();

create or replace function public.validate_assessment_before_publish()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
begin
  if not public.is_trusted_service_role() then
    if auth.uid() is null or not public.is_active_account() then
      raise exception 'Active authenticated account required to modify assessments.';
    end if;
    if not public.is_admin() then
      if tg_op = 'INSERT' then
        if new.class_id is null then
          raise exception 'Only administrators may create platform-level assessments.';
        end if;
        if not public.is_class_lecturer(new.class_id) then
          raise exception 'Lecturers may create assessments only for classes they own.';
        end if;
        new.created_by := auth.uid();
        new.admin_explanations_released := false;
      elsif tg_op = 'UPDATE' then
        if new.class_id is distinct from old.class_id and new.class_id is null then
          raise exception 'Lecturers cannot convert a class assessment into a platform-level assessment.';
        end if;
        if new.created_by is distinct from old.created_by then
          raise exception 'Assessment owner cannot be reassigned.';
        end if;
        if new.admin_explanations_released is distinct from old.admin_explanations_released
           and new.admin_explanations_released = true
           and (new.due_at is not null or new.max_attempts is not null) then
          raise exception 'Explanations on timed/closed or attempt-limited assessments are released strictly after close date and exhausted attempts.';
        end if;
      end if;
    end if;
  end if;

  if new.status::text = 'published' then
    if not exists (
      select 1
      from public.assessment_questions aq
      where aq.assessment_id = new.id
    ) then
      raise exception 'Published assessments must contain at least one question.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_assessments_validate_publish on public.assessments;
create trigger trg_assessments_validate_publish
  before insert or update on public.assessments
  for each row
  execute function public.validate_assessment_before_publish();

create or replace function public.capture_assessment_attempt_snapshot()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  assess_rec public.assessments%rowtype;
begin
  select * into assess_rec
  from public.assessments
  where id = new.assessment_id;

  insert into public.assessment_attempt_snapshots (
    attempt_id,
    assessment_question_id,
    question_id,
    sort_order,
    points,
    question_prompt,
    question_type,
    notation_data,
    options_snapshot,
    correct_option_id_snapshot,
    accepted_answers_snapshot,
    topic_snapshot,
    audio_data,
    rubric_snapshot,
    explanation_snapshot,
    marking_mode_snapshot,
    partial_credit_enabled_snapshot,
    grading_config_snapshot,
    option_order
  )
  select
    new.id,
    aq.id,
    q.id,
    case
      when coalesce(assess_rec.randomize_questions, false) then
        (row_number() over (order by md5(new.id::text || ':' || aq.id::text)))::integer - 1
      else aq.sort_order
    end,
    aq.points,
    q.prompt,
    q.question_type,
    q.notation_data,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', qo.id,
            'option_label', qo.option_label,
            'option_value', qo.option_value,
            'notation_data', qo.notation_data,
            'sort_order', qo.sort_order
          )
          order by
            case when coalesce(assess_rec.shuffle_options, false)
              then md5(new.id::text || ':' || qo.id::text)
              else lpad(qo.sort_order::text, 8, '0') || ':' || qo.id::text
            end
        )
        from public.question_options qo
        where qo.question_id = q.id
      ),
      '[]'::jsonb
    ),
    ak.correct_option_id,
    coalesce(ak.accepted_answers, '[]'::jsonb),
    q.topic,
    q.audio_data,
    coalesce(q.grading_instructions, ak.rubric),
    ak.explanation,
    q.marking_mode,
    q.partial_credit_enabled,
    coalesce(q.grading_config, '{}'::jsonb),
    coalesce(
      (
        select jsonb_agg(
          qo.id
          order by
            case when coalesce(assess_rec.shuffle_options, false)
              then md5(new.id::text || ':' || qo.id::text)
              else lpad(qo.sort_order::text, 8, '0') || ':' || qo.id::text
            end
        )
        from public.question_options qo
        where qo.question_id = q.id
      ),
      '[]'::jsonb
    )
  from public.assessment_questions aq
  join public.questions q on q.id = aq.question_id
  left join public.question_answer_keys ak on ak.question_id = q.id
  where aq.assessment_id = new.assessment_id;

  return new;
end;
$$;

create or replace function public.prevent_snapshot_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'Assessment attempt snapshots are immutable and cannot be modified.';
  end if;

  if tg_op = 'DELETE' then
    if not public.is_trusted_service_role()
       and not (auth.uid() is not null and public.is_active_account() and public.is_admin()) then
      raise exception 'Assessment attempt snapshots cannot be deleted.';
    end if;
    return old;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_assessment_attempt_snapshots_immutable on public.assessment_attempt_snapshots;
create trigger trg_assessment_attempt_snapshots_immutable
  before update or delete on public.assessment_attempt_snapshots
  for each row
  execute function public.prevent_snapshot_mutation();

create or replace function public._assessment_has_attempts(target_assessment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select exists (
    select 1
    from public.assessment_attempts aa
    where aa.assessment_id = target_assessment_id
  );
$$;

revoke all on function public._assessment_has_attempts(uuid) from public, anon;
grant execute on function public._assessment_has_attempts(uuid) to authenticated, service_role;

create or replace function public._has_verified_deadline_audit_in_tx(
  p_assessment_id uuid,
  p_old_due_at timestamptz,
  p_new_due_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select exists (
    select 1
    from public.assessment_deadline_audit_log dal
    where dal.assessment_id = p_assessment_id
      and dal.txid = pg_catalog.txid_current()
      and dal.previous_due_at is not distinct from p_old_due_at
      and dal.new_due_at is not distinct from p_new_due_at
      and dal.actor_role in ('administrator', 'service_role')
      and nullif(btrim(dal.reason), '') is not null
  );
$$;

revoke all on function public._has_verified_deadline_audit_in_tx(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public._has_verified_deadline_audit_in_tx(uuid, timestamptz, timestamptz) to service_role;

create or replace function public._get_profile_display_name(target_user_id uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select p.display_name
  from public.profiles p
  where p.id = target_user_id
  limit 1;
$$;

revoke all on function public._get_profile_display_name(uuid) from public, anon, authenticated;
grant execute on function public._get_profile_display_name(uuid) to service_role;

create or replace function public.freeze_attempted_assessment_settings()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  is_deadline_reduction_or_clear boolean := false;
begin
  if public._assessment_has_attempts(old.id) then
    if new.class_id is distinct from old.class_id
       or new.course_id is distinct from old.course_id
       or new.pass_score_percent is distinct from old.pass_score_percent
       or new.duration_minutes is distinct from old.duration_minutes
       or new.max_attempts is distinct from old.max_attempts
       or new.available_from is distinct from old.available_from
       or new.randomize_questions is distinct from old.randomize_questions
       or new.shuffle_options is distinct from old.shuffle_options
       or new.feedback_release_policy is distinct from old.feedback_release_policy then
      raise exception 'Core assessment settings cannot be changed after attempts exist.';
    end if;

    if new.due_at is distinct from old.due_at then
      is_deadline_reduction_or_clear := (
        (old.due_at is not null and new.due_at is null)
        or (old.due_at is null and new.due_at is not null)
        or (old.due_at is not null and new.due_at is not null and new.due_at < old.due_at)
      );

      if is_deadline_reduction_or_clear then
        if pg_catalog.current_user is distinct from 'postgres'
           or not public._has_verified_deadline_audit_in_tx(old.id, old.due_at, new.due_at) then
          raise exception 'Shortening, adding, or clearing assessment due_at after attempts exist requires admin_update_assessment_deadline() with an audit reason.';
        end if;
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.freeze_attempted_assessment_settings() from public, anon, authenticated;

create or replace function public.freeze_attempted_question_changes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if exists (
    select 1
    from public.assessment_questions aq
    join public.assessment_attempts aa on aa.assessment_id = aq.assessment_id
    where aq.question_id = old.id
  ) then
    if tg_op = 'DELETE' then
      raise exception 'Questions used in attempted assessments cannot be deleted.';
    end if;
    if new.prompt is distinct from old.prompt
       or new.question_type is distinct from old.question_type
       or new.notation_data is distinct from old.notation_data
       or new.audio_data is distinct from old.audio_data
       or new.points is distinct from old.points
       or new.marking_mode is distinct from old.marking_mode
       or new.partial_credit_enabled is distinct from old.partial_credit_enabled
       or new.grading_config is distinct from old.grading_config
       or new.grading_instructions is distinct from old.grading_instructions
       or new.topic is distinct from old.topic then
      raise exception 'Questions used in attempted assessments cannot be altered.';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.protect_assessment_attempt_integrity()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  target_assessment public.assessments%rowtype;
  existing_count integer;
  next_number integer;
  computed_max_points numeric(8,2);
  is_trusted_caller boolean;
begin
  is_trusted_caller := (
    pg_catalog.current_user in ('postgres', 'service_role')
    or public.is_trusted_service_role()
  );

  select * into target_assessment
  from public.assessments
  where id = new.assessment_id;

  if not found then
    raise exception 'Referenced assessment does not exist.';
  end if;

  if tg_op = 'INSERT' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext(new.assessment_id::text),
      pg_catalog.hashtext(new.user_id::text)
    );

    if not is_trusted_caller then
      raise exception 'Assessment attempts must be started via start_assessment_attempt().';
    end if;

    select coalesce(sum(aq.points), 0)::numeric(8,2)
    into computed_max_points
    from public.assessment_questions aq
    where aq.assessment_id = new.assessment_id;

    if computed_max_points <= 0 then
      raise exception 'Cannot start an attempt for an assessment with no questions.';
    end if;

    select count(*), coalesce(max(attempt_number), 0) + 1
    into existing_count, next_number
    from public.assessment_attempts
    where assessment_id = new.assessment_id
      and user_id = new.user_id;

    if new.attempt_number is null or new.attempt_number <= 0 then
      new.attempt_number := next_number;
    end if;

    if new.max_points is null then
      new.max_points := computed_max_points;
    end if;

    if new.pass_score_percent_snapshot is null then
      new.pass_score_percent_snapshot := target_assessment.pass_score_percent;
    end if;

    return new;
  end if;

  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    if not is_trusted_caller then
      raise exception 'Direct updates to assessment_attempts are prohibited; use trusted RPCs.';
    end if;
    return new;
  end if;

  return new;
end;
$$;

create or replace function public.protect_assessment_response_integrity()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  parent_attempt public.assessment_attempts%rowtype;
  linked_aq public.assessment_questions%rowtype;
  is_trusted_caller boolean;
begin
  is_trusted_caller := (
    pg_catalog.current_user in ('postgres', 'service_role')
    or public.is_trusted_service_role()
  );

  if not is_trusted_caller then
    raise exception 'Direct writes to assessment_responses are prohibited; use trusted RPCs.';
  end if;

  select * into parent_attempt
  from public.assessment_attempts
  where id = new.attempt_id;

  if not found then
    raise exception 'Referenced assessment attempt does not exist.';
  end if;

  select * into linked_aq
  from public.assessment_questions
  where id = new.assessment_question_id;

  if not found or linked_aq.assessment_id <> parent_attempt.assessment_id then
    raise exception 'assessment_question_id does not belong to this assessment attempt.';
  end if;

  if new.question_id <> linked_aq.question_id then
    raise exception 'question_id must match the referenced assessment_question.';
  end if;

  if new.selected_option_id is not null then
    if not exists (
      select 1
      from public.question_options qo
      where qo.id = new.selected_option_id
        and qo.question_id = new.question_id
    ) then
      raise exception 'selected_option_id does not belong to the referenced question.';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
  end if;

  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. Hardened RLS Policies (Platform Isolation & Cross-Lecturer Protection)
-- ----------------------------------------------------------------------------

drop policy if exists questions_select_accessible on public.questions;
create policy questions_select_accessible
  on public.questions
  for select
  to authenticated
  using (public.can_read_question(id));

drop policy if exists questions_insert_admin_or_author_lecturer on public.questions;
create policy questions_insert_admin_or_author_lecturer
  on public.questions
  for insert
  to authenticated
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and created_by = auth.uid()
        and is_platform_approved = false
      )
    )
  );

drop policy if exists questions_update_admin_or_author_lecturer on public.questions;
create policy questions_update_admin_or_author_lecturer
  on public.questions
  for update
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (public.is_lecturer() and created_by = auth.uid() and is_platform_approved = false)
    )
  )
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (public.is_lecturer() and created_by = auth.uid() and is_platform_approved = false)
    )
  );

drop policy if exists questions_delete_admin_or_author_lecturer on public.questions;
create policy questions_delete_admin_or_author_lecturer
  on public.questions
  for delete
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (public.is_lecturer() and created_by = auth.uid() and is_platform_approved = false)
    )
  );

drop policy if exists question_options_select_accessible on public.question_options;
create policy question_options_select_accessible
  on public.question_options
  for select
  to authenticated
  using (public.is_active_account() and public.can_read_question(question_id));

drop policy if exists question_options_insert_admin_or_author_lecturer on public.question_options;
create policy question_options_insert_admin_or_author_lecturer
  on public.question_options
  for insert
  to authenticated
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_options.question_id
            and q.created_by = auth.uid()
            and q.is_platform_approved = false
        )
      )
    )
  );

drop policy if exists question_options_update_admin_or_author_lecturer on public.question_options;
create policy question_options_update_admin_or_author_lecturer
  on public.question_options
  for update
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_options.question_id
            and q.created_by = auth.uid()
            and q.is_platform_approved = false
        )
      )
    )
  )
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_options.question_id
            and q.created_by = auth.uid()
            and q.is_platform_approved = false
        )
      )
    )
  );

drop policy if exists question_options_delete_admin_or_author_lecturer on public.question_options;
create policy question_options_delete_admin_or_author_lecturer
  on public.question_options
  for delete
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_options.question_id
            and q.created_by = auth.uid()
            and q.is_platform_approved = false
        )
      )
    )
  );

drop policy if exists question_answer_keys_restricted_select on public.question_answer_keys;
create policy question_answer_keys_restricted_select
  on public.question_answer_keys
  for select
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_answer_keys.question_id
            and q.created_by = auth.uid()
        )
      )
    )
  );

drop policy if exists question_answer_keys_restricted_insert on public.question_answer_keys;
create policy question_answer_keys_restricted_insert
  on public.question_answer_keys
  for insert
  to authenticated
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_answer_keys.question_id
            and q.created_by = auth.uid()
            and q.is_platform_approved = false
        )
      )
    )
  );

drop policy if exists question_answer_keys_restricted_update on public.question_answer_keys;
create policy question_answer_keys_restricted_update
  on public.question_answer_keys
  for update
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_answer_keys.question_id
            and q.created_by = auth.uid()
            and q.is_platform_approved = false
        )
      )
    )
  )
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_answer_keys.question_id
            and q.created_by = auth.uid()
            and q.is_platform_approved = false
        )
      )
    )
  );

drop policy if exists question_answer_keys_restricted_delete on public.question_answer_keys;
create policy question_answer_keys_restricted_delete
  on public.question_answer_keys
  for delete
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.questions q
          where q.id = question_answer_keys.question_id
            and q.created_by = auth.uid()
            and q.is_platform_approved = false
        )
      )
    )
  );

drop policy if exists assessments_select_accessible on public.assessments;
create policy assessments_select_accessible
  on public.assessments
  for select
  to authenticated
  using (public.can_access_assessment(id));

drop policy if exists assessments_insert_lecturer_or_admin on public.assessments;
create policy assessments_insert_lecturer_or_admin
  on public.assessments
  for insert
  to authenticated
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and class_id is not null
        and public.is_class_lecturer(class_id)
        and created_by = auth.uid()
      )
    )
  );

drop policy if exists assessments_update_lecturer_or_admin on public.assessments;
create policy assessments_update_lecturer_or_admin
  on public.assessments
  for update
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and class_id is not null
        and public.is_class_lecturer(class_id)
        and created_by = auth.uid()
      )
    )
  )
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and class_id is not null
        and public.is_class_lecturer(class_id)
        and created_by = auth.uid()
      )
    )
  );

drop policy if exists assessments_delete_lecturer_or_admin on public.assessments;
create policy assessments_delete_lecturer_or_admin
  on public.assessments
  for delete
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and class_id is not null
        and public.is_class_lecturer(class_id)
        and created_by = auth.uid()
      )
    )
  );

drop policy if exists assessment_questions_insert_lecturer_or_admin on public.assessment_questions;
create policy assessment_questions_insert_lecturer_or_admin
  on public.assessment_questions
  for insert
  to authenticated
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.assessments a
          where a.id = assessment_questions.assessment_id
            and a.class_id is not null
            and public.is_class_lecturer(a.class_id)
            and a.created_by = auth.uid()
        )
        and exists (
          select 1
          from public.questions q
          where q.id = assessment_questions.question_id
            and (
              q.created_by = auth.uid()
              or (q.is_platform_approved = true and q.status = 'published'::public.content_status)
            )
        )
      )
    )
  );

drop policy if exists assessment_questions_update_lecturer_or_admin on public.assessment_questions;
create policy assessment_questions_update_lecturer_or_admin
  on public.assessment_questions
  for update
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.assessments a
          where a.id = assessment_questions.assessment_id
            and a.class_id is not null
            and public.is_class_lecturer(a.class_id)
            and a.created_by = auth.uid()
        )
      )
    )
  )
  with check (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.assessments a
          where a.id = assessment_questions.assessment_id
            and a.class_id is not null
            and public.is_class_lecturer(a.class_id)
            and a.created_by = auth.uid()
        )
        and exists (
          select 1
          from public.questions q
          where q.id = assessment_questions.question_id
            and (
              q.created_by = auth.uid()
              or (q.is_platform_approved = true and q.status = 'published'::public.content_status)
            )
        )
      )
    )
  );

drop policy if exists assessment_questions_delete_lecturer_or_admin on public.assessment_questions;
create policy assessment_questions_delete_lecturer_or_admin
  on public.assessment_questions
  for delete
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or (
        public.is_lecturer()
        and exists (
          select 1
          from public.assessments a
          where a.id = assessment_questions.assessment_id
            and a.class_id is not null
            and public.is_class_lecturer(a.class_id)
            and a.created_by = auth.uid()
        )
      )
    )
  );

-- Force learner & educator attempts/responses strictly through trusted RPCs
revoke insert, update, delete on table public.assessment_attempts from public, anon, authenticated;
drop policy if exists assessment_attempts_insert_own on public.assessment_attempts;

drop policy if exists assessment_attempts_update_own_or_admin on public.assessment_attempts;
create policy assessment_attempts_update_own_or_admin
  on public.assessment_attempts
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke insert, update, delete on table public.assessment_responses from public, anon, authenticated;
drop policy if exists assessment_responses_insert_attempt_owner on public.assessment_responses;
drop policy if exists assessment_responses_update_owner_lecturer_or_admin on public.assessment_responses;

drop policy if exists assessments_select_deadline_role on public.assessments;
drop policy if exists assessments_update_deadline_role on public.assessments;

drop policy if exists assessment_grading_audit_select_scoped on public.assessment_grading_audit_log;
create policy assessment_grading_audit_select_scoped
  on public.assessment_grading_audit_log
  for select
  to authenticated
  using (
    public.is_active_account()
    and (
      public.is_admin()
      or public.is_attempt_lecturer(attempt_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 8. Trusted Lifecycle, Grading, Manual Marking, Review & Analytics RPCs
-- ----------------------------------------------------------------------------

create or replace function public.grade_assessment_attempt(target_attempt_id uuid)
returns public.assessment_attempts
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  is_service boolean := public.is_trusted_service_role();
  target_attempt public.assessment_attempts%rowtype;
  target_assessment public.assessments%rowtype;
  snap public.assessment_attempt_snapshots%rowtype;
  resp public.assessment_responses%rowtype;
  sub_payload jsonb;
  sub_option_id uuid;
  sub_text text;
  sub_num numeric;
  selected_ids text[];
  expected_ids text[];
  expected_elem jsonb;
  expected_text text;
  matched_count integer;
  wrong_count integer;
  expected_count integer;
  tolerance numeric;
  expected_num numeric;
  awarded numeric(6,2);
  correct_flag boolean;
  is_manual_item boolean;
  has_pending_manual boolean := false;
  total_score_points numeric(8,2) := 0;
  total_max_points numeric(8,2) := 0;
  effective_pass numeric(5,2);
  computed_percent numeric(5,2) := 0;
  did_pass boolean;
  next_status public.attempt_status;
  updated_attempt public.assessment_attempts%rowtype;
  actor_role_label text;
  actor_display text;
begin
  select * into target_attempt
  from public.assessment_attempts
  where id = target_attempt_id
  for update;

  if not found then
    raise exception 'Assessment attempt not found.';
  end if;

  if target_attempt.status::text = 'in_progress' then
    raise exception 'Attempt must be submitted or expired before grading.';
  end if;

  if not is_service then
    if caller_id is null or not public.is_active_account() then
      raise exception 'Active authenticated account required to grade this attempt.';
    end if;
    if not (
      public.is_admin()
      or public.is_attempt_lecturer(target_attempt_id)
      or target_attempt.user_id = caller_id
    ) then
      raise exception 'You do not have permission to grade this attempt.';
    end if;
    if target_attempt.status::text = 'graded' and not public.is_admin() then
      raise exception 'Attempt is already graded; use admin_regrade_assessment_attempt().';
    end if;
  end if;

  select * into target_assessment
  from public.assessments
  where id = target_attempt.assessment_id;

  actor_role_label := case
    when is_service then 'service_role'
    when public.is_admin() then 'administrator'
    when public.is_attempt_lecturer(target_attempt_id) then 'lecturer'
    else 'learner'
  end;
  actor_display := coalesce(public._get_profile_display_name(caller_id), actor_role_label);

  for snap in
    select *
    from public.assessment_attempt_snapshots s
    where s.attempt_id = target_attempt_id
    order by s.sort_order, s.id
  loop
    total_max_points := total_max_points + snap.points;

    select * into resp
    from public.assessment_responses r
    where r.attempt_id = target_attempt_id
      and r.assessment_question_id = snap.assessment_question_id
    for update;

    is_manual_item := (
      snap.marking_mode_snapshot = 'manual'
      or snap.question_type::text in ('free_response', 'written_explanation', 'manual_response')
    );

    if not found then
      if is_manual_item then
        -- Unanswered manually marked questions explicitly require educator marking decisions
        insert into public.assessment_responses (
          attempt_id,
          assessment_question_id,
          question_id,
          selected_option_id,
          response_payload,
          is_correct,
          points_awarded,
          manual_status,
          grading_rule_version,
          answered_at
        ) values (
          target_attempt_id,
          snap.assessment_question_id,
          snap.question_id,
          null,
          null,
          null,
          null,
          'pending',
          'orgekwo-v1',
          coalesce(target_attempt.submitted_at, now())
        );
        has_pending_manual := true;
      else
        -- Skipped objective question receives explicit 0.00 score row
        insert into public.assessment_responses (
          attempt_id,
          assessment_question_id,
          question_id,
          selected_option_id,
          response_payload,
          is_correct,
          points_awarded,
          manual_status,
          grading_rule_version,
          graded_at,
          answered_at
        ) values (
          target_attempt_id,
          snap.assessment_question_id,
          snap.question_id,
          null,
          null,
          false,
          0.00,
          'not_applicable',
          'orgekwo-v1',
          now(),
          coalesce(target_attempt.submitted_at, now())
        );
      end if;
      continue;
    end if;

    -- Manual response handling: preserve finalized awards; keep unfinalized items pending
    if is_manual_item or snap.marking_mode_snapshot = 'hybrid' then
      if resp.manual_status = 'finalized' and resp.points_awarded is not null then
        total_score_points := total_score_points + least(resp.points_awarded, snap.points::numeric);
        continue;
      elsif is_manual_item then
        update public.assessment_responses
        set manual_status = case when manual_status = 'draft' then 'draft' else 'pending' end,
            grading_rule_version = 'orgekwo-v1'
        where id = resp.id;
        has_pending_manual := true;
        continue;
      end if;
    end if;

    sub_payload := coalesce(resp.response_payload, '{}'::jsonb);
    sub_option_id := resp.selected_option_id;
    sub_text := coalesce(
      sub_payload->>'text',
      sub_payload->>'answer',
      sub_payload->>'selectedOptionValue',
      ''
    );
    awarded := 0.00;
    correct_flag := false;

    if snap.question_type::text in ('single_choice', 'multiple_choice', 'true_false') then
      if sub_option_id is not null and snap.correct_option_id_snapshot is not null then
        if sub_option_id = snap.correct_option_id_snapshot then
          awarded := snap.points::numeric;
          correct_flag := true;
        end if;
      elsif sub_text <> '' then
        for expected_elem in select jsonb_array_elements(snap.accepted_answers_snapshot) loop
          expected_text := case
            when jsonb_typeof(expected_elem) = 'string' then expected_elem #>> '{}'
            else coalesce(expected_elem->>'value', expected_elem->>'text', expected_elem::text)
          end;
          if lower(public.normalize_assessment_text(sub_text))
             = lower(public.normalize_assessment_text(expected_text)) then
            awarded := snap.points::numeric;
            correct_flag := true;
            exit;
          end if;
        end loop;
      end if;

    elsif snap.question_type::text = 'multiple_response' then
      select coalesce(array_agg(distinct val), '{}'::text[])
      into selected_ids
      from jsonb_array_elements_text(coalesce(sub_payload->'selectedOptionIds', '[]'::jsonb)) as val;

      select coalesce(array_agg(distinct
        case
          when jsonb_typeof(el) = 'string' then el #>> '{}'
          else coalesce(el->>'optionId', el->>'id', el->>'value', '')
        end
      ), '{}'::text[])
      into expected_ids
      from jsonb_array_elements(snap.accepted_answers_snapshot) as el;

      if array_length(selected_ids, 1) is null and sub_option_id is not null then
        selected_ids := array[sub_option_id::text];
      end if;

      expected_count := coalesce(array_length(expected_ids, 1), 0);
      if expected_count > 0 then
        select count(*)::integer into matched_count
        from unnest(selected_ids) s
        where s = any(expected_ids);

        select count(*)::integer into wrong_count
        from unnest(selected_ids) s
        where not (s = any(expected_ids));

        if matched_count = expected_count and wrong_count = 0 then
          awarded := snap.points::numeric;
          correct_flag := true;
        elsif snap.partial_credit_enabled_snapshot then
          awarded := greatest(
            0::numeric,
            least(
              snap.points::numeric,
              round(((matched_count::numeric - wrong_count::numeric) / expected_count::numeric) * snap.points::numeric, 2)
            )
          );
          correct_flag := (awarded >= snap.points::numeric);
        end if;
      end if;

    elsif snap.question_type::text = 'numeric_structured' then
      tolerance := coalesce((snap.grading_config_snapshot->>'tolerance')::numeric, 0);
      begin
        sub_num := (coalesce(sub_payload->>'number', sub_text))::numeric;
      exception when others then
        sub_num := null;
      end;

      if sub_num is not null then
        for expected_elem in select jsonb_array_elements(snap.accepted_answers_snapshot) loop
          begin
            expected_num := case
              when jsonb_typeof(expected_elem) = 'number' then (expected_elem #>> '{}')::numeric
              when jsonb_typeof(expected_elem) = 'string' then (expected_elem #>> '{}')::numeric
              else (expected_elem->>'value')::numeric
            end;
          exception when others then
            expected_num := null;
          end;

          if expected_num is not null and abs(sub_num - expected_num) <= tolerance then
            awarded := snap.points::numeric;
            correct_flag := true;
            exit;
          end if;
        end loop;
      end if;

    else
      -- Theory, notation interpretation, listening/aural, chord/interval/rhythm/pitch entry
      if sub_option_id is not null and snap.correct_option_id_snapshot is not null then
        if sub_option_id = snap.correct_option_id_snapshot then
          awarded := snap.points::numeric;
          correct_flag := true;
        end if;
      elsif sub_text <> '' then
        for expected_elem in select jsonb_array_elements(snap.accepted_answers_snapshot) loop
          expected_text := case
            when jsonb_typeof(expected_elem) = 'string' then expected_elem #>> '{}'
            else coalesce(expected_elem->>'value', expected_elem->>'text', expected_elem::text)
          end;
          if public.compare_music_answer(sub_text, expected_text, snap.grading_config_snapshot) then
            awarded := snap.points::numeric;
            correct_flag := true;
            exit;
          end if;
        end loop;
      end if;
    end if;

    update public.assessment_responses
    set is_correct = correct_flag,
        points_awarded = awarded,
        manual_status = case when snap.marking_mode_snapshot = 'hybrid' and not correct_flag then 'pending' else 'not_applicable' end,
        grading_rule_version = 'orgekwo-v1',
        graded_at = now()
    where id = resp.id;

    if snap.marking_mode_snapshot = 'hybrid' and not correct_flag then
      has_pending_manual := true;
    else
      total_score_points := total_score_points + awarded;
    end if;
  end loop;

  effective_pass := coalesce(target_attempt.pass_score_percent_snapshot, target_assessment.pass_score_percent, 70.00);
  if total_max_points > 0 then
    computed_percent := round((total_score_points / total_max_points) * 100.00, 2);
  else
    computed_percent := 0.00;
  end if;

  if has_pending_manual then
    next_status := case
      when target_attempt.status::text = 'expired' then 'expired'::public.attempt_status
      else 'submitted'::public.attempt_status
    end;
    did_pass := null;
  else
    next_status := 'graded'::public.attempt_status;
    did_pass := (computed_percent >= effective_pass);
  end if;

  update public.assessment_attempts
  set status = next_status,
      submitted_at = coalesce(submitted_at, now()),
      graded_at = case when has_pending_manual then null else now() end,
      manual_review_required = has_pending_manual,
      score_points = total_score_points,
      max_points = total_max_points,
      score_percent = computed_percent,
      passed = did_pass
  where id = target_attempt_id
  returning * into updated_attempt;

  insert into public.assessment_grading_audit_log (
    attempt_id,
    event_type,
    actor_id,
    actor_role,
    actor_display_snapshot,
    new_points,
    previous_status,
    new_status,
    grading_rule_version,
    details
  ) values (
    target_attempt_id,
    'auto_grade',
    caller_id,
    actor_role_label,
    actor_display,
    total_score_points,
    target_attempt.status::text,
    next_status::text,
    'orgekwo-v1',
    jsonb_build_object(
      'max_points', total_max_points,
      'score_percent', computed_percent,
      'manual_review_required', has_pending_manual
    )
  );

  return updated_attempt;
end;
$$;

create or replace function public.start_assessment_attempt(target_assessment_id uuid)
returns public.assessment_attempts
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  target_assessment public.assessments%rowtype;
  existing_active public.assessment_attempts%rowtype;
  existing_count integer := 0;
  next_number integer := 1;
  computed_max_points numeric(8,2) := 0;
  computed_expires_at timestamptz;
  created_attempt public.assessment_attempts%rowtype;
begin
  if caller_id is null or not public.is_active_account() then
    raise exception 'Active authenticated account required to start an assessment attempt.';
  end if;

  if not public.can_access_assessment(target_assessment_id) then
    raise exception 'You do not have permission to access this assessment.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(target_assessment_id::text),
    pg_catalog.hashtext(caller_id::text)
  );

  select * into target_assessment
  from public.assessments
  where id = target_assessment_id;

  if not found then
    raise exception 'Assessment not found.';
  end if;

  if target_assessment.status::text <> 'published' and not public.is_admin() then
    raise exception 'Assessment is not published.';
  end if;

  -- Check for existing active attempt first (idempotent resume & stale expiry handling)
  select * into existing_active
  from public.assessment_attempts
  where assessment_id = target_assessment_id
    and user_id = caller_id
    and status::text = 'in_progress'
  for update;

  if found then
    if (existing_active.expires_at is not null and now() > existing_active.expires_at)
       or (target_assessment.due_at is not null and now() > target_assessment.due_at) then
      update public.assessment_attempts
      set status = 'expired'::public.attempt_status,
          submitted_at = coalesce(existing_active.expires_at, target_assessment.due_at, now())
      where id = existing_active.id;
      perform public.grade_assessment_attempt(existing_active.id);
    else
      return existing_active;
    end if;
  end if;

  if target_assessment.available_from is not null and now() < target_assessment.available_from then
    raise exception 'Assessment is not open yet.';
  end if;

  if target_assessment.due_at is not null and now() > target_assessment.due_at then
    raise exception 'Assessment deadline has passed.';
  end if;

  select coalesce(sum(aq.points), 0)::numeric(8,2)
  into computed_max_points
  from public.assessment_questions aq
  where aq.assessment_id = target_assessment_id;

  if computed_max_points <= 0 then
    raise exception 'Assessment has no questions configured.';
  end if;

  select count(*)::integer, coalesce(max(attempt_number), 0)::integer + 1
  into existing_count, next_number
  from public.assessment_attempts
  where assessment_id = target_assessment_id
    and user_id = caller_id;

  if target_assessment.max_attempts is not null and existing_count >= target_assessment.max_attempts then
    raise exception 'Maximum attempt limit reached for this assessment.';
  end if;

  computed_expires_at := null;
  if target_assessment.duration_minutes is not null then
    computed_expires_at := now() + make_interval(mins => target_assessment.duration_minutes);
  end if;
  if target_assessment.due_at is not null then
    if computed_expires_at is null or target_assessment.due_at < computed_expires_at then
      computed_expires_at := target_assessment.due_at;
    end if;
  end if;

  insert into public.assessment_attempts (
    assessment_id,
    user_id,
    attempt_number,
    status,
    started_at,
    expires_at,
    max_points,
    pass_score_percent_snapshot
  ) values (
    target_assessment_id,
    caller_id,
    next_number,
    'in_progress'::public.attempt_status,
    now(),
    computed_expires_at,
    computed_max_points,
    target_assessment.pass_score_percent
  )
  returning * into created_attempt;

  return created_attempt;
end;
$$;

create or replace function public.save_assessment_response(
  target_attempt_id uuid,
  target_assessment_question_id uuid,
  p_selected_option_id uuid default null,
  p_response_payload jsonb default null,
  p_is_flagged boolean default false
)
returns public.assessment_responses
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  att public.assessment_attempts%rowtype;
  assess public.assessments%rowtype;
  snap public.assessment_attempt_snapshots%rowtype;
  saved_resp public.assessment_responses%rowtype;
begin
  if caller_id is null or not public.is_active_account() then
    raise exception 'Authentication required to save assessment responses.';
  end if;

  if p_response_payload is not null and jsonb_typeof(p_response_payload) <> 'object' then
    raise exception 'response_payload must be a JSON object.';
  end if;

  select * into att
  from public.assessment_attempts
  where id = target_attempt_id
  for update;

  if not found or att.user_id <> caller_id then
    raise exception 'Attempt not found or not owned by caller.';
  end if;

  if att.status::text <> 'in_progress' then
    raise exception 'Attempt is already closed for edits.';
  end if;

  select * into assess
  from public.assessments
  where id = att.assessment_id;

  if (att.expires_at is not null and now() > att.expires_at)
     or (assess.due_at is not null and now() > assess.due_at) then
    raise exception 'Assessment time has expired.';
  end if;

  select * into snap
  from public.assessment_attempt_snapshots
  where attempt_id = target_attempt_id
    and assessment_question_id = target_assessment_question_id;

  if not found then
    raise exception 'Question snapshot does not belong to this attempt.';
  end if;

  insert into public.assessment_responses (
    attempt_id,
    assessment_question_id,
    question_id,
    selected_option_id,
    response_payload,
    is_flagged,
    answered_at
  ) values (
    target_attempt_id,
    target_assessment_question_id,
    snap.question_id,
    p_selected_option_id,
    p_response_payload,
    coalesce(p_is_flagged, false),
    now()
  )
  on conflict (attempt_id, assessment_question_id) do update
  set selected_option_id = excluded.selected_option_id,
      response_payload = excluded.response_payload,
      is_flagged = excluded.is_flagged,
      answered_at = now()
  returning * into saved_resp;

  update public.assessment_attempts
  set last_saved_at = now()
  where id = target_attempt_id;

  return saved_resp;
end;
$$;

create or replace function public.submit_assessment_attempt(target_attempt_id uuid)
returns public.assessment_attempts
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  att public.assessment_attempts%rowtype;
  assess public.assessments%rowtype;
  is_expired boolean := false;
begin
  if caller_id is null or not public.is_active_account() then
    raise exception 'Authentication required to submit an attempt.';
  end if;

  select * into att
  from public.assessment_attempts
  where id = target_attempt_id
  for update;

  if not found then
    raise exception 'Assessment attempt not found.';
  end if;

  if not (att.user_id = caller_id or public.is_admin()) then
    raise exception 'You do not have permission to submit this attempt.';
  end if;

  -- Idempotent guard preventing double submission failure
  if att.status::text in ('submitted', 'graded', 'expired') then
    return att;
  end if;

  select * into assess
  from public.assessments
  where id = att.assessment_id;

  is_expired := (
    (att.expires_at is not null and now() > att.expires_at)
    or (assess.due_at is not null and now() > assess.due_at)
  );

  update public.assessment_attempts
  set status = case
        when is_expired then 'expired'::public.attempt_status
        else 'submitted'::public.attempt_status
      end,
      submitted_at = coalesce(submitted_at, now())
  where id = target_attempt_id;

  return public.grade_assessment_attempt(target_attempt_id);
end;
$$;

create or replace function public.get_attempt_questions(target_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  att public.assessment_attempts%rowtype;
  assess public.assessments%rowtype;
  remaining_secs integer;
  items jsonb;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception 'Authentication required.';
  end if;

  select * into att
  from public.assessment_attempts
  where id = target_attempt_id;

  if not found then
    raise exception 'Assessment attempt not found.';
  end if;

  if not (
    att.user_id = auth.uid()
    or public.is_admin()
    or public.is_attempt_lecturer(target_attempt_id)
  ) then
    raise exception 'Permission denied for attempt questions.';
  end if;

  select * into assess
  from public.assessments
  where id = att.assessment_id;

  if att.expires_at is not null then
    remaining_secs := greatest(0, floor(extract(epoch from (att.expires_at - now())))::integer);
  else
    remaining_secs := null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'assessment_question_id', s.assessment_question_id,
        'question_id', s.question_id,
        'sort_order', s.sort_order,
        'points', s.points,
        'prompt', s.question_prompt,
        'question_type', s.question_type::text,
        'topic', s.topic_snapshot,
        'notation_data', s.notation_data,
        'audio_data', s.audio_data,
        'marking_mode', s.marking_mode_snapshot,
        'partial_credit_enabled', s.partial_credit_enabled_snapshot,
        'grading_config', s.grading_config_snapshot,
        'options', s.options_snapshot,
        'selected_option_id', r.selected_option_id,
        'response_payload', r.response_payload,
        'is_flagged', coalesce(r.is_flagged, false),
        'answered_at', r.answered_at
      )
      order by s.sort_order, s.id
    ),
    '[]'::jsonb
  ) into items
  from public.assessment_attempt_snapshots s
  left join public.assessment_responses r
    on r.attempt_id = s.attempt_id
   and r.assessment_question_id = s.assessment_question_id
  where s.attempt_id = target_attempt_id;

  return jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', att.id,
      'assessment_id', att.assessment_id,
      'user_id', att.user_id,
      'attempt_number', att.attempt_number,
      'status', att.status::text,
      'started_at', att.started_at,
      'expires_at', att.expires_at,
      'last_saved_at', att.last_saved_at,
      'remaining_seconds', remaining_secs,
      'max_points', att.max_points
    ),
    'assessment', jsonb_build_object(
      'id', assess.id,
      'title', assess.title,
      'description', assess.description,
      'instructions', assess.instructions,
      'learning_objectives', assess.learning_objectives,
      'level', assess.level::text,
      'duration_minutes', assess.duration_minutes,
      'max_attempts', assess.max_attempts,
      'pass_score_percent', assess.pass_score_percent,
      'due_at', assess.due_at
    ),
    'questions', items
  );
end;
$$;

create or replace function public.manual_grade_assessment_response(
  target_response_id uuid,
  p_points_awarded numeric,
  p_is_correct boolean default null,
  p_grader_feedback text default null,
  p_finalize boolean default false
)
returns public.assessment_responses
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  resp public.assessment_responses%rowtype;
  att public.assessment_attempts%rowtype;
  snap public.assessment_attempt_snapshots%rowtype;
  assess public.assessments%rowtype;
  prev_points numeric(6,2);
  updated_resp public.assessment_responses%rowtype;
  pending_count integer := 0;
  total_score numeric(8,2) := 0;
  total_max numeric(8,2) := 0;
  eff_pass numeric(5,2);
  pct numeric(5,2) := 0;
  actor_role_label text;
begin
  if caller_id is null or not public.is_active_account() then
    raise exception 'Authentication required for manual marking.';
  end if;

  select * into resp
  from public.assessment_responses
  where id = target_response_id
  for update;

  if not found then
    raise exception 'Response row not found.';
  end if;

  select * into att
  from public.assessment_attempts
  where id = resp.attempt_id
  for update;

  if not (public.is_admin() or public.is_attempt_lecturer(att.id)) then
    raise exception 'You do not have permission to mark this attempt.';
  end if;

  if att.user_id = caller_id and not public.is_admin() then
    raise exception 'Educators cannot mark their own assessment attempts.';
  end if;

  if att.status::text = 'in_progress' then
    raise exception 'Cannot manually mark an attempt while still in progress.';
  end if;

  select * into snap
  from public.assessment_attempt_snapshots
  where attempt_id = att.id
    and assessment_question_id = resp.assessment_question_id;

  if not found then
    raise exception 'Snapshot not found for response.';
  end if;

  if p_points_awarded is null or p_points_awarded < 0 or p_points_awarded > snap.points::numeric then
    raise exception 'Awarded marks must be between 0 and question maximum (%).', snap.points;
  end if;

  prev_points := resp.points_awarded;
  actor_role_label := case when public.is_admin() then 'administrator' else 'lecturer' end;

  update public.assessment_responses
  set points_awarded = round(p_points_awarded, 2),
      is_correct = coalesce(p_is_correct, p_points_awarded >= snap.points::numeric),
      grader_feedback = p_grader_feedback,
      manual_status = case when p_finalize then 'finalized' else 'draft' end,
      graded_by = caller_id,
      graded_at = now(),
      grading_rule_version = 'orgekwo-manual-v1'
  where id = target_response_id
  returning * into updated_resp;

  insert into public.assessment_grading_audit_log (
    attempt_id,
    response_id,
    event_type,
    actor_id,
    actor_role,
    actor_display_snapshot,
    previous_points,
    new_points,
    previous_status,
    new_status,
    grading_rule_version,
    details
  ) values (
    att.id,
    resp.id,
    case when p_finalize then 'manual_finalize' else 'manual_draft' end,
    caller_id,
    actor_role_label,
    coalesce(public._get_profile_display_name(caller_id), actor_role_label),
    prev_points,
    round(p_points_awarded, 2),
    resp.manual_status,
    updated_resp.manual_status,
    'orgekwo-manual-v1',
    jsonb_build_object('question_id', resp.question_id, 'max_points', snap.points)
  );

  select count(*)::integer into pending_count
  from public.assessment_responses r
  where r.attempt_id = att.id
    and r.manual_status in ('pending', 'draft');

  select coalesce(sum(s.points), 0)::numeric(8,2)
  into total_max
  from public.assessment_attempt_snapshots s
  where s.attempt_id = att.id;

  select coalesce(sum(coalesce(r.points_awarded, 0)), 0)::numeric(8,2)
  into total_score
  from public.assessment_responses r
  where r.attempt_id = att.id;

  select * into assess from public.assessments where id = att.assessment_id;
  eff_pass := coalesce(att.pass_score_percent_snapshot, assess.pass_score_percent, 70.00);
  pct := case when total_max > 0 then round((total_score / total_max) * 100.00, 2) else 0 end;

  if pending_count = 0 then
    update public.assessment_attempts
    set status = 'graded'::public.attempt_status,
        manual_review_required = false,
        graded_at = now(),
        score_points = total_score,
        max_points = total_max,
        score_percent = pct,
        passed = (pct >= eff_pass)
    where id = att.id;
  else
    update public.assessment_attempts
    set manual_review_required = true,
        score_points = total_score,
        max_points = total_max,
        score_percent = pct
    where id = att.id;
  end if;

  return updated_resp;
end;
$$;

create or replace function public.admin_regrade_assessment_attempt(
  target_attempt_id uuid,
  reason text default null
)
returns public.assessment_attempts
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  is_service boolean := public.is_trusted_service_role();
  prev_att public.assessment_attempts%rowtype;
  regraded public.assessment_attempts%rowtype;
  actor_role_label text;
begin
  if not is_service then
    if caller_id is null or not public.is_active_account() or not public.is_admin() then
      raise exception 'Administrator privileges required to regrade finalized attempts.';
    end if;
  end if;

  select * into prev_att
  from public.assessment_attempts
  where id = target_attempt_id
  for update;

  if not found then
    raise exception 'Assessment attempt not found.';
  end if;

  regraded := public.grade_assessment_attempt(target_attempt_id);
  actor_role_label := case when is_service then 'service_role' else 'administrator' end;

  update public.assessment_attempts
  set regraded_at = now(),
      regraded_by = caller_id,
      regrade_reason = coalesce(nullif(trim(reason), ''), 'Administrative regrade')
  where id = target_attempt_id
  returning * into regraded;

  insert into public.assessment_grading_audit_log (
    attempt_id,
    event_type,
    actor_id,
    actor_role,
    actor_display_snapshot,
    previous_points,
    new_points,
    previous_status,
    new_status,
    grading_rule_version,
    reason
  ) values (
    target_attempt_id,
    'regrade',
    caller_id,
    actor_role_label,
    coalesce(public._get_profile_display_name(caller_id), actor_role_label),
    prev_att.score_points,
    regraded.score_points,
    prev_att.status::text,
    regraded.status::text,
    'orgekwo-v1',
    coalesce(nullif(trim(reason), ''), 'Administrative regrade')
  );

  return regraded;
end;
$$;

create or replace function public.get_graded_attempt_review(target_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  att public.assessment_attempts%rowtype;
  assess public.assessments%rowtype;
  show_explanations boolean;
  items jsonb;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception 'Authentication required.';
  end if;

  select * into att
  from public.assessment_attempts
  where id = target_attempt_id;

  if not found then
    raise exception 'Attempt not found.';
  end if;

  if not (
    att.user_id = auth.uid()
    or public.is_admin()
    or public.is_attempt_lecturer(target_attempt_id)
  ) then
    raise exception 'Permission denied for attempt review.';
  end if;

  select * into assess
  from public.assessments
  where id = att.assessment_id;

  show_explanations := public.is_attempt_explanation_released(target_attempt_id);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'response_id', r.id,
        'assessment_question_id', s.assessment_question_id,
        'question_id', s.question_id,
        'sort_order', s.sort_order,
        'points', s.points,
        'prompt', s.question_prompt,
        'question_type', s.question_type::text,
        'topic', s.topic_snapshot,
        'notation_data', s.notation_data,
        'audio_data', s.audio_data,
        'marking_mode', s.marking_mode_snapshot,
        'rubric', case when (public.is_admin() or public.is_attempt_lecturer(target_attempt_id)) then s.rubric_snapshot else null end,
        'options', s.options_snapshot,
        'selected_option_id', r.selected_option_id,
        'response_payload', r.response_payload,
        'is_correct', r.is_correct,
        'points_awarded', r.points_awarded,
        'manual_status', coalesce(r.manual_status, 'not_applicable'),
        'grader_feedback', r.grader_feedback,
        'grading_rule_version', r.grading_rule_version,
        'explanation', case when show_explanations then s.explanation_snapshot else null end,
        'correct_option_id', case when show_explanations then s.correct_option_id_snapshot else null end,
        'accepted_answers', case when show_explanations then s.accepted_answers_snapshot else '[]'::jsonb end
      )
      order by s.sort_order, s.id
    ),
    '[]'::jsonb
  ) into items
  from public.assessment_attempt_snapshots s
  left join public.assessment_responses r
    on r.attempt_id = s.attempt_id
   and r.assessment_question_id = s.assessment_question_id
  where s.attempt_id = target_attempt_id;

  return jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', att.id,
      'assessment_id', att.assessment_id,
      'user_id', att.user_id,
      'attempt_number', att.attempt_number,
      'status', att.status::text,
      'started_at', att.started_at,
      'submitted_at', att.submitted_at,
      'graded_at', att.graded_at,
      'manual_review_required', att.manual_review_required,
      'score_points', att.score_points,
      'max_points', att.max_points,
      'score_percent', att.score_percent,
      'pass_score_percent_snapshot', att.pass_score_percent_snapshot,
      'passed', att.passed,
      'regraded_at', att.regraded_at,
      'regrade_reason', att.regrade_reason
    ),
    'assessment', jsonb_build_object(
      'id', assess.id,
      'title', assess.title,
      'class_id', assess.class_id,
      'due_at', assess.due_at,
      'max_attempts', assess.max_attempts,
      'admin_explanations_released', assess.admin_explanations_released
    ),
    'explanations_released', show_explanations,
    'items', items
  );
end;
$$;

create or replace function public.get_assessment_analytics(target_assessment_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  assess public.assessments%rowtype;
  summary_json jsonb;
  question_breakdown jsonb;
  topic_breakdown jsonb;
begin
  if auth.uid() is null or not public.is_active_account() then
    raise exception 'Authentication required.';
  end if;

  select * into assess
  from public.assessments
  where id = target_assessment_id;

  if not found then
    raise exception 'Assessment not found.';
  end if;

  if not (
    public.is_admin()
    or (public.is_lecturer() and assess.class_id is not null and public.is_class_lecturer(assess.class_id))
  ) then
    raise exception 'Permission denied for assessment analytics.';
  end if;

  select jsonb_build_object(
    'assessment_id', assess.id,
    'title', assess.title,
    'total_attempts', count(aa.id),
    'unique_participants', count(distinct aa.user_id),
    'completed_attempts', count(aa.id) filter (where aa.status::text in ('submitted', 'graded', 'expired')),
    'graded_attempts', count(aa.id) filter (where aa.status::text = 'graded'),
    'pending_manual_attempts', count(aa.id) filter (where aa.manual_review_required = true),
    'average_score_percent', round(avg(aa.score_percent) filter (where aa.status::text = 'graded'), 2),
    'min_score_percent', min(aa.score_percent) filter (where aa.status::text = 'graded'),
    'max_score_percent', max(aa.score_percent) filter (where aa.status::text = 'graded'),
    'pass_rate_percent', round(
      (count(aa.id) filter (where aa.status::text = 'graded' and aa.passed = true))::numeric
      / nullif(count(aa.id) filter (where aa.status::text = 'graded'), 0)::numeric * 100.0,
      2
    )
  ) into summary_json
  from public.assessment_attempts aa
  where aa.assessment_id = target_assessment_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'question_id', qstats.question_id,
        'prompt', qstats.prompt,
        'topic', qstats.topic,
        'question_type', qstats.question_type,
        'total_seen', qstats.total_seen,
        'unanswered_count', qstats.unanswered_count,
        'correct_count', qstats.correct_count,
        'average_awarded_percent', qstats.avg_pct
      )
    ),
    '[]'::jsonb
  ) into question_breakdown
  from (
    select
      s.question_id,
      max(s.question_prompt) as prompt,
      max(s.topic_snapshot) as topic,
      max(s.question_type::text) as question_type,
      count(*) as total_seen,
      count(*) filter (
        where r.id is null or (r.selected_option_id is null and r.response_payload is null)
      ) as unanswered_count,
      count(*) filter (where r.is_correct = true) as correct_count,
      round(avg(coalesce(r.points_awarded, 0) / nullif(s.points, 0)::numeric * 100.0), 2) as avg_pct
    from public.assessment_attempt_snapshots s
    join public.assessment_attempts aa on aa.id = s.attempt_id
    left join public.assessment_responses r
      on r.attempt_id = s.attempt_id
     and r.assessment_question_id = s.assessment_question_id
    where aa.assessment_id = target_assessment_id
      and aa.status::text in ('submitted', 'graded', 'expired')
    group by s.question_id
  ) as qstats;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'topic', tstats.topic,
        'responses', tstats.responses,
        'average_awarded_percent', tstats.avg_pct
      )
    ),
    '[]'::jsonb
  ) into topic_breakdown
  from (
    select
      s.topic_snapshot as topic,
      count(*) as responses,
      round(avg(coalesce(r.points_awarded, 0) / nullif(s.points, 0)::numeric * 100.0), 2) as avg_pct
    from public.assessment_attempt_snapshots s
    join public.assessment_attempts aa on aa.id = s.attempt_id
    left join public.assessment_responses r
      on r.attempt_id = s.attempt_id
     and r.assessment_question_id = s.assessment_question_id
    where aa.assessment_id = target_assessment_id
      and aa.status::text = 'graded'
    group by s.topic_snapshot
  ) as tstats;

  return jsonb_build_object(
    'summary', summary_json,
    'question_breakdown', question_breakdown,
    'topic_breakdown', topic_breakdown
  );
end;
$$;

create or replace function public.admin_update_assessment_deadline(
  p_assessment_id uuid,
  p_new_due_at timestamptz,
  p_reason text
)
returns public.assessments
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  is_service boolean := public.is_trusted_service_role();
  target_assess public.assessments%rowtype;
  updated_assess public.assessments%rowtype;
  cleaned_reason text := nullif(btrim(p_reason), '');
  actor_role_label text;
  actor_display text;
begin
  if not is_service then
    if caller_id is null or not public.is_active_account() or not public.is_admin() then
      raise exception 'Administrator privileges required to override examination deadlines.';
    end if;
  end if;

  if cleaned_reason is null then
    raise exception 'An administrative audit reason is required to override an examination deadline.';
  end if;

  select * into target_assess
  from public.assessments
  where id = p_assessment_id
  for update;

  if not found then
    raise exception 'Assessment not found.';
  end if;

  if p_new_due_at is not distinct from target_assess.due_at then
    return target_assess;
  end if;

  actor_role_label := case when is_service then 'service_role' else 'administrator' end;
  actor_display := coalesce(public._get_profile_display_name(caller_id), actor_role_label);

  insert into public.assessment_deadline_audit_log (
    assessment_id,
    assessment_title_snapshot,
    actor_id,
    actor_role,
    actor_display_snapshot,
    previous_due_at,
    new_due_at,
    reason,
    txid,
    created_at
  ) values (
    target_assess.id,
    target_assess.title,
    caller_id,
    actor_role_label,
    actor_display,
    target_assess.due_at,
    p_new_due_at,
    cleaned_reason,
    pg_catalog.txid_current(),
    clock_timestamp()
  );

  update public.assessments
  set due_at = p_new_due_at
  where id = target_assess.id
  returning * into updated_assess;

  return updated_assess;
end;
$$;

-- Private Listening Audio Authorization & Storage Objects RLS
create index if not exists idx_questions_audio_storage_path
  on public.questions ((audio_data ->> 'storageObjectPath'))
  where audio_data is not null;

create or replace function public.can_read_assessment_audio_object(object_name text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
  select
    auth.uid() is not null
    and public.is_active_account()
    and object_name ~ '^[0-9a-fA-F-]{36}/[A-Za-z0-9._-]+(?:/[A-Za-z0-9._-]+)*$'
    and object_name !~ '(^|/)\.\.?(/|$)'
    and exists (
      select 1
      from public.questions q
      where q.audio_data is not null
        and (q.audio_data ->> 'storageObjectPath') = object_name
        and coalesce(q.audio_data ->> 'storageBucket', 'orgekwo-audio') = 'orgekwo-audio'
        and (
          public.is_admin()
          or q.created_by = auth.uid()
          or (public.is_lecturer() and q.is_platform_approved = true and q.status = 'published'::public.content_status)
          or exists (
            select 1
            from public.assessment_questions aq
            join public.assessments a on a.id = aq.assessment_id
            where aq.question_id = q.id
              and (
                (public.is_lecturer() and a.class_id is not null and public.is_class_lecturer(a.class_id))
                or (
                  a.status = 'published'::public.content_status
                  and (a.class_id is null or public.is_active_class_member(a.class_id))
                  and exists (
                    select 1
                    from public.assessment_attempts aa
                    where aa.assessment_id = a.id
                      and aa.user_id = auth.uid()
                  )
                )
              )
          )
        )
    );
$$;

revoke all on function public.can_read_assessment_audio_object(text) from public, anon;
grant execute on function public.can_read_assessment_audio_object(text) to authenticated, service_role;

do $$
declare
  v_storage_objects_owner oid;
begin
  select c.relowner
  into v_storage_objects_owner
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'storage' and c.relname = 'objects';

  if v_storage_objects_owner is not null
     and pg_catalog.pg_has_role(current_user::text, v_storage_objects_owner, 'MEMBER') then
    begin
      drop policy if exists orgekwo_audio_objects_select_assessment_authorized on storage.objects;
      create policy orgekwo_audio_objects_select_assessment_authorized
        on storage.objects
        for select
        to authenticated
        using (
          bucket_id = 'orgekwo-audio'
          and public.is_active_account()
          and (
            (
              (storage.foldername(name))[1] = auth.uid()::text
              and public.is_valid_user_audio_path(auth.uid(), name)
            )
            or public.can_read_assessment_audio_object(name)
          )
        );
    exception
      when insufficient_privilege then
        raise notice 'Skipped storage.objects policy creation (insufficient_privilege). Configure SELECT policy on orgekwo-audio in Supabase Dashboard -> Storage -> Policies using public.can_read_assessment_audio_object(name).';
    end;
  else
    raise notice 'Skipped storage.objects policy creation: current_user (%) is not a member of storage.objects owner. Configure SELECT policy on orgekwo-audio in Supabase Dashboard -> Storage -> Policies using public.can_read_assessment_audio_object(name).', current_user;
  end if;
end $$;

revoke all on function public.start_assessment_attempt(uuid) from public, anon;
grant execute on function public.start_assessment_attempt(uuid) to authenticated, service_role;

revoke all on function public.grade_assessment_attempt(uuid) from public, anon, authenticated;
grant execute on function public.grade_assessment_attempt(uuid) to service_role;

revoke all on function public.admin_regrade_assessment_attempt(uuid, text) from public, anon;
grant execute on function public.admin_regrade_assessment_attempt(uuid, text) to authenticated, service_role;

revoke all on function public.admin_update_assessment_deadline(uuid, timestamptz, text) from public, anon;
grant execute on function public.admin_update_assessment_deadline(uuid, timestamptz, text) to authenticated, service_role;

revoke all on function public.save_assessment_response(uuid, uuid, uuid, jsonb, boolean) from public, anon;
grant execute on function public.save_assessment_response(uuid, uuid, uuid, jsonb, boolean) to authenticated, service_role;

revoke all on function public.submit_assessment_attempt(uuid) from public, anon;
grant execute on function public.submit_assessment_attempt(uuid) to authenticated, service_role;

revoke all on function public.get_attempt_questions(uuid) from public, anon;
grant execute on function public.get_attempt_questions(uuid) to authenticated, service_role;

revoke all on function public.manual_grade_assessment_response(uuid, numeric, boolean, text, boolean) from public, anon;
grant execute on function public.manual_grade_assessment_response(uuid, numeric, boolean, text, boolean) to authenticated, service_role;

revoke all on function public.get_graded_attempt_review(uuid) from public, anon;
grant execute on function public.get_graded_attempt_review(uuid) to authenticated, service_role;

revoke all on function public.get_assessment_analytics(uuid) from public, anon;
grant execute on function public.get_assessment_analytics(uuid) to authenticated, service_role;

-- Post-Apply Security & Boundary Assertions (Hosted-Supabase Compatible)
do $$
begin
  if has_function_privilege('authenticated', 'public.grade_assessment_attempt(uuid)', 'EXECUTE') then
    raise exception 'grade_assessment_attempt(uuid) must not be executable by authenticated.';
  end if;

  if has_table_privilege('authenticated', 'public.assessment_attempts', 'INSERT')
     or has_table_privilege('authenticated', 'public.assessment_attempts', 'UPDATE')
     or has_table_privilege('authenticated', 'public.assessment_responses', 'INSERT')
     or has_table_privilege('authenticated', 'public.assessment_responses', 'UPDATE') then
    raise exception 'Direct DML writes on attempt/response tables must be revoked from authenticated.';
  end if;

  if has_table_privilege('authenticated', 'public.assessment_deadline_audit_log', 'INSERT')
     or has_table_privilege('service_role', 'public.assessment_deadline_audit_log', 'INSERT') then
    raise exception 'assessment_deadline_audit_log INSERT must be revoked from authenticated and service_role.';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'freeze_attempted_assessment_settings',
        'protect_assessment_attempt_integrity',
        'protect_assessment_response_integrity'
      )
      and p.prosecdef = true
  ) then
    raise exception 'Critical lifecycle guard triggers must remain SECURITY INVOKER.';
  end if;
end $$;

commit;
