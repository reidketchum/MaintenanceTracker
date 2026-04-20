import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { Database } from '../types/supabase';
import { compressAccurately } from 'image-conversion';
import { Loader, PlusCircle, Image as ImageIcon, Camera } from 'lucide-react';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import ImageModal from './ImageModal';
import { useLocation } from 'react-router-dom';

type WorkCompleted = Database['public']['Tables']['work_completed']['Row'];
type ImageFile = { file: File; preview: string };

interface WorkCompletedListProps {
  lineId: string;
}

const WorkCompletedList: React.FC<WorkCompletedListProps> = ({ lineId }) => {
  const [completedWork, setCompletedWork] = useState<WorkCompleted[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const location = useLocation();
  const [showForm, setShowForm] = useState(location.state?.showAddForm || false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [imageFiles, setImageFiles] = useState<ImageFile[]>([]);
  const PAGE_SIZE = 10;

  const { register, handleSubmit, reset, formState: { errors } } = useForm<{
    description: string;
  }>();

  useEffect(() => {
    const fetchCompletedWork = async () => {
      try {
        // First get total count
        const { count, error: countError } = await supabase
          .from('work_completed')
          .select('*', { count: 'exact', head: true })
          .eq('line_id', lineId)
          .order('completed_at', { ascending: false });

        if (countError) throw countError;
        setTotalCount(count || 0);

        // Then get paginated data
        const { data, error } = await supabase
          .from('work_completed')
          .select('*')
          .eq('line_id', lineId)
          .order('completed_at', { ascending: false })
          .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
        
        if (error) throw error;
        
        if (data) {
          setHasMore(data.length === PAGE_SIZE);
          setCompletedWork(prev => page === 0 ? data : [...prev, ...data]);
        }

      } catch (error) {
        console.error('Error fetching completed work:', error);
        toast.error('Failed to load completed work');
      } finally {
        setLoading(false);
      }
    };

    void fetchCompletedWork();

    // Set up realtime subscription
    const subscription = supabase
      .channel('work-completed-changes')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'work_completed',
        filter: `line_id=eq.${lineId}`,
      }, () => void fetchCompletedWork())
      .subscribe();
    
    return () => {
      supabase.removeChannel(subscription);
    };
  }, [lineId, page]);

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

  const onSubmit = async (data: { description: string }) => {
    setSubmitting(true);
    try {
      const imageUrls: string[] = [];

      // Upload all images if any are present
      for (const imageFile of imageFiles) {
        // Compress image before upload
        const compressedFile = await compressAccurately(imageFile.file, {
          size: 200,    // Max size in KB
          accuracy: 0.9 // 90% accuracy
        });

        const fileExt = imageFile.file.name.split('.').pop();
        const fileName = `${Math.random().toString(36).substring(2, 15)}.${fileExt}`;
        const filePath = `completed-work/${fileName}`;

        const { error: uploadError, data: uploadData } = await supabase.storage
          .from('maintenance-images')
          .upload(filePath, compressedFile);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('maintenance-images')
          .getPublicUrl(filePath);

        imageUrls.push(urlData.publicUrl);
      }

      const { error } = await supabase
        .from('work_completed')
        .insert({
          line_id: lineId,
          description: data.description,
          image_urls: imageUrls,
          completed_at: new Date().toISOString()
        });

      if (error) throw error;

      toast.success('Work record added successfully');
      imageFiles.forEach(img => URL.revokeObjectURL(img.preview));
      reset();
      setImageFiles([]);
      setShowForm(false);
    } catch (error) {
      console.error('Error adding work record:', error);
      toast.error('Failed to add work record');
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

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-semibold text-gray-100">Completed Maintenance Work</h2>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center px-4 py-2 bg-gray-700 text-gray-100 rounded-md hover:bg-gray-600 transition-colors"
        >
          <PlusCircle size={18} className="mr-2" />
          <span>{showForm ? 'Cancel' : 'Add Work Record'}</span>
        </button>
      </div>

      {showForm && (
        <div className="bg-gray-700 p-6 rounded-md mb-6 border border-gray-600">
          <h3 className="text-lg font-medium mb-4 text-gray-100">New Work Record</h3>
          <form onSubmit={handleSubmit(onSubmit)}>
            <div className="mb-4">
              <label htmlFor="description" className="block text-sm font-medium text-gray-200 mb-1">
                Description
              </label>
              <textarea
                id="description"
                rows={3}
                className={`w-full px-3 py-2 border rounded-md bg-gray-800 text-gray-100 ${errors.description ? 'border-red-500' : 'border-gray-600'}`}
                placeholder="Describe the work completed..."
                {...register('description', { required: 'Description is required' })}
              />
              {errors.description && (
                <p className="mt-1 text-sm text-red-600">{errors.description.message}</p>
              )}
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
                    multiple
                    onChange={handleImageChange}
                  />
                </label>
                <label className="flex items-center px-4 py-2 bg-gray-800 border border-gray-600 rounded-md cursor-pointer hover:bg-gray-700 touch-manipulation">
                  <ImageIcon size={18} className="mr-2 text-gray-300" />
                  <span className="text-sm text-gray-200">Upload Image</span>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    multiple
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
                  'Add Work Record'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {completedWork.length === 0 && !showForm ? (
        <div className="text-center py-16 bg-gray-700 rounded-lg border border-gray-600">
          <p className="text-gray-300">No completed maintenance work.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="text-sm text-gray-300 mb-4">
            Showing {completedWork.length} of {totalCount} completed tasks
          </div>
          {completedWork.map((work) => (
            <div key={work.id} className="bg-gray-700 p-4 rounded-lg border border-gray-600 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                <div className="flex-1 min-w-0">
                  <h3 className="font-medium text-gray-100">{work.description}</h3>
                  <div className="mt-2 text-sm text-gray-300">
                    <p>Completed: {format(new Date(work.completed_at!), 'MMM d, yyyy h:mm a')}</p>
                  </div>
                </div>
                {work.image_urls && work.image_urls.length > 0 && (
                  <div className="flex gap-2 flex-shrink-0">
                    {work.image_urls.map((url, index) => (
                      <LazyImage
                        key={index}
                        url={url}
                        index={index}
                        onClick={() => {
                          setSelectedImages(work.image_urls);
                          setSelectedImageIndex(index);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          
          {hasMore && (
            <div className="mt-6 text-center">
              <button
                onClick={() => setPage(p => p + 1)}
                className="px-4 py-2 bg-gray-700 text-gray-100 rounded-md hover:bg-gray-600 transition-colors"
              >
                Load More ({totalCount - completedWork.length} remaining)
              </button>
            </div>
          )}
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

// Lazy loading image component
const LazyImage: React.FC<{ url: string; index: number; onClick: () => void }> = ({ url, index, onClick }) => {
  const [isLoaded, setIsLoaded] = useState(false);
  const imageRef = React.useRef<HTMLImageElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsLoaded(true);
          if (imageRef.current) {
            observer.unobserve(imageRef.current);
          }
        }
      },
      { rootMargin: '50px' }
    );

    if (imageRef.current) {
      observer.observe(imageRef.current);
    }

    return () => {
      if (imageRef.current) {
        observer.unobserve(imageRef.current);
      }
    };
  }, []);

  return (
    <a
      href={url}
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
      className="block"
    >
      <img
        ref={imageRef}
        src={isLoaded ? url : ''}
        data-src={url}
        alt={`Work evidence ${index + 1}`}
        className={`w-20 h-20 object-cover rounded-md border border-gray-200 cursor-pointer hover:opacity-90 transition-opacity ${
          !isLoaded ? 'bg-gray-600' : ''
        }`}
      />
    </a>
  );
};
export default WorkCompletedList;