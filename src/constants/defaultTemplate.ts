import { ChecklistCategoryDef, GradeThresholds, ScoringValues } from '../types';

export const DEFAULT_SCORING_VALUES: ScoringValues = {
  compliant: 100,
  minor: 75,
  major: 50,
  non_compliant: 0,
};

export const DEFAULT_THRESHOLDS: GradeThresholds = {
  excellent: 90,
  good: 80,
  needsImprovement: 70,
};

export const DEFAULT_CATEGORIES: ChecklistCategoryDef[] = [
  {
    id: 'cat_a',
    code: 'A',
    name: 'Store Appearance & Cleanliness',
    type: 'checklist',
    weight: 10,
    items: [
      { id: 'a1', text: 'Exterior appearance' },
      { id: 'a2', text: 'Store entrance cleanliness' },
      { id: 'a3', text: 'Floor cleanliness' },
      { id: 'a4', text: 'Shelves and fixtures' },
      { id: 'a5', text: 'Counter cleanliness' },
      { id: 'a6', text: 'Lighting condition' },
      { id: 'a7', text: 'Air-conditioning' },
      { id: 'a8', text: 'Store signage' },
      { id: 'a9', text: 'Window display' },
      { id: 'a10', text: 'Backroom cleanliness' },
      { id: 'a11', text: 'Staff facilities' },
    ],
  },
  {
    id: 'cat_b',
    code: 'B',
    name: 'Merchandising & Display',
    type: 'checklist',
    weight: 12,
    items: [
      { id: 'b1', text: 'Product arrangement' },
      { id: 'b2', text: 'Shelf availability' },
      { id: 'b3', text: 'Planogram compliance' },
      { id: 'b4', text: 'Price tag accuracy' },
      { id: 'b5', text: 'Promotional display execution' },
      { id: 'b6', text: 'Product visibility' },
      { id: 'b7', text: 'Category presentation' },
      { id: 'b8', text: 'Display maintenance' },
      { id: 'b9', text: 'Promotional signage' },
      { id: 'b10', text: 'Impulse merchandising' },
    ],
  },
  {
    id: 'cat_c',
    code: 'C',
    name: 'Stock Management',
    type: 'checklist',
    weight: 12,
    items: [
      { id: 'c1', text: 'Stock availability' },
      { id: 'c2', text: 'Out-of-stock items' },
      { id: 'c3', text: 'Overstock situation' },
      { id: 'c4', text: 'Stock replenishment' },
      { id: 'c5', text: 'Stockroom organisation' },
      { id: 'c6', text: 'Expired products', critical: true },
      { id: 'c7', text: 'Near-expiry products' },
      { id: 'c8', text: 'Damaged products' },
      { id: 'c9', text: 'Stock accuracy' },
      { id: 'c10', text: 'Receiving procedures' },
      { id: 'c11', text: 'FIFO / FEFO compliance', critical: true },
    ],
  },
  {
    id: 'cat_d',
    code: 'D',
    name: 'Sales Performance',
    type: 'sales',
    weight: 0,
    items: [],
  },
  {
    id: 'cat_e',
    code: 'E',
    name: 'Customer Service',
    type: 'checklist',
    weight: 12,
    items: [
      { id: 'e1', text: 'Staff greeting' },
      { id: 'e2', text: 'Customer engagement' },
      { id: 'e3', text: 'Product knowledge' },
      { id: 'e4', text: 'Service quality' },
      { id: 'e5', text: 'Complaint handling' },
      { id: 'e6', text: 'Queue management' },
      { id: 'e7', text: 'Checkout efficiency' },
      { id: 'e8', text: 'Customer satisfaction' },
    ],
  },
  {
    id: 'cat_f',
    code: 'F',
    name: 'Manpower & Staff Management',
    type: 'checklist',
    weight: 10,
    items: [
      { id: 'f1', text: 'Staff attendance' },
      { id: 'f2', text: 'Staffing adequacy' },
      { id: 'f3', text: 'Staff grooming' },
      { id: 'f4', text: 'Uniform compliance' },
      { id: 'f5', text: 'Staff discipline' },
      { id: 'f6', text: 'Productivity' },
      { id: 'f7', text: 'Staff knowledge' },
      { id: 'f8', text: 'Training requirements' },
      { id: 'f9', text: 'Team morale' },
      { id: 'f10', text: 'Outlet manager effectiveness' },
    ],
  },
  {
    id: 'cat_g',
    code: 'G',
    name: 'SOP & Operational Compliance',
    type: 'checklist',
    weight: 10,
    items: [
      { id: 'g1', text: 'Opening procedures' },
      { id: 'g2', text: 'Closing procedures' },
      { id: 'g3', text: 'Daily checklist completion' },
      { id: 'g4', text: 'Documentation' },
      { id: 'g5', text: 'Operational procedures' },
      { id: 'g6', text: 'Cashier SOP' },
      { id: 'g7', text: 'Stock receiving SOP' },
      { id: 'g8', text: 'Housekeeping SOP' },
      { id: 'g9', text: 'Internal communication' },
    ],
  },
  {
    id: 'cat_h',
    code: 'H',
    name: 'Cash & POS Management',
    type: 'checklist',
    weight: 10,
    items: [
      { id: 'h1', text: 'Cash handling', critical: true },
      { id: 'h2', text: 'Cash reconciliation', critical: true },
      { id: 'h3', text: 'POS functionality' },
      { id: 'h4', text: 'Cashier compliance' },
      { id: 'h5', text: 'Refund and void procedures' },
      { id: 'h6', text: 'Transaction documentation' },
      { id: 'h7', text: 'Cash discrepancy records' },
    ],
  },
  {
    id: 'cat_i',
    code: 'I',
    name: 'Health, Safety & Security',
    type: 'checklist',
    weight: 12,
    items: [
      { id: 'i1', text: 'Fire extinguisher availability', critical: true },
      { id: 'i2', text: 'Emergency exit accessibility', critical: true },
      { id: 'i3', text: 'First aid kit' },
      { id: 'i4', text: 'Electrical safety', critical: true },
      { id: 'i5', text: 'Trip and slip hazards', critical: true },
      { id: 'i6', text: 'CCTV functionality', critical: true },
      { id: 'i7', text: 'Security procedures' },
      { id: 'i8', text: 'Workplace safety' },
      { id: 'i9', text: 'Incident reporting' },
    ],
  },
  {
    id: 'cat_j',
    code: 'J',
    name: 'Equipment & Maintenance',
    type: 'checklist',
    weight: 6,
    items: [
      { id: 'j1', text: 'POS terminals' },
      { id: 'j2', text: 'Computers' },
      { id: 'j3', text: 'Printers' },
      { id: 'j4', text: 'Air-conditioning' },
      { id: 'j5', text: 'Refrigeration equipment' },
      { id: 'j6', text: 'Lighting' },
      { id: 'j7', text: 'Shelving and fixtures' },
      { id: 'j8', text: 'Maintenance issues' },
    ],
  },
  {
    id: 'cat_k',
    code: 'K',
    name: 'Promotion & Pricing',
    type: 'checklist',
    weight: 6,
    items: [
      { id: 'k1', text: 'Campaign execution' },
      { id: 'k2', text: 'Promotional pricing' },
      { id: 'k3', text: 'Price tag accuracy' },
      { id: 'k4', text: 'Promotion validity' },
      { id: 'k5', text: 'Marketing materials' },
      { id: 'k6', text: 'Campaign display compliance' },
    ],
  },
  {
    id: 'cat_l',
    code: 'L',
    name: 'Store Management & Improvement',
    type: 'management',
    weight: 0,
    items: [],
  },
];

export const ALL_REGIONS_LABEL = 'All Regions';
export const REGIONS = ['Central', 'Northern', 'Southern', 'East Coast', 'East Malaysia'];

export const STATES_BY_REGION: Record<string, string[]> = {
  Central: ['Kuala Lumpur', 'Selangor', 'Putrajaya'],
  Northern: ['Penang', 'Perak', 'Kedah', 'Perlis'],
  Southern: ['Johor', 'Melaka', 'Negeri Sembilan'],
  'East Coast': ['Pahang', 'Terengganu', 'Kelantan'],
  'East Malaysia': ['Sabah', 'Sarawak', 'Labuan'],
};

export const STORE_FORMATS = ['Flagship', 'Standard Retail', 'Express', 'Mall Kiosk', 'Supermarket'];

export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  retail_ops_manager: 'Retail Operations Manager',
  area_manager: 'Area Manager',
  outlet_manager: 'Outlet Manager',
  management: 'Management / Director',
};

export const RESPONSE_LABELS: Record<string, string> = {
  compliant: 'Compliant',
  minor: 'Minor Improvement Required',
  major: 'Major Improvement Required',
  non_compliant: 'Non-Compliant',
  na: 'Not Applicable',
};

export const RESPONSE_SHORT_LABELS: Record<string, string> = {
  compliant: 'Compliant',
  minor: 'Minor Impr.',
  major: 'Major Impr.',
  non_compliant: 'Non-Compliant',
  na: 'N/A',
};

export const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  in_progress: 'In Progress',
  submitted: 'Submitted',
  open: 'Open',
  pending_verification: 'Pending Verification',
  completed: 'Completed',
  closed: 'Closed',
  active: 'Active',
  inactive: 'Inactive',
};

export const SEVERITY_LABELS: Record<string, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};
