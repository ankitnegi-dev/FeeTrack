export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          phone: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name: string;
          email: string;
          phone?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          phone?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      institutes: {
        Row: {
          id: string;
          name: string;
          owner_id: string;
          owner_name: string;
          phone: string;
          email: string;
          address: string;
          state: string;
          city: string;
          preferred_language: "en" | "ta";
          currency: "INR";
          timezone: string;
          fee_collection_cycle: "monthly" | "quarterly" | "annual";
          logo_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          owner_id: string;
          owner_name: string;
          phone: string;
          email: string;
          address: string;
          state: string;
          city: string;
          preferred_language?: "en" | "ta";
          currency?: "INR";
          timezone?: string;
          fee_collection_cycle?: "monthly" | "quarterly" | "annual";
          logo_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          owner_id?: string;
          owner_name?: string;
          phone?: string;
          email?: string;
          address?: string;
          state?: string;
          city?: string;
          preferred_language?: "en" | "ta";
          currency?: "INR";
          timezone?: string;
          fee_collection_cycle?: "monthly" | "quarterly" | "annual";
          logo_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      institute_members: {
        Row: {
          id: string;
          institute_id: string;
          user_id: string;
          role: "owner" | "accountant" | "staff";
          status: "active" | "invited" | "inactive";
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          institute_id: string;
          user_id: string;
          role: "owner" | "accountant" | "staff";
          status?: "active" | "invited" | "inactive";
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          institute_id?: string;
          user_id?: string;
          role?: "owner" | "accountant" | "staff";
          status?: "active" | "invited" | "inactive";
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "institute_members_institute_id_fkey";
            columns: ["institute_id"];
            isOneToOne: false;
            referencedRelation: "institutes";
            referencedColumns: ["id"];
          },
        ];
      };
      subscriptions: {
        Row: {
          id: string;
          institute_id: string;
          plan_id: "free" | "starter" | "growth" | "pro";
          status: "trialing" | "active" | "past_due" | "cancelled";
          student_limit: number | null;
          current_period_start: string;
          current_period_end: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          institute_id: string;
          plan_id?: "free" | "starter" | "growth" | "pro";
          status?: "trialing" | "active" | "past_due" | "cancelled";
          student_limit?: number | null;
          current_period_start?: string;
          current_period_end?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          institute_id?: string;
          plan_id?: "free" | "starter" | "growth" | "pro";
          status?: "trialing" | "active" | "past_due" | "cancelled";
          student_limit?: number | null;
          current_period_start?: string;
          current_period_end?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_institute_id_fkey";
            columns: ["institute_id"];
            isOneToOne: true;
            referencedRelation: "institutes";
            referencedColumns: ["id"];
          },
        ];
      };
      batches: {
        Row: {
          id: string;
          institute_id: string;
          name: string;
          subject: string;
          teacher_name: string | null;
          description: string | null;
          monthly_fee_paise: number | null;
          status: "active" | "archived";
          archived_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          institute_id: string;
          name: string;
          subject: string;
          teacher_name?: string | null;
          description?: string | null;
          monthly_fee_paise?: number | null;
          status?: "active" | "archived";
          archived_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          institute_id?: string;
          name?: string;
          subject?: string;
          teacher_name?: string | null;
          description?: string | null;
          monthly_fee_paise?: number | null;
          status?: "active" | "archived";
          archived_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "batches_institute_id_fkey";
            columns: ["institute_id"];
            isOneToOne: false;
            referencedRelation: "institutes";
            referencedColumns: ["id"];
          },
        ];
      };
      students: {
        Row: {
          id: string;
          institute_id: string;
          student_code: string;
          full_name: string;
          parent_name: string;
          parent_phone: string;
          parent_email: string | null;
          student_phone: string | null;
          date_of_birth: string | null;
          gender: "male" | "female" | "other" | "prefer_not_to_say" | null;
          address: string | null;
          enrollment_date: string;
          monthly_fee_paise: number;
          status: "active" | "inactive" | "archived";
          notes: string | null;
          archived_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          institute_id: string;
          student_code: string;
          full_name: string;
          parent_name: string;
          parent_phone: string;
          parent_email?: string | null;
          student_phone?: string | null;
          date_of_birth?: string | null;
          gender?: "male" | "female" | "other" | "prefer_not_to_say" | null;
          address?: string | null;
          enrollment_date?: string;
          monthly_fee_paise?: number;
          status?: "active" | "inactive" | "archived";
          notes?: string | null;
          archived_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          institute_id?: string;
          student_code?: string;
          full_name?: string;
          parent_name?: string;
          parent_phone?: string;
          parent_email?: string | null;
          student_phone?: string | null;
          date_of_birth?: string | null;
          gender?: "male" | "female" | "other" | "prefer_not_to_say" | null;
          address?: string | null;
          enrollment_date?: string;
          monthly_fee_paise?: number;
          status?: "active" | "inactive" | "archived";
          notes?: string | null;
          archived_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "students_institute_id_fkey";
            columns: ["institute_id"];
            isOneToOne: false;
            referencedRelation: "institutes";
            referencedColumns: ["id"];
          },
        ];
      };
      student_batches: {
        Row: {
          id: string;
          institute_id: string;
          student_id: string;
          batch_id: string;
          assigned_at: string;
          assigned_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          institute_id: string;
          student_id: string;
          batch_id: string;
          assigned_at?: string;
          assigned_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          institute_id?: string;
          student_id?: string;
          batch_id?: string;
          assigned_at?: string;
          assigned_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "student_batches_institute_id_fkey";
            columns: ["institute_id"];
            isOneToOne: false;
            referencedRelation: "institutes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fk_student_batches_student";
            columns: ["institute_id", "student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["institute_id", "id"];
          },
          {
            foreignKeyName: "fk_student_batches_batch";
            columns: ["institute_id", "batch_id"];
            isOneToOne: false;
            referencedRelation: "batches";
            referencedColumns: ["institute_id", "id"];
          },
        ];
      };
      institute_fee_settings: {
        Row: {
          id: string;
          institute_id: string;
          default_monthly_fee_paise: number;
          default_due_day: number;
          late_fee_enabled: boolean;
          late_fee_paise: number;
          late_fee_grace_days: number;
          receipt_prefix: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          institute_id: string;
          default_monthly_fee_paise?: number;
          default_due_day?: number;
          late_fee_enabled?: boolean;
          late_fee_paise?: number;
          late_fee_grace_days?: number;
          receipt_prefix?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          institute_id?: string;
          default_monthly_fee_paise?: number;
          default_due_day?: number;
          late_fee_enabled?: boolean;
          late_fee_paise?: number;
          late_fee_grace_days?: number;
          receipt_prefix?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "institute_fee_settings_institute_id_fkey";
            columns: ["institute_id"];
            isOneToOne: true;
            referencedRelation: "institutes";
            referencedColumns: ["id"];
          },
        ];
      };
      institute_student_sequences: {
        Row: {
          institute_id: string;
          last_number: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          institute_id: string;
          last_number?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          institute_id?: string;
          last_number?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "institute_student_sequences_institute_id_fkey";
            columns: ["institute_id"];
            isOneToOne: true;
            referencedRelation: "institutes";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_structures: {
        Row: {
          id: string;
          institute_id: string;
          batch_id: string | null;
          name: string;
          description: string | null;
          amount_paise: number;
          billing_cycle: "monthly" | "quarterly" | "annual" | "one_time";
          due_day: number | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          institute_id: string;
          batch_id?: string | null;
          name: string;
          description?: string | null;
          amount_paise: number;
          billing_cycle?: "monthly" | "quarterly" | "annual" | "one_time";
          due_day?: number | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          institute_id?: string;
          batch_id?: string | null;
          name?: string;
          description?: string | null;
          amount_paise?: number;
          billing_cycle?: "monthly" | "quarterly" | "annual" | "one_time";
          due_day?: number | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_structures_institute_id_fkey";
            columns: ["institute_id"];
            isOneToOne: false;
            referencedRelation: "institutes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fk_fee_structures_batch";
            columns: ["institute_id", "batch_id"];
            isOneToOne: false;
            referencedRelation: "batches";
            referencedColumns: ["institute_id", "id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      complete_institute_onboarding: {
        Args: {
          p_institute_name: string;
          p_owner_name: string;
          p_phone: string;
          p_email: string;
          p_address: string;
          p_state: string;
          p_city: string;
          p_preferred_language?: string;
          p_currency?: string;
          p_fee_collection_cycle?: string;
          p_logo_url?: string | null;
        };
        Returns: {
          institute_id: string;
          membership_id: string;
          subscription_id: string;
        }[];
      };
      is_institute_member: {
        Args: {
          p_institute_id: string;
        };
        Returns: boolean;
      };
      has_institute_role: {
        Args: {
          p_institute_id: string;
          p_roles: string[];
        };
        Returns: boolean;
      };
      create_student_with_limit_check: {
        Args: {
          p_institute_id: string;
          p_full_name: string;
          p_parent_name: string;
          p_parent_phone: string;
          p_student_code?: string | null;
          p_parent_email?: string | null;
          p_student_phone?: string | null;
          p_date_of_birth?: string | null;
          p_gender?: string | null;
          p_address?: string | null;
          p_enrollment_date?: string | null;
          p_monthly_fee_paise?: number;
          p_status?: string;
          p_notes?: string | null;
          p_batch_id?: string | null;
        };
        Returns: Database["public"]["Tables"]["students"]["Row"];
      };
      get_institute_student_quota: {
        Args: {
          p_institute_id: string;
        };
        Returns: {
          plan_id: string;
          subscription_status: string;
          active_student_count: number;
          student_limit: number | null;
          remaining_slots: number | null;
          can_add_students: boolean;
        }[];
      };
      import_students_batch: {
        Args: {
          p_institute_id: string;
          p_rows: Json;
        };
        Returns: {
          imported_count: number;
          active_imported_count: number;
          inactive_imported_count: number;
          active_student_count_after: number;
          student_limit: number | null;
          imported_students: Json;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
