import React, { useEffect, useState, useCallback } from 'react';
import { supabase } from '../supabase'; // Ensure this path is correct
import { Database } from '../types/supabase'; // Ensure this path is correct
import { Loader, AlertCircle, CheckCircle, Clock, Camera, ImageIcon, X } from 'lucide-react'; // Added X for remove image
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import ImageModal from './ImageModal';
import { useNavigate } from 'react-router-dom';

type ImageFile = { file: File; preview: string };

// Assuming WorkOrder type is correctly defined in your types/supabase.ts or similar
// If production_lines can be null, adjust the type accordingly
type WorkOrder = Database['public']['Tables']['work_orders']['Row'] & {
  production_lines: { name: string } | null; // Allow null if the join might not find a line
};

// Define the structure for the completion form data
interface CompletionForm {
  observations: string;
  workCompleted: string;
  toolsAccountedFor: boolean;
}

const MyWorkPage: React.FC = () => {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [completionForms, setCompletionForms] = useState<Record<string, Partial<CompletionForm>>>({});
  const [newImages, setNewImages] = useState<Record<string, ImageFile[]>>({});
  const [submittingWorkOrderId, setSubmittingWorkOrderId] = useState<string | null>(null);
  const [activelyWorkedOrderId, setActivelyWorkedOrderId] = useState<string | null>(null);
  const navigate = useNavigate();
  const [userId, setUserId] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const MAX_RETRIES = 3;
  const BASE_DELAY = 1000;
  const POLL_INTERVAL = 60000; // 1 minute in milliseconds
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [previousWorkOrders, setPreviousWorkOrders] = useState<WorkOrder[]>([]);

  // Add the handleCompletionFormChange function
  const handleCompletionFormChange = (
    workOrderId: string,
    field: keyof CompletionForm,
    value: string | boolean
  ) => {
    if (activelyWorkedOrderId !== workOrderId) {
      setActivelyWorkedOrderId(workOrderId);
    }
    
    setCompletionForms(prev => ({
      ...prev,
      [workOrderId]: {
        ...prev[workOrderId],
        [field]: value,
      },
    }));
  };

  const fetchWorkOrders = useCallback(async (userId: string) => {
    console.log('Fetching work orders for user:', userId);
    // Don't fetch if we're actively working on a form
    if (activelyWorkedOrderId) {
      console.log('Skipping fetch - actively working on order:', activelyWorkedOrderId);
      return;
    }

    const shouldShowLoading = !workOrders.length;
    if (shouldShowLoading) setLoading(true);

    try {
      const { data, error } = await supabase
        .from('work_orders')
        .select(`
          *,
          production_lines (name)
        `)
        .eq('assigned_to', userId)
        .in('status', ['assigned', 'in_progress'])
        .order('created_at', { ascending: false });

      if (error) throw error;

      console.log('Fetched work orders:', data);
      
      // Check for new assignments
      if (notificationsEnabled && previousWorkOrders.length > 0) {
        const newAssignments = (data || []).filter(
          newOrder => !previousWorkOrders.some(oldOrder => oldOrder.id === newOrder.id)
        );
        
        // Show notification for each new assignment
        newAssignments.forEach(order => {
          new Notification('New Work Order Assigned', {
            body: `Line: ${order.production_lines?.name}\n${order.description}`,
            icon: '/vite.svg',
            tag: order.id, // Prevents duplicate notifications
            renotify: true
          });
        });
      }
      
      // Update previous work orders for next comparison
      setPreviousWorkOrders(data || []);
      
      // Sort the work orders to keep actively worked order at the top
      const sortedData = (data || []).sort((a, b) => {
        // Keep in_progress orders at the top
        if (a.status === 'in_progress' && b.status !== 'in_progress') return -1;
        if (b.status === 'in_progress' && a.status !== 'in_progress') return 1;
        // Then prioritize actively worked order
        if (a.id === activelyWorkedOrderId) return -1;
        if (b.id === activelyWorkedOrderId) return 1;
        // Otherwise, sort by created_at descending
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
      
      setWorkOrders(sortedData);

    } catch (error: any) {
      console.error('Error fetching work orders:', error);
      toast.error('Failed to load work orders');
    } finally {
      if (shouldShowLoading) setLoading(false);
    }
  }, []);

  // Effect for initial data fetch and setting up real-time subscription
  useEffect(() => {
    let mounted = true;
    let currentChannel: any = null;
    let pollInterval: NodeJS.Timeout;

    // Request notification permission if not already granted
    const requestNotificationPermission = async () => {
      if ('Notification' in window) {
        const permission = await Notification.requestPermission();
        setNotificationsEnabled(permission === 'granted');
      }
    };
    
    void requestNotificationPermission();

    // Get and store user ID
    const userStr = localStorage.getItem('user');
    let user: { id?: string } | null = null;
    try {
      user = userStr ? JSON.parse(userStr) : null;
      if (user?.id) setUserId(user.id);
    } catch (e) {
      console.error("Failed to parse user from localStorage", e);
    }

    if (!user?.id) {
      console.error('User or User ID not found in localStorage. Redirecting to login.');
      toast.error('Please log in to view your work orders.');
      navigate('/login');
      return;
    }

    const userId = user.id;

    // Initial fetch
    fetchWorkOrders(userId);

    // Set up polling
    pollInterval = setInterval(() => {
      if (mounted && !submittingWorkOrderId && !activelyWorkedOrderId) {
        console.log('Polling for work order updates...');
        fetchWorkOrders(userId);
      }
    }, POLL_INTERVAL);

    // Setup real-time subscription with exponential backoff retry
    const setupRealtimeSubscription = async () => {
      try {
        if (currentChannel) {
          console.log('Removing existing channel');
          supabase.removeChannel(currentChannel);
          currentChannel = null;
        }

        const channelName = `my-work-orders-${userId}-${Date.now()}`;
        
        console.log('Setting up realtime subscription with channel:', channelName);
        
        currentChannel = supabase
          .channel(channelName)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'work_orders',
              filter: `assigned_to=eq.${userId}`,
            },
            async (payload) => {
              console.log('Realtime change received:', payload);
              // Only fetch if we're not actively working on a form
              if (mounted && !submittingWorkOrderId && !activelyWorkedOrderId) {
                console.log('Fetching updated work orders...');
                await fetchWorkOrders(userId);
              }
            }
          )
          .subscribe(async (status, err) => {
            if (status === 'SUBSCRIBED') {
              console.log('Successfully subscribed to work orders channel');
              setRetryCount(0);
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              console.error(`Subscription ${status.toLowerCase()}:`, err);
              
              if (mounted && retryCount < MAX_RETRIES) {
                // Calculate delay with exponential backoff
                const delay = Math.min(BASE_DELAY * Math.pow(2, retryCount), 30000);
                setRetryCount(prev => prev + 1);
                
                console.log(`Retrying subscription in ${delay}ms (attempt ${retryCount}/${MAX_RETRIES})`);
                toast.error(`Connection error. Retrying in ${delay / 1000} seconds...`);
                
                // Clean up the current channel before retrying
                if (currentChannel) {
                  await supabase.removeChannel(currentChannel);
                  currentChannel = null;
                }
                
                setTimeout(() => {
                  if (mounted) {
                    setupRealtimeSubscription();
                  }
                }, delay);
              } else if (retryCount >= MAX_RETRIES) {
                console.error('Max retry attempts reached');
                toast.error('Failed to establish connection. Please refresh the page.');
              }
            }
          });
      } catch (error) {
        console.error('Error setting up realtime subscription:', error);
        if (mounted && retryCount < MAX_RETRIES) {
          const delay = Math.min(BASE_DELAY * Math.pow(2, retryCount), 30000);
          setRetryCount(prev => prev + 1);
          setTimeout(() => {
            if (mounted) {
              setupRealtimeSubscription();
            }
          }, delay);
        }
      }
    };

    setupRealtimeSubscription();

    // Cleanup function
    return () => {
      console.log('Cleaning up subscription');
      mounted = false;
      clearInterval(pollInterval);
      if (currentChannel) supabase.removeChannel(currentChannel);
    };
  }, [navigate, fetchWorkOrders]);

  // Handles updates to work order status and submission of completion forms
  const handleStatusUpdate = async (workOrderId: string, newStatus: WorkOrder['status']) => {
    // Prevent multiple submissions for the same order
    if (submittingWorkOrderId) return;
    setSubmittingWorkOrderId(workOrderId);

    try {
      if (newStatus === 'awaiting_review') {
        const form = completionForms[workOrderId];

        // Validations
        if (!form || !form.workCompleted?.trim()) {
          toast.error('Please describe the work completed.');
          setSubmittingWorkOrderId(null);
          return;
        }
        if (!form.toolsAccountedFor) {
          toast.error('Please confirm all tools and parts are accounted for.');
          setSubmittingWorkOrderId(null);
          return;
        }

        // Prepare image URLs: start with existing, add newly uploaded ones
        let currentImageUrls = workOrders.find(w => w.id === workOrderId)?.image_urls || [];
        let updatedImageUrls = [...currentImageUrls];

        // Upload new images if they exist for this work order
        if (newImages[workOrderId] && newImages[workOrderId].length > 0) {
          for (const imageFile of newImages[workOrderId]) {
            const fileExt = imageFile.file.name.split('.').pop();
            const fileName = `${crypto.randomUUID()}.${fileExt}`;
            const filePath = `work-orders/${fileName}`;

            const { error: uploadError } = await supabase.storage
              .from('maintenance-images')
              .upload(filePath, imageFile.file);

            if (uploadError) throw uploadError;

            const { data: urlData } = supabase.storage
              .from('maintenance-images')
              .getPublicUrl(filePath);
            updatedImageUrls.push(urlData.publicUrl);
          }
        }

        // Update the work order in the database - using tools_accounted_for (snake_case) instead of toolsAccountedFor
        const { error: updateError } = await supabase
          .from('work_orders')
          .update({
            status: newStatus,
            image_urls: updatedImageUrls,
            observations: form.observations || null,
            work_completed: form.workCompleted,
            completed_at: new Date().toISOString(),
            tools_accounted_for: form.toolsAccountedFor
          })
          .eq('id', workOrderId);

        if (updateError) throw updateError;

        toast.success('Work order submitted for review!');
        setActivelyWorkedOrderId(null);

        // Clean up revoked image previews and state for this order
        if (newImages[workOrderId]) {
          newImages[workOrderId].forEach(img => URL.revokeObjectURL(img.preview));
        }
        setNewImages(prev => {
          const updated = { ...prev };
          delete updated[workOrderId];
          return updated;
        });
        setCompletionForms(prev => {
          const updated = { ...prev };
          delete updated[workOrderId];
          return updated;
        });
        
        // Remove the work order from the local state
        setWorkOrders(prevOrders => 
          prevOrders.filter(order => order.id !== workOrderId)
        );
      } else {
        // Update the status in the database
        const { error: updateError } = await supabase
          .from('work_orders')
          .update({ status: newStatus })
          .eq('id', workOrderId);

        if (updateError) throw updateError;

        toast.success('Work order started!');
        setActivelyWorkedOrderId(workOrderId);

        setWorkOrders(prevOrders =>
          prevOrders.map(order =>
            order.id === workOrderId ? { ...order, status: newStatus } : order
          )
        );
      }
    } catch (error: any) {
      console.error(`Error updating status for work order ${workOrderId} to ${newStatus}:`, error);
      toast.error(`Failed to update status: ${error.message || 'Unknown error'}`);
    } finally {
      setSubmittingWorkOrderId(null);
    }
  };

  // Handles adding new images selected by the user
  const handleImageChange = (workOrderId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      const newImageFilesToAdd = files.map(file => ({
        file,
        preview: URL.createObjectURL(file)
      }));
      setNewImages(prev => ({
        ...prev,
        [workOrderId]: [...(prev[workOrderId] || []), ...newImageFilesToAdd]
      }));
      e.target.value = '';
    }
  };

  // Handles removing a newly added image before submission
  const handleRemoveNewImage = (workOrderId: string, imageIndex: number) => {
    const imageToRemove = newImages[workOrderId]?.[imageIndex];
    if (imageToRemove) {
      URL.revokeObjectURL(imageToRemove.preview);
      setNewImages(prev => ({
        ...prev,
        [workOrderId]: prev[workOrderId].filter((_, i) => i !== imageIndex)
      }));
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-screen bg-gray-800">
        <Loader className="animate-spin h-12 w-12 text-amber-500" />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-100 mb-6">My Work Orders</h1>

      {workOrders.length === 0 ? (
        <div className="text-center py-16 bg-gray-700 rounded-xl border border-gray-600 shadow-2xl">
          <AlertCircle className="mx-auto h-16 w-16 text-gray-500 mb-6" />
          <p className="text-2xl font-semibold text-gray-200 mb-2">No Active Work Orders</p>
          <p className="text-gray-400 max-w-md mx-auto">
            You currently have no work orders assigned to you that require action.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {workOrders.map((order) => (
            <div
              key={order.id}
              className="bg-gray-700 rounded-xl p-6 border border-gray-600 shadow-lg"
            >
              <div className="flex flex-col md:flex-row md:items-start gap-6">
                <div className="flex-1">
                  <div className="flex flex-wrap gap-2 mb-3">
                    <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                      {order.status.replace('_', ' ').charAt(0).toUpperCase() + order.status.slice(1)}
                    </span>
                    <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                      {order.priority.charAt(0).toUpperCase() + order.priority.slice(1)}
                    </span>
                  </div>

                  <h2 className="text-xl font-semibold text-gray-100 mb-2">
                    {order.production_lines?.name}
                    {order.machine && ` - ${order.machine}`}
                  </h2>

                  <p className="text-gray-300 mb-4">{order.description}</p>

                  <div className="text-sm text-gray-400">
                    <p>Submitted by: {order.submitter || 'Unknown'}</p>
                    <p>Created: {format(new Date(order.created_at), 'MMM d, yyyy h:mm a')}</p>
                  </div>

                  {order.status === 'in_progress' && (
                    <div className="mt-6 space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-200 mb-2">
                          Work Completed
                        </label>
                        <textarea
                          value={completionForms[order.id]?.workCompleted || ''}
                          onChange={(e) => handleCompletionFormChange(
                            order.id,
                            'workCompleted',
                            e.target.value
                          )}
                          className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-gray-100"
                          rows={3}
                          placeholder="Describe the work completed..."
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-200 mb-2">
                          Observations (Optional)
                        </label>
                        <textarea
                          value={completionForms[order.id]?.observations || ''}
                          onChange={(e) => handleCompletionFormChange(
                            order.id,
                            'observations',
                            e.target.value
                          )}
                          className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-gray-100"
                          rows={2}
                          placeholder="Any additional observations..."
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-200 mb-2">
                          Add Photos
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <label className="flex items-center px-4 py-2 bg-gray-800 border border-gray-600 rounded-md cursor-pointer hover:bg-gray-700">
                            <Camera size={18} className="mr-2 text-gray-300" />
                            <span className="text-sm text-gray-200">Take Photo</span>
                            <input
                              type="file"
                              className="hidden"
                              accept="image/*"
                              capture="environment"
                              onChange={(e) => handleImageChange(order.id, e)}
                            />
                          </label>
                          <label className="flex items-center px-4 py-2 bg-gray-800 border border-gray-600 rounded-md cursor-pointer hover:bg-gray-700">
                            <ImageIcon size={18} className="mr-2 text-gray-300" />
                            <span className="text-sm text-gray-200">Upload Image</span>
                            <input
                              type="file"
                              className="hidden"
                              accept="image/*"
                              onChange={(e) => handleImageChange(order.id, e)}
                            />
                          </label>
                        </div>

                        {newImages[order.id]?.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                            {newImages[order.id].map((img, index) => (
                              <div key={index} className="relative">
                                <img
                                  src={img.preview}
                                  alt="Preview"
                                  className="w-full h-24 object-cover rounded-md border border-gray-600"
                                />
                                <button
                                  onClick={() => handleRemoveNewImage(order.id, index)}
                                  className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="flex items-center">
                          <input
                            type="checkbox"
                            checked={completionForms[order.id]?.toolsAccountedFor || false}
                            onChange={(e) => handleCompletionFormChange(
                              order.id,
                              'toolsAccountedFor',
                              e.target.checked
                            )}
                            className="form-checkbox h-4 w-4 text-blue-600 bg-gray-800 border-gray-600 rounded"
                          />
                          <span className="ml-2 text-gray-300">
                            All tools and parts are accounted for
                          </span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                {order.image_urls && order.image_urls.length > 0 && (
                  <div className="flex gap-2">
                    {order.image_urls.map((url, index) => (
                      <img
                        key={index}
                        src={url}
                        alt={`Work order ${index + 1}`}
                        className="w-24 h-24 object-cover rounded-md cursor-pointer border border-gray-500"
                        onClick={() => {
                          setSelectedImages(order.image_urls);
                          setSelectedImageIndex(index);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-gray-600">
                {order.status === 'assigned' && (
                  <button
                    onClick={() => handleStatusUpdate(order.id, 'in_progress')}
                    disabled={submittingWorkOrderId === order.id}
                    className="w-full px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
                  >
                    Start Work
                  </button>
                )}

                {order.status === 'in_progress' && (
                  <button
                    onClick={() => handleStatusUpdate(order.id, 'awaiting_review')}
                    disabled={
                      submittingWorkOrderId === order.id ||
                      !completionForms[order.id]?.workCompleted ||
                      !completionForms[order.id]?.toolsAccountedFor
                    }
                    className="w-full px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors disabled:opacity-50"
                  >
                    {submittingWorkOrderId === order.id ? (
                      <div className="flex items-center justify-center">
                        <Loader className="animate-spin h-5 w-5 mr-2" />
                        <span>Submitting...</span>
                      </div>
                    ) : (
                      'Submit for Review'
                    )}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedImages.length > 0 && (
        <ImageModal
          images={selectedImages}
          initialIndex={selectedImageIndex}
          onClose={() => setSelectedImages([])}
        />
      )}
    </div>
  );
};

export default MyWorkPage;