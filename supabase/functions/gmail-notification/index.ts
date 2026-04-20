import { google } from 'npm:googleapis@133.0.0';
import { createClient } from 'npm:@supabase/supabase-js@2';

// Updated CORS headers with explicit methods and headers
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Content-Type': 'application/json'
};

interface WorkOrderRecord {
  line_id: string;
  description: string;
  machine?: string;
  priority: string;
  submitter?: string;
  status: string;
  created_at: string;
}

Deno.serve(async (req: Request) => {
  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders
    });
  }

  try {
    // Validate request method
    if (!['GET', 'POST'].includes(req.method)) {
      throw new Error(`Method ${req.method} not allowed`);
    }

    // Get Supabase credentials from environment variables
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseServiceRoleKey) {
      throw new Error('Missing required environment variables: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    }

    // Create Supabase client
    const supabaseClient = createClient(supabaseUrl, supabaseServiceRoleKey);

    // Fetch OAuth credentials from site_config
    const { data: configs, error: configError } = await supabaseClient
      .from('site_config')
      .select('key, value')
      .in('key', [
        'gmail_oauth_client_id',
        'gmail_oauth_client_secret',
        'gmail_oauth_refresh_token',
        'notification_email'
      ]);

    if (configError) {
      console.error('Error fetching configs:', configError);
      throw new Error('Failed to fetch OAuth configuration');
    }

    if (!configs || configs.length === 0) {
      throw new Error('No OAuth configuration found');
    }

    const clientId = configs.find(c => c.key === 'gmail_oauth_client_id')?.value;
    const clientSecret = configs.find(c => c.key === 'gmail_oauth_client_secret')?.value;
    const refreshToken = configs.find(c => c.key === 'gmail_oauth_refresh_token')?.value;
    const notificationEmail = configs.find(c => c.key === 'notification_email')?.value;

    if (!clientId || !clientSecret || !refreshToken || !notificationEmail) {
      throw new Error('Incomplete Gmail OAuth configuration');
    }

    // Create OAuth2 client
    const oauth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      'https://maintenance-track.netlify.app/oauth/callback'
    );

    oauth2Client.setCredentials({
      refresh_token: refreshToken
    });

    // Create Gmail API client
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

    // Handle test email request
    if (req.method === 'GET') {
      console.log('Sending test email...');

      const emailContent = `
        From: ${notificationEmail}
        To: ${notificationEmail}
        Subject: Test Email from Maintenance Tracker
        Content-Type: text/html; charset=utf-8

        <h1>Test Email</h1>
        <p>This is a test email from your Maintenance Tracker application.</p>
        <p>If you received this email, your email notifications are working correctly.</p>
        <p>Sent at: ${new Date().toLocaleString()}</p>
      `;

      const encodedEmail = Buffer.from(emailContent)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

      try {
        const res = await gmail.users.messages.send({
          userId: 'me',
          requestBody: {
            raw: encodedEmail
          }
        });

        console.log('Test email sent successfully:', res.data.id);
        return new Response(
          JSON.stringify({ success: true, messageId: res.data.id }),
          { headers: corsHeaders }
        );
      } catch (error) {
        console.error('Error sending test email:', error);
        throw new Error('Failed to send test email');
      }
    }

    // Handle work order notification
    if (req.method === 'POST') {
      const body = await req.json().catch(() => null);
      if (!body || !body.record) {
        throw new Error('Invalid request body');
      }

      const record = body.record as WorkOrderRecord;

      // Fetch production line name
      const { data: lineData, error: lineError } = await supabaseClient
        .from('production_lines')
        .select('name')
        .eq('id', record.line_id)
        .single();

      if (lineError) {
        console.error('Error fetching production line:', lineError);
        throw new Error('Failed to fetch production line details');
      }

      const lineName = lineData?.name || 'Unknown Line';
      const createdAt = new Date(record.created_at).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short'
      });

      const emailContent = `
        From: ${notificationEmail}
        To: ${notificationEmail}
        Subject: New Work Order - ${lineName} - Priority: ${record.priority}
        Content-Type: text/html; charset=utf-8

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
      `;

      const encodedEmail = Buffer.from(emailContent)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

      try {
        const res = await gmail.users.messages.send({
          userId: 'me',
          requestBody: {
            raw: encodedEmail
          }
        });

        console.log('Work order notification sent successfully:', res.data.id);
        return new Response(
          JSON.stringify({ success: true, messageId: res.data.id }),
          { headers: corsHeaders }
        );
      } catch (error) {
        console.error('Error sending work order notification:', error);
        throw new Error('Failed to send work order notification');
      }
    }

    throw new Error(`Unexpected condition reached`);

  } catch (error) {
    console.error('Error in Gmail notification function:', error);
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error instanceof Error ? error.message : 'An unknown error occurred'
      }),
      { 
        status: 500,
        headers: corsHeaders
      }
    );
  }
});