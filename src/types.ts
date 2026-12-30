export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type ScanType = 'scam' | 'cyberbullying' | 'url' | 'qr' | 'image';

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  bio: string;
  created_at: string;
  updated_at: string;
}

export interface UrlAnalysisDetails {
  originalUrl: string;
  normalizedScheme: string;
  hostname: string;
  pathAndQuery: string;
  usesHttps: boolean;
  isIpAddress: boolean;
  isShortener: boolean;
  subdomainCount: number;
  urlLength: number;
  staticNotice: string;
}

export interface ScanResultResponse {
  id: number;
  scanType: ScanType;
  prediction: string;
  isFlagged: boolean;
  riskScore: number;
  riskLevel: RiskLevel;
  decisionScore: number | null;
  decisionScoreNote: string | null;
  indicators: string[];
  matchedTerms?: Array<{ term: string; contribution: number }>;
  indicatorCategories?: string[];
  explanation: string;
  recommendations: string[];
  analysisMethod: string;
  extractedContent?: string;
  contentKind?: 'url' | 'text';
  contentType?: 'url' | 'upi' | 'text';
  urlDetails?: UrlAnalysisDetails;
  details?: {
    scam: Omit<ScanResultResponse, 'id' | 'details'> | null;
    cyberbullying: Omit<ScanResultResponse, 'id' | 'details'> | null;
  };
}

export interface ScanHistoryItem {
  id: number;
  scanType: ScanType;
  inputPreview: string;
  prediction: string;
  riskScore: number;
  riskLevel: RiskLevel;
  decisionScore: number | null;
  isFlagged: boolean;
  indicators: string[];
  explanation: string;
  recommendations: string[];
  metadata: {
    analysisMethod?: string;
    decisionScoreNote?: string | null;
    matchedTerms?: Array<{ term: string; contribution: number }>;
    indicatorCategories?: string[];
    extractedContent?: string;
    contentKind?: 'url' | 'text';
    urlDetails?: UrlAnalysisDetails;
  };
  createdAt: string;
}

export interface DashboardStats {
  summary: {
    totalScans: number;
    scamDetections: number;
    cyberbullyingDetections: number;
    suspiciousUrlDetections: number;
    safeResults: number;
    avgRiskScore: number;
  };
  riskDistribution: Array<{ level: RiskLevel; count: number }>;
  categoryBreakdown: Array<{ category: string; key: ScanType; count: number }>;
  recentScans: ScanHistoryItem[];
}

export interface ModelMetricBlock {
  task: 'scam' | 'cyberbullying';
  algorithm: string;
  totalRawRows: number;
  duplicatesRemoved: number;
  uniqueRows: number;
  trainCount: number;
  testCount: number;
  trainClassBalance: { negative: number; positive: number };
  testClassBalance: { negative: number; positive: number };
  selectedLambda?: number;
  cvF1Score?: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  confusionMatrix: { tn: number; fp: number; fn: number; tp: number };
  falsePositivesSample: string[];
  falseNegativesSample: string[];
  trainedAt: string;
  evaluationNote: string;
}

export interface ModelMetricsResponse {
  generatedAt: string;
  disclaimer: string;
  scam: ModelMetricBlock;
  cyberbullying: ModelMetricBlock;
}
