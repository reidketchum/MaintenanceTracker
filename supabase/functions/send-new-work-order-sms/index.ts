import twilio from 'npm:twilio@4.23.0';

// CORS headers for allowing requests from the browser
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

// Twilio credentials
const ACCOUNT_SID = 'AC88e9d22b688dfdf26a333bfe7f6162ee';
const AUTH_TOKEN = 'a20265369c9b360764160b8aab10a0a7';
const FROM_NUMBER = '+12057109463';

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Check authorization
    const authHeader = req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.error('Authorization header missing or invalid');
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { 
          status: 401, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // Parse request body
    const { to, workOrder } = await req.json();

    // Validate required parameters
    if (!to) {
      console.error('Missing required parameter: "to"');
      return new Response(
        JSON.stringify({ error: 'Missing required parameter: "to" is required' }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // Initialize Twilio client
    console.log('Initializing Twilio client...');
    const client = twilio(ACCOUNT_SID, AUTH_TOKEN);

    // Create message content
    const message = workOrder ? 
      `New work order created for ${workOrder.line}: ${workOrder.description} (Priority: ${workOrder.priority})` :
      'A new work order has been created.';

    // Send SMS
    console.log(`Sending SMS to: ${to}`);
    const result = await client.messages.create({
      body: message,
      to: to,
      from: FROM_NUMBER
    });

    // Log success
    console.log('SMS sent successfully. Message SID:', result.sid);

    // Return success response
    return new Response(
      JSON.stringify({ success: true, messageId: result.sid }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error) {
    // Log and return error
    console.error('Error in send-new-work-order-sms function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});