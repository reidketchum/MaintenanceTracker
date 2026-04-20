import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { Database } from '../types/supabase';
import { Loader, UserPlus, Key, Save, Users, Send, Download, Power } from 'lucide-react';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";

type User = Database['public']['Tables']['users']['Row'];

interface AddUserFormData {
  firstName: string;
  role: 'maintenance' | 'manager';
}

const AdminPage: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [newPassword, setNewPassword] = useState<Record<string, string>>({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [notificationEmail, setNotificationEmail] = useState<string>('');
  const [updatingNotificationEmail, setUpdatingNotificationEmail] = useState<boolean>(false);
  const [updatingPhone, setUpdatingPhone] = useState<string | null>(null);
  const [sendingTestEmail, setSendingTestEmail] = useState<boolean>(false);
  const [sendingTestSMS, setSendingTestSMS] = useState<boolean>(false);
  const [deactivatingUser, setDeactivatingUser] = useState<string | null>(null);
  const [addUserData, setAddUserData] = useState<AddUserFormData>({
    firstName: '',
    role: 'maintenance'
  });
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [usersResult, configResult] = await Promise.all([
          supabase
            .from('users')
            .select('*')
            .order('role', { ascending: false })
            .order('first_name'),
          supabase
            .from('site_config')
            .select('*')
            .in('key', ['notification_email', 'resend_api_key', 'work_order_sender_email'])
        ]);

        if (usersResult.error) throw usersResult.error;
        if (configResult.error) throw configResult.error;

        setUsers(usersResult.data || []);
        const emailConfig = configResult.data?.find(c => c.key === 'notification_email');
        setNotificationEmail(emailConfig?.value || '');
      } catch (error) {
        console.error('Error fetching data:', error);
        toast.error('Failed to load data');
      } finally {
        setLoading(false);
      }
    };

    void fetchData();

    const subscription = supabase
      .channel('users-changes')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'users'
      }, () => void fetchData())
      .subscribe();

    return () => {
      supabase.removeChannel(subscription);
    };
  }, []);

  const handlePasswordUpdate = async (userId: string) => {
    const password = newPassword[userId];
    if (!password) {
      toast.error('Please enter a new password');
      return;
    }

    try {
      setUpdating(true);
      const { error } = await supabase
        .from('users')
        .update({ password })
        .eq('id', userId);

      if (error) throw error;

      toast.success('Password updated successfully');
      setNewPassword(prev => {
        const updated = { ...prev };
        delete updated[userId];
        return updated;
      });
    } catch (error) {
      console.error('Error updating password:', error);
      toast.error('Failed to update password');
    } finally {
      setUpdating(false);
    }
  };

  const handlePhoneUpdate = async (userId: string, phone: string) => {
    try {
      setUpdatingPhone(userId);
      const { error } = await supabase
        .from('users')
        .update({ phone_number: phone })
        .eq('id', userId);

      if (error) throw error;

      toast.success('Phone number updated successfully');
      setUpdatingPhone(null);
    } catch (error) {
      console.error('Error updating phone number:', error);
      toast.error('Failed to update phone number');
      setUpdatingPhone(null);
    }
  };

  const handleTestSMS = async (phoneNumber: string) => {
    if (!phoneNumber) {
      console.log('Test SMS aborted: No phone number provided');
      toast.error('Please enter a phone number first');
      return;
    }

    try {
      setSendingTestSMS(true);
      const apiUrl = new URL('/functions/v1/send-sms', import.meta.env.VITE_SUPABASE_URL).toString();
      console.log('Making request to:', apiUrl);
      
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          to: phoneNumber,
          message: 'This is a test SMS from your maintenance system!'
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error('SMS API error response:', errorData);
        throw new Error(errorData.error || `Failed to send test SMS: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      console.log('SMS API success response:', data);
      toast.success('Test SMS sent successfully!');
    } catch (error: any) {
      console.error('Error sending test SMS:', error);
      console.error('Full error details:', {
        message: error.message,
        stack: error.stack
      });
      toast.error(error.message || 'Failed to send test SMS');
    } finally {
      setSendingTestSMS(false);
    }
  };

  const handleRoleUpdate = async (userId: string, newRole: 'maintenance' | 'manager') => {
    try {
      setUpdating(true);
      const { error } = await supabase
        .from('users')
        .update({ role: newRole })
        .eq('id', userId);

      if (error) throw error;
      toast.success('Role updated successfully');
    } catch (error) {
      console.error('Error updating role:', error);
      toast.error('Failed to update role');
    } finally {
      setUpdating(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addUserData.firstName.trim()) {
      toast.error('Please enter a name');
      return;
    }

    try {
      setUpdating(true);
      const { error } = await supabase
        .from('users')
        .insert({
          first_name: addUserData.firstName.trim(),
          role: addUserData.role
        });

      if (error) {
        if (error.code === '23505') {
          throw new Error('A user with this name already exists');
        }
        throw error;
      }

      toast.success('User added successfully');
      setAddUserData({ firstName: '', role: 'maintenance' });
      setShowAddForm(false);
    } catch (error: any) {
      console.error('Error adding user:', error);
      toast.error(error.message || 'Failed to add user');
    } finally {
      setUpdating(false);
    }
  };

  const handleSaveNotificationEmail = async () => {
    try {
      setUpdatingNotificationEmail(true);
      const { error } = await supabase
        .from('site_config')
        .update({ value: notificationEmail })
        .eq('key', 'notification_email');

      if (error) throw error;
      toast.success('Notification email updated successfully');
    } catch (error) {
      console.error('Error updating notification email:', error);
      toast.error('Failed to update notification email');
    } finally {
      setUpdatingNotificationEmail(false);
    }
  };

  const handleTestEmail = async () => {
    try {
      setSendingTestEmail(true);
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/resend-email`;
      
      const response = await fetch(apiUrl, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to send test email');
      }

      const data = await response.json();
      toast.success('Test email sent successfully!');
      console.log('Email sent with message ID:', data.messageId);
    } catch (error: any) {
      console.error('Error sending test email:', error);
      toast.error(`Failed to send test email: ${error.message}`);
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleToggleActive = async (userId: string, currentlyActive: boolean) => {
    try {
      setDeactivatingUser(userId);
      const { error } = await supabase
        .from('users')
        .update({ is_active: !currentlyActive })
        .eq('id', userId);

      if (error) throw error;
      toast.success(currentlyActive ? 'User deactivated' : 'User activated');
    } catch (error) {
      console.error('Error toggling user status:', error);
      toast.error('Failed to update user status');
    } finally {
      setDeactivatingUser(null);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      // Build queries with optional date filters
      let workOrdersQuery = supabase
        .from('work_orders')
        .select('*, production_lines(name), users_assigned: users!work_orders_assigned_to_fkey (first_name)')
        .order('created_at', { ascending: true });
        
      let completedWorkQuery = supabase
        .from('work_completed')
        .select('*, production_lines(name)')
        .order('created_at', { ascending: true });
      
      // Apply date filters if selected
      if (startDate) {
        workOrdersQuery = workOrdersQuery.gte('created_at', startDate.toISOString());
        completedWorkQuery = completedWorkQuery.gte('created_at', startDate.toISOString());
      }
      
      if (endDate) {
        const nextDay = new Date(endDate);
        nextDay.setDate(nextDay.getDate() + 1);
        workOrdersQuery = workOrdersQuery.lt('created_at', nextDay.toISOString());
        completedWorkQuery = completedWorkQuery.lt('created_at', nextDay.toISOString());
      }
      
      // Execute queries
      const [workOrders, completedWork] = await Promise.all([
        workOrdersQuery,
        completedWorkQuery
      ]);

      if (workOrders.error) throw workOrders.error;
      if (completedWork.error) throw completedWork.error;

      // Format the data for CSV
      const records = [
        ...workOrders.data.map(o => ({
          type: 'Work Order',
          line: o.production_lines?.name || 'Unknown',
          description: o.description,
          status: o.status,
          completedBy: o.status === 'completed' ? o.users_assigned?.first_name || 'Unknown' : '',
          submittedBy: o.submitter || '',
          date: format(new Date(o.created_at), 'yyyy-MM-dd HH:mm:ss')
        })),
        ...completedWork.data.map(c => ({
          type: 'Completed Work',
          line: c.production_lines?.name || 'Unknown',
          description: c.description,
          status: 'Completed',
          completedBy: '', // No user info in work_completed table
          submittedBy: '',
          date: format(new Date(c.completed_at), 'yyyy-MM-dd HH:mm:ss')
        }))
      ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      // Create CSV content
      const headers = ['Date', 'Type', 'Line', 'Description', 'Status', 'Completed By', 'Submitted By'];
      const csvContent = [
        headers.join(','),
        ...records.map(record => [
          record.date,
          record.type,
          record.line,
          `"${record.description.replace(/"/g, '""')}"`,
          record.status,
          record.completedBy,
          record.submittedBy
        ].join(','))
      ].join('\n');

      // Create and download the file
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      const dateStr = format(new Date(), 'yyyy-MM-dd');
      link.download = `maintenance_records_${dateStr}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error('Error exporting data:', error);
      toast.error('Failed to export data. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader className="animate-spin h-8 w-8 text-gray-700" />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center">
          <Users className="h-6 w-6 text-gray-300 mr-2" />
          <h1 className="text-2xl font-bold text-gray-100">User Management</h1>
        </div>
        <button
          onClick={() => setShowAddForm(!showAddForm)}
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
        >
          <UserPlus size={18} className="mr-2" />
          <span>{showAddForm ? 'Cancel' : 'Add User'}</span>
        </button>
      </div>

      <div className="bg-gray-800 p-6 rounded-lg shadow-md mb-6 border border-gray-700">
        <h2 className="text-lg font-medium text-gray-100 mb-4">Notification Email</h2>
        <div className="space-y-4">
          <div>
            <label htmlFor="notificationEmail" className="block text-sm font-medium text-gray-300 mb-1">
              Email Address
            </label>
            <input
              type="email"
              id="notificationEmail"
              value={notificationEmail}
              onChange={(e) => setNotificationEmail(e.target.value)}
              className="w-full px-3 py-2 border rounded-md bg-gray-700 text-gray-100 border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Enter email address"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={handleTestEmail}
              disabled={sendingTestEmail || !notificationEmail}
              className="flex items-center px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors disabled:opacity-50"
            >
              {sendingTestEmail ? (
                <Loader className="animate-spin h-4 w-4 mr-2" />
              ) : (
                <Send size={16} className="mr-2" />
              )}
              Test Email
            </button>
            <button
              onClick={handleSaveNotificationEmail}
              disabled={updatingNotificationEmail}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {updatingNotificationEmail ? (
                <Loader className="animate-spin h-4 w-4 mr-2" />
              ) : (
                <Save size={16} className="mr-2" />
              )}
              Save Email
            </button>
          </div>
        </div>
      </div>

      {showAddForm && (
        <div className="bg-gray-800 p-6 rounded-lg shadow-md mb-6 border border-gray-700">
          <h2 className="text-lg font-medium text-gray-100 mb-4">Add New User</h2>
          <form onSubmit={handleAddUser} className="space-y-4">
            <div>
              <label htmlFor="firstName" className="block text-sm font-medium text-gray-300 mb-1">
                Name
              </label>
              <input
                type="text"
                id="firstName"
                value={addUserData.firstName}
                onChange={(e) => setAddUserData(prev => ({ ...prev, firstName: e.target.value }))}
                className="w-full px-3 py-2 border rounded-md bg-gray-700 text-gray-100 border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Enter user's name"
              />
            </div>
            <div>
              <label htmlFor="role" className="block text-sm font-medium text-gray-300 mb-1">
                Role
              </label>
              <select
                id="role"
                value={addUserData.role}
                onChange={(e) => setAddUserData(prev => ({ ...prev, role: e.target.value as 'maintenance' | 'manager' }))}
                className="w-full px-3 py-2 border rounded-md bg-gray-700 text-gray-100 border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="maintenance">Maintenance</option>
                <option value="manager">Manager</option>
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={updating}
                className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                {updating ? (
                  <Loader className="animate-spin h-4 w-4 mr-2" />
                ) : (
                  <UserPlus size={16} className="mr-2" />
                )}
                Add User
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-gray-800 rounded-lg shadow-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-700">
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                  Name
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                  Role
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                  Created
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                  Phone
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                  Password
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {users.map((user) => (
                <tr key={user.id} className="hover:bg-gray-700">
                  <td className="px-6 py-4 whitespace-nowrap text-gray-100">
                    {user.first_name}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-gray-100">
                    <select
                      value={user.role}
                      onChange={(e) => handleRoleUpdate(user.id, e.target.value as 'maintenance' | 'manager')}
                      className="bg-gray-700 border border-gray-600 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="maintenance">Maintenance</option>
                      <option value="manager">Manager</option>
                    </select>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-gray-300 text-sm">
                    {format(new Date(user.created_at), 'MMM d, yyyy')}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center space-x-2">
                      <div className="flex flex-col">
                        <input
                          type="tel"
                          placeholder="Phone number"
                          value={user.phone_number || ''}
                          onChange={(e) => {
                            const updatedUsers = users.map(u =>
                              u.id === user.id ? { ...u, phone_number: e.target.value } : u
                            );
                            setUsers(updatedUsers);
                          }}
                          onBlur={() => handlePhoneUpdate(user.id, user.phone_number || '')}
                          className="bg-gray-700 text-gray-100 rounded px-3 py-1 text-sm border border-gray-600 focus:outline-none focus:ring-2 focus:ring-gray-500"
                        />
                        <span className="mt-1 text-xs text-gray-400">
                          SMS Work Notifications: Enter phone (optional). Leave blank if no SMS updates are desired.
                        </span>
                      </div>
                      {updatingPhone === user.id ? (
                        <Loader className="animate-spin h-4 w-4 text-gray-400" />
                      ) : (
                        <button
                          onClick={() => handleTestSMS(user.phone_number || '')}
                          disabled={sendingTestSMS || !user.phone_number}
                          className="flex items-center px-2 py-1 bg-gray-600 text-white rounded hover:bg-gray-700 transition-colors disabled:opacity-50 text-sm"
                        >
                          {sendingTestSMS ? (
                            <Loader className="animate-spin h-3 w-3" />
                          ) : (
                            <Send size={12} />
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <button
                      onClick={() => handleToggleActive(user.id, user.is_active)}
                      disabled={deactivatingUser === user.id}
                      className={`flex items-center px-3 py-1.5 ${
                        user.is_active ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'
                      } text-white rounded transition-colors disabled:opacity-50`}
                    >
                      {deactivatingUser === user.id ? (
                        <Loader className="animate-spin h-4 w-4" />
                      ) : (
                        <>
                          <Power size={14} className="mr-1" />
                          <span>{user.is_active ? 'Deactivate' : 'Activate'}</span>
                        </>
                      )}
                    </button>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center space-x-2">
                      <input
                        type="password"
                        placeholder="New password"
                        value={newPassword[user.id] || ''}
                        onChange={(e) => setNewPassword(prev => ({
                          ...prev,
                          [user.id]: e.target.value
                        }))}
                        className="bg-gray-700 text-gray-100 rounded px-3 py-1 text-sm border border-gray-600 focus:outline-none focus:ring-2 focus:ring-gray-500"
                      />
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <button
                      onClick={() => handlePasswordUpdate(user.id)}
                      disabled={!newPassword[user.id] || updating}
                      className="flex items-center px-3 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                    >
                      {updating ? (
                        <Loader className="animate-spin h-4 w-4" />
                      ) : (
                        <>
                          <Key size={14} className="mr-1" />
                          <span>Update Password</span>
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Export Records Section */}
      <div className="bg-gray-800 p-6 rounded-lg shadow-md mt-8 border border-gray-700">
        <h2 className="text-lg font-medium text-gray-100 mb-4">Export Records</h2>
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Start Date
              </label>
              <DatePicker
                selected={startDate}
                onChange={date => setStartDate(date)}
                selectsStart
                startDate={startDate}
                endDate={endDate}
                className="w-full px-3 py-2 border rounded-md bg-gray-700 text-gray-100 border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholderText="Select start date"
                dateFormat="MMM d, yyyy"
              />
            </div>
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                End Date
              </label>
              <DatePicker
                selected={endDate}
                onChange={date => setEndDate(date)}
                selectsEnd
                startDate={startDate}
                endDate={endDate}
                minDate={startDate}
                className="w-full px-3 py-2 border rounded-md bg-gray-700 text-gray-100 border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholderText="Select end date"
                dateFormat="MMM d, yyyy"
              />
            </div>
          </div>
          
          <div className="flex justify-end">
            <button
              onClick={handleExport}
              disabled={exporting}
              className="flex items-center px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors disabled:opacity-50"
            >
              {exporting ? (
                <Loader className="animate-spin h-5 w-5 mr-2" />
              ) : (
                <Download size={16} className="mr-2" />
              )}
              {exporting ? 'Exporting...' : 'Export Records'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminPage;