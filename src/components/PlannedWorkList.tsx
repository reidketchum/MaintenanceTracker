import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { Database } from '../types/supabase';
import { PlusCircle, Image as ImageIcon, Loader, CheckCircle, Camera } from 'lucide-react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { format } from 'date-fns';

type WorkOrder = Database['public']['Tables']['work_orders']['Row'];
type User = Database['public']['Tables']['users']['Row'];

interface WorkOrderListProps {
  lineId: string;
}

const WorkOrderList: React.FC<WorkOrderListProps> = ({ lineId }) => {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 10;
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [submitterName, setSubmitterName] = useState('');

  const { register, handleSubmit, reset, formState: { errors } } = useForm<{
    description: string;
    machine?: string;
    priority: 'urgent' | 'convenient' | 'week';
  }>();

  useEffect(() => {
    const fetchUsers = async () => {
      const { data } = await supabase
        .from('users')
        .select('*')
        .order('first_name');
      if (data) {
        setUsers(data);
      }
    };
    void fetchUsers();
  }, []);

  useEffect(() => {
    const fetchWorkOrders = async () => {
      try {
        setLoading(true);
        const { data, error } = await supabase
          .from('work_orders')
          .select('*')
          .eq('line_id', lineId)
          .order('created_at', { ascending: false })
          .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
        
        if (error) throw error;
        
        if (data) {
          setHasMore(data.length === PAGE_SIZE);
          setWorkOrders(prev => page === 0 ? data : [...prev, ...data]);
        }
        
      } catch (error) {
        console.error('Error fetching work orders:', error);
        toast.error('Failed to load planned work');
      } finally {
        setLoading(false);
      }
    };

    fetchWorkOrders();

    // Set up realtime subscription
    const subscription = supabase
      .channel('work-orders-changes')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'work_orders',
        filter: `line_id=eq.${lineId}`
      }, () => void fetchWorkOrders())
      .subscribe();
    
    return () => {
      supabase.removeChannel(subscription);
    };
  }, [lineId, page]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setImageFile(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const onSubmit = async (data: { description: string }) => {
    setSubmitting(true);
    try {
      let imageUrl = null;

      // Upload image if selected
      if (imageFile) {
        const fileExt = imageFile.name.split('.').pop();
        const fileName = `${Math.random().toString(36).substring(2, 15)}.${fileExt}`;
        const filePath = `planned-work/${fileName}`;

        const { error: uploadError, data: uploadData } = await supabase.storage
          .from('maintenance-images')
          .upload(filePath, imageFile);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('maintenance-images')
          .getPublicUrl(filePath);

        imageUrl = urlData.publicUrl;
      }

      // Add planned work to database
      const { error } = await supabase
        .from('planned_work')
        .insert({
          line_id: lineId,
          description: data.description,
          image_url: imageUrl,
          is_completed: false,
          completed_at: null
        });

      if (error) throw error;

      toast.success('Planned work added successfully');
      reset();
      setImageFile(null);
      setImagePreview(null);
      setShowForm(false);
    } catch (error) {
      console.error('Error adding planned work:', error);
      toast.error('Failed to add planned work');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkComplete = async (id: string) => {
    try {
      // Get the planned work
      const { data: workData, error: fetchError } = await supabase
        .from('planned_work')
        .select('*')
        .eq('id', id)
        .single();
      
      if (fetchError) throw fetchError;
      
      // Mark as completed in planned_work
      const { error: updateError } = await supabase
        .from('planned_work')
        .update({ 
          is_completed: true, 
          completed_at: new Date().toISOString() 
        })
        .eq('id', id);
      
      if (updateError) throw updateError;
      
      // Add to work_completed
      const { error: insertError } = await supabase
        .from('work_completed')
        .insert({
          line_id: workData.line_id,
          description: workData.description,
          image_url: workData.image_url,
          completed_at: new Date().toISOString(),
          created_at: workData.created_at
        });
      
      if (insertError) throw insertError;
      
      toast.success('Work marked as complete');
    } catch (error) {
      console.error('Error marking work as complete:', error);
      toast.error('Failed to update work status');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-48">
        <Loader className="animate-spin h-8 w-8 text-gray-400" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-semibold text-gray-100">Work Orders</h2>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center px-4 py-2 bg-gray-700 text-gray-100 rounded-md hover:bg-gray-600 transition-colors"
        >
          <PlusCircle size={18} className="mr-2" />
          <span>{showForm ? 'Cancel' : 'Add Work Order'}</span>
        </button>
      </div>

      {showForm && (
        <div className="bg-gray-700 p-6 rounded-md mb-6 border border-gray-600">
          <h3 className="text-lg font-medium mb-4 text-gray-100">New Work Order</h3>
          <form onSubmit={handleSubmit(onSubmit)}>
            <div className="mb-4">
              <label htmlFor="submitter" className="block text-sm font-medium text-gray-200 mb-1">
                Submitter
              </label>
              <input
                type="text"
                id="submitter"
                value={submitterName}
                onChange={(e) => setSubmitterName(e.target.value)}
                placeholder="Enter submitter name"
                className="w-full px-3 py-2 border rounded-md bg-gray-800 text-gray-100 border-gray-600"
              />
            </div>

            <div className="mb-4">
              <label htmlFor="description" className="block text-sm font-medium text-gray-200 mb-1">
                Description
              </label>
              <textarea
                id="description"
                rows={3}
                className={`w-full px-3 py-2 border rounded-md bg-gray-800 text-gray-100 ${errors.description ? 'border-red-500' : 'border-gray-600'}`}
                placeholder="Describe the planned maintenance..."
                {...register('description', { required: 'Description is required' })}
              />
              {errors.description && (
                <p className="mt-1 text-sm text-red-600">{errors.description.message}</p>
              )}
            </div>

            <div className="mb-4">
              <label htmlFor="machine" className="block text-sm font-medium text-gray-200 mb-1">
                Machine (Optional)
              </label>
              <input
                type="text"
                id="machine"
                className="w-full px-3 py-2 border rounded-md bg-gray-800 text-gray-100 border-gray-600"
                placeholder="Enter machine name or ID"
                {...register('machine')}
              />
            </div>
            
            <div className="mb-4">
              <label htmlFor="priority" className="block text-sm font-medium text-gray-200 mb-1">
                Priority
              </label>
              <select
                id="priority"
                className="w-full px-3 py-2 border rounded-md bg-gray-800 text-gray-100 border-gray-600"
                {...register('priority')}
              >
                <option value="urgent">Urgent - Line Down</option>
                <option value="urgent">Urgent</option>
                <option value="convenient">When Convenient</option>
                <option value="week">Within a Month</option>
              </select>
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-200 mb-1">
                Add Photo
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-center px-4 py-2 bg-gray-800 border border-gray-600 rounded-md cursor-pointer hover:bg-gray-700 touch-manipulation">
                  <Camera size={18} className="mr-2 text-gray-300" />
                  <span className="text-sm text-gray-200">Take Photo</span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    capture="environment"
                    onChange={handleImageChange}
                  />
                </label>
                <label className="flex items-center px-4 py-2 bg-gray-800 border border-gray-600 rounded-md cursor-pointer hover:bg-gray-700">
                  <ImageIcon size={18} className="mr-2 text-gray-300" />
                  <span className="text-sm text-gray-200">Upload Image</span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={handleImageChange}
                  />
                </label>
                {imagePreview && (
                  <div className="relative">
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="w-full h-32 sm:h-24 object-cover rounded-md border border-gray-600"
                    />
                    <button
                      type="button"
                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1"
                      onClick={() => {
                        setImageFile(null);
                        setImagePreview(null);
                      }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-gray-600 text-gray-100 rounded-md hover:bg-gray-500 focus:outline-none focus:ring-2 focus:ring-gray-400 focus:ring-offset-2 disabled:opacity-50"
              >
                {submitting ? (
                  <span className="flex items-center">
                    <Loader size={18} className="animate-spin mr-2" />
                    Submitting...
                  </span>
                ) : (
                  'Add Work Order'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {workOrders.length === 0 && !showForm ? (
        <div className="text-center py-16 bg-gray-700 rounded-lg border border-gray-600">
          <p className="text-gray-300">No work orders.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {workOrders.map((work) => (
            <div key={work.id} className="bg-gray-700 p-4 rounded-lg border border-gray-600 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                <div className="flex-1 min-w-0">
                  <h3 className="font-medium text-gray-100">{work.description}</h3>
                  <p className="mt-1 text-sm text-gray-300">
                    Added on {format(new Date(work.created_at), 'MMM d, yyyy h:mm a')}
                  </p>
                </div>
                {work.image_urls && work.image_urls.length > 0 && (
                  <a 
                    href={work.image_urls[0]} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="block sm:flex-shrink-0"
                  >
                    <img 
                      src={work.image_urls[0]} 
                      alt="Planned work" 
                      className="w-full sm:w-20 h-32 sm:h-20 object-cover rounded-md border border-gray-200" 
                    />
                  </a>
                )}
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  onClick={() => handleMarkComplete(work.id)}
                  className="flex items-center px-3 py-1.5 bg-gray-600 text-gray-100 text-sm rounded-md hover:bg-gray-500 transition-colors"
                >
                  <CheckCircle size={16} className="mr-1" />
                  <span>Mark Complete</span>
                </button>
              </div>
            </div>
          ))}
          
          {hasMore && (
            <div className="mt-6 text-center">
              <button
                onClick={() => setPage(p => p + 1)}
                className="px-4 py-2 bg-gray-700 text-gray-100 rounded-md hover:bg-gray-600 transition-colors"
              >
                Load More
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default WorkOrderList;