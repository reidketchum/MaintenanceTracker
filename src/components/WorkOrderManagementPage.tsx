import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../supabase'; // Assuming supabase client is configured
import { Database } from '../types/supabase'; // Assuming this contains your DB types
import { Loader, AlertCircle, CheckCircle, Clock, Filter, Users, XCircle, ArrowLeft, Calendar, X, Download, FileText } from 'lucide-react';
import { format, isAfter, isBefore, startOfDay, endOfDay } from 'date-fns';
import toast from 'react-hot-toast';
import ImageModal from './ImageModal'; // Assuming this component exists
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";
import { generateWorkOrderPDF } from '../utils/pdfGenerator'; // Assuming this utility exists

// Define the structure of a WorkOrder, including related tables
type WorkOrder = Database['public']['Tables']['work_orders']['Row'] & {
  production_lines: { name: string }; // Related production line
  users_assigned: { first_name: string } | null; // Related assigned user
};

// Define the fields that can be edited in a work order
interface EditableFields {
  description: string;
  machine: string | null;
  priority: WorkOrder['priority'];
  workCompleted?: string;
  observations?: string;
  toolsAccountedFor?: boolean;
}

// Define the structure of a User
type User = Database['public']['Tables']['users']['Row'];

// Define the structure of a ProductionLine
type ProductionLine = Database['public']['Tables']['production_lines']['Row'];

// Define the structure for filters
interface Filters {
  statuses: WorkOrder['status'][];
  priority: WorkOrder['priority'] | 'all';
  lines: string[];
  assignees: string[];
  isPMTask: 'all' | boolean; // Added for PM Task filter
  dateRange: {
    startDate: Date | null;
    endDate: Date | null;
  };
}

const WorkOrderManagementPage: React.FC = () => {
  // State for storing work orders
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  // State for storing users (for assignment)
  const [users, setUsers] = useState<User[]>([]);
  // State to control visibility of the user assignment list for a specific work order
  const [showAssignList, setShowAssignList] = useState<string | null>(null);
  // State to track the ID of the work order being edited
  const [editingOrder, setEditingOrder] = useState<string | null>(null);
  // State for the edit form fields
  const [editForm, setEditForm] = useState<EditableFields>({
    description: '',
    machine: null,
    priority: 'convenient',
    workCompleted: '',
    observations: '',
    toolsAccountedFor: false
  });
  // State to indicate if data is loading
  const [loading, setLoading] = useState(true);
  // State for selected images in the modal
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  // State for the index of the currently viewed image in the modal
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  // State for storing production lines (for filtering)
  const [productionLines, setProductionLines] = useState<ProductionLine[]>([]);
  // State for tracking retry attempts for realtime subscription
  const [retryCount, setRetryCount] = useState(0);
  const maxRetries = 3; // Maximum number of retries
  const baseDelay = 1000; // Base delay for retries in ms
  // State to indicate if the user is currently interacting with filters
  const [isFiltering, setIsFiltering] = useState(false);
  // State to indicate if the user is currently editing a work order
  const [isEditing, setIsEditing] = useState(false);
  // State for the filters
  const [filters, setFilters] = useState<Filters>({
    statuses: [],
    priority: 'all',
    lines: [],
    isPMTask: 'all', // Initialized PM Task filter
    assignees: [],
    dateRange: {
      startDate: null,
      endDate: null
    }
  });
  // State to track which work order's PDF is being generated
  const [generatingPdf, setGeneratingPdf] = useState<string | null>(null);
  const POLL_INTERVAL = 60000; // Polling interval: 1 minute

  const navigate = useNavigate();
  const location = useLocation(); // Can be used to get query params if needed

  // Function to fetch all necessary data
  const fetchData = async () => {
    console.log('Fetching work orders data...');
    // Prevent data refresh if user is actively filtering or editing to avoid disruption
    if (isFiltering || isEditing) {
      console.log('Skipping refresh - user is filtering or editing');
      return;
    }

    const shouldShowLoading = !workOrders.length; // Show loading only on initial load
    try {
      // Check if user is logged in (example, adjust to your auth method)
      const userStr = localStorage.getItem('user');
      if (!userStr) {
        navigate('/login'); // Redirect to login if not authenticated
        return;
      }

      if (shouldShowLoading) setLoading(true);

      // Fetch work orders with related production line names and assigned user's first name
      const { data: orders, error: ordersError } = await supabase
        .from('work_orders')
        .select(`
          *,
          production_lines (name),
          users_assigned: users!work_orders_assigned_to_fkey (first_name)
        `)
        .order('created_at', { ascending: false });

      if (ordersError) throw ordersError;

      // Fetch all production lines
      const { data: lines, error: linesError } = await supabase
        .from('production_lines')
        .select('*')
        .order('name');

      if (linesError) throw linesError;

      // Fetch users with the 'maintenance' role
      const { data: maintenanceUsers, error: usersError } = await supabase
        .from('users')
        .select('*')
        .eq('role', 'maintenance')
        .order('first_name');

      if (usersError) throw usersError;

      // Update state with fetched data
      setWorkOrders(orders || []);
      setUsers(maintenanceUsers || []);
      setProductionLines(lines || []);
      console.log('Work orders data fetched successfully');
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Failed to load work orders. Please try again.');
    } finally {
      if (shouldShowLoading) setLoading(false);
    }
  };

  // Handler for filter changes
  const handleFilterChange = (
    type: keyof Filters,
    value: string | string[] | Date | null | { startDate: Date | null; endDate: Date | null } | boolean // Added boolean for isPMTask
  ) => {
    setIsFiltering(true); // Indicate that filtering is active
    setFilters(prev => {
      if (type === 'statuses') {
        const status = value as string;
        // Toggle status in the array
        const newStatuses = prev.statuses.includes(status as WorkOrder['status'])
          ? prev.statuses.filter(s => s !== status)
          : [...prev.statuses, status as WorkOrder['status']];
        return { ...prev, statuses: newStatuses };
      }
      if (type === 'lines') {
        const lineId = value as string;
        // Toggle line ID in the array
        const newLines = prev.lines.includes(lineId)
          ? prev.lines.filter(l => l !== lineId)
          : [...prev.lines, lineId];
        return { ...prev, lines: newLines };
      }
      if (type === 'assignees') {
        const userId = value as string;
        // Toggle user ID in the array
        const newAssignees = prev.assignees.includes(userId)
          ? prev.assignees.filter(a => a !== userId)
          : [...prev.assignees, userId];
        return { ...prev, assignees: newAssignees };
      }
      // For other filter types (priority, dateRange, isPMTask), directly update the value
      return { ...prev, [type]: value };
    });
    // Consider adding a debounce here if filtering causes performance issues on large datasets
    // setTimeout(() => setIsFiltering(false), 500); // Reset filtering state after a delay
  };

  // Effect for initial data load, polling, and realtime subscriptions
  useEffect(() => {
    let mounted = true; // Flag to prevent state updates on unmounted component
    let currentChannel: any = null; // Stores the Supabase realtime channel
    let pollInterval: NodeJS.Timeout; // Stores the interval ID for polling

    if (mounted) void fetchData(); // Initial data fetch

    // Set up polling as a fallback or supplement to realtime
    pollInterval = setInterval(() => {
      if (mounted && !isFiltering && !isEditing) { // Only poll if not actively filtering/editing
        console.log('Polling for work order updates...');
        void fetchData();
      }
    }, POLL_INTERVAL);

    // Function to set up Supabase realtime subscription
    const setupRealtimeSubscription = async () => {
      try {
        if (currentChannel) {
          console.log('Removing existing channel before creating a new one.');
          supabase.removeChannel(currentChannel); // Ensure old channel is removed
          currentChannel = null;
        }

        const channelName = `work-orders-management-${Date.now()}`; // Unique channel name
        console.log('Setting up realtime subscription with channel:', channelName);

        currentChannel = supabase
          .channel(channelName)
          .on('postgres_changes', {
            event: '*', // Listen to all changes (INSERT, UPDATE, DELETE)
            schema: 'public',
            table: 'work_orders',
          }, (payload) => {
            console.log('Realtime change received:', payload);
            if (mounted && !isEditing && !isFiltering) { // Only refetch if not editing/filtering
              console.log('Fetching updated work orders due to realtime event...');
              void fetchData();
            }
          })
          .subscribe((status, err) => { // Handle subscription status
            if (status === 'SUBSCRIBED') {
              console.log('Successfully subscribed to work orders management channel');
              setRetryCount(0); // Reset retry count on successful subscription
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              console.error(`Subscription ${status.toLowerCase()}:`, err);
              if (mounted && retryCount < maxRetries) {
                const delay = Math.min(baseDelay * Math.pow(2, retryCount), 30000); // Exponential backoff
                setRetryCount(prev => prev + 1);
                console.log(`Retrying subscription in ${delay}ms (attempt ${retryCount + 1}/${maxRetries})`);
                toast.error(`Connection error. Retrying in ${delay / 1000} seconds...`);
                setTimeout(() => {
                  if (mounted) void setupRealtimeSubscription(); // Retry subscription
                }, delay);
              } else if (retryCount >= maxRetries) {
                console.error('Max retry attempts reached for realtime subscription.');
                toast.error('Failed to establish realtime connection. Data may not update automatically. Please refresh the page.');
              }
            }
          });
      } catch (error) {
        console.error('Error setting up realtime subscription:', error);
        // Implement retry logic for initial setup failure as well if needed
      }
    };

    void setupRealtimeSubscription(); // Initialize the subscription

    // Cleanup function on component unmount
    return () => {
      mounted = false; // Set mounted to false
      clearInterval(pollInterval); // Clear the polling interval
      if (currentChannel) {
        console.log('Cleaning up realtime subscription on unmount');
        supabase.removeChannel(currentChannel); // Remove the Supabase channel
      }
    };
  }, [retryCount, isEditing, isFiltering]); // Dependencies for the effect

  // Handler to assign a work order to a user
  const handleAssign = async (workOrderId: string, userId: string) => {
    setIsEditing(false); // Ensure editing mode is off
    try {
      const { data: updateData, error: updateError } = await supabase
        .from('work_orders')
        .update({
          assigned_to: userId,
          status: 'assigned' // Automatically set status to 'assigned'
        })
        .eq('id', workOrderId)
        .select(`
          *,
          production_lines (name),
          users_assigned: users!work_orders_assigned_to_fkey (first_name)
        `)
        .single(); // Expect a single record back

      if (updateError) throw updateError;

      await fetchData(); // Refetch data to show the update
      toast.success('Work order assigned successfully!');
      setShowAssignList(null); // Hide the assignment list
    } catch (error) {
      console.error('Error assigning work order:', error);
      toast.error('Failed to assign work order.');
    }
  };

  // Handler to update the status of a work order
  const handleStatusUpdate = async (workOrderId: string, newStatus: WorkOrder['status']) => {
    try {
      const { data: updateData, error: updateError } = await supabase
        .from('work_orders')
        .update({
          status: newStatus,
          ...(newStatus === 'completed' ? { is_completed: true, completed_at: new Date().toISOString() } : {}) // Set completion flag and time if status is 'completed'
        })
        .eq('id', workOrderId)
        .select(`
          *,
          production_lines (name),
          users_assigned: users!work_orders_assigned_to_fkey (first_name)
        `)
        .single();

      if (updateError) throw updateError;

      // Update local state optimistically or after refetch for consistency
      setWorkOrders(prevOrders => prevOrders.map(order =>
        order.id === workOrderId ? updateData : order
      ));
      toast.success('Status updated successfully!');
    } catch (error) {
      console.error('Error updating status:', error);
      toast.error('Failed to update status.');
    }
  };

  // Handler to initiate editing a work order
  const handleEdit = (order: WorkOrder) => {
    setIsEditing(true); // Set editing mode
    setEditingOrder(order.id); // Set the ID of the order being edited
    // Populate the edit form with the current order's details
    setEditForm({
      description: order.description,
      machine: order.machine,
      priority: order.priority,
      workCompleted: order.work_completed || '',
      observations: order.observations || '',
      toolsAccountedFor: order.tools_accounted_for || false
    });
  };

  // Handler to save the edited work order
  const handleSaveEdit = async () => {
    if (!editingOrder) return; // Guard clause if no order is being edited

    const order = workOrders.find(o => o.id === editingOrder);
    if (!order) return; // Guard clause if order not found (should not happen)

    // Determine if the work order is being marked as completed
    const isCompleting = editForm.workCompleted && editForm.workCompleted.trim() !== '' && editForm.toolsAccountedFor;

    try {
      const updatePayload: Partial<WorkOrder> = {
        description: editForm.description,
        machine: editForm.machine,
        priority: editForm.priority,
        work_completed: editForm.workCompleted || null,
        observations: editForm.observations || null,
        tools_accounted_for: editForm.toolsAccountedFor || false,
      };

      if (isCompleting) {
        updatePayload.status = 'completed';
        updatePayload.completed_at = new Date().toISOString();
        updatePayload.is_completed = true;
      } else if (order.status === 'completed' && (!editForm.workCompleted || editForm.workCompleted.trim() === '' || !editForm.toolsAccountedFor)) {
        // If it was completed but now workCompleted is removed or tools not accounted for, revert status
        // This logic might need adjustment based on exact requirements for "un-completing"
        updatePayload.status = 'in_progress'; // Or 'assigned', depending on workflow
        updatePayload.completed_at = null;
        updatePayload.is_completed = false;
      }


      const { data: updateData, error: updateError } = await supabase
        .from('work_orders')
        .update(updatePayload)
        .eq('id', editingOrder)
        .select(`
          *,
          production_lines (name),
          users_assigned: users!work_orders_assigned_to_fkey (first_name)
        `)
        .single();

      if (updateError) throw updateError;

      setWorkOrders(prevOrders => prevOrders.map(o =>
        o.id === editingOrder ? updateData : o
      ));
      toast.success('Work order updated successfully!');
      setEditingOrder(null); // Exit editing mode
      setIsEditing(false); // Reset editing state
    } catch (error) {
      console.error('Error updating work order:', error);
      toast.error('Failed to update work order.');
      // Potentially keep editing mode active on failure:
      // setIsEditing(true);
    }
  };

  // Handler for review actions (approve/reject)
  const handleReviewAction = async (workOrderId: string, approved: boolean) => {
    try {
      const newStatus = approved ? 'completed' : 'in_progress'; // Set status based on approval
      const updatePayload: Partial<WorkOrder> = { status: newStatus };
      if (approved) {
        updatePayload.is_completed = true;
        updatePayload.completed_at = new Date().toISOString(); // Set completion time if approved
      } else {
        updatePayload.is_completed = false;
        // Optionally clear completed_at if returning to in_progress
        // updatePayload.completed_at = null;
      }


      const { data: updateData, error: updateError } = await supabase
        .from('work_orders')
        .update(updatePayload)
        .eq('id', workOrderId)
        .select(`
          *,
          production_lines (name),
          users_assigned: users!work_orders_assigned_to_fkey (first_name)
        `)
        .single();

      if (updateError) throw updateError;

      setWorkOrders(prevOrders => prevOrders.map(order =>
        order.id === workOrderId ? updateData : order
      ));
      toast.success(approved ? 'Work order approved and completed!' : 'Work order returned for additional work.');
    } catch (error) {
      console.error('Error updating work order review status:', error);
      toast.error('Failed to update work order review status.');
    }
  };

  // Handler to generate PDF for a work order
  const handleGeneratePdf = async (workOrder: WorkOrder) => {
    try {
      setGeneratingPdf(workOrder.id); // Indicate PDF generation is in progress for this order
      await generateWorkOrderPDF(workOrder); // Call the PDF generation utility
      toast.success('PDF generated successfully and download started!');
    } catch (error) {
      console.error('Error generating PDF:', error);
      toast.error('Failed to generate PDF.');
    } finally {
      setGeneratingPdf(null); // Reset PDF generation state
    }
  };

  // Apply filters to the work orders
  const filteredWorkOrders = workOrders.filter(order => {
    // Status filter: checks if order's status is in the selected statuses or if no statuses are selected
    const matchesStatus = filters.statuses.length === 0 || filters.statuses.includes(order.status);
    // Priority filter: checks if order's priority matches or if 'all' priorities are selected
    const matchesPriority = filters.priority === 'all' || order.priority === filters.priority;
    // Line filter: checks if order's line_id is in selected lines or if no lines are selected
    const matchesLine = filters.lines.length === 0 || (order.line_id && filters.lines.includes(order.line_id));
    // Assignee filter: checks if order's assigned_to is in selected assignees or if no assignees are selected
    const matchesAssignee = filters.assignees.length === 0 || (order.assigned_to && filters.assignees.includes(order.assigned_to));
    // Is PM Task filter
    const matchesPMTask = filters.isPMTask === 'all' || order.is_pm_task === filters.isPMTask;


    // Date range filter: checks if order's creation date falls within the selected range
    const orderDate = new Date(order.created_at);
    const matchesDateRange = (
      (!filters.dateRange.startDate || isAfter(orderDate, startOfDay(filters.dateRange.startDate))) &&
      (!filters.dateRange.endDate || isBefore(orderDate, endOfDay(filters.dateRange.endDate)))
    );

    return matchesStatus && matchesPriority && matchesLine && matchesAssignee && matchesDateRange && matchesPMTask;
  });

  // Function to get Tailwind CSS classes for status badges
  const getStatusColor = (status: WorkOrder['status']) => {
    switch (status) {
      case 'open': return 'bg-gray-200 text-gray-800';
      case 'assigned': return 'bg-blue-200 text-blue-800';
      case 'in_progress': return 'bg-yellow-200 text-yellow-800';
      case 'awaiting_review': return 'bg-purple-200 text-purple-800';
      case 'completed': return 'bg-green-200 text-green-800';
      default: return 'bg-gray-200 text-gray-800';
    }
  };

  // Function to get Tailwind CSS classes for priority badges
  const getPriorityColor = (priority: WorkOrder['priority']) => {
    switch (priority) {
      case 'urgent': return 'bg-red-200 text-red-800';
      case 'convenient': return 'bg-sky-200 text-sky-800'; // Changed from blue to sky for differentiation
      case 'week': return 'bg-lime-200 text-lime-800'; // Changed from green to lime
      default: return 'bg-gray-200 text-gray-800';
    }
  };

  // Display loading spinner if data is loading
  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-900">
        <Loader className="animate-spin h-12 w-12 text-blue-500" />
        <p className="ml-4 text-lg text-gray-300">Loading Work Orders...</p>
      </div>
    );
  }

  // Main component render
  return (
    <div className="container mx-auto px-4 py-8 bg-gray-900 min-h-screen text-gray-100">
      <div className="flex flex-col sm:flex-row justify-between items-center mb-6">
        <h1 className="text-3xl font-bold text-gray-100 mb-4 sm:mb-0">Work Order Management</h1>
        <button
          onClick={() => {
            setFilters({ // Reset all filters to their default values
              statuses: [],
              priority: 'all',
              lines: [],
              assignees: [],
              isPMTask: 'all',
              dateRange: { startDate: null, endDate: null }
            });
            setIsFiltering(false); // Explicitly set filtering to false
          }}
          className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors flex items-center gap-2 shadow-md"
        >
          <XCircle size={18} />
          Clear All Filters
        </button>
      </div>

      {/* Filters Section */}
      <div className="bg-gray-800 p-6 rounded-lg mb-8 border border-gray-700 shadow-xl">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6"> {/* Adjusted for 5 columns */}
          {/* Status Filter */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Status</label>
            <div className="space-y-2">
              {['open', 'assigned', 'in_progress', 'awaiting_review', 'completed'].map(status => (
                <label key={status} className="flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filters.statuses.includes(status as WorkOrder['status'])}
                    onChange={() => handleFilterChange('statuses', status)}
                    className="form-checkbox h-4 w-4 text-blue-500 bg-gray-700 border-gray-600 rounded focus:ring-blue-500"
                  />
                  <span className="ml-2 text-gray-300 capitalize">
                    {status.replace('_', ' ')}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Priority Filter */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Priority</label>
            <select
              value={filters.priority}
              onChange={(e) => handleFilterChange('priority', e.target.value)}
              className="w-full bg-gray-700 text-gray-100 rounded-md border border-gray-600 px-3 py-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="convenient">Convenient</option>
              <option value="week">This Week</option>
            </select>
          </div>
          
          {/* Is PM Task Filter */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">PM Task</label>
            <select
              value={String(filters.isPMTask)} // Convert boolean/string to string for select value
              onChange={(e) => handleFilterChange('isPMTask', e.target.value === 'true' ? true : e.target.value === 'false' ? false : 'all')}
              className="w-full bg-gray-700 text-gray-100 rounded-md border border-gray-600 px-3 py-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="all">All Tasks</option>
              <option value="true">PM Tasks Only</option>
              <option value="false">Regular Tasks Only</option>
            </select>
          </div>

          {/* Production Line Filter */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Production Lines</label>
            <div className="space-y-2 max-h-40 overflow-y-auto p-1 rounded border border-gray-600 bg-gray-700">
              {productionLines.map(line => (
                <label key={line.id} className="flex items-center cursor-pointer p-1 hover:bg-gray-600 rounded">
                  <input
                    type="checkbox"
                    checked={filters.lines.includes(line.id)}
                    onChange={() => handleFilterChange('lines', line.id)}
                    className="form-checkbox h-4 w-4 text-blue-500 bg-gray-700 border-gray-500 rounded focus:ring-blue-500"
                  />
                  <span className="ml-2 text-gray-300">{line.name}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Assignee Filter */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Assigned To</label>
            <div className="space-y-2 max-h-40 overflow-y-auto p-1 rounded border border-gray-600 bg-gray-700">
              {users.map(user => (
                <label key={user.id} className="flex items-center cursor-pointer p-1 hover:bg-gray-600 rounded">
                  <input
                    type="checkbox"
                    checked={filters.assignees.includes(user.id)}
                    onChange={() => handleFilterChange('assignees', user.id)}
                    className="form-checkbox h-4 w-4 text-blue-500 bg-gray-700 border-gray-500 rounded focus:ring-blue-500"
                  />
                  <span className="ml-2 text-gray-300">{user.first_name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Date Range Filter */}
        <div className="mt-6">
          <label className="block text-sm font-medium text-gray-300 mb-2">Date Range (Created At)</label>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="relative w-full sm:w-auto">
              <DatePicker
                selected={filters.dateRange.startDate}
                onChange={(date) => handleFilterChange('dateRange', { ...filters.dateRange, startDate: date })}
                selectsStart
                startDate={filters.dateRange.startDate}
                endDate={filters.dateRange.endDate}
                placeholderText="Start Date"
                className="bg-gray-700 text-gray-100 rounded-md border border-gray-600 px-3 py-2 w-full focus:ring-blue-500 focus:border-blue-500"
                wrapperClassName="w-full"
                dateFormat="MMM d, yyyy"
                isClearable
              />
              <Calendar className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
            </div>
            <span className="text-gray-400 hidden sm:inline">to</span>
            <div className="relative w-full sm:w-auto">
              <DatePicker
                selected={filters.dateRange.endDate}
                onChange={(date) => handleFilterChange('dateRange', { ...filters.dateRange, endDate: date })}
                selectsEnd
                startDate={filters.dateRange.startDate}
                endDate={filters.dateRange.endDate}
                minDate={filters.dateRange.startDate}
                placeholderText="End Date"
                className="bg-gray-700 text-gray-100 rounded-md border border-gray-600 px-3 py-2 w-full focus:ring-blue-500 focus:border-blue-500"
                wrapperClassName="w-full"
                dateFormat="MMM d, yyyy"
                isClearable
              />
              <Calendar className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Active Filters Summary */}
        <div className="mt-6 text-sm text-gray-400">
          Showing {filteredWorkOrders.length} of {workOrders.length} work orders.
          <button 
            onClick={() => setIsFiltering(false)} 
            className="ml-4 px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors text-xs"
            disabled={!isFiltering} // Disable if not actively filtering
          >
            Apply Filters
          </button>
        </div>
      </div>


      {/* Work Orders List */}
      <div className="space-y-6">
        {filteredWorkOrders.map((order) => (
          <div
            key={order.id}
            className="bg-gray-800 rounded-lg p-6 border border-gray-700 shadow-lg hover:shadow-2xl transition-shadow duration-300"
          >
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center flex-wrap gap-2 mb-3">
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusColor(order.status)}`}>
                    {order.status.charAt(0).toUpperCase() + order.status.slice(1).replace('_', ' ')}
                    {order.users_assigned && ` - ${order.users_assigned.first_name}`}
                  </span>
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getPriorityColor(order.priority)}`}>
                    {order.priority.charAt(0).toUpperCase() + order.priority.slice(1)}
                  </span>
                  {order.is_pm_task && (
                    <span className="px-3 py-1 rounded-full text-xs font-semibold bg-teal-200 text-teal-800">
                      PM Task
                    </span>
                  )}
                </div>

                <h3 className="text-xl font-semibold text-gray-100 mb-2">
                  {order.production_lines?.name || 'N/A Line'}
                  {editingOrder === order.id ? (
                    <input
                      type="text"
                      value={editForm.machine || ''}
                      onChange={(e) => setEditForm(prev => ({ ...prev, machine: e.target.value }))}
                      className="ml-2 px-2 py-1 bg-gray-700 border border-gray-600 rounded text-gray-100 text-lg"
                      placeholder="Machine name/ID"
                    />
                  ) : (
                    order.machine && ` - ${order.machine}`
                  )}
                </h3>

                {editingOrder === order.id ? (
                  <div className="mb-4 space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-300 mb-1">Description</label>
                      <textarea
                        value={editForm.description}
                        onChange={(e) => setEditForm(prev => ({ ...prev, description: e.target.value }))}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-gray-100 focus:ring-blue-500 focus:border-blue-500"
                        rows={3}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-300 mb-1">Priority</label>
                      <select
                        value={editForm.priority}
                        onChange={(e) => setEditForm(prev => ({ ...prev, priority: e.target.value as WorkOrder['priority'] }))}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-gray-100 focus:ring-blue-500 focus:border-blue-500"
                      >
                        <option value="urgent">Urgent</option>
                        <option value="convenient">When Convenient</option>
                        <option value="week">This Week</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-300 mb-1">Work Completed</label>
                      <textarea
                        value={editForm.workCompleted || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, workCompleted: e.target.value }))}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-gray-100 focus:ring-blue-500 focus:border-blue-500"
                        rows={3}
                        placeholder="Describe the work completed..."
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-300 mb-1">Observations (Optional)</label>
                      <textarea
                        value={editForm.observations || ''}
                        onChange={(e) => setEditForm(prev => ({ ...prev, observations: e.target.value }))}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-gray-100 focus:ring-blue-500 focus:border-blue-500"
                        rows={2}
                        placeholder="Any additional observations..."
                      />
                    </div>
                    {/* Only show tools accounted for if work completed has text */}
                    {editForm.workCompleted && editForm.workCompleted.trim() !== '' && (
                        <div className="mt-4">
                        <label className="flex items-center cursor-pointer">
                            <input
                            type="checkbox"
                            checked={editForm.toolsAccountedFor || false}
                            onChange={(e) => setEditForm(prev => ({ ...prev, toolsAccountedFor: e.target.checked }))}
                            className="form-checkbox h-4 w-4 text-blue-500 bg-gray-700 border-gray-600 rounded focus:ring-blue-500"
                            />
                            <span className="ml-2 text-gray-300">
                            All tools and parts are accounted for
                            </span>
                        </label>
                        </div>
                    )}
                  </div>
                ) : (
                  <>
                    <p className="text-gray-300 mb-4 whitespace-pre-wrap">{order.description}</p>
                    {order.work_completed && (
                      <div className="mb-4 p-3 bg-gray-750 rounded-md border border-gray-600">
                        <h4 className="text-sm font-semibold text-gray-200 mb-1">Work Completed:</h4>
                        <p className="text-gray-300 whitespace-pre-wrap">{order.work_completed}</p>
                         {order.tools_accounted_for && (
                            <p className="text-xs text-green-400 mt-1">(Tools & parts accounted for)</p>
                        )}
                      </div>
                    )}
                    {order.observations && (
                      <div className="mb-4 p-3 bg-gray-750 rounded-md border border-gray-600">
                        <h4 className="text-sm font-semibold text-gray-200 mb-1">Observations:</h4>
                        <p className="text-gray-300 whitespace-pre-wrap">{order.observations}</p>
                      </div>
                    )}
                  </>
                )}

                <div className="space-y-1 text-sm text-gray-400">
                  <p>Submitted by: {order.submitter_name || order.submitter || 'Unknown'}</p>
                  <p>Created: {format(new Date(order.created_at), 'MMM d, yyyy h:mm a')}</p>
                  {order.assigned_at && ( // Assuming assigned_at field exists
                     <p>Assigned: {format(new Date(order.assigned_at), 'MMM d, yyyy h:mm a')}</p>
                  )}
                  {order.status === 'completed' && order.completed_at && (
                    <p>Completed: {format(new Date(order.completed_at), 'MMM d, yyyy h:mm a')}</p>
                  )}
                   {order.status === 'awaiting_review' && order.submitted_for_review_at && ( // Assuming submitted_for_review_at
                    <p>Submitted for Review: {format(new Date(order.submitted_for_review_at), 'MMM d, yyyy h:mm a')}</p>
                  )}
                </div>
              </div>

              {/* Image Previews */}
              {order.image_urls && order.image_urls.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4 md:mt-0 md:ml-4">
                  {order.image_urls.map((url, index) => (
                    <img
                      key={index}
                      src={url}
                      alt={`Work order media ${index + 1}`}
                      className="w-24 h-24 object-cover rounded-md cursor-pointer border-2 border-gray-600 hover:border-blue-500 transition-all"
                      onClick={() => {
                        setSelectedImages(order.image_urls);
                        setSelectedImageIndex(index);
                      }}
                      onError={(e) => { (e.target as HTMLImageElement).src = 'https://placehold.co/100x100/7f7f7f/333333?text=Error';}} // Fallback image
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="mt-6 pt-4 border-t border-gray-700 flex flex-wrap gap-3 items-center">
              {editingOrder === order.id ? (
                <>
                  <button
                    onClick={handleSaveEdit}
                    className="flex items-center px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors shadow-md"
                  >
                    <CheckCircle size={18} className="mr-2" /> Save Changes
                  </button>
                  <button
                    onClick={() => { setEditingOrder(null); setIsEditing(false); }}
                    className="flex items-center px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors shadow-md"
                  >
                    <XCircle size={18} className="mr-2" /> Cancel
                  </button>
                </>
              ) : (
                order.status !== 'completed' && order.status !== 'awaiting_review' && (
                  <button
                    onClick={() => handleEdit(order)}
                    className="flex items-center px-4 py-2 bg-yellow-500 text-gray-900 rounded-md hover:bg-yellow-600 transition-colors shadow-md"
                  >
                    Edit / Complete Task
                  </button>
                )
              )}

              {!order.assigned_to && showAssignList !== order.id && order.status === 'open' && (
                <button
                  onClick={() => setShowAssignList(order.id)}
                  className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors shadow-md"
                >
                  <Users size={18} className="mr-2" /> Assign To
                </button>
              )}

              {order.status === 'awaiting_review' && (
                <div className="flex gap-3">
                  <button
                    onClick={() => handleReviewAction(order.id, true)}
                    className="flex items-center px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors shadow-md"
                  >
                    <CheckCircle size={18} className="mr-2" /> Approve
                  </button>
                  <button
                    onClick={() => handleReviewAction(order.id, false)}
                    className="flex items-center px-4 py-2 bg-red-500 text-white rounded-md hover:bg-red-600 transition-colors shadow-md"
                  >
                    <ArrowLeft size={18} className="mr-2" /> Return for Rework
                  </button>
                </div>
              )}
              
              {/* Generate PDF button - always available */}
              <button
                onClick={() => handleGeneratePdf(order)}
                disabled={generatingPdf === order.id}
                className="flex items-center px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors shadow-md disabled:opacity-50 ml-auto"
              >
                {generatingPdf === order.id ? (
                  <>
                    <Loader size={18} className="mr-2 animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <FileText size={18} className="mr-2" />
                    <span>Generate PDF</span>
                  </>
                )}
              </button>
            </div>

            {/* User Assignment List (shown when "Assign To" is clicked) */}
            {!order.assigned_to && showAssignList === order.id && (
              <div className="mt-4 p-4 bg-gray-750 rounded-md border border-gray-600">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-md font-semibold text-gray-200">Select a maintenance worker:</span>
                  <button
                    onClick={() => setShowAssignList(null)}
                    className="text-sm text-gray-400 hover:text-gray-200"
                  >
                    <XCircle size={20} />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {users.map(user => (
                    <button
                      key={user.id}
                      onClick={() => handleAssign(order.id, user.id)}
                      className="flex items-center w-full px-4 py-3 text-left text-gray-200 bg-gray-700 rounded-md hover:bg-gray-600 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <Users size={16} className="mr-3 text-gray-400" />
                      {user.first_name} {user.last_name || ''}
                    </button>
                  ))}
                  {users.length === 0 && <p className="text-gray-400 col-span-full">No maintenance users available.</p>}
                </div>
              </div>
            )}
          </div>
        ))}

        {/* Message if no work orders match filters */}
        {filteredWorkOrders.length === 0 && (
          <div className="text-center py-16 bg-gray-800 rounded-lg border border-gray-700 shadow-md">
            <Filter size={48} className="mx-auto text-gray-500 mb-4" />
            <p className="text-xl text-gray-400">No work orders found matching the selected filters.</p>
            <p className="text-gray-500 mt-2">Try adjusting your filter criteria or clearing all filters.</p>
          </div>
        )}
      </div>

      {/* Image Modal */}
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

export default WorkOrderManagementPage;
