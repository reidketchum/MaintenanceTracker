import { createClient } from 'npm:@supabase/supabase-js@2';
import { Resend } from 'npm:resend@2.1.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Get environment variables
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseServiceRoleKey) {
      throw new Error('Required environment variables are not set');
    }

    // Initialize Supabase client
    const supabaseClient = createClient(supabaseUrl, supabaseServiceRoleKey);

    // Fetch configuration from site_config
    const { data: configs, error: configError } = await supabaseClient
      .from('site_config')
      .select('key, value')
      .in('key', ['resend_api_key', 'notification_email']);

    if (configError) throw configError;

    const resendApiKey = configs?.find(c => c.key === 'resend_api_key')?.value;
    const notifyEmail = configs?.find(c => c.key === 'notification_email')?.value;

    if (!resendApiKey || !notifyEmail) {
      throw new Error('Missing required configuration: Resend API key or notification email');
    }

    // Initialize Resend
    const resend = new Resend(resendApiKey);

    // Handle test email request
    if (req.method === 'GET') {
      const { data, error: sendError } = await resend.emails.send({
        from: 'Work Orders <onboarding@resend.dev>',
        to: notifyEmail,
        subject: 'Test Email from Maintenance Tracker',
        html: `
          <h1>Test Email</h1>
          <p>This is a test email from your Maintenance Tracker application.</p>
          <p>If you received this email, your email notifications are working correctly.</p>
        `,
      });

      if (sendError) throw sendError;

      return new Response(
        JSON.stringify({ success: true, messageId: data?.id }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Handle work order notification
    if (req.method === 'POST') {
      const { record } = await req.json();
      
      if (!record) {
        throw new Error('No record provided');
      }

      // Fetch production line name
      const { data: lineData } = await supabaseClient
        .from('production_lines')
        .select('name')
        .eq('id', record.line_id)
        .single();

      const lineName = lineData?.name || 'Unknown Line';
      const createdAt = new Date(record.created_at).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });

      const { data, error: sendError } = await resend.emails.send({
        from: 'Work Orders <onboarding@resend.dev>',
        to: notifyEmail,
        subject: `New Work Order - ${lineName} - Priority: ${record.priority}`,
        html: `
          <h2>New Work Order Created</h2>
          <p><strong>Production Line:</strong> ${lineName}</p>
          <p><strong>Description:</strong> ${record.description}</p>
          ${record.machine ? `<p><strong>Machine:</strong> ${record.machine}</p>` : ''}
          <p><strong>Priority:</strong> ${record.priority}</p>
          <p><strong>Submitted by:</strong> ${record.submitter || 'Unknown'}</p>
          <p><strong>Status:</strong> ${record.status}</p>
          <p><strong>Created at:</strong> ${createdAt}</p>
          <hr>
          <p><small>This is an automated notification from the Work Order System.</small></p>
          <p><small>View and manage work orders at: <a href="https://maintenance-track.netlify.app">https://maintenance-track.netlify.app</a></small></p>
        `,
      });

      if (sendError) throw sendError;

      return new Response(
        JSON.stringify({ success: true, messageId: data?.id }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Method ${req.method} not allowed`);

  } catch (error) {
    console.error('Error in email notification function:', error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { 
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});