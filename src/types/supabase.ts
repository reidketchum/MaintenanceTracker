export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      work_orders: {
        Row: {
          id: string;
          created_at: string;
          line_id: string;
          description: string;
          image_urls: string[];
          is_completed: boolean;
          machine: string | null;
          priority: 'urgent' | 'convenient' | 'week' | 'pm';
          submitter: string | null;
          assigned_to: string | null;
          status: 'open' | 'assigned' | 'in_progress' | 'awaiting_review' | 'completed';
          observations: string | null;
          work_completed: string | null;
          completed_at: string | null;
          tools_accounted_for: boolean;
        };
        Insert: {
          id?: string;
          created_at?: string;
          line_id: string;
          description: string;
          image_urls?: string[];
          is_completed?: boolean;
          machine?: string;
          priority?: 'urgent' | 'convenient' | 'week' | 'pm';
          submitter?: string;
          assigned_to?: string;
          status?: 'open' | 'assigned' | 'in_progress' | 'awaiting_review' | 'completed';
          observations?: string | null;
          work_completed?: string | null;
          completed_at?: string | null;
          tools_accounted_for?: boolean;
        };
        Update: {
          id?: string;
          created_at?: string;
          line_id?: string;
          description?: string;
          image_urls?: string[];
          is_completed?: boolean;
          machine?: string;
          priority?: 'urgent' | 'convenient' | 'week' | 'pm';
          submitter?: string;
          assigned_to?: string;
          status?: 'open' | 'assigned' | 'in_progress' | 'awaiting_review' | 'completed';
          observations?: string | null;
          work_completed?: string | null;
          completed_at?: string | null;
          tools_accounted_for?: boolean;
        };
      };
      users: {
        Row: {
          id: string;
          first_name: string;
          password: string;
          role: 'maintenance' | 'manager';
          created_at: string;
          phone_number: string | null;
        };
        Insert: {
          id?: string;
          first_name: string;
          password: string;
          role: 'maintenance' | 'manager';
          created_at?: string;
          phone_number?: string | null;
        };
        Update: {
          id?: string;
          first_name?: string;
          password?: string;
          role?: 'maintenance' | 'manager';
          created_at?: string;
          phone_number?: string | null;
        };
      };
      work_completed: {
        Row: {
          id: string;
          created_at: string;
          completed_at: string;
          line_id: string;
          description: string;
          image_urls: string[];
        };
        Insert: {
          id?: string;
          created_at?: string;
          completed_at?: string;
          line_id: string;
          description: string;
          image_urls?: string[];
        };
        Update: {
          id?: string;
          created_at?: string;
          completed_at?: string;
          line_id?: string;
          description?: string;
          image_urls?: string[];
        };
      };
      planned_work: {
        Row: {
          id: string;
          created_at: string;
          line_id: string;
          description: string;
          image_urls: string[];
          is_completed: boolean;
          completed_at: string | null;
          image_url: string | null;
        };
        Insert: {
          id?: string;
          created_at?: string;
          line_id: string;
          description: string;
          image_urls?: string[];
          is_completed?: boolean;
          completed_at?: string | null;
          image_url?: string | null;
        };
        Update: {
          id?: string;
          created_at?: string;
          line_id?: string;
          description?: string;
          image_urls?: string[];
          is_completed?: boolean;
          completed_at?: string | null;
          image_url?: string | null;
        };
      };
      production_lines: {
        Row: {
          id: string;
          name: string;
        };
        Insert: {
          id?: string;
          name: string;
        };
        Update: {
          id?: string;
          name?: string;
        };
      };
      site_config: {
        Row: {
          key: string;
          value: string | null;
          description: string | null;
          updated_at: string | null;
        };
        Insert: {
          key: string;
          value?: string | null;
          description?: string | null;
          updated_at?: string | null;
        };
        Update: {
          key?: string;
          value?: string | null;
          description?: string | null;
          updated_at?: string | null;
        };
      };
      planned_maintenance: {
        Row: {
          id: string;
          created_at: string;
          line_id: string;
          description: string;
          due_date: string;
          repeat_interval_number: number | null;
          repeat_interval_unit: 'day' | 'week' | 'month' | null;
          work_order_id: string | null;
          is_active: boolean;
          last_run: string | null;
          next_run: string | null;
          is_pm_task: boolean;
          completed_at: string | null;
          parent_pm_id: string | null;
        };
        Insert: {
          id?: string;
          created_at?: string;
          line_id: string;
          description: string;
          due_date: string;
          repeat_interval_number?: number | null;
          repeat_interval_unit?: 'day' | 'week' | 'month' | null;
          work_order_id?: string | null;
          is_active?: boolean;
          last_run?: string | null;
          next_run?: string | null;
          is_pm_task?: boolean;
          completed_at?: string | null;
          parent_pm_id?: string | null;
        };
        Update: {
          id?: string;
          created_at?: string;
          line_id?: string;
          description?: string;
          due_date?: string;
          repeat_interval_number?: number | null;
          repeat_interval_unit?: 'day' | 'week' | 'month' | null;
          work_order_id?: string | null;
          is_active?: boolean;
          last_run?: string | null;
          next_run?: string | null;
          is_pm_task?: boolean;
          completed_at?: string | null;
          parent_pm_id?: string | null;
        };
      };
      pm_tasks: {
        Row: {
          id: string;
          pm_id: string;
          description: string;
          task_order: number;
          is_completed: boolean;
          completed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          pm_id: string;
          description: string;
          task_order?: number;
          is_completed?: boolean;
          completed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          pm_id?: string;
          description?: string;
          task_order?: number;
          is_completed?: boolean;
          completed_at?: string | null;
          created_at?: string;
        };
      };
    };
  };
}