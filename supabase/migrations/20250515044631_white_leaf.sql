/*
  # Drop duplicate http_request function
  
  1. Changes
    - Drop the http_request function with oid 66514
    - This resolves ambiguity issues when two functions with the same name exist
    
  2. Notes
    - Keeping only one version of the function ensures consistent behavior
    - Prevents potential call routing issues
*/

-- Drop the specific http_request function with oid 66514
DROP FUNCTION supabase_functions.http_request(text, text, jsonb, jsonb, integer);