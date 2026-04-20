import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { Database } from '../types/supabase';
import { Loader, AlertCircle, Clock, CheckSquare } from 'lucide-react';
import { format, subDays, subWeeks, subMonths } from 'date-fns';
import { Link } from 'react-router-dom';

type TimeWindow = '1day' | '1week' | '1month';

interface OverviewProps {
  lineId?: string;
}

type ProductionLine = Database['public']['Tables']['production_lines']['Row'];
type Stats = {
  open: number;
  in_process: number;
  completed: number;
};

const Overview: React.FC<OverviewProps> = ({ lineId }) => {
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('1week');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<Stats>({
    open: 0,
    in_process: 0,
    completed: 0
  });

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
    const fetchStats = async () => {
      try {
        setLoading(true);
        const startDate = getStartDate();

        // Create base queries
        let openQuery = supabase.from('work_orders')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'open');

        let inProcessQuery = supabase.from('work_orders')
          .select('*', { count: 'exact', head: true })
          .in('status', ['assigned', 'in_progress', 'awaiting_review']);

        let completedOrdersQuery = supabase.from('work_orders')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'completed');

        let completedWorkQuery = supabase.from('work_completed')
          .select('*', { count: 'exact', head: true });

        // Add line_id filter if provided
        if (lineId) {
          openQuery = openQuery.eq('line_id', lineId);
          inProcessQuery = inProcessQuery.eq('line_id', lineId);
          completedOrdersQuery = completedOrdersQuery.eq('line_id', lineId);
          completedWorkQuery = completedWorkQuery.eq('line_id', lineId);
        }

        // Add date filter
        if (startDate) {
          openQuery = openQuery.gte('created_at', startDate);
          inProcessQuery = inProcessQuery.gte('created_at', startDate);
          completedOrdersQuery = completedOrdersQuery.gte('created_at', startDate);
          completedWorkQuery = completedWorkQuery.gte('completed_at', startDate);
        }

        // Execute all queries
        const [
          { count: openCount, error: openError },
          { count: inProcessCount, error: inProcessError },
          { count: completedOrdersCount, error: completedOrdersError },
          { count: completedWorkCount, error: completedWorkError }
        ] = await Promise.all([
          openQuery,
          inProcessQuery,
          completedOrdersQuery,
          completedWorkQuery
        ]);

        if (openError || inProcessError || completedOrdersError || completedWorkError) {
          throw new Error('Failed to fetch statistics');
        }

        setStats({
          open: openCount || 0,
          in_process: inProcessCount || 0,
          completed: (completedOrdersCount || 0) + (completedWorkCount || 0)
        });
      } catch (error) {
        console.error('Error fetching stats:', error);
        setError('Failed to load statistics');
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
    
    // Set up realtime subscriptions
    const channels = ['work_orders', 'work_completed'].map(table => {
      const channel = supabase
        .channel(`${table}-changes`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table,
          ...(lineId ? { filter: `line_id=eq.${lineId}` } : {})
        }, () => fetchStats());
      
      return channel.subscribe();
    });

    return () => {
      channels.forEach(channel => supabase.removeChannel(channel));
    };
  }, [timeWindow, lineId]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-48">
        <Loader className="animate-spin h-8 w-8 text-gray-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-48 text-red-500">
        <AlertCircle className="h-6 w-6 mr-2" />
        <span>{error}</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold text-gray-100">Overview</h2>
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link
          to={`/summary/open?timeframe=${getStartDate()}`}
          className="bg-gray-700 rounded-lg p-6 border border-gray-600 hover:bg-gray-600 transition-colors"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center text-amber-400">
              <AlertCircle className="h-6 w-6 mr-2" />
              <h3 className="text-lg font-medium text-gray-100">Open Work Orders</h3>
            </div>
            <span className="text-2xl font-bold text-gray-100">{stats.open}</span>
          </div>
          <p className="text-gray-300 text-sm">
            New work orders awaiting assignment
          </p>
        </Link>

        <Link
          to={`/summary/in_progress?timeframe=${getStartDate()}`}
          className="bg-gray-700 rounded-lg p-6 border border-gray-600 hover:bg-gray-600 transition-colors"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center text-blue-400">
              <Clock className="h-6 w-6 mr-2" />
              <h3 className="text-lg font-medium text-gray-100">In Progress</h3>
            </div>
            <span className="text-2xl font-bold text-gray-100">{stats.in_process}</span>
          </div>
          <p className="text-gray-300 text-sm">
            Work orders in progress
          </p>
        </Link>

        <Link
          to={`/summary/completed?timeframe=${getStartDate()}`}
          className="bg-gray-700 rounded-lg p-6 border border-gray-600 hover:bg-gray-600 transition-colors"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center text-green-400">
              <CheckSquare className="h-6 w-6 mr-2" />
              <h3 className="text-lg font-medium text-gray-100">Completed</h3>
            </div>
            <span className="text-2xl font-bold text-gray-100">{stats.completed}</span>
          </div>
          <p className="text-gray-300 text-sm">
            All completed work orders and records
          </p>
        </Link>
      </div>
    </div>
  );
};

export default Overview;