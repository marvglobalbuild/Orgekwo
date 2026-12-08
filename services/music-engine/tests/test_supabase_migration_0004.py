from __future__ import annotations

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
MIGRATION_0001 = REPO_ROOT / "supabase" / "migrations" / "0001_initial_schema.sql"
MIGRATION_0002 = REPO_ROOT / "supabase" / "migrations" / "0002_music_intelligence_storage_and_jobs.sql"
MIGRATION_0003 = REPO_ROOT / "supabase" / "migrations" / "0003_orgekwo_realignment.sql"
MIGRATION_0004 = REPO_ROOT / "supabase" / "migrations" / "0004_quiz_and_examination_studio.sql"
ASSESSMENTS_SEED = REPO_ROOT / "supabase" / "seeds" / "assessments_seed.sql"


def _strip_sql_comments(sql: str) -> str:
    lines = [line for line in sql.splitlines() if not line.lstrip().startswith("--")]
    return "\n".join(lines)


def test_prior_migrations_remain_present():
    assert MIGRATION_0001.exists()
    assert MIGRATION_0002.exists()
    assert MIGRATION_0003.exists()
    assert MIGRATION_0004.exists()
    assert ASSESSMENTS_SEED.exists()


def test_migration_0004_is_additive_transactional_and_balanced():
    sql = MIGRATION_0004.read_text(encoding="utf-8")
    code = _strip_sql_comments(sql)
    lower = code.lower()

    assert re.search(r"^\s*begin;\s*$", lower, re.MULTILINE)
    assert re.search(r"^\s*commit;\s*$", lower, re.MULTILINE)
    assert code.count("$$") % 2 == 0
    assert code.count("$$") >= 20

    forbidden_destructive = [
        r"\bdrop\s+table\b",
        r"\bdrop\s+schema\b",
        r"\bdrop\s+type\b",
        r"\btruncate\b",
        r"\bdelete\s+from\b",
    ]
    for pattern in forbidden_destructive:
        assert not re.search(pattern, lower), f"Unexpected destructive SQL pattern: {pattern}"


def test_migration_0004_expands_question_types_and_snapshot_columns():
    lower = _strip_sql_comments(MIGRATION_0004.read_text(encoding="utf-8")).lower()

    expected_types = [
        "single_choice",
        "multiple_response",
        "true_false",
        "short_answer",
        "written_theory",
        "numeric_structured",
        "notation_interpretation",
        "listening_aural",
        "written_explanation",
        "manual_response",
    ]
    for qtype in expected_types:
        assert f"alter type public.question_type add value if not exists '{qtype}'" in lower

    for col in [
        "topic_snapshot",
        "audio_data",
        "rubric_snapshot",
        "explanation_snapshot",
        "marking_mode_snapshot",
        "partial_credit_enabled_snapshot",
        "grading_config_snapshot",
        "option_order",
    ]:
        assert col in lower, f"Missing snapshot column {col} in 0004 migration"


def test_migration_0004_enforces_security_isolation_and_rpc_search_paths():
    sql = _strip_sql_comments(MIGRATION_0004.read_text(encoding="utf-8"))
    lower = sql.lower()

    # Every SECURITY DEFINER function must explicitly set search_path
    sec_def_blocks = [
        block.strip()
        for block in lower.split("security definer")
        if block.strip()
    ]
    for block in sec_def_blocks[1:]:
        head = block[:160]
        assert "set search_path = pg_catalog" in head, f"Missing safe search_path near: {head}"

    # Platform isolation: lecturers only access/mark class assessments where class_id is not null
    assert "a.class_id is not null" in lower
    assert "public.is_class_lecturer(a.class_id)" in lower
    assert "revoke insert, update, delete on table public.assessment_attempts from public, anon, authenticated" in lower
    assert "revoke insert, update, delete on table public.assessment_responses from public, anon, authenticated" in lower
    assert "revoke all on function public.grade_assessment_attempt(uuid) from public, anon, authenticated" in lower
    assert "uq_assessment_attempts_user_active" in lower
    assert "before update or delete on public.assessment_attempt_snapshots" in lower
    assert "assessment_grading_audit_log" in lower
    assert "assessment_deadline_audit_log" in lower
    assert "forgekwo" not in lower
    # Hardened security guarantees: no client GUC trust, fail-closed account status, hosted-compatible deadline audit
    assert "trusted_attempt_rpc" not in lower
    assert "orgekwo_deadline_admin" not in lower
    assert "admin_update_assessment_deadline" in lower
    assert "_has_verified_deadline_audit_in_tx" in lower
    assert "can_read_assessment_audio_object" in lower
    assert "pg_catalog.pg_has_role(current_user::text, v_storage_objects_owner, 'member')" in lower
    assert "question_options_update_admin_or_author_lecturer" in lower
    assert "question_answer_keys_restricted_update" in lower
    assert "q.is_platform_approved = false" in lower
    assert "actor_id uuid references public.profiles(id) on delete set null" not in lower
    assert "drop constraint if exists assessment_grading_audit_log_actor_id_fkey" in lower
    assert "references public.assessments(id) on delete restrict" in lower
    assert lower.index("alter type public.question_type add value if not exists 'manual_response'") < lower.index("begin;")


def test_migration_0004_enforces_manual_pending_and_explanation_gate():
    lower = _strip_sql_comments(MIGRATION_0004.read_text(encoding="utf-8")).lower()

    # Blank manual items must remain pending rather than silently scored 0
    assert "unanswered manually marked questions explicitly require educator marking decisions" in _strip_sql_comments(
        MIGRATION_0004.read_text(encoding="utf-8")
    ).lower() or "'pending'" in lower
    assert "is_attempt_explanation_released" in lower
    assert "assess.due_at is null or now() < assess.due_at" in lower
    assert "completed_count >= assess.max_attempts" in lower
    assert "new.admin_explanations_released = true" in lower
    assert "forgekwo-v1" in lower or "'orgekwo-v1'" in lower


def test_assessments_seed_is_idempotent_and_draft_before_publish():
    sql = ASSESSMENTS_SEED.read_text(encoding="utf-8")
    lower = sql.lower()

    assert "on conflict" in lower
    assert "insert into public.questions" in lower
    assert "insert into public.question_answer_keys" in lower
    assert "insert into public.assessments" in lower
    assert "insert into public.assessment_questions" in lower
    assert lower.index("insert into public.question_answer_keys") < lower.index("update public.questions")
    assert lower.index("insert into public.assessment_questions") < lower.index("update public.assessments")
    assert lower.count("and status = 'draft';") >= 2

    service_ts = (REPO_ROOT / "src" / "services" / "supabase-assessments.ts").read_text(encoding="utf-8")
    assert "full_name" not in service_ts
    assert "profiles!assessment_attempts_user_id_fkey(display_name)" in service_ts
