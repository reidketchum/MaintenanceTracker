import twilio from 'npm:twilio@4.23.0';

// CORS headers for allowing requests from the browser
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS' // Allow POST and OPTIONS methods
};

// Define the expected structure of the incoming request body
interface SMSPayload {
  to: string;      // Recipient phone number
  message?: string; // SMS message content (optional now, we'll use default)
}

// Twilio credentials from environment variables
const ACCOUNT_SID = 'AC88e9d22b688dfdf26a333bfe7f6162ee';
const AUTH_TOKEN = 'a20265369c9b360764160b8aab10a0a7';
const FROM_NUMBER = '+12057109463';

// Main Deno edge function handler
Deno.serve(async (req) => {
  // Handle CORS preflight requests (OPTIONS method)
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    console.log('Request received:', {
      method: req.method,
      url: req.url
    });
    
    // Parse the incoming request body as JSON
    let payload: SMSPayload;
    try {
      payload = await req.json();
      console.log('Request payload:', payload);
    } catch (error) {
      console.error('Error parsing request body:', error);
      // Return a 400 Bad Request error if JSON is invalid
      return new Response(
        JSON.stringify({ error: 'Invalid request body. Expecting JSON.' }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 400
        }
      );
    }

    // Extract 'to' from the parsed payload
    const { to } = payload;

    // Validate that 'to' is present
    if (!to) {
      console.error('Missing required parameter in request body:', { hasTo: !!to });
      // Return a 400 Bad Request error if parameters are missing
      return new Response(
        JSON.stringify({ error: 'Missing required parameter: "to" is required in the request body.' }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          status: 400
        }
      );
    }

    // Initialize the Twilio client using the hardcoded credentials
    console.log('Initializing Twilio client...');
    const client = twilio(ACCOUNT_SID, AUTH_TOKEN);

    // Determine the message to send
    // For maintenance users, always use the consistent message
    // For managers or other cases, use provided message or default
    let messageToSend = 'A new work order has been created.';
    
    if (payload.message && payload.message.includes("assigned to you")) {
      messageToSend = 'A new work order has been assigned to you.';
    } else if (payload.message) {
      messageToSend = payload.message;
    }

    // Send the SMS using the Twilio client
    console.log(`Attempting to send SMS from ${FROM_NUMBER} to: ${to} with message: ${messageToSend}`);
    const result = await client.messages.create({
      body: messageToSend,
      to: to,
      from: FROM_NUMBER
    });

    // Log success and the message SID
    console.log('SMS sent successfully. Message SID:', result.sid);

    // Return a success response to the client
    return new Response(
      JSON.stringify({ success: true, messageId: result.sid }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error) {
    // Log any errors that occurred during the process
    console.error('Error in send-sms function:', error);

    // Determine the error message and details
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    // Include stack trace for better debugging if it's an Error object
    const errorDetails = error instanceof Error ? error.stack : undefined;

    // Return a generic 500 Internal Server Error response
    return new Response(
      JSON.stringify({
        error: errorMessage, // Provide the specific error message
        details: errorDetails // Provide stack trace if available
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 // Internal Server Error status
      }
    );
  }
});