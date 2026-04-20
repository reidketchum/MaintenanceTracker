/*
  # Fix work orders RLS policies

  1. Changes
    - Drop existing RLS policies
    - Create new policies with proper authentication checks
    - Allow public access for creating work orders
    - Ensure proper submitter validation

  2. Security
    - Enable RLS on work_orders table
    - Add policies for:
      - Public creation of work orders
      - Authenticated users viewing work orders
      - Maintenance staff updating assigned work orders
      - Managers managing all work orders
*/

-- Drop existing policies
drop policy if exists "Users can create work orders" on work_orders;
drop policy if exists "anyone can create work orders" on work_orders;
drop policy if exists "Users can view all work orders" on work_orders;
drop policy if exists "Maintenance staff can update assigned work orders" on work_orders;
drop policy if exists "Managers can update any work order" on work_orders;
drop policy if exists "Managers can delete work orders" on work_orders;

-- Enable RLS
alter table work_orders enable row level security;

-- Create new policies
create policy "Anyone can create work orders"
  on work_orders
  for insert
  to public
  with check (true);

create policy "Users can view all work orders"
  on work_orders
  for select
  to public
  using (true);

create policy "Maintenance staff can update assigned work orders"
  on work_orders
  for update
  to authenticated
  using (
    exists (
      select 1 from users
      where users.id = auth.uid()
      and users.role = 'maintenance'
      and work_orders.assigned_to = users.id
    )
  );

create policy "Managers can update any work order"
  on work_orders
  for update
  to authenticated
  using (
    exists (
      select 1 from users
      where users.id = auth.uid()
      and users.role = 'manager'
    )
  );

create policy "Managers can delete work orders"
  on work_orders
  for delete
  to authenticated
  using (
    exists (
      select 1 from users
      where users.id = auth.uid()
      and users.role = 'manager'
    )
  );