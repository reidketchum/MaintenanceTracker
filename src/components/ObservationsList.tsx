import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { v4 as uuidv4 } from 'uuid';
import { Database } from '../types/supabase';
import { Loader, AlertCircle, PlusCircle, Image as ImageIcon, Camera } from 'lucide-react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import { compressAccurately } from 'image-conversion';

type WorkOrder = Database['public']['Tables']['work_orders']['Row'] & {
  production_lines: { name: string };
};

type ImageFile = { file: File; preview: string };

interface WorkOrderFormData {
  submitter: string;
  description: string;
  machine?: string;
  priority: 'urgent' | 'convenient' | 'week';
}

interface ObservationsListProps {
  lineId: string;
}

const ObservationsList: React.FC<ObservationsListProps> = ({ lineId }) => {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [imageFiles, setImageFiles] = useState<ImageFile[]>([]);
  const [formType, setFormType] = useState<'observation' | 'quick-work'>('observation');
  
  const { register, handleSubmit, reset, formState: { errors } } = useForm<WorkOrderFormData>();

  useEffect(() => {
    const fetchWorkOrders = async () => {
      try {
        setLoading(true);
        const { data, error } = await supabase
          .from('work_orders')
          .select('*, production_lines(name)')
          .eq('line_id', lineId)
          .order('created_at', { ascending: false });
        
        if (error) throw error;
        
        if (data) {
          setWorkOrders(data);
        }
        
      } catch (error) {
        console.error('Error fetching work orders:', error);
        setError('Failed to load work orders. Please try refreshing the page.');
      } finally {
        setLoading(false);
      }
    };

    void fetchWorkOrders();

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
  }, [lineId]);

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      const newImageFiles = files.map(file => ({
        file,
        preview: URL.createObjectURL(file)
      }));
      setImageFiles(prev => [...prev, ...newImageFiles]);
    }
  };

  const onSubmit = async (data: WorkOrderFormData) => {
    try {
      setSubmitting(true);
      let imageUrls: string[] = [];

      // Upload images if any exist
      if (imageFiles.length > 0) {
        for (const imageFile of imageFiles) {
          const fileExt = imageFile.file.name.split('.').pop();
          const fileName = `${uuidv4()}.${fileExt}`;
          const filePath = `${formType}/${fileName}`;
          
          const { error: uploadError } = await supabase.storage
            .from('maintenance-images')
            .upload(filePath, imageFile.file);

          if (uploadError) throw uploadError;

          const { data: urlData } = supabase.storage
            .from('maintenance-images')
            .getPublicUrl(filePath);

          imageUrls.push(urlData.publicUrl);
        }
      }

      // Create work order
      const { error: insertError } = await supabase
        .from('work_orders')
        .insert({
          line_id: lineId,
          description: data.description,
          machine: data.machine,
          submitter: data.submitter,
          image_urls: imageUrls,
          status: 'open',
          priority: data.priority
        });

      if (insertError) throw insertError;

      toast.success('Work order created successfully');
      reset();
      setImageFiles([]);
      setShowForm(false);
    } catch (error) {
      console.error('Error adding work order:', error);
      toast.error('Failed to add work order');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-48">
        <Loader className="animate-spin h-8 w-8 text-gray-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64 text-red-500">
        <div className="text-center">
          <div className="flex items-center justify-center mb-4">
            <AlertCircle className="h-6 w-6 mr-2" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => setShowForm(true)}
            className="inline-flex items-center px-6 py-3 bg-amber-500 text-white rounded-lg hover:bg-amber-600 transition-colors shadow-sm"
          >
            <PlusCircle size={20} className="mr-2" />
            Add Work Order
          </button>
        </div>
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
                Your Name
              </label>
              <input
                type="text"
                id="submitter"
                placeholder="Enter name"
                className={`w-full px-3 py-2 border rounded-md bg-gray-800 text-gray-100 ${
                  errors.submitter ? 'border-red-500' : 'border-gray-600'
                }`}
                {...register('submitter', { required: 'Name is required' })}
              />
              {errors.submitter && (
                <p className="mt-1 text-sm text-red-600">{errors.submitter.message}</p>
              )}
            </div>

            <div className="mb-4">
              <label htmlFor="description" className="block text-sm font-medium text-gray-200 mb-1">
                Description
              </label>
              <textarea
                id="description"
                rows={3}
                className={`w-full px-3 py-2 border rounded-md bg-gray-800 text-gray-100 ${
                  errors.description ? 'border-red-500' : 'border-gray-600'
                }`}
                placeholder="Describe the issue..."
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
                defaultValue="convenient"
              >
                <option value="urgent">Urgent</option>
                <option value="convenient">When Convenient</option>
                <option value="week">This Week</option>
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
                {imageFiles.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {imageFiles.map((img, index) => (
                      <div key={index} className="relative">
                        <img
                          src={img.preview}
                          alt="Preview"
                          className="w-full h-24 object-cover rounded-md border border-gray-600"
                        />
                        <button
                          type="button"
                          className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1"
                          onClick={() => {
                            URL.revokeObjectURL(img.preview);
                            setImageFiles(prev => prev.filter((_, i) => i !== index));
                          }}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                          </svg>
                        </button>
                      </div>
                    ))}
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

      <div className="space-y-4">
        {workOrders.map((workOrder) => (
          <div
            key={workOrder.id}
            className="bg-gray-700 p-4 rounded-lg border border-gray-600 shadow-sm"
          >
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
              <div className="flex-1 min-w-0">
                <h3 className="font-medium text-gray-100">{workOrder.description}</h3>
                {workOrder.machine && (
                  <p className="mt-1 text-sm text-gray-300">
                    Machine: {workOrder.machine}
                  </p>
                )}
                {workOrder.submitter && (
                  <p className="mt-1 text-sm text-gray-300">
                    Submitted by: {workOrder.submitter}
                  </p>
                )}
                <p className="mt-2 text-sm text-gray-300">
                  Created on {format(new Date(workOrder.created_at), 'MMM d, yyyy h:mm a')}
                </p>
              </div>
              {workOrder.image_urls && workOrder.image_urls.length > 0 && (
                <div className="flex gap-2 flex-shrink-0">
                  {workOrder.image_urls.map((url, index) => (
                    <a
                      key={index}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <img
                        src={url}
                        alt={`Work Order ${index + 1}`}
                        className="w-24 h-24 object-cover rounded-md border border-gray-200"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {workOrders.length === 0 && !showForm && (
          <div className="text-center py-12 bg-gray-700 rounded-lg border border-gray-600">
            <p className="text-gray-300">No work orders found.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ObservationsList;