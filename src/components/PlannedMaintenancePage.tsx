import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { Database } from '../types/supabase';
import { Loader, PlusCircle, Calendar, Clock, CheckCircle, X, Edit3, Trash2, Save, XCircle, PlayCircle, Plus, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { format, parseISO } from 'date-fns';
import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";

type PlannedMaintenance = Database['public']['Tables']['planned_maintenance']['Row'] & {
  production_lines?: { name: string };
  work_orders?: { status: string } | null;
  pm_tasks?: Database['public']['Tables']['pm_tasks']['Row'][];
};

type PMTask = Database['public']['Tables']['pm_tasks']['Row'];

interface NewMaintenanceFormData {
  lineId: string;
  dueDate: Date;
  repeatIntervalNumber?: number;
  repeatIntervalUnit?: 'day' | 'week' | 'month';
}

interface EditMaintenanceFormData {
  dueDate: Date | null;
  isRepeating: boolean;
  repeatIntervalNumber?: number;
  repeatIntervalUnit?: 'day' | 'week' | 'month';
}

const PlannedMaintenancePage: React.FC = () => {
  const [pmOrders, setPMOrders] = useState<PlannedMaintenance[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNewOrderForm, setShowNewOrderForm] = useState(false);
  const [productionLines, setProductionLines] = useState<Database['public']['Tables']['production_lines']['Row'][]>([]);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [newTasks, setNewTasks] = useState<Array<{ tempId: string; description: string }>>([{ tempId: '0', description: '' }]);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);

  const [editForm, setEditForm] = useState<EditMaintenanceFormData>({
    dueDate: null,
    isRepeating: false,
    repeatIntervalNumber: undefined,
    repeatIntervalUnit: undefined,
  });

  const { register: registerNew, handleSubmit: handleSubmitNew, reset: resetNew, watch: watchNew, setValue: setValueNew, formState: { errors: errorsNew } } = useForm<NewMaintenanceFormData>();

  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;

  const newRepeatEnabled = watchNew('repeatIntervalNumber') !== undefined && watchNew('repeatIntervalNumber')! > 0;

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [ordersResult, linesResult] = await Promise.all([
          supabase.from('planned_maintenance').select(`*, production_lines (name), pm_tasks (*)`).order('due_date', { ascending: true }),
          supabase.from('production_lines').select('*').order('name')
        ]);

        if (ordersResult.error) throw ordersResult.error;
        if (linesResult.error) throw linesResult.error;

        setPMOrders(ordersResult.data || []);
        setProductionLines(linesResult.data || []);
      } catch (error) {
        console.error('Error fetching data:', error);
        toast.error('Failed to load planned maintenance orders');
      } finally {
        setLoading(false);
      }
    };
    void fetchData();
    const channel = supabase.channel('planned-maintenance-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'planned_maintenance' }, () => fetchData()).subscribe();
    const tasksChannel = supabase.channel('pm-tasks-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'pm_tasks' }, () => fetchData()).subscribe();
    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(tasksChannel);
    };
  }, []);

  const onSubmitNewOrder = async (data: NewMaintenanceFormData) => {
    if (newTasks.some(t => !t.description.trim())) {
      toast.error('Please fill in all task descriptions');
      return;
    }

    try {
      const insertData: Partial<PlannedMaintenance> = {
        line_id: data.lineId,
        description: newTasks.length > 1 ? `${newTasks.length} Tasks` : newTasks[0].description,
        due_date: data.dueDate.toISOString(),
        is_pm_task: true,
        is_active: true,
        repeat_interval_number: (data.repeatIntervalNumber && data.repeatIntervalNumber > 0) ? data.repeatIntervalNumber : null,
        repeat_interval_unit: (data.repeatIntervalNumber && data.repeatIntervalNumber > 0) ? data.repeatIntervalUnit : null,
      };

      const { data: pmOrderData, error: pmError } = await supabase.from('planned_maintenance').insert(insertData as any).select().maybeSingle();
      if (pmError) throw pmError;
      if (!pmOrderData) throw new Error('Failed to create PM order');

      const tasksToInsert = newTasks.map((task, idx) => ({
        pm_id: pmOrderData.id,
        description: task.description,
        task_order: idx,
        is_completed: false,
      }));

      const { error: tasksError } = await supabase.from('pm_tasks').insert(tasksToInsert);
      if (tasksError) throw tasksError;

      toast.success('Planned maintenance order created with tasks!');
      resetNew();
      setValueNew('dueDate', new Date());
      setShowNewOrderForm(false);
      setNewTasks([{ tempId: '0', description: '' }]);
    } catch (error) {
      console.error('Error creating PM order:', error);
      toast.error('Failed to create planned maintenance order.');
    }
  };

  const handleCompleteTask = async (taskId: string) => {
    try {
      setCompletingTaskId(taskId);
      const { error } = await supabase.from('pm_tasks').update({ is_completed: true, completed_at: new Date().toISOString() }).eq('id', taskId);
      if (error) throw error;
      toast.success('Task completed! New PM instance may be created if all tasks are done.');
    } catch (error) {
      console.error('Error completing task:', error);
      toast.error('Failed to complete task.');
    } finally {
      setCompletingTaskId(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      const { error } = await supabase.from('pm_tasks').delete().eq('id', taskId);
      if (error) throw error;
      toast.success('Task deleted.');
    } catch (error) {
      console.error('Error deleting task:', error);
      toast.error('Failed to delete task.');
    }
  };

  const handleEdit = (order: PlannedMaintenance) => {
    setEditingOrderId(order.id);
    setEditForm({
      dueDate: order.due_date ? parseISO(order.due_date) : new Date(),
      isRepeating: !!order.repeat_interval_number,
      repeatIntervalNumber: order.repeat_interval_number || undefined,
      repeatIntervalUnit: (order.repeat_interval_unit as 'day' | 'week' | 'month' | undefined) || undefined,
    });
  };

  const handleEditFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
        const checked = (e.target as HTMLInputElement).checked;
        setEditForm(prev => ({
            ...prev,
            [name]: checked,
            repeatIntervalNumber: !checked ? undefined : (prev.repeatIntervalNumber || 1),
            repeatIntervalUnit: !checked ? undefined : (prev.repeatIntervalUnit || 'week'),
        }));
    } else if (type === 'number') {
        setEditForm(prev => ({ ...prev, [name]: value ? parseInt(value, 10) : undefined }));
    } else {
        setEditForm(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleEditDateChange = (date: Date | null) => {
    setEditForm(prev => ({ ...prev, dueDate: date }));
  };

  const handleSaveEdit = async (orderId: string) => {
    if (!editForm.dueDate) {
      toast.error('Due date cannot be empty.');
      return;
    }
    if (editForm.isRepeating && (!editForm.repeatIntervalNumber || editForm.repeatIntervalNumber < 1 || !editForm.repeatIntervalUnit)) {
        toast.error('If repeating, please provide a valid interval number (>=1) and unit.');
        return;
    }

    try {
      const updateData: Partial<PlannedMaintenance> = {
        due_date: editForm.dueDate.toISOString(),
        repeat_interval_number: editForm.isRepeating && editForm.repeatIntervalNumber ? editForm.repeatIntervalNumber : null,
        repeat_interval_unit: editForm.isRepeating && editForm.repeatIntervalUnit ? editForm.repeatIntervalUnit : null,
      };

      const { error } = await supabase.from('planned_maintenance').update(updateData).eq('id', orderId);
      if (error) throw error;
      toast.success('PM Order updated successfully!');
      setEditingOrderId(null);
    } catch (error) {
      console.error('Error updating PM order:', error);
      toast.error('Failed to update PM order.');
    }
  };

  const handleDeactivate = async (orderId: string) => {
    try {
      const { error } = await supabase.from('planned_maintenance').update({ is_active: false }).eq('id', orderId);
      if (error) throw error;
      toast.success('PM order deactivated successfully.');
    } catch (error) {
      console.error('Error deactivating PM order:', error);
      toast.error('Failed to deactivate PM order.');
    }
  };

  const handleActivate = async (orderId: string) => {
    try {
      const { error } = await supabase.from('planned_maintenance').update({ is_active: true }).eq('id', orderId);
      if (error) throw error;
      toast.success('PM order activated successfully.');
    } catch (error) {
      console.error('Error activating PM order:', error);
      toast.error('Failed to activate PM order.');
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!window.confirm("Are you sure you want to delete this PM order and all its tasks? This action cannot be undone.")) return;
    try {
      const { error } = await supabase.from('planned_maintenance').delete().eq('id', orderId);
      if (error) throw error;
      toast.success('PM order deleted successfully.');
    } catch (error) {
      console.error('Error deleting PM order:', error);
      toast.error('Failed to delete PM order.');
    }
  };

  const getCompletedTasksCount = (tasks: PMTask[] | undefined) => {
    if (!tasks) return 0;
    return tasks.filter(t => t.is_completed).length;
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-900">
        <Loader className="animate-spin h-12 w-12 text-blue-500" />
        <p className="ml-4 text-lg text-gray-300">Loading Planned Maintenance...</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 bg-gray-900 min-h-screen text-gray-100">
      <div className="flex flex-col sm:flex-row justify-between items-center mb-8">
        <h1 className="text-3xl font-bold text-gray-100 mb-4 sm:mb-0">Planned Maintenance Orders</h1>
        {user?.role === 'manager' && (
          <button
            onClick={() => { setShowNewOrderForm(!showNewOrderForm); if (!showNewOrderForm) { resetNew(); setValueNew('dueDate', new Date()); } }}
            className="flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-md text-lg font-medium"
          >
            <PlusCircle size={22} className="mr-2" />
            <span>{showNewOrderForm ? 'Cancel' : 'Add New PM Order'}</span>
          </button>
        )}
      </div>

      {showNewOrderForm && user?.role === 'manager' && (
        <div className="bg-gray-800 p-8 rounded-xl mb-10 border border-gray-700 shadow-2xl">
          <h2 className="text-2xl font-semibold text-gray-100 mb-6">Create New Planned Maintenance Order</h2>
          <form onSubmit={handleSubmitNew(onSubmitNewOrder)} className="space-y-6">
            {/* Production Line */}
            <div>
              <label htmlFor="lineId" className="block text-sm font-medium text-gray-300 mb-1">Production Line <span className="text-red-500">*</span></label>
              <select id="lineId" className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500" {...registerNew('lineId', { required: 'Production line is required' })} defaultValue="">
                <option value="" disabled>Select a production line...</option>
                {productionLines.map(line => (<option key={line.id} value={line.id}>{line.name}</option>))}
              </select>
              {errorsNew.lineId && <p className="mt-1 text-sm text-red-400">{errorsNew.lineId.message}</p>}
            </div>
            {/* Tasks */}
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-3">Tasks <span className="text-red-500">*</span></label>
              <div className="space-y-3">
                {newTasks.map((task, idx) => (
                  <div key={task.tempId} className="flex gap-2">
                    <input
                      type="text"
                      placeholder={`Task ${idx + 1}`}
                      value={task.description}
                      onChange={(e) => {
                        const updated = [...newTasks];
                        updated[idx].description = e.target.value;
                        setNewTasks(updated);
                      }}
                      className="flex-1 px-4 py-3 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                    {newTasks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setNewTasks(newTasks.filter((_, i) => i !== idx))}
                        className="px-3 py-3 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
                      >
                        <X size={18} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setNewTasks([...newTasks, { tempId: Math.random().toString(), description: '' }])}
                className="mt-3 flex items-center px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-gray-300 hover:bg-gray-600 transition-colors text-sm"
              >
                <Plus size={16} className="mr-1" /> Add Another Task
              </button>
            </div>
            {/* Due Date */}
            <div>
              <label htmlFor="dueDateNew" className="block text-sm font-medium text-gray-300 mb-1">Initial Due Date <span className="text-red-500">*</span></label>
              <DatePicker
                id="dueDateNew"
                selected={watchNew('dueDate') || new Date()}
                onChange={(date) => setValueNew('dueDate', date as Date, { shouldValidate: true })}
                className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                dateFormat="MMMM d, yyyy"
                minDate={new Date()}
                popperPlacement="bottom-start"
              />
              {errorsNew.dueDate && <p className="mt-1 text-sm text-red-400">{errorsNew.dueDate.message}</p>}
            </div>
            {/* Repeat Task Section */}
            <div>
              <label className="flex items-center mb-2 cursor-pointer">
                <input type="checkbox" checked={newRepeatEnabled} onChange={(e) => { if (!e.target.checked) { setValueNew('repeatIntervalNumber', undefined); setValueNew('repeatIntervalUnit', undefined); } else { setValueNew('repeatIntervalNumber', 1); setValueNew('repeatIntervalUnit', 'week'); }}} className="form-checkbox h-5 w-5 text-blue-500 bg-gray-700 border-gray-600 rounded focus:ring-blue-500" />
                <span className="ml-3 text-sm text-gray-300">Repeat this task?</span>
              </label>
              {newRepeatEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-4 p-4 bg-gray-750 rounded-md border border-gray-600">
                  <div>
                    <label htmlFor="repeatIntervalNumberNew" className="block text-sm font-medium text-gray-300 mb-1">Repeat Every</label>
                    <input id="repeatIntervalNumberNew" type="number" min="1" className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500" {...registerNew('repeatIntervalNumber', { min: { value: 1, message: "Must be at least 1" } })} />
                    {errorsNew.repeatIntervalNumber && <p className="mt-1 text-sm text-red-400">{errorsNew.repeatIntervalNumber.message}</p>}
                  </div>
                  <div>
                    <label htmlFor="repeatIntervalUnitNew" className="block text-sm font-medium text-gray-300 mb-1">Time Unit</label>
                    <select id="repeatIntervalUnitNew" className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:ring-2 focus:ring-blue-500 focus:border-blue-500" {...registerNew('repeatIntervalUnit')} defaultValue="week">
                      <option value="day">Days</option><option value="week">Weeks</option><option value="month">Months</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end pt-4">
              <button type="submit" className="flex items-center px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors shadow-md text-lg font-medium">
                <CheckCircle size={22} className="mr-2" /> Create PM Order
              </button>
            </div>
          </form>
        </div>
      )}

      {/* List of Planned Maintenance Orders */}
      <div className="space-y-6">
        {pmOrders.length === 0 && !loading ? (
            <div className="text-center py-16 bg-gray-800 rounded-lg border border-gray-700 shadow-md">
                <Calendar size={48} className="mx-auto text-gray-500 mb-4" />
                <p className="text-xl text-gray-400">No planned maintenance orders found.</p>
                {user?.role === 'manager' && <p className="text-gray-500 mt-2">Click "Add New PM Order" to create one.</p>}
            </div>
        ) : (
          pmOrders.map((order) => {
            const completedCount = getCompletedTasksCount(order.pm_tasks);
            const totalCount = order.pm_tasks?.length || 0;
            const isExpanded = expandedOrderId === order.id;

            return (
            <div key={order.id} className={`bg-gray-800 rounded-lg border ${order.is_active ? 'border-gray-700' : 'border-red-700 opacity-70'} shadow-lg hover:shadow-xl transition-shadow duration-300 overflow-hidden`}>
              {/* Order Header */}
              <div className="p-6 border-b border-gray-700">
                <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-xl font-semibold text-gray-100">{order.production_lines?.name || 'Unknown Line'}</h3>
                      <span className="px-3 py-1 bg-blue-900 text-blue-200 rounded-full text-sm font-medium">
                        {completedCount}/{totalCount} tasks
                      </span>
                    </div>

                    {editingOrderId === order.id ? (
                      <div className="space-y-4">
                        <div>
                          <label htmlFor={`edit-dueDate-${order.id}`} className="block text-sm font-medium text-gray-300 mb-1">Due Date</label>
                          <DatePicker
                            id={`edit-dueDate-${order.id}`}
                            selected={editForm.dueDate}
                            onChange={handleEditDateChange}
                            className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:ring-blue-500 focus:border-blue-500"
                            dateFormat="MMMM d, yyyy"
                            popperPlacement="bottom-start"
                          />
                        </div>
                        <div>
                          <label className="flex items-center mb-2 cursor-pointer">
                            <input type="checkbox" name="isRepeating" checked={editForm.isRepeating} onChange={handleEditFormChange} className="form-checkbox h-5 w-5 text-blue-500 bg-gray-700 border-gray-600 rounded focus:ring-blue-500"/>
                            <span className="ml-3 text-sm text-gray-300">Repeat this order?</span>
                          </label>
                          {editForm.isRepeating && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2 p-3 bg-gray-750 rounded-md border border-gray-600">
                              <div>
                                <label htmlFor={`edit-repeatIntervalNumber-${order.id}`} className="block text-xs font-medium text-gray-300 mb-1">Repeat Every</label>
                                <input id={`edit-repeatIntervalNumber-${order.id}`} type="number" name="repeatIntervalNumber" value={editForm.repeatIntervalNumber || ''} onChange={handleEditFormChange} min="1" className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:ring-blue-500 focus:border-blue-500"/>
                              </div>
                              <div>
                                <label htmlFor={`edit-repeatIntervalUnit-${order.id}`} className="block text-xs font-medium text-gray-300 mb-1">Time Unit</label>
                                <select id={`edit-repeatIntervalUnit-${order.id}`} name="repeatIntervalUnit" value={editForm.repeatIntervalUnit || 'week'} onChange={handleEditFormChange} className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-md text-gray-100 focus:ring-blue-500 focus:border-blue-500">
                                  <option value="day">Days</option><option value="week">Weeks</option><option value="month">Months</option>
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="flex gap-3">
                          <button onClick={() => handleSaveEdit(order.id)} className="flex items-center px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors text-sm"><Save size={16} className="mr-1.5" /> Save</button>
                          <button onClick={() => setEditingOrderId(null)} className="flex items-center px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors text-sm"><X size={16} className="mr-1.5" /> Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 text-sm text-gray-400">
                        <p className="flex items-center"><Calendar size={16} className="mr-2 text-blue-400" />Due: {format(parseISO(order.due_date), 'MMMM d, yyyy')}</p>
                        {order.repeat_interval_number && order.repeat_interval_unit && (<p className="flex items-center"><Clock size={16} className="mr-2 text-purple-400" />Repeats every {order.repeat_interval_number} {order.repeat_interval_unit}(s)</p>)}
                        {!order.is_active && (<p className="flex items-center text-red-400 font-semibold"><XCircle size={16} className="mr-2" />DEACTIVATED</p>)}
                      </div>
                    )}
                </div>

                  {editingOrderId !== order.id && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 mt-4 sm:mt-0 self-start sm:self-center">
                      {order.is_active ? (
                        <>
                          <button onClick={() => handleEdit(order)} title="Edit Order" className="flex items-center px-3 py-2 bg-yellow-500 text-gray-900 rounded-md hover:bg-yellow-600 transition-colors text-sm"><Edit3 size={16} className="mr-1.5" /><span>Edit</span></button>
                          <button onClick={() => handleDeleteOrder(order.id)} title="Delete Order" className="flex items-center px-3 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors text-sm"><Trash2 size={16} className="mr-1.5" /><span>Delete</span></button>
                          <button onClick={() => handleDeactivate(order.id)} title="Deactivate Order" className="flex items-center px-3 py-2 bg-gray-600 text-gray-300 rounded-md hover:bg-gray-500 hover:text-white transition-colors text-sm"><XCircle size={16} className="mr-1.5" /><span>Deactivate</span></button>
                        </>
                      ) : (
                        <button onClick={() => handleActivate(order.id)} title="Activate Order" className="flex items-center px-3 py-2 bg-green-500 text-white rounded-md hover:bg-green-600 transition-colors text-sm"><PlayCircle size={16} className="mr-1.5" /><span>Activate</span></button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Tasks Section */}
              <div className="bg-gray-750">
                <button
                  onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                  className="w-full px-6 py-3 flex items-center justify-between text-gray-300 hover:bg-gray-700 transition-colors border-t border-gray-700"
                >
                  <span className="font-medium">Tasks ({completedCount}/{totalCount})</span>
                  {isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                </button>

                {isExpanded && (
                  <div className="px-6 py-4 border-t border-gray-700 space-y-2">
                    {order.pm_tasks && order.pm_tasks.length > 0 ? (
                      order.pm_tasks.sort((a, b) => a.task_order - b.task_order).map((task) => (
                        <div key={task.id} className={`flex items-center gap-3 p-3 rounded-md ${task.is_completed ? 'bg-green-900 bg-opacity-30' : 'bg-gray-700'}`}>
                          <button
                            onClick={() => !task.is_completed && handleCompleteTask(task.id)}
                            disabled={task.is_completed || completingTaskId === task.id}
                            className={`flex-shrink-0 w-6 h-6 rounded border-2 flex items-center justify-center transition-colors ${
                              task.is_completed ? 'bg-green-600 border-green-600' : 'border-gray-500 hover:border-green-500'
                            } disabled:opacity-50`}
                          >
                            {task.is_completed && <Check size={16} className="text-white" />}
                          </button>
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm ${task.is_completed ? 'line-through text-gray-400' : 'text-gray-200'}`}>
                              {task.description}
                            </p>
                            {task.completed_at && (
                              <p className="text-xs text-gray-500">
                                Completed: {format(parseISO(task.completed_at), 'MMM d, yyyy h:mm a')}
                              </p>
                            )}
                          </div>
                          {user?.role === 'manager' && !task.is_completed && (
                            <button
                              onClick={() => handleDeleteTask(task.id)}
                              className="flex-shrink-0 p-2 text-red-400 hover:bg-red-900 hover:bg-opacity-30 rounded transition-colors"
                            >
                              <X size={16} />
                            </button>
                          )}
                        </div>
                      ))
                    ) : (
                      <p className="text-gray-400 text-sm">No tasks in this order.</p>
                    )}
                  </div>
                )}
              </div>
            </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default PlannedMaintenancePage;
