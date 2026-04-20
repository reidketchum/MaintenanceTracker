import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../supabase';
import { Database } from '../types/supabase';
import { CheckSquare, Calendar, Loader } from 'lucide-react';
import ObservationsList from './ObservationsList';
import WorkCompletedList from './WorkCompletedList';
import Overview from './Overview';
import { useLocation } from 'react-router-dom';

type ProductionLine = Database['public']['Tables']['production_lines']['Row'];

const ProductionLinePage: React.FC = () => {
  const { lineId } = useParams<{ lineId: string }>();
  const location = useLocation();
  const [productionLine, setProductionLine] = useState<ProductionLine | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'observations' | 'completed' | 'planned'>(
    location.state?.showWorkCompleted ? 'completed' : 'observations'
  );

  useEffect(() => {
    const fetchProductionLine = async () => {
      if (!lineId) return;
      
      try {
        const { data, error } = await supabase
          .from('production_lines')
          .select('*')
          .eq('id', lineId)
          .single();
        
        if (error) throw error;
        setProductionLine(data);
      } catch (error) {
        console.error('Error fetching production line:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchProductionLine();
  }, [lineId]);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader className="animate-spin h-8 w-8 text-gray-700" />
      </div>
    );
  }

  if (!productionLine) {
    return (
      <div className="text-center p-8">
        <h1 className="text-2xl font-bold text-red-600">Production Line Not Found</h1>
        <p className="mt-2 text-gray-600">The production line you're looking for doesn't exist.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{productionLine.name} Production Line</h1>
            <p className="text-gray-600 mt-1">Manage maintenance tasks and observations for this line.</p>
          </div>
        </div>
      </div>
      
      <div className="bg-gray-800 rounded-lg shadow-md overflow-hidden mb-8">
        <div className="flex flex-wrap sm:flex-nowrap border-b border-gray-200">
          <button
            className={`flex items-center px-4 sm:px-6 py-3 flex-1 justify-center sm:justify-start focus:outline-none ${
              activeTab === 'overview' 
                ? 'bg-gray-700 text-gray-100 border-b-2 border-gray-400 font-medium' 
                : 'text-gray-300 hover:text-gray-100 hover:bg-gray-700'
            }`}
            onClick={() => setActiveTab('overview')}
          >
            <Calendar size={18} className="mr-2" />
            <span>Overview</span>
          </button>
          
          <button
            className={`flex items-center px-4 sm:px-6 py-3 flex-1 justify-center sm:justify-start focus:outline-none ${
              activeTab === 'observations' 
                ? 'bg-gray-700 text-gray-100 border-b-2 border-gray-400 font-medium' 
                : 'text-gray-300 hover:text-gray-100 hover:bg-gray-700'
            }`}
            onClick={() => setActiveTab('observations')}
          >
            <Calendar size={18} className="mr-2" />
            <span>Work Orders</span>
          </button>
          
          <button
            className={`flex items-center px-4 sm:px-6 py-3 flex-1 justify-center sm:justify-start focus:outline-none ${
              activeTab === 'completed' 
                ? 'bg-gray-700 text-gray-100 border-b-2 border-gray-400 font-medium' 
                : 'text-gray-300 hover:text-gray-100 hover:bg-gray-700'
            }`}
            onClick={() => setActiveTab('completed')}
          >
            <CheckSquare size={18} className="mr-2" />
            <span>Work Completed</span>
          </button>
        </div>
        
        <div className="p-6 bg-gray-800 text-gray-100">
          {activeTab === 'overview' && <Overview lineId={lineId} />}
          {activeTab === 'observations' && <ObservationsList lineId={lineId!} />}
          {activeTab === 'completed' && <WorkCompletedList lineId={lineId!} />}
        </div>
      </div>
    </div>
  );
};

export default ProductionLinePage;