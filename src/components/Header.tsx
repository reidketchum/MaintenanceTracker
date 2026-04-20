import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Clipboard, Wrench, ClipboardList, Settings, LogOut, User } from 'lucide-react';
import { Calendar } from 'lucide-react';
import UserProfileModal from './UserProfileModal';

const Header: React.FC = () => {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;
  const [showProfileModal, setShowProfileModal] = useState(false);

  const handleLogout = () => {
    localStorage.removeItem('user');
    window.location.href = '/login';
  };

  return (
    <header className="bg-gray-800 shadow-sm">
      <div className="container mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center space-x-2">
            <Wrench size={24} className="text-gray-200" />
            <span className="text-xl font-semibold text-gray-100">Production Maintenance Tracker</span>
          </Link>
          <div className="flex items-center space-x-4">
            {user ? (
              <>
                {user.role === 'maintenance' ? (
                  <>
                    <Link
                      to="/my-work"
                      className={`flex items-center space-x-1 px-4 py-2 rounded-md hover:bg-gray-600 transition duration-200 text-gray-100 ${
                        location.pathname === '/my-work' ? 'bg-gray-600' : 'bg-gray-700'
                      }`}
                    >
                      <ClipboardList size={18} />
                      <span>My Work</span>
                    </Link>
                    <button
                      onClick={() => setShowProfileModal(true)}
                      className="flex items-center space-x-1 px-4 py-2 bg-gray-700 rounded-md hover:bg-gray-600 transition duration-200 text-gray-100"
                    >
                      <User size={18} />
                      <span>My Profile</span>
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      to="/work-orders"
                      className={`flex items-center space-x-1 px-4 py-2 rounded-md hover:bg-gray-600 transition duration-200 text-gray-100 ${
                        location.pathname === '/work-orders' ? 'bg-gray-600' : 'bg-gray-700'
                      }`}
                    >
                      <ClipboardList size={18} />
                      <span>Work Orders</span>
                    </Link>
                    <Link
                      to="/planned-maintenance"
                      className={`flex items-center space-x-1 px-4 py-2 rounded-md hover:bg-gray-600 transition duration-200 text-gray-100 ${
                        location.pathname === '/planned-maintenance' ? 'bg-gray-600' : 'bg-gray-700'
                      }`}
                    >
                      <Calendar size={18} />
                      <span>PM</span>
                    </Link>
                    {user.role === 'manager' && (
                      <Link
                        to="/admin"
                        className={`flex items-center space-x-1 px-4 py-2 rounded-md hover:bg-gray-600 transition duration-200 text-gray-100 ${
                          location.pathname === '/admin' ? 'bg-gray-600' : 'bg-gray-700'
                        }`}
                      >
                        <Settings size={18} />
                        <span>Admin</span>
                      </Link>
                    )}
                  </>
                )}
                <button
                  onClick={handleLogout}
                  className="flex items-center space-x-1 px-4 py-2 bg-red-600 rounded-md hover:bg-red-700 transition duration-200 text-gray-100"
                >
                  <LogOut size={18} />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="flex items-center space-x-1 px-4 py-2 bg-blue-600 rounded-md hover:bg-blue-700 transition duration-200 text-gray-100"
              >
                <LogOut size={18} />
                <span>Login</span>
              </Link>
            )}
          
            {!isHome && user && user.role === 'manager' && (
              <Link 
                to="/" 
                className="flex items-center space-x-1 px-4 py-2 bg-gray-700 rounded-md hover:bg-gray-600 transition duration-200 text-gray-100"
              >
                <Clipboard size={18} />
                <span>All Lines</span>
              </Link>
            )}
          </div>
        </div>
      </div>
      
      {showProfileModal && (
        <UserProfileModal onClose={() => setShowProfileModal(false)} />
      )}
    </header>
  );
};

export default Header;