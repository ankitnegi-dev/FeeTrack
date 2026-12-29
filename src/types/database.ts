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
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
