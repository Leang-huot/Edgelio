export type TradeDirection = 'BUY' | 'SELL';
export type TradeOutcome = 'OPEN' | 'WIN' | 'LOSS' | 'BREAKEVEN';
export type TradeSort =
  | 'entryTime:desc'
  | 'entryTime:asc'
  | 'pnl:desc'
  | 'pnl:asc'
  | 'createdAt:desc'
  | 'createdAt:asc'
  | 'instrument:asc'
  | 'instrument:desc';

export interface TradeImage {
  id: string;
  storageKey: string;
  originalFilename: string | null;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  url: string;
}

export interface Trade {
  id: string;
  accountId: string;
  accountName?: string;
  currency: string;
  instrument: string;
  direction: TradeDirection;
  entryPrice: string | null;
  exitPrice: string | null;
  stopLoss: string | null;
  takeProfit: string | null;
  positionSize: string | null;
  outcome: TradeOutcome;
  pnl: string | null;
  riskReward: string | null;
  entryTime: string;
  exitTime: string | null;
  tradingSession: string | null;
  strategy: string | null;
  notes: string | null;
  beforeTradeNotes: string | null;
  duringTradeNotes: string | null;
  afterTradeNotes: string | null;
  createdAt: string;
  updatedAt: string;
  images?: TradeImage[];
}

export interface TradeListMeta {
  page: number;
  limit: number;
  total: number;
}

export interface ListTradesParams {
  from?: string;
  to?: string;
  outcome?: TradeOutcome | '';
  instrument?: string;
  accountId?: string;
  page?: number;
  limit?: number;
  sort?: TradeSort;
}

export interface CreateTradePayload {
  accountId?: string;
  instrument: string;
  direction: TradeDirection;
  entryPrice?: string | null;
  exitPrice?: string | null;
  stopLoss?: string | null;
  takeProfit?: string | null;
  positionSize?: string | null;
  outcome: TradeOutcome;
  pnl?: string | null;
  riskReward?: string | null;
  entryTime: string;
  exitTime?: string | null;
  tradingSession?: string | null;
  strategy?: string | null;
  notes?: string | null;
  beforeTradeNotes?: string | null;
  duringTradeNotes?: string | null;
  afterTradeNotes?: string | null;
}

export type UpdateTradePayload = Partial<CreateTradePayload>;
