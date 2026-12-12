-- School OS — Supabase PostgreSQL Schema
-- Run this script in the Supabase SQL Editor or push directly with Drizzle Kit (SUPABASE_DATABASE_URL).

CREATE TABLE IF NOT EXISTS public.schools (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  website TEXT,
  timings TEXT NOT NULL DEFAULT '08:00 AM - 02:30 PM',
  faculty_check_in_cutoff TEXT NOT NULL DEFAULT '08:15',
  faculty_attendance_method TEXT NOT NULL DEFAULT 'app_verified',
  working_days JSONB NOT NULL DEFAULT '["Mon","Tue","Wed","Thu","Fri"]'::jsonb,
  holidays JSONB NOT NULL DEFAULT '[]'::jsonb,
  reminder_schedule_days JSONB NOT NULL DEFAULT '[3,0,-7]'::jsonb,
  upi_id TEXT NOT NULL DEFAULT '',
  upi_payee_name TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account_holder TEXT NOT NULL DEFAULT '',
  bank_account_number TEXT NOT NULL DEFAULT '',
  bank_ifsc_code TEXT NOT NULL DEFAULT '',
  bank_branch TEXT NOT NULL DEFAULT '',
  id_card_template_url TEXT,
  id_card_text_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.roles (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  role_id INTEGER NOT NULL REFERENCES public.roles(id),
  firebase_uid TEXT UNIQUE,
  email TEXT NOT NULL UNIQUE,
  mobile TEXT,
  login_code TEXT UNIQUE,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  password_hash TEXT,
  reset_token_hash TEXT,
  reset_token_expires_at TIMESTAMP,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.id_card_templates (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  card_type TEXT NOT NULL CHECK (card_type IN ('student','faculty')),
  template_name TEXT NOT NULL,
  orientation TEXT NOT NULL DEFAULT 'portrait' CHECK (orientation IN ('portrait','landscape')),
  layout_style TEXT NOT NULL DEFAULT 'demo_crest' CHECK (layout_style IN ('demo_crest','royal_stripe','modern_glass','custom_image')),
  primary_color TEXT NOT NULL,
  secondary_color TEXT NOT NULL,
  accent_color TEXT NOT NULL,
  school_title TEXT NOT NULL,
  school_subtitle TEXT NOT NULL,
  card_title TEXT NOT NULL,
  academic_session TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  school_address TEXT NOT NULL,
  helpline_phone TEXT NOT NULL,
  principal_name TEXT NOT NULL,
  principal_title TEXT NOT NULL,
  logo_url TEXT,
  background_image_url TEXT,
  signature_image_url TEXT,
  back_instructions JSONB NOT NULL DEFAULT '[]'::jsonb,
  field_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by_user_id INTEGER REFERENCES public.users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, card_type)
);

CREATE TABLE IF NOT EXISTS public.refresh_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  family_id TEXT NOT NULL,
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.academic_sessions (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS public.classes (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  name TEXT NOT NULL,
  grade_level INTEGER NOT NULL,
  description TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, grade_level)
);

CREATE TABLE IF NOT EXISTS public.faculty_profiles (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  user_id INTEGER NOT NULL UNIQUE REFERENCES public.users(id),
  faculty_code TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL,
  qualification TEXT NOT NULL,
  designation TEXT NOT NULL,
  joining_date TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT,
  photo_url TEXT,
  is_head_faculty BOOLEAN NOT NULL DEFAULT FALSE,
  performance_score NUMERIC(4,1) DEFAULT 92.0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sections (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  class_id INTEGER NOT NULL REFERENCES public.classes(id),
  name TEXT NOT NULL,
  room_number TEXT,
  capacity INTEGER NOT NULL DEFAULT 40,
  head_faculty_id INTEGER REFERENCES public.faculty_profiles(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (class_id, name)
);

CREATE TABLE IF NOT EXISTS public.subjects (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  class_id INTEGER NOT NULL REFERENCES public.classes(id),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  credits INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (class_id, code)
);

CREATE TABLE IF NOT EXISTS public.faculty_assignments (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  academic_session_id INTEGER NOT NULL REFERENCES public.academic_sessions(id),
  faculty_id INTEGER NOT NULL REFERENCES public.faculty_profiles(id) ON DELETE CASCADE,
  class_id INTEGER NOT NULL REFERENCES public.classes(id),
  section_id INTEGER NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES public.subjects(id),
  is_head_faculty BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (academic_session_id, faculty_id, section_id, subject_id)
);

CREATE TABLE IF NOT EXISTS public.students (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  student_code TEXT NOT NULL UNIQUE,
  admission_number TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  date_of_birth TEXT NOT NULL,
  gender TEXT NOT NULL,
  blood_group TEXT,
  photo_url TEXT,
  address TEXT NOT NULL,
  emergency_contact TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.parent_profiles (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  user_id INTEGER NOT NULL UNIQUE REFERENCES public.users(id),
  full_name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT NOT NULL,
  occupation TEXT,
  address TEXT NOT NULL,
  notification_prefs JSONB NOT NULL DEFAULT '{"attendance":true,"fees":true,"exams":true,"announcements":true}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.student_parent_links (
  id SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  parent_id INTEGER NOT NULL REFERENCES public.parent_profiles(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'Guardian',
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, parent_id)
);

CREATE TABLE IF NOT EXISTS public.student_enrollments (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  academic_session_id INTEGER NOT NULL REFERENCES public.academic_sessions(id),
  student_id INTEGER NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id INTEGER NOT NULL REFERENCES public.classes(id),
  section_id INTEGER NOT NULL REFERENCES public.sections(id),
  roll_number INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'enrolled',
  enrolled_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, academic_session_id)
);

CREATE TABLE IF NOT EXISTS public.student_attendance (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  academic_session_id INTEGER NOT NULL REFERENCES public.academic_sessions(id),
  student_id INTEGER NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id INTEGER NOT NULL REFERENCES public.classes(id),
  section_id INTEGER NOT NULL REFERENCES public.sections(id),
  attendance_date TEXT NOT NULL,
  status TEXT NOT NULL,
  remarks TEXT,
  marked_by_user_id INTEGER NOT NULL REFERENCES public.users(id),
  marked_at TIMESTAMP NOT NULL DEFAULT NOW(),
  edited_by_user_id INTEGER REFERENCES public.users(id),
  edited_at TIMESTAMP,
  UNIQUE (student_id, section_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS public.faculty_attendance (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  faculty_id INTEGER NOT NULL REFERENCES public.faculty_profiles(id) ON DELETE CASCADE,
  attendance_date TEXT NOT NULL,
  status TEXT NOT NULL,
  check_in_time TEXT,
  check_out_time TEXT,
  method TEXT NOT NULL DEFAULT 'app_verified',
  remarks TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (faculty_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS public.fee_structures (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  academic_session_id INTEGER NOT NULL REFERENCES public.academic_sessions(id),
  class_id INTEGER REFERENCES public.classes(id),
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  frequency TEXT NOT NULL DEFAULT 'monthly',
  late_fee_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  due_day_of_month INTEGER NOT NULL DEFAULT 10,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.student_fee_invoices (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  academic_session_id INTEGER NOT NULL REFERENCES public.academic_sessions(id),
  student_id INTEGER NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  fee_structure_id INTEGER REFERENCES public.fee_structures(id),
  invoice_number TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  billing_month TEXT,
  base_amount NUMERIC(10,2) NOT NULL,
  discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  late_fee_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(10,2) NOT NULL,
  paid_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  pending_amount NUMERIC(10,2) NOT NULL,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fee_payments (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  invoice_id INTEGER NOT NULL REFERENCES public.student_fee_invoices(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES public.students(id),
  amount NUMERIC(10,2) NOT NULL,
  payment_method TEXT NOT NULL,
  transaction_ref TEXT NOT NULL UNIQUE,
  gateway_status TEXT NOT NULL DEFAULT 'verified',
  upi_app TEXT,
  upi_id_used TEXT,
  proof_screenshot_url TEXT,
  recorded_by_user_id INTEGER NOT NULL REFERENCES public.users(id),
  approved_by_user_id INTEGER REFERENCES public.users(id),
  approved_by_role TEXT,
  approved_at TIMESTAMP,
  rejection_reason TEXT,
  paid_at TIMESTAMP NOT NULL DEFAULT NOW(),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS public.payment_receipts (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  payment_id INTEGER NOT NULL UNIQUE REFERENCES public.fee_payments(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL UNIQUE,
  student_id INTEGER NOT NULL REFERENCES public.students(id),
  amount NUMERIC(10,2) NOT NULL,
  issued_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fee_reminders (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  invoice_id INTEGER NOT NULL REFERENCES public.student_fee_invoices(id) ON DELETE CASCADE,
  parent_id INTEGER NOT NULL REFERENCES public.parent_profiles(id),
  reminder_type TEXT NOT NULL,
  event_key TEXT NOT NULL UNIQUE,
  outstanding_amount NUMERIC(10,2) NOT NULL,
  due_date TEXT NOT NULL,
  sent_at TIMESTAMP NOT NULL DEFAULT NOW(),
  channel TEXT NOT NULL DEFAULT 'in_app_only'
);

CREATE TABLE IF NOT EXISTS public.examinations (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  academic_session_id INTEGER NOT NULL REFERENCES public.academic_sessions(id),
  class_id INTEGER NOT NULL REFERENCES public.classes(id),
  name TEXT NOT NULL,
  term TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.examination_subjects (
  id SERIAL PRIMARY KEY,
  examination_id INTEGER NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES public.subjects(id),
  exam_date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '09:00 AM',
  max_marks INTEGER NOT NULL DEFAULT 100,
  passing_marks INTEGER NOT NULL DEFAULT 35,
  UNIQUE (examination_id, subject_id)
);

CREATE TABLE IF NOT EXISTS public.examination_marks (
  id SERIAL PRIMARY KEY,
  examination_id INTEGER NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES public.subjects(id),
  student_id INTEGER NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  marks_obtained NUMERIC(6,2) NOT NULL,
  max_marks INTEGER NOT NULL DEFAULT 100,
  grade TEXT NOT NULL,
  remarks TEXT,
  entered_by_user_id INTEGER NOT NULL REFERENCES public.users(id),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (examination_id, subject_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.report_cards (
  id SERIAL PRIMARY KEY,
  examination_id INTEGER NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  total_obtained NUMERIC(8,2) NOT NULL,
  total_max INTEGER NOT NULL,
  percentage NUMERIC(5,2) NOT NULL,
  overall_grade TEXT NOT NULL,
  gpa NUMERIC(3,2) NOT NULL,
  rank_in_section INTEGER,
  teacher_remarks TEXT,
  generated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (examination_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.timetables (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  academic_session_id INTEGER NOT NULL REFERENCES public.academic_sessions(id),
  section_id INTEGER NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES public.subjects(id),
  faculty_id INTEGER REFERENCES public.faculty_profiles(id),
  day_of_week TEXT NOT NULL,
  period_number INTEGER NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  room TEXT
);

CREATE TABLE IF NOT EXISTS public.homework (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  section_id INTEGER NOT NULL REFERENCES public.sections(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES public.subjects(id),
  faculty_id INTEGER NOT NULL REFERENCES public.faculty_profiles(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  due_date TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.announcements (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'all_school',
  target_class_id INTEGER REFERENCES public.classes(id),
  target_section_id INTEGER REFERENCES public.sections(id),
  target_user_id INTEGER REFERENCES public.users(id),
  priority TEXT NOT NULL DEFAULT 'normal',
  created_by_user_id INTEGER NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  recipient_user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  student_id INTEGER REFERENCES public.students(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  requester_user_id INTEGER NOT NULL REFERENCES public.users(id),
  requester_role TEXT NOT NULL,
  student_id INTEGER REFERENCES public.students(id) ON DELETE CASCADE,
  faculty_id INTEGER REFERENCES public.faculty_profiles(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by_user_id INTEGER REFERENCES public.users(id),
  reviewed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  actor_user_id INTEGER REFERENCES public.users(id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.profile_change_requests (
  id SERIAL PRIMARY KEY,
  school_id INTEGER NOT NULL REFERENCES public.schools(id),
  requester_user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  requester_role TEXT NOT NULL,
  target_type TEXT NOT NULL,
  student_id INTEGER REFERENCES public.students(id) ON DELETE CASCADE,
  parent_profile_id INTEGER REFERENCES public.parent_profiles(id) ON DELETE CASCADE,
  faculty_profile_id INTEGER REFERENCES public.faculty_profiles(id) ON DELETE CASCADE,
  current_values JSONB NOT NULL,
  requested_changes JSONB NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  review_note TEXT,
  reviewed_by_user_id INTEGER REFERENCES public.users(id),
  reviewed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_req_school_status
  ON public.profile_change_requests (school_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_profile_req_requester
  ON public.profile_change_requests (requester_user_id, created_at);

ALTER TABLE public.fee_payments
  ADD COLUMN IF NOT EXISTS proof_screenshot_url TEXT;

ALTER TABLE public.schools
  ALTER COLUMN upi_id SET DEFAULT '',
  ALTER COLUMN upi_payee_name SET DEFAULT '',
  ALTER COLUMN bank_name SET DEFAULT '',
  ALTER COLUMN bank_account_holder SET DEFAULT '',
  ALTER COLUMN bank_account_number SET DEFAULT '',
  ALTER COLUMN bank_ifsc_code SET DEFAULT '',
  ALTER COLUMN bank_branch SET DEFAULT '';

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS id_card_template_url TEXT,
  ADD COLUMN IF NOT EXISTS id_card_text_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;
