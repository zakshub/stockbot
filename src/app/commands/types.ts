export interface HelpCommand {
  readonly type: 'HELP';
}

export interface PortfolioCommand {
  readonly type: 'PORTFOLIO';
}

export interface SetCashCommand {
  readonly type: 'SET_CASH';
  readonly amount: number;
}

export interface SetBuyingPowerCommand {
  readonly type: 'SET_BUYING_POWER';
  readonly amount: number;
}

export interface UpdateHoldingCommand {
  readonly type: 'UPDATE_HOLDING';
  readonly symbol: string;
  readonly quantity: number;
  readonly averagePrice: number;
}

export interface RecordPriceCommand {
  readonly type: 'RECORD_PRICE';
  readonly symbol: string;
  readonly price: number;
  readonly low: number;
  readonly high: number;
  readonly volume: number;
  readonly bidVolume?: number;
  readonly askVolume?: number;
}

export interface PredictSymbolCommand {
  readonly type: 'PREDICT_SYMBOL';
  readonly symbol: string;
}

export interface PredictAllCommand {
  readonly type: 'PREDICT_ALL';
}

export interface BuyTableCommand {
  readonly type: 'BUY_TABLE';
}

export interface SellTableCommand {
  readonly type: 'SELL_TABLE';
}

export interface RecordCloseCommand {
  readonly type: 'RECORD_CLOSE';
  readonly symbol: string;
  readonly price: number;
}

export interface ReviewTodayCommand {
  readonly type: 'REVIEW_TODAY';
}

export type Command =
  | HelpCommand
  | PortfolioCommand
  | SetCashCommand
  | SetBuyingPowerCommand
  | UpdateHoldingCommand
  | RecordPriceCommand
  | PredictSymbolCommand
  | PredictAllCommand
  | BuyTableCommand
  | SellTableCommand
  | RecordCloseCommand
  | ReviewTodayCommand;

export interface CommandParseError {
  readonly reason: string;
  readonly expected: string;
}

export type ParseCommandResult =
  | { readonly ok: true; readonly command: Command }
  | { readonly ok: false; readonly error: CommandParseError };
