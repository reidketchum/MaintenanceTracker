import React, { useState } from 'react';
import { X, Loader, Save, Phone } from 'lucide-react';
import { supabase } from '../supabase';
import toast from 'react-hot-toast';

interface UserProfileModalProps {
  onClose: () => void;
}

const UserProfileModal: React.FC<UserProfileModalProps> = ({ onClose }) => {
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;
  
  const [newPassword, setNewPassword] = useState('');
  const [phoneNumber, setPhoneNumber] = useState(user?.phone_number || '');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [updatingPhone, setUpdatingPhone] = useState(false);

  if (!user) return null;

  const handlePasswordUpdate = async () => {
    if (!newPassword.trim()) {
      toast.error('Please enter a new password');
      return;
    }

    try {
      setUpdatingPassword(true);
      const { error } = await supabase
        .from('users')
        .update({ password: newPassword })
        .eq('id', user.id);

      if (error) throw error;

      // Update local storage user object with new password
      const updatedUser = { ...user, password: newPassword };
      localStorage.setItem('user', JSON.stringify(updatedUser));

      toast.success('Password updated successfully');
      setNewPassword('');
    } catch (error: any) {
      console.error('Error updating password:', error);
      toast.error('Failed to update password');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handlePhoneUpdate = async () => {
    try {
      setUpdatingPhone(true);
      const { error } = await supabase
        .from('users')
        .update({ phone_number: phoneNumber })
        .eq('id', user.id);

      if (error) throw error;

      // Update local storage user object with new phone number
      const updatedUser = { ...user, phone_number: phoneNumber };
      localStorage.setItem('user', JSON.stringify(updatedUser));

      toast.success('Phone number updated successfully');
    } catch (error: any) {
      console.error('Error updating phone number:', error);
      toast.error('Failed to update phone number');
    } finally {
      setUpdatingPhone(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md mx-4">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold text-gray-100">Your Profile</h2>
          <button 
            onClick={onClose}
            className="text-gray-400 hover:text-gray-200"
          >
            <X size={24} />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Username</label>
            <input
              type="text"
              value={user.first_name}
              readOnly
              disabled
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-md text-gray-300 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">New Password</label>
            <div className="flex space-x-2">
              <input
                type="password"
                placeholder="Enter new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="flex-1 px-4 py-2 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={handlePasswordUpdate}
                disabled={updatingPassword || !newPassword.trim()}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center"
              >
                {updatingPassword ? (
                  <Loader size={16} className="animate-spin" />
                ) : (
                  <Save size={16} />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Phone Number</label>
            <div className="flex space-x-2">
              <input
                type="tel"
                placeholder="Enter phone number"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="flex-1 px-4 py-2 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={handlePhoneUpdate}
                disabled={updatingPhone}
                className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center"
              >
                {updatingPhone ? (
                  <Loader size={16} className="animate-spin" />
                ) : (
                  <Phone size={16} />
                )}
              </button>
            </div>
            <p className="text-sm text-gray-400 mt-1">
              SMS Work Notifications: Enter phone (optional). Leave blank if no SMS updates are desired.
            </p>
          </div>
        </div>

        <div className="mt-6">
          <button
            onClick={onClose}
            className="w-full px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default UserProfileModal;