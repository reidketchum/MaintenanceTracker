import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { format } from 'date-fns';
import { Database } from '../types/supabase';

// Extend jsPDF types to include autotable
declare module 'jspdf' {
  interface jsPDF {
    autoTable: (options: any) => jsPDF;
  }
}

type WorkOrder = Database['public']['Tables']['work_orders']['Row'] & {
  production_lines: { name: string };
  users_assigned: { first_name: string } | null;
  toolsAccountedFor?: boolean;
};

// Helper function to load an image from URL and convert to base64
const loadImageFromURL = async (url: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Could not get canvas context'));
        return;
      }
      
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    
    img.onerror = (error) => {
      console.warn('Error loading image:', error);
      reject(new Error('Failed to load image'));
    };
    
    img.src = url;
  });
};

export const generateWorkOrderPDF = async (workOrder: WorkOrder) => {
  try {
    // Create a new PDF document
    const doc = new jsPDF();
    
    // Add the TEKPAK logo with error handling
    try {
      const logoUrl = "https://tekpakinc.com/wp-content/uploads/2022/05/TEKPAK-Logo.png";
      const logoDataUrl = await loadImageFromURL(logoUrl);
      doc.addImage(logoDataUrl, 'PNG', 20, 10, 40, 25);
    } catch (error) {
      console.warn('Could not load TEKPAK logo, continuing without it:', error);
      // Fallback - just add text instead of image
      doc.setFont("helvetica", "bold");
      doc.setFontSize(18);
      doc.text("TEKPAK", 40, 25);
    }
    
    // Title on right side
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Marion Facility Request", 120, 20, { align: "center" });
    doc.text("(Maintenance/Repair Work Order)", 120, 30, { align: "center" });
    
    // Add a horizontal line below header
    doc.setDrawColor(73, 116, 146);
    doc.setFillColor(73, 116, 146);
    doc.rect(20, 45, 170, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.text("Facility Request (Maintenance/Repair Work Order)", 105, 51, { align: "center" });
    
    // Reset text color
    doc.setTextColor(0, 0, 0);
    
    // Add work order details
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("Name:", 20, 70);
    doc.setFont("helvetica", "normal");
    doc.text(workOrder.submitter || "Anonymous", 60, 70);
    
    doc.setFont("helvetica", "bold");
    doc.text("Date of Request:", 20, 80);
    doc.setFont("helvetica", "normal");
    doc.text(format(new Date(workOrder.created_at), 'MM/dd/yyyy'), 60, 80);
    
    doc.setFont("helvetica", "bold");
    doc.text("Location of Service Needed:", 20, 90);
    doc.setFont("helvetica", "normal");
    doc.text(workOrder.production_lines.name, 110, 90);
    
    // Machine if available
    if (workOrder.machine) {
      doc.setFont("helvetica", "bold");
      doc.text("Machine:", 20, 100);
      doc.setFont("helvetica", "normal");
      doc.text(workOrder.machine, 60, 100);
    }
    
    // Description of Request
    doc.setFont("helvetica", "bold");
    doc.text("Description of Request:", 20, 110);
    
    // Handle long descriptions by wrapping text
    const description = workOrder.description;
    const descriptionLines = doc.splitTextToSize(description, 150);
    doc.setFont("helvetica", "normal");
    doc.text(descriptionLines, 20, 120);
    
    // Priority checkboxes
    let priorityY = 140;
    doc.setFont("helvetica", "bold");
    doc.text("Priority:", 20, priorityY);
    
    priorityY += 10;
    
    // Draw checkboxes
    doc.rect(20, priorityY-5, 5, 5);
    doc.text("One-Two Weeks", 30, priorityY);
    
    doc.rect(80, priorityY-5, 5, 5);
    doc.text("When Convenient", 90, priorityY);
    
    doc.rect(20, priorityY+5, 5, 5);
    doc.text("Urgent", 30, priorityY+10);
    
    // Add a checkmark to the selected priority
    switch (workOrder.priority) {
      case 'week':
        doc.text("✓", 21, priorityY-1);
        break;
      case 'convenient':
        doc.text("✓", 81, priorityY-1);
        break;
      case 'urgent':
        doc.text("✓", 21, priorityY+9);
        break;
    }
    
    // ---- WORK ORDER ACTIONS SECTION ----
    doc.setDrawColor(73, 116, 146);
    doc.setFillColor(73, 116, 146);
    doc.rect(20, 165, 170, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text("Work order actions", 105, 171, { align: "center" });
    doc.setTextColor(0, 0, 0);
    
    let workActionsY = 185;
    
    // Assigned to
    doc.setFont("helvetica", "bold");
    doc.text("Work assigned to", 20, workActionsY);
    doc.setFont("helvetica", "normal");
    doc.text(workOrder.users_assigned ? workOrder.users_assigned.first_name : "Not assigned", 20, workActionsY + 10);
    
    // Work completed
    if (workOrder.work_completed) {
      doc.setFont("helvetica", "bold");
      doc.text("Work completed", 20, workActionsY + 20);
      doc.setFont("helvetica", "normal");
      
      const workCompletedLines = doc.splitTextToSize(workOrder.work_completed, 170);
      doc.text(workCompletedLines, 20, workActionsY + 30);
      
      // Update the Y position based on the number of lines
      workActionsY += workCompletedLines.length * 5 + 30;
    } else {
      workActionsY += 30;
    }
    
    // Tools accounted for - moved down a bit in the PDF as requested
    if (workOrder.status === 'completed' || workOrder.status === 'awaiting_review') {
      doc.setFont("helvetica", "bold");
      doc.text("Tools and parts accounted for:", 20, workActionsY + 10);
      doc.setFont("helvetica", "normal");
      
      // Draw checkbox and mark if true
      doc.rect(120, workActionsY + 5, 5, 5);
      if (workOrder.tools_accounted_for || workOrder.toolsAccountedFor) {
        doc.text("✓", 121, workActionsY + 9);
        doc.text("Yes", 130, workActionsY + 10);
      } else {
        doc.text("No", 130, workActionsY + 10);
      }
      
      workActionsY += 25;
    }
    
    // Notes/Observations
    if (workOrder.observations) {
      doc.setFont("helvetica", "bold");
      doc.text("Observations", 20, workActionsY);
      doc.setFont("helvetica", "normal");
      
      const observationLines = doc.splitTextToSize(workOrder.observations, 170);
      doc.text(observationLines, 20, workActionsY + 10);
      
      // Update the Y position
      workActionsY += observationLines.length * 5 + 15;
    }
    
    // Pictures section
    let picturesY = Math.max(workActionsY + 10, 240);
    
    doc.setFont("helvetica", "bold");
    doc.text("Picture", 20, picturesY);
    doc.setFont("helvetica", "normal");
    doc.text(workOrder.image_urls && workOrder.image_urls.length > 0 ? "Photos attached" : "No Photo taken", 20, picturesY + 10);
    
    doc.setFont("helvetica", "bold");
    doc.text("Picture II", 120, picturesY);
    doc.setFont("helvetica", "normal");
    doc.text("No Photo taken", 120, picturesY + 10);
    
    // ---- REVIEW SECTION (renamed from Work) ----
    let reviewY = picturesY + 25;
    
    doc.setDrawColor(73, 116, 146);
    doc.setFillColor(73, 116, 146);
    doc.rect(20, reviewY, 170, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text("Review", 105, reviewY + 6, { align: "center" });
    doc.setTextColor(0, 0, 0);
    
    reviewY += 20;
    
    // Date and time of completion
    if (workOrder.completed_at) {
      doc.setFont("helvetica", "bold");
      doc.text("Date completed", 20, reviewY);
      doc.setFont("helvetica", "normal");
      doc.text(format(new Date(workOrder.completed_at), 'MM/dd/yyyy'), 20, reviewY + 10);
      
      doc.setFont("helvetica", "bold");
      doc.text("Time completed", 120, reviewY);
      doc.setFont("helvetica", "normal");
      doc.text(format(new Date(workOrder.completed_at), 'hh:mm a'), 120, reviewY + 10);
      
      reviewY += 20;
    }
    
    // Review information
    doc.setFont("helvetica", "bold");
    doc.text("Reviewed by:", 20, reviewY);
    
    // Get the current user from localStorage if available
    let reviewerName = "";
    try {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const user = JSON.parse(userStr);
        if (user && user.first_name && user.role === 'manager') {
          reviewerName = user.first_name;
        }
      }
    } catch (e) {
      console.warn('Could not get reviewer information from localStorage');
    }
    
    if (workOrder.status === 'completed' && reviewerName) {
      doc.setFont("helvetica", "normal");
      doc.text(reviewerName, 20, reviewY + 10);
    } else {
      // Empty line for reviewer signature
      doc.line(20, reviewY + 15, 100, reviewY + 15);
    }
    
    doc.setFont("helvetica", "bold");
    doc.text("Approval Date/Time:", 120, reviewY);
    
    if (workOrder.status === 'completed') {
      doc.setFont("helvetica", "normal");
      // Show current time for completed orders, or the completion time if available
      const approvalTime = workOrder.completed_at ? 
        format(new Date(workOrder.completed_at), 'MM/dd/yyyy hh:mm a') : 
        format(new Date(), 'MM/dd/yyyy hh:mm a');
      doc.text(approvalTime, 120, reviewY + 10);
    } else {
      // Empty line for approval date/time
      doc.line(120, reviewY + 10, 180, reviewY + 10);
    }
    
    // Generate a filename with ID and date
    const filename = `WorkOrder_${workOrder.id.substring(0, 8)}_${format(new Date(), 'yyyyMMdd')}.pdf`;
    
    // Save the PDF
    doc.save(filename);
    
    return filename;
  } catch (error) {
    console.error('Error generating PDF:', error);
    throw new Error(`Error generating PDF: ${error instanceof Error ? error.message : String(error)}`);
  }
};