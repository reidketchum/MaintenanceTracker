import React, { useState } from 'react';
import { supabase } from '../supabase';
import { useNavigate } from 'react-router-dom';
import { LogIn, UserPlus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import bcrypt from 'bcryptjs';

const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showCreateAccount, setShowCreateAccount] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [smsConsent, setSmsConsent] = useState(false);
  const navigate = useNavigate();

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // If phone number is provided, ensure consent is given
      if (phoneNumber.trim() && !smsConsent) {
        throw new Error('Please consent to SMS notifications to use your phone number');
      }

      // Check if username already exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .ilike('first_name', newUsername.trim())
        .maybeSingle();

      if (existingUser) {
        throw new Error('Username already exists');
      }

      // Hash the password
      const hashedPassword = await bcrypt.hash(newPassword, 10);

      // Create new user
      const { data: user, error: createError } = await supabase
        .from('users')
        .insert({
          first_name: newUsername.trim(),
          password: hashedPassword,
          role: 'maintenance',
          phone_number: phoneNumber.trim() || null
        })
        .select()
        .single();

      if (createError) throw createError;

      // Store user info in localStorage
      localStorage.setItem('user', JSON.stringify({
        ...user,
        password: undefined
      }));

      // Navigate to my-work page
      navigate('/my-work');
      toast.success('Account created successfully');

    } catch (error: any) {
      console.error('Create account error:', error);
      toast.error(error.message || 'Failed to create account');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // First check if user exists with case-insensitive username comparison
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('*')
        .ilike('first_name', username.trim())
        .maybeSingle();

      if (userError) {
        throw new Error('Error checking credentials');
      }

      if (!user) {
        throw new Error('Invalid username or password');
      }
      
      // Check if user is active
      if (!user.is_active) {
        throw new Error('This account has been deactivated. Please contact your administrator.');
      }

      // For the first login with plain text password, hash it and update the database
      if (!user.password.startsWith('$2a$')) {
        const hashedPassword = await bcrypt.hash(user.password, 10);
        const { error: updateError } = await supabase
          .from('users')
          .update({ password: hashedPassword })
          .eq('id', user.id);

        if (updateError) {
          console.error('Error updating password:', updateError);
          throw new Error('Error updating credentials');
        }

        // If the entered password matches the original plain text password
        if (password !== user.password) {
          throw new Error('Invalid username or password');
        }
      } else {
        // For subsequent logins, verify the hashed password
        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) {
          throw new Error('Invalid username or password');
        }
      }

      // Store user info in localStorage
      localStorage.setItem('user', JSON.stringify({
        ...user,
        password: undefined // Don't store the password in localStorage
      }));
      
      // Redirect based on role
      if (user.role === 'manager') {
        navigate('/work-orders');
      } else {
        navigate('/my-work');
      }
      
      toast.success('Login successful');
    } catch (error: any) {
      console.error('Login error:', error);
      toast.error(error.message || 'Invalid username or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-900 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-100">
            {showCreateAccount ? 'Create an Account' : 'Sign in to your account'}
          </h2>
        </div>

        {showCreateAccount ? (
          <form className="mt-8 space-y-6" onSubmit={handleCreateAccount}>
            <div className="rounded-md shadow-sm -space-y-px">
              <div>
                <label htmlFor="new-username" className="sr-only">
                  Username
                </label>
                <input
                  id="new-username"
                  name="username"
                  type="text"
                  required
                  className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-600 placeholder-gray-400 text-gray-100 rounded-t-md focus:outline-none focus:ring-blue-500 focus:border-blue-500 focus:z-10 sm:text-sm bg-gray-800"
                  placeholder="Username"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="new-password" className="sr-only">
                  Password
                </label>
                <input
                  id="new-password"
                  name="password"
                  type="password"
                  required
                  className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-600 placeholder-gray-400 text-gray-100 focus:outline-none focus:ring-blue-500 focus:border-blue-500 focus:z-10 sm:text-sm bg-gray-800"
                  placeholder="Password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="phone-number" className="sr-only">
                  Phone Number
                </label>
                <input
                  id="phone-number"
                  name="phone"
                  type="tel"
                  className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-600 placeholder-gray-400 text-gray-100 rounded-b-md focus:outline-none focus:ring-blue-500 focus:border-blue-500 focus:z-10 sm:text-sm bg-gray-800"
                  placeholder="Phone Number (Optional)"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  onBlur={() => {
                    // Clear phone if no consent
                    if (phoneNumber.trim() && !smsConsent) {
                      setPhoneNumber('');
                      toast.error('Please consent to SMS notifications to use your phone number');
                    }
                  }}
                />
              </div>
            </div>

            {/* SMS Consent Checkbox */}
            <div className="mt-4">
              <label className="flex items-start cursor-pointer">
                <input
                  type="checkbox"
                  checked={smsConsent}
                  onChange={(e) => {
                    setSmsConsent(e.target.checked);
                    if (!e.target.checked) {
                      setPhoneNumber('');
                    }
                  }}
                  className="mt-1 form-checkbox h-4 w-4 text-blue-500 bg-gray-700 border-gray-600 rounded focus:ring-blue-500"
                />
                <span className="ml-3 text-xs text-gray-400">
                  I agree to receive SMS notifications from maintenance-track.notify.app regarding work order updates and maintenance notifications. 
                  Message frequency varies. Message and data rates may apply. Reply HELP for help or STOP to (205) 710-9463 to cancel.
                </span>
              </label>
            </div>

            <div>
              <button
                type="submit"
                disabled={loading}
                className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
              >
                <span className="absolute left-0 inset-y-0 flex items-center pl-3">
                  <UserPlus className="h-5 w-5 text-blue-500 group-hover:text-blue-400" />
                </span>
                {loading ? 'Creating Account...' : 'Create Account'}
              </button>
            </div>

            <div className="text-center">
              <button
                type="button"
                onClick={() => setShowCreateAccount(false)}
                className="text-blue-400 hover:text-blue-500"
              >
                Already have an account? Sign in
              </button>
            </div>
          </form>
        ) : (
          <form className="mt-8 space-y-6" onSubmit={handleLogin}>
          <div className="rounded-md shadow-sm -space-y-px">
            <div>
              <label htmlFor="username" className="sr-only">
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                required
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-600 placeholder-gray-400 text-gray-100 rounded-t-md focus:outline-none focus:ring-blue-500 focus:border-blue-500 focus:z-10 sm:text-sm bg-gray-800"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="password" className="sr-only">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-gray-600 placeholder-gray-400 text-gray-100 rounded-b-md focus:outline-none focus:ring-blue-500 focus:border-blue-500 focus:z-10 sm:text-sm bg-gray-800"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={loading}
              className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
            >
              <span className="absolute left-0 inset-y-0 flex items-center pl-3">
                <LogIn className="h-5 w-5 text-blue-500 group-hover:text-blue-400" />
              </span>
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </div>

          <div className="text-center">
            <button
              type="button"
              onClick={() => setShowCreateAccount(true)}
              className="text-blue-400 hover:text-blue-500"
            >
              Don't have an account? Create one
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
};

export default LoginPage;