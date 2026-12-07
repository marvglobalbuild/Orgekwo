# ORGEKWO — Module & Navigation Architecture

This document defines the active application module tree, route conventions (`src/routes/`), role boundaries, and planned roadmap expansion under **ORGEKWO**.

---

## 1. High-Level Platform Map

```text
ORGEKWO Platform
├── Public & Marketing Site
│   ├── /                         Optimized landing page (Hero, Interactive Piano/Staff, Learning Paths, Tools, Lecturers)
│   ├── /start                    Interactive level-finder preview
│   └── /contact, /privacy, /terms
│
├── Authentication & Account Recovery (Supabase Auth — dynamically loaded outside public landing paint)
│   ├── /sign-in                  Role-aware login & redirect
│   ├── /register                 Student / Lecturer sign-up (trigger enforces safe default role)
│   ├── /verify-email             Email confirmation & token verification
│   ├── /forgot-password          Recovery email request
│   └── /reset-password           Password recovery completion
│
├── Learner & Student Studio (/learn/*)  [Authenticated: any active user]
│   ├── /learn                    Personalized Learner / Student Dashboard & Planned Studio Overview
│   ├── /learn/paths              Four progressive theory stages
│   ├── /learn/courses            Enrolled & structured courses
│   ├── /learn/practice           Quick Practice drills
│   ├── /learn/assessments        Quiz & Examination Studio foundation
│   ├── /learn/progress           Mastery & study activity history
│   ├── /learn/notation           [Lab 1] Music Notation Lab
│   ├── /learn/keyboard           [Lab 2] Virtual Keyboard
│   ├── /learn/scales-intervals   [Lab 3] Scales & Intervals Studio
│   ├── /learn/harmony            [Lab 4] Harmony Studio
│   ├── /learn/rhythm             [Lab 5] Rhythm Laboratory
│   └── /learn/ear-training       [Lab 6] Ear Training Studio
│
├── Lecturer Workspace (/teach/*)  [Protected: lecturer role]
│   ├── /teach                    Educator overview
│   ├── /teach/classes            Class management & join codes
│   ├── /teach/students           Enrolled student roster & progress
│   ├── /teach/assignments        Academic Assignment Studio (lecturer view)
│   ├── /teach/assessments        Class Quiz & Exam assessments
│   ├── /teach/resources          Teaching resources & score packs
│   └── /teach/performance        Cohort concept mastery analytics
│
└── Administrator Dashboard (/admin/*)  [Protected: administrator role]
    ├── /admin                    System governance overview
    ├── /admin/users              User directory & account status
    ├── /admin/lecturers          Lecturer verification & role grants
    ├── /admin/curriculum         Curriculum stage & course governance
    ├── /admin/lessons            Lesson content & notation/audio review
    ├── /admin/assessments        Assessment bank governance
    ├── /admin/analytics          Platform-wide analytics
    └── /admin/settings           Policies & Supabase readiness diagnostics
```

---

## 2. Discontinued Routes

- `/learn/accompaniment` (former Accompaniment Studio) and legacy Music Intelligence Studio workspaces have been **removed**.
- Post-login and presenter-demo flows default to `/learn` (or role-matched `/teach` / `/admin`).

---

## 3. Planned Principal Feature Routes (Not Yet Implemented)

New routes will only be added as each studio is genuinely implemented:
- `Instrument Practice Companion` → `/learn/practice-companion`
- `Composition Studio` → `/learn/composition`
- `Music History Explorer` → `/learn/history`
- `Conducting Practice Studio` → `/learn/conducting`
- `Academic Assignment Studio` (Learner Submissions) → `/learn/assignments`
