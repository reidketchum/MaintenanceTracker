import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '../supabase';
import { Database } from '../types/supabase';
import { format } from 'date-fns';
import { Loader, AlertCircle, ArrowLeft, ChevronDown } from 'lucide-react';

type ItemType = 'open' | 'in_progress' | 'completed';

type Item = {
  id: string;
  description: string;
  created_at: string;
  completed_at?: string;
  line_name: string;
  image_urls: string[];
  status: string;
  machine?: string;
  submitter?: string;
  work_completed?: string;
  observations?: string;
  users_assigned?: { first_name: string } | null;
};

const SummaryDetailsPage: React.FC = () => {
  const { type } = useParams<{ type: ItemType }>();
  const navigate = useNavigate();
  const searchParams = new URLSearchParams(window.location.search);
  const timeWindow = searchParams.get('timeframe') || '1week';
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const PAGE_SIZE = 20;

  // Redirect if type is invalid
  if (!type || !['open', 'in_progress', 'completed'].includes(type)) {
    navigate('/');
    return null;
  }

  const getBaseQuery = () => {
    switch (type) {
      case 'open':
        return supabase
          .from('work_orders')
          .select(`
            *,
            production_lines (name),
            users_assigned: users!work_orders_assigned_to_fkey (first_name)
          `, { count: 'exact' })
          .eq('status', 'open')
          .gte('created_at', timeWindow);
      case 'in_progress':
        return supabase
          .from('work_orders')
          .select(`
            *,
            production_lines (name),
            users_assigned: users!work_orders_assigned_to_fkey (first_name)
          `, { count: 'exact' })
          .in('status', ['assigned', 'in_progress', 'awaiting_review'])
          .gte('created_at', timeWindow);
      case 'completed':
        return {
          workOrders: supabase
            .from('work_orders')
            .select(`
              *,
              production_lines (name),
              users_assigned: users!work_orders_assigned_to_fkey (first_name)
            `)
            .eq('status', 'completed')
            .gte('created_at', timeWindow),
          completedWork: supabase
            .from('work_completed')
            .select(`
              *,
              production_lines (name)
            `)
            .gte('completed_at', timeWindow)
        };
      default:
        throw new Error('Invalid type');
    }
  };

  const getTitle = () => {
    switch (type) {
      case 'open':
        return 'Open Work Orders';
      case 'in_progress':
        return 'In Progress Work Orders';
      case 'completed':
        return 'All Completed Work';
      default:
        return '';
    }
  };

  useEffect(() => {
    const fetchItems = async () => {
      try {
        if (page === 0) {
          setLoading(true);
        } else {
          setLoadingMore(true);
        }

        const baseQuery = getBaseQuery();

        if (type === 'completed') {
          // Handle completed items differently since we're combining two tables
          const [workOrdersResult, completedWorkResult] = await Promise.all([
            baseQuery.workOrders.order('created_at', { ascending: false }),
            baseQuery.completedWork.order('completed_at', { ascending: false })
          ]);

          if (workOrdersResult.error) throw workOrdersResult.error;
          if (completedWorkResult.error) throw completedWorkResult.error;

          const workOrders = (workOrdersResult.data || []).map(item => ({
            ...item,
            line_name: item.production_lines?.name || 'Unknown',
            completed_at: item.created_at // Use created_at as completed_at for work orders
          }));

          const completedWork = (completedWorkResult.data || []).map(item => ({
            ...item,
            line_name: item.production_lines?.name || 'Unknown'
          }));

          // Combine and sort all items by completed_at/created_at
          const allItems = [...workOrders, ...completedWork].sort((a, b) => {
            const dateA = new Date(a.completed_at || a.created_at);
            const dateB = new Date(b.completed_at || b.created_at);
            return dateB.getTime() - dateA.getTime();
          });

          // Handle pagination manually for combined results
          const start = page * PAGE_SIZE;
          const end = start + PAGE_SIZE;
          const paginatedItems = allItems.slice(start, end);

          setTotalCount(allItems.length);
          setItems(prev => page === 0 ? paginatedItems : [...prev, ...paginatedItems]);
        } else {
          // Handle open and in_progress items
          const { data, count, error } = await baseQuery
            .order('created_at', { ascending: false })
            .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

          if (error) throw error;
          
          setTotalCount(count || 0);
          const newItems = (data || []).map(item => ({
            ...item,
            line_name: item.production_lines?.name || 'Unknown'
          }));

          setItems(prev => page === 0 ? newItems : [...prev, ...newItems]);
        }
      } catch (error) {
        console.error('Error fetching items:', error);
        setError('Failed to load items');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    };

    if (type && type !== 'planned') {
      fetchItems();
    }
  }, [type, timeWindow, page]);

  const loadMore = () => {
    if (!loadingMore && items.length < totalCount) {
      setPage(p => p + 1);
    }
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case 'assigned':
        return 'bg-blue-100 text-blue-800';
      case 'in_progress':
        return 'bg-yellow-100 text-yellow-800';
      case 'awaiting_review':
        return 'bg-purple-100 text-purple-800';
      case 'completed':
        return 'bg-green-100 text-green-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  if (!type || type === 'planned') {
    return null;
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader className="animate-spin h-8 w-8 text-gray-700" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64 text-red-500">
        <AlertCircle className="h-6 w-6 mr-2" />
        <span>{error}</span>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-6">
      <div className="flex items-center mb-6">
        <Link
          to="/"
          className="mr-4 text-gray-100 hover:text-gray-200"
        >
          <ArrowLeft size={24} />
        </Link>
        <h1 className="text-2xl font-bold text-gray-100">{getTitle()}</h1>
      </div>

      <div className="mb-4 text-sm text-gray-300">
        Showing {items.length} of {totalCount} items
      </div>

      <div className="space-y-4">
        {items.map((item) => (
          <div
            key={item.id}
            className="bg-gray-700 rounded-lg p-6 border border-gray-600"
          >
            <div className="flex justify-between items-start">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-sm font-medium text-gray-300">
                    Line {item.line_name}
                  </span>
                  {item.status && (
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusBadgeClass(item.status)}`}>
                      {item.status.charAt(0).toUpperCase() + item.status.slice(1).replace('_', ' ')}
                      {item.users_assigned && ` - ${item.users_assigned.first_name}`}
                    </span>
                  )}
                </div>
                <p className="text-gray-100 mb-2">{item.description}</p>
                {item.machine && (
                  <p className="text-sm text-gray-300 mb-1">Machine: {item.machine}</p>
                )}
                {item.submitter && (
                  <p className="text-sm text-gray-300 mb-1">Submitted by: {item.submitter}</p>
                )}
                {item.work_completed && (
                  <div className="mb-2">
                    <p className="text-sm font-medium text-gray-200">Work Completed:</p>
                    <p className="text-sm text-gray-300">{item.work_completed}</p>
                  </div>
                )}
                {item.observations && (
                  <div className="mb-2">
                    <p className="text-sm font-medium text-gray-200">Observations:</p>
                    <p className="text-sm text-gray-300">{item.observations}</p>
                  </div>
                )}
                <div className="text-sm text-gray-400">
                  {type === 'completed' ? (
                    <p>Completed: {format(new Date(item.completed_at || item.created_at), 'MMM d, yyyy h:mm a')}</p>
                  ) : (
                    <p>Created: {format(new Date(item.created_at), 'MMM d, yyyy h:mm a')}</p>
                  )}
                </div>
              </div>
              {item.image_urls && item.image_urls.length > 0 && (
                <div className="ml-4 flex gap-2">
                  {item.image_urls.map((url, index) => (
                    <a
                      key={index}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <img
                        src={url}
                        alt="Item"
                        className="w-24 h-24 object-cover rounded-md border border-gray-500"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {items.length === 0 ? (
          <div className="text-center py-12 bg-gray-700 rounded-lg border border-gray-600">
            <p className="text-gray-300">No items found for the selected time period.</p>
          </div>
        ) : items.length < totalCount && (
          <div className="mt-6 text-center">
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="px-6 py-3 bg-gray-700 text-gray-100 rounded-lg hover:bg-gray-600 transition-colors flex items-center justify-center w-full sm:w-auto sm:mx-auto disabled:opacity-50"
            >
              {loadingMore ? (
                <Loader className="animate-spin h-5 w-5" />
              ) : (
                <>
                  <span>Load More ({totalCount - items.length} remaining)</span>
                  <ChevronDown className="ml-2 h-4 w-4" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default SummaryDetailsPage;