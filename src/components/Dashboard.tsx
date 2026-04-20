import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import { v4 as uuidv4 } from 'uuid';
import { Database } from '../types/supabase';
import { subDays, subWeeks, subMonths, format } from 'date-fns';
import { AlertCircle, CheckSquare, Calendar, ClipboardList, Clock, PlusCircle, Camera, ImageIcon, X, Loader } from 'lucide-react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';

type ProductionLine = Database['public']['Tables']['production_lines']['Row'];
type Stats = {
  open: number;
  in_process: number;
  completed: number;
};

type LineCounts = {
  timeWindow: Stats;
  allTime: Stats;
};

type TimeWindow = '1day' | '1week' | '1month';

interface WorkOrderFormData {
  submitter: string;
  description: string;
  machine?: string;
  priority: 'urgent' | 'convenient' | 'week';
  lineId: string;
  otherLocation?: string;
}

type ImageFile = { file: File; preview: string };

const Dashboard: React.FC = () => {
  const [productionLines, setProductionLines] = useState<ProductionLine[]>([]);
  const [counts, setCounts] = useState<Record<string, LineCounts>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('1day');
  const [showNewWorkOrderForm, setShowNewWorkOrderForm] = useState(false);
  const [imageFiles, setImageFiles] = useState<ImageFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<WorkOrderFormData>();
  const selectedLineId = watch('lineId');
  const [totalStats, setTotalStats] = useState<LineCounts>({
    timeWindow: { open: 0, in_process: 0, completed: 0 },
    allTime: { open: 0, in_process: 0, completed: 0 },
  });
  const [subscriptions, setSubscriptions] = useState<ReturnType<typeof supabase.channel>[]>([]);

  const getStartDate = () => {
    const now = new Date();
    switch (timeWindow) {
      case '1day':
        return subDays(now, 1).toISOString();
      case '1week':
        return subWeeks(now, 1).toISOString();
      case '1month':
        return subMonths(now, 1).toISOString();
    }
  };

  useEffect(() => {
    const fetchProductionLines = async () => {
      try {
        setError(null);
        // First get F lines
        const { data, error } = await supabase
          .from('production_lines')
          .select('*')
          .ilike('name', 'F%')
          .order('name');
        
        if (error) throw error;
        
        // Then get B lines
        const { data: bLines, error: bError } = await supabase
          .from('production_lines')
          .select('*')
          .ilike('name', 'B%')
          .order('name');
        
        if (bError) throw bError;

        // Get Other line
        const { data: otherLine, error: otherError } = await supabase
          .from('production_lines')
          .select('*')
          .eq('name', 'Other')
          .single();

        if (otherError && otherError.code !== 'PGRST116') throw otherError;
        
        // Combine F lines, B lines, and Other line
        const allLines = [
          ...(data || []), 
          ...(bLines || []),
          ...(otherLine ? [otherLine] : [])
        ];
        
        setProductionLines(allLines);
        
        // If no lines exist, seed the database with the required lines
        if (allLines.length === 0) {
          await seedProductionLines();
        } else if (!otherLine) {
          // If lines exist but Other is missing, add it
          const { data: newOther, error: createError } = await supabase
            .from('production_lines')
            .insert([{ name: 'Other' }])
            .select()
            .single();
          
          if (createError) throw createError;
          if (newOther) {
            setProductionLines(prev => [...prev, newOther]);
          }
        }
      } catch (error) {
        console.error('Error fetching production lines:', error);
        setError('Failed to fetch production lines. Please refresh the page.');
      } finally {
        setLoading(false);
      }
    };

    fetchProductionLines();
  }, []);

  const updateCountsForLine = async (lineId: string, startDate: string) => {
    try {
      setError(null);

      // Get open work orders
      const { count: openCount, error: openError } = await supabase
        .from('work_orders')
        .select('*', { count: 'exact', head: true })
        .eq('line_id', lineId)
        .eq('status', 'open');
      
      if (openError) throw openError;

      // Get in-process work orders
      const { count: inProcessCount, error: inProcessError } = await supabase
        .from('work_orders')
        .select('*', { count: 'exact', head: true })
        .eq('line_id', lineId)
        .in('status', ['assigned', 'in_progress']);
      
      if (inProcessError) throw inProcessError;

      // Get completed work orders and completed work
      const [completedOrders, completedWork] = await Promise.all([
        supabase
          .from('work_orders')
          .select('*', { count: 'exact', head: true })
          .eq('line_id', lineId)
          .eq('status', 'completed'),
        supabase
          .from('work_completed')
          .select('*', { count: 'exact', head: true })
          .eq('line_id', lineId)
      ]);

      if (completedOrders.error) throw completedOrders.error;
      if (completedWork.error) throw completedWork.error;

      // Get time window counts
      const [timeWindowOpen, timeWindowInProcess, timeWindowCompletedOrders, timeWindowCompletedWork] = await Promise.all([
        supabase
          .from('work_orders')
          .select('*', { count: 'exact', head: true })
          .eq('line_id', lineId)
          .eq('status', 'open')
          .gte('created_at', startDate),
        supabase
          .from('work_orders')
          .select('*', { count: 'exact', head: true })
          .eq('line_id', lineId)
          .in('status', ['assigned', 'in_progress'])
          .gte('created_at', startDate),
        supabase
          .from('work_orders')
          .select('*', { count: 'exact', head: true })
          .eq('line_id', lineId)
          .eq('status', 'completed')
          .gte('created_at', startDate),
        supabase
          .from('work_completed')
          .select('*', { count: 'exact', head: true })
          .eq('line_id', lineId)
          .gte('completed_at', startDate)
      ]);

      return {
        timeWindow: {
          open: timeWindowOpen.count || 0,
          in_process: timeWindowInProcess.count || 0,
          completed: (timeWindowCompletedOrders.count || 0) + (timeWindowCompletedWork.count || 0)
        },
        allTime: {
          open: openCount || 0,
          in_process: inProcessCount || 0,
          completed: (completedOrders.count || 0) + (completedWork.count || 0)
        }
      };
    } catch (error) {
      console.error(`Error fetching counts for line ${lineId}:`, error);
      setError('Failed to fetch maintenance stats. Please refresh the page.');
      return {
        timeWindow: { open: 0, in_process: 0, completed: 0 },
        allTime: { open: 0, in_process: 0, completed: 0 }
      };
    }
  };

  useEffect(() => {
    const fetchCounts = async () => {
      if (productionLines.length === 0) return;
      const startDate = getStartDate();

      try {
        setError(null);
        const newCounts: Record<string, LineCounts> = {};
        const countPromises = productionLines.map(async (line) => {
          const lineCounts = await updateCountsForLine(line.id, startDate);
          newCounts[line.id] = lineCounts;
        });

        await Promise.all(countPromises);
        
        setCounts(newCounts);
        
        // Calculate totals
        const totals = Object.values(newCounts).reduce((acc, curr) => ({
          timeWindow: {
            open: acc.timeWindow.open + curr.timeWindow.open,
            in_process: acc.timeWindow.in_process + curr.timeWindow.in_process,
            completed: acc.timeWindow.completed + curr.timeWindow.completed
          },
          allTime: {
            open: acc.allTime.open + curr.allTime.open,
            in_process: acc.allTime.in_process + curr.allTime.in_process,
            completed: acc.allTime.completed + curr.allTime.completed
          }
        }), {
          timeWindow: { open: 0, in_process: 0, completed: 0 },
          allTime: { open: 0, in_process: 0, completed: 0 }
        });
        
        setTotalStats(totals);
      } catch (error) {
        console.error('Error fetching counts:', error);
        setError('Failed to fetch maintenance stats. Please refresh the page.');
      }
    };
    
    fetchCounts();
    
    // Set up individual subscriptions for each line
    const newSubscriptions = productionLines.flatMap(line => {
      return ['work_orders', 'work_completed'].map(table => {
        return supabase
          .channel(`${table}-${line.id}-changes`)
          .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table,
            filter: `line_id=eq.${line.id}`
          }, async () => {
            const startDate = getStartDate();
            const lineCounts = await updateCountsForLine(line.id, startDate);
            setCounts(prev => ({
              ...prev,
              [line.id]: lineCounts
            }));
            
            // Update total stats
            const allCounts = Object.values({ ...counts, [line.id]: lineCounts });
            setTotalStats({
              timeWindow: {
                open: allCounts.reduce((sum, c) => sum + c.timeWindow.open, 0),
                in_process: allCounts.reduce((sum, c) => sum + c.timeWindow.in_process, 0),
                completed: allCounts.reduce((sum, c) => sum + c.timeWindow.completed, 0)
              },
              allTime: {
                open: allCounts.reduce((sum, c) => sum + c.allTime.open, 0),
                in_process: allCounts.reduce((sum, c) => sum + c.allTime.in_process, 0),
                completed: allCounts.reduce((sum, c) => sum + c.allTime.completed, 0)
              }
            });
          })
          .subscribe();
      });
    });
    
    setSubscriptions(newSubscriptions);
    
    return () => {
      subscriptions.forEach(subscription => {
        supabase.removeChannel(subscription);
      });
    };
  }, [productionLines, timeWindow]);

  const seedProductionLines = async () => {
    const linesToAdd = [
      { name: 'F1' },
      { name: 'F2' },
      { name: 'F3/4' },
      { name: 'F5' },
      { name: 'F6' },
      { name: 'F8' },
      { name: 'F9' },
      { name: 'F10' },
      { name: 'B1' },
      { name: 'B2' },
      { name: 'B3' },
      { name: 'Other' }  // Added Other to the initial seed data
    ];
    
    try {
      setError(null);
      const { data, error } = await supabase
        .from('production_lines')
        .insert(linesToAdd)
        .select();
      
      if (error) throw error;
      setProductionLines(data || []);
    } catch (error) {
      console.error('Error seeding production lines:', error);
      setError('Failed to initialize production lines. Please refresh the page.');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-700"></div>
      </div>
    );
  }

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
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
      
      let lineId = data.lineId;
      if (data.lineId === 'other') {
        // Check if Other line exists
        const { data: otherLine, error: fetchError } = await supabase
          .from('production_lines')
          .select('*')
          .eq('name', 'Other')
          .single();

        if (fetchError && fetchError.code !== 'PGRST116') throw fetchError;

        if (!otherLine) {
          // Create Other line if it doesn't exist
          const { data: newOther, error: createError } = await supabase
            .from('production_lines')
            .insert([{ name: 'Other' }])
            .select()
            .single();

          if (createError) throw createError;
          if (newOther) {
            lineId = newOther.id;
            setProductionLines(prev => [...prev, newOther]);
          } else {
            throw new Error('Failed to create Other location');
          }
        } else {
          lineId = otherLine.id;
        }
      }

      let imageUrls: string[] = [];

      // Upload images if any exist
      if (imageFiles.length > 0) {
        for (const imageFile of imageFiles) {
          const fileExt = imageFile.file.name.split('.').pop();
          const fileName = `${uuidv4()}.${fileExt}`;
          const filePath = `work-orders/${fileName}`;
          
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
          description: data.lineId === 'other' 
            ? `[${data.otherLocation}] ${data.description}`
            : data.description,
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
      setShowNewWorkOrderForm(false);
    } catch (error) {
      console.error('Error adding work order:', error);
      toast.error('Failed to add work order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Production Lines</h1>
        <button
          onClick={() => setShowNewWorkOrderForm(!showNewWorkOrderForm)}
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
        >
          <PlusCircle size={20} className="mr-2" />
          <span>{showNewWorkOrderForm ? 'Cancel' : 'New Work Order'}</span>
        </button>
      </div>

      {showNewWorkOrderForm && (
        <div className="bg-gray-700 p-6 rounded-lg mb-6 border border-gray-600">
          <h2 className="text-xl font-semibold text-gray-100 mb-4">New Work Order</h2>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-200 mb-1">
                Your Name
              </label>
              <input
                type="text"
                className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-gray-100"
                {...register('submitter', { required: 'Name is required' })}
              />
              {errors.submitter && (
                <p className="mt-1 text-sm text-red-500">{errors.submitter.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-1">
                Location
              </label>
              <select
                className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-gray-100"
                {...register('lineId', { required: 'Location is required' })}
              >
                <option value="">Select a location...</option>
                {productionLines.filter(line => line.name !== 'Other').map(line => (
                  <option key={line.id} value={line.id}>{line.name}</option>
                ))}
                <option value="other">Other Location</option>
              </select>
              {errors.lineId && (
                <p className="mt-1 text-sm text-red-500">{errors.lineId.message}</p>
              )}
            </div>

            {selectedLineId === 'other' && (
              <div>
                <label className="block text-sm font-medium text-gray-200 mb-1">
                  Specify Location
                </label>
                <input
                  type="text"
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-gray-100"
                  placeholder="e.g., Parking Lot, Break Room"
                  {...register('otherLocation', { 
                    required: 'Please specify the location'
                  })}
                />
                {errors.otherLocation && (
                  <p className="mt-1 text-sm text-red-500">{errors.otherLocation.message}</p>
                )}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-gray-100"
                {...register('description', { required: 'Description is required' })}
              />
              {errors.description && (
                <p className="mt-1 text-sm text-red-500">{errors.description.message}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-1">
                Machine (Optional)
              </label>
              <input
                type="text"
                className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-gray-100"
                {...register('machine')}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-1">
                Priority
              </label>
              <select
                className="w-full px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-gray-100"
                {...register('priority')}
                defaultValue="convenient"
              >
                <option value="urgent">Urgent</option>
                <option value="convenient">When Convenient</option>
                <option value="week">This Week</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-200 mb-1">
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
              </div>
              {imageFiles.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {imageFiles.map((img, index) => (
                    <div key={index} className="relative">
                      <img
                        src={img.preview}
                        alt="Preview"
                        className="w-full h-24 object-cover rounded-md border border-gray-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(img.preview);
                          setImageFiles(prev => prev.filter((_, i) => i !== index));
                        }}
                        className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader className="animate-spin h-5 w-5 mr-2" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <PlusCircle size={20} className="mr-2" />
                    Create Work Order
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
      
      {error && (
        <div className="mb-4 p-4 bg-red-100 border border-red-400 text-red-700 rounded-md">
          {error}
        </div>
      )}
      
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-lg font-semibold text-gray-700">Overview</h2>
        <select
          value={timeWindow}
          onChange={(e) => setTimeWindow(e.target.value as TimeWindow)}
          className="bg-gray-700 text-gray-100 rounded-md border border-gray-600 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-gray-500"
        >
          <option value="1day">24 Hours</option>
          <option value="1week">1 Week</option>
          <option value="1month">1 Month</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <Link
          to={`/summary/open?timeframe=${getStartDate()}`}
          className="bg-gray-800 rounded-lg p-4 flex items-center justify-between hover:bg-gray-700 transition-colors"
        >
          <div className="flex items-center text-amber-400">
            <AlertCircle size={20} className="mr-2" />
            <span className="text-gray-100">Open Work Orders</span>
          </div>
          <div className="text-right">
            <span className="text-xl font-bold text-gray-100">{totalStats.timeWindow.open}</span>
            <span className="block text-sm text-gray-400">All time: {totalStats.allTime.open}</span>
          </div>
        </Link>

        <Link
          to={`/summary/in_progress?timeframe=${getStartDate()}`}
          className="bg-gray-800 rounded-lg p-4 flex items-center justify-between hover:bg-gray-700 transition-colors"
        >
          <div className="flex items-center text-blue-400">
            <Clock size={20} className="mr-2" />
            <span className="text-gray-100">In Progress</span>
          </div>
          <div className="text-right">
            <span className="text-xl font-bold text-gray-100">{totalStats.timeWindow.in_process}</span>
            <span className="block text-sm text-gray-400">All time: {totalStats.allTime.in_process}</span>
          </div>
        </Link>

        <Link
          to={`/summary/completed?timeframe=${getStartDate()}`}
          className="bg-gray-800 rounded-lg p-4 flex items-center justify-between hover:bg-gray-700 transition-colors"
        >
          <div className="flex items-center text-green-400">
            <CheckSquare size={20} className="mr-2" />
            <span className="text-gray-100">Completed</span>
          </div>
          <div className="text-right">
            <span className="text-xl font-bold text-gray-100">{totalStats.timeWindow.completed}</span>
            <span className="block text-sm text-gray-400">All time: {totalStats.allTime.completed}</span>
          </div>
        </Link>
      </div>
      
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {productionLines.filter(line => line.name !== 'Other').map(line => (
          <Link
            key={line.id}
            to={`/line/${line.id}`}
            className="bg-gray-800 rounded-lg p-6 shadow-sm hover:shadow-md transition-all duration-200"
          >
            <h2 className="text-xl font-bold text-gray-100">{line.name}</h2>
            
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center text-gray-300">
                  <AlertCircle size={18} className="mr-2" />
                  <span>Open Work Orders</span>
                
                </div>
                <div className="text-right">
                  <span className="font-medium bg-gray-700 text-gray-200 px-3 py-1 rounded-full text-sm">
                    {counts[line.id]?.timeWindow.open || 0}
                  </span>
                  <span className="block text-xs text-gray-400 mt-1">
                    All time: {counts[line.id]?.allTime.open || 0}
                  </span>
                </div>
              </div>
              
              <div className="flex items-center justify-between">
                <div className="flex items-center text-gray-300">
                  <Clock size={18} className="mr-2" />
                  <span>In Process</span>
                </div>
                <div className="text-right">
                  <span className="font-medium bg-gray-700 text-gray-200 px-3 py-1 rounded-full text-sm">
                    {counts[line.id]?.timeWindow.in_process || 0}
                  </span>
                  <span className="block text-xs text-gray-400 mt-1">
                    All time: {counts[line.id]?.allTime.in_process || 0}
                  </span>
                </div>
              </div>
              
              <div className="flex items-center justify-between">
                <div className="flex items-center text-gray-300">
                  <CheckSquare size={18} className="mr-2" />
                  <span>Completed</span>
                </div>
                <div className="text-right">
                  <span className="font-medium bg-gray-700 text-gray-200 px-3 py-1 rounded-full text-sm">
                    {counts[line.id]?.timeWindow.completed || 0}
                  </span>
                  <span className="block text-xs text-gray-400  mt-1">
                    All time: {counts[line.id]?.allTime.completed || 0}
                  </span>
                </div>
              </div>
            </div>
            
            <div className="mt-4 pt-4 border-t border-gray-700 flex justify-between items-center">
              <button
                className="flex items-center px-3 py-1.5 bg-gray-600 text-gray-100 rounded-md hover:bg-gray-500 transition-colors w-full justify-center"
              >
                <Link
                  to={`/line/${line.id}`}
                  state={{ showWorkCompleted: true, showAddForm: true }}
                  className="flex items-center"
                >
                  <ClipboardList size={16} className="mr-1" />
                  <span>Add Work Record</span>
                </Link>
              </button>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
};

export default Dashboard;