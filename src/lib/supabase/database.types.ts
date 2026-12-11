// Supabase MCP generate_typescript_types로 만든 DB 형식(2026-12-11, 마이그레이션 qz_init 적용 판).
// 도구가 만든 형식 가운데 Database 부분만 옮겼다.
// 주의: 함수 인자·반환의 null 가능 여부는 도구가 알 수 없어 일부가 null 불가로 나온다
// (예: qz_save_question의 p_question_id, 반환의 submitted_at, correct_choice). 코드에서 따로 다룬다.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      qz_ai_calls: {
        Row: { called_at: string; contest_id: string; id: number; ok: boolean | null; user_id: string };
        Insert: { called_at?: string; contest_id: string; id?: never; ok?: boolean | null; user_id: string };
        Update: { called_at?: string; contest_id?: string; id?: never; ok?: boolean | null; user_id?: string };
        Relationships: [];
      };
      qz_attempts: {
        Row: {
          choice_orders: Json;
          contest_id: string;
          id: string;
          is_late: boolean;
          leave_count: number;
          player_id: string;
          question_order: string[];
          score: number | null;
          started_at: string;
          submitted_at: string | null;
        };
        Insert: {
          choice_orders: Json;
          contest_id: string;
          id?: string;
          is_late?: boolean;
          leave_count?: number;
          player_id: string;
          question_order: string[];
          score?: number | null;
          started_at?: string;
          submitted_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["qz_attempts"]["Insert"]>;
        Relationships: [];
      };
      qz_contest_sources: {
        Row: { contest_id: string; source_text: string; updated_at: string };
        Insert: { contest_id: string; source_text?: string; updated_at?: string };
        Update: { contest_id?: string; source_text?: string; updated_at?: string };
        Relationships: [];
      };
      qz_contests: {
        Row: { created_at: string; ends_at: string; id: string; setter_id: string; starts_at: string; title: string };
        Insert: { created_at?: string; ends_at: string; id?: string; setter_id: string; starts_at: string; title: string };
        Update: { created_at?: string; ends_at?: string; id?: string; setter_id?: string; starts_at?: string; title?: string };
        Relationships: [];
      };
      qz_profiles: {
        Row: { created_at: string; display_name: string; role: string; user_id: string };
        Insert: { created_at?: string; display_name: string; role: string; user_id: string };
        Update: { created_at?: string; display_name?: string; role?: string; user_id?: string };
        Relationships: [];
      };
      qz_questions: {
        Row: {
          approved: boolean;
          body: string;
          choices: string[];
          contest_id: string;
          correct_choice: number;
          created_at: string;
          criterion: string;
          evidence: string;
          evidence_source: string;
          id: string;
          origin: string;
        };
        Insert: {
          approved?: boolean;
          body: string;
          choices: string[];
          contest_id: string;
          correct_choice: number;
          created_at?: string;
          criterion?: string;
          evidence?: string;
          evidence_source?: string;
          id?: string;
          origin?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qz_questions"]["Insert"]>;
        Relationships: [];
      };
      qz_responses: {
        Row: { attempt_id: string; choice: number; question_id: string };
        Insert: { attempt_id: string; choice: number; question_id: string };
        Update: { attempt_id?: string; choice?: number; question_id?: string };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      qz_ai_begin: { Args: { p_contest_id: string }; Returns: number };
      qz_ai_finish: { Args: { p_call_id: number; p_ok: boolean }; Returns: undefined };
      qz_approve_question: { Args: { p_question_id: string }; Returns: undefined };
      qz_attempt_view: {
        Args: { p_attempt_id: string };
        Returns: {
          body: string;
          choice_numbers: number[];
          choice_texts: string[];
          contest_id: string;
          is_late: boolean;
          leave_count: number;
          q_position: number;
          question_id: string;
          server_now: string;
          started_at: string;
          submitted_at: string | null;
        }[];
      };
      qz_choose_role: { Args: { p_display_name: string; p_role: string }; Returns: undefined };
      qz_contest_attempts: {
        Args: { p_contest_id: string };
        Returns: {
          attempt_id: string;
          display_name: string;
          elapsed: number | null;
          is_late: boolean;
          leave_count: number;
          score: number | null;
          started_at: string;
          submitted_at: string | null;
        }[];
      };
      qz_create_contest: { Args: { p_ends_at: string; p_starts_at: string; p_title: string }; Returns: string };
      qz_delete_question: { Args: { p_question_id: string }; Returns: undefined };
      qz_leaderboard: {
        Args: { p_contest_id: string };
        Returns: { display_name: string; elapsed: number; rank: number; score: number }[];
      };
      qz_my_result: {
        Args: { p_contest_id: string };
        Returns: {
          attempt_id: string;
          body: string;
          choices: string[];
          correct_choice: number | null;
          elapsed: number | null;
          is_late: boolean;
          my_choice: number | null;
          q_position: number;
          question_id: string;
          reveal_at: string;
          revealed: boolean;
          score: number | null;
          submitted: boolean;
        }[];
      };
      qz_record_leave: { Args: { p_attempt_id: string }; Returns: number };
      qz_save_question: {
        Args: {
          p_body: string;
          p_choices: string[];
          p_contest_id: string;
          p_correct: number;
          p_criterion: string;
          p_evidence: string;
          p_evidence_source: string;
          p_origin?: string;
          p_question_id: string | null;
        };
        Returns: string;
      };
      qz_save_source: { Args: { p_contest_id: string; p_text: string }; Returns: number };
      qz_start_attempt: { Args: { p_contest_id: string }; Returns: string };
      qz_submit_attempt: {
        Args: { p_answers: Json; p_attempt_id: string };
        Returns: { elapsed: number; is_late: boolean; score: number }[];
      };
      qz_unapprove_question: { Args: { p_question_id: string }; Returns: undefined };
      qz_update_contest: {
        Args: { p_contest_id: string; p_ends_at: string; p_starts_at: string; p_title: string };
        Returns: undefined;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
