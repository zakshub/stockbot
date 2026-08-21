import { parseCommand, type Command } from './commands/index.js';
import type { TextMessageHandler } from './ports/textMessageHandler.js';
import {
  evaluatePrediction,
  generateBuyTable,
  generateSellTable,
  summarizePortfolio,
} from '../domain/engines/index.js';
import { evaluatePredictionReview } from '../domain/engines/reviewEngine.js';
import type { Repositories } from '../domain/repositories/repositories.js';
import type {
  Holding,
  IncomingTextMessage,
  NewPrediction,
  NewPredictionReview,
  NewStockSnapshot,
  NewTradeJournalEntry,
  PredictionEvaluation,
  PredictionResult,
  StockSnapshot,
} from '../domain/types.js';
import {
  formatBuyingPowerRecorded,
  formatBuyingTable,
  formatCashRecorded,
  formatCloseSnapshotRecorded,
  formatCommandError,
  formatEndOfDayReview,
  formatHelp,
  formatHoldingRemoved,
  formatHoldingUpdated,
  formatPortfolioSummary,
  formatPredictionBatchResponse,
  formatPredictionResponse,
  formatPriceSnapshotRecorded,
  formatSellingTable,
  type EndOfDayReviewRowViewModel,
  type PredictionResponseViewModel,
} from '../presentation/index.js';
import type { Clock } from '../shared/clock.js';
import { toSessionDate, toUtcIso } from '../shared/date.js';

class CommandExecutionError extends Error {
  public constructor(
    message: string,
    public readonly expected: string,
  ) {
    super(message);
    this.name = 'CommandExecutionError';
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled command: ${JSON.stringify(value)}`);
}

function toPredictionViewModel(prediction: PredictionResult): PredictionResponseViewModel {
  return {
    symbol: prediction.symbol,
    direction: prediction.direction,
    score: prediction.score,
    probability: prediction.probability,
    modelVersion: prediction.modelVersion,
    referencePrice: prediction.referencePrice,
    reasoning: prediction.reasoning,
    asOf: prediction.createdAt,
  };
}

export interface SignalBotCommandHandlerOptions {
  readonly repositories: Repositories;
  readonly clock: Clock;
  readonly timeZone: string;
}

interface TemporalContext {
  readonly sessionDate: string;
  readonly recordedAt: string;
}

export class SignalBotCommandHandler implements TextMessageHandler {
  private readonly repositories: Repositories;
  private readonly clock: Clock;
  private readonly timeZone: string;

  public constructor(options: SignalBotCommandHandlerOptions) {
    this.repositories = options.repositories;
    this.clock = options.clock;
    this.timeZone = options.timeZone;
  }

  async handle(message: IncomingTextMessage): Promise<string> {
    const parsed = parseCommand(message.text);
    if (!parsed.ok) {
      return formatCommandError(parsed.error);
    }

    try {
      return this.execute(parsed.command);
    } catch (error: unknown) {
      if (error instanceof CommandExecutionError) {
        return formatCommandError({ reason: error.message, expected: error.expected });
      }

      console.error('Command execution failed', error);
      return formatCommandError({
        reason: 'The command could not be completed safely.',
        expected: 'Try again or use: help',
      });
    }
  }

  private execute(command: Command): string {
    switch (command.type) {
      case 'HELP':
        return formatHelp();
      case 'PORTFOLIO':
        return this.showPortfolio();
      case 'SET_CASH':
        this.repositories.cashState.setCashBalance(command.amount, this.nowIso());
        return formatCashRecorded(command.amount);
      case 'SET_BUYING_POWER':
        this.repositories.cashState.setBuyingPower(command.amount, this.nowIso());
        return formatBuyingPowerRecorded(command.amount);
      case 'UPDATE_HOLDING':
        return this.updateHolding(command.symbol, command.quantity, command.averagePrice);
      case 'RECORD_PRICE':
        return this.recordPrice(command);
      case 'PREDICT_SYMBOL':
        return formatPredictionResponse(toPredictionViewModel(this.createPrediction(command.symbol)));
      case 'PREDICT_ALL':
        return this.predictAll();
      case 'BUY_TABLE':
        return this.showBuyTable();
      case 'SELL_TABLE':
        return this.showSellTable();
      case 'RECORD_CLOSE':
        return this.recordClose(command.symbol, command.price);
      case 'REVIEW_TODAY':
        return this.reviewToday();
      default:
        return assertNever(command);
    }
  }

  private nowIso(): string {
    return toUtcIso(this.clock.now());
  }

  private currentTemporalContext(): TemporalContext {
    const now = this.clock.now();
    return {
      sessionDate: toSessionDate(now, this.timeZone),
      recordedAt: toUtcIso(now),
    };
  }

  private showPortfolio(): string {
    const asOf = this.nowIso();
    const holdings = this.repositories.holdings.list();
    const snapshots = this.repositories.stockSnapshots.listLatestIntraday();
    const cash = this.repositories.cashState.get();
    const summary = summarizePortfolio({ holdings, snapshots });

    return formatPortfolioSummary({
      asOf,
      ...summary,
      cashBalance: cash.cashBalance,
      buyingPower: cash.buyingPower,
    });
  }

  private updateHolding(symbol: string, quantity: number, averagePrice: number): string {
    const now = this.nowIso();
    const previous = this.repositories.holdings.find(symbol);

    if (quantity === 0 && previous === undefined) {
      throw new CommandExecutionError(
        `No holding exists for ${symbol}.`,
        'update <symbol> qty <positive whole number> avg <positive price>',
      );
    }

    this.repositories.unitOfWork.transaction(() => {
      if (quantity === 0) {
        this.repositories.holdings.remove(symbol);
      } else {
        this.repositories.holdings.save(symbol, quantity, averagePrice, now);
      }

      const entry: NewTradeJournalEntry = {
        symbol,
        action: 'ADJUSTMENT',
        quantityDelta: quantity - (previous?.quantity ?? 0),
        previousQuantity: previous?.quantity ?? 0,
        newQuantity: quantity,
        note: 'Manual portfolio state sync; no trade execution recorded.',
        createdAt: now,
        ...(previous === undefined ? {} : { previousAveragePrice: previous.averagePrice }),
        ...(quantity === 0 ? {} : { newAveragePrice: averagePrice }),
      };
      this.repositories.tradeJournal.add(entry);
    });

    return quantity === 0
      ? formatHoldingRemoved(symbol)
      : formatHoldingUpdated(symbol, quantity, averagePrice);
  }

  private recordPrice(command: Extract<Command, { type: 'RECORD_PRICE' }>): string {
    const temporal = this.currentTemporalContext();
    const snapshot: NewStockSnapshot = {
      symbol: command.symbol,
      snapshotType: 'INTRADAY',
      sessionDate: temporal.sessionDate,
      recordedAt: temporal.recordedAt,
      price: command.price,
      low: command.low,
      high: command.high,
      volume: command.volume,
      ...(command.bidVolume === undefined ? {} : { bidVolume: command.bidVolume }),
      ...(command.askVolume === undefined ? {} : { askVolume: command.askVolume }),
    };
    this.repositories.stockSnapshots.add(snapshot);
    return formatPriceSnapshotRecorded(
      command.symbol,
      command.price,
      command.low,
      command.high,
      command.volume,
    );
  }

  private evaluateSnapshot(snapshot: StockSnapshot, holding?: Holding): PredictionEvaluation {
    const marketSnapshot = this.repositories.marketSnapshots.latest(snapshot.sessionDate);
    const historicalVolumes = this.repositories.stockSnapshots.previousPositiveVolumes(
      snapshot.symbol,
      snapshot.id,
      20,
    );

    return evaluatePrediction({
      stockSnapshot: snapshot,
      historicalVolumes,
      ...(marketSnapshot === undefined ? {} : { marketSnapshot }),
      ...(holding === undefined ? {} : { holding }),
    });
  }

  private createPrediction(
    symbol: string,
    temporal: TemporalContext = this.currentTemporalContext(),
  ): PredictionResult {
    const { sessionDate } = temporal;
    const snapshot = this.repositories.stockSnapshots.latestIntraday(symbol, sessionDate);
    if (snapshot === undefined) {
      throw new CommandExecutionError(
        `No current-session intraday price snapshot exists for ${symbol}.`,
        `price ${symbol} <price> low <low> high <high> volume <volume>`,
      );
    }

    const marketSnapshot = this.repositories.marketSnapshots.latest(sessionDate);
    const holding = this.repositories.holdings.find(symbol);
    const evaluation = evaluatePrediction({
      stockSnapshot: snapshot,
      historicalVolumes: this.repositories.stockSnapshots.previousPositiveVolumes(
        symbol,
        snapshot.id,
        20,
      ),
      ...(marketSnapshot === undefined ? {} : { marketSnapshot }),
      ...(holding === undefined ? {} : { holding }),
    });

    const prediction: NewPrediction = {
      symbol,
      sessionDate,
      stockSnapshotId: snapshot.id,
      referencePrice: snapshot.price,
      createdAt: temporal.recordedAt,
      ...evaluation,
      ...(marketSnapshot === undefined ? {} : { marketSnapshotId: marketSnapshot.id }),
    };
    return this.repositories.predictions.add(prediction);
  }

  private predictAll(): string {
    const temporal = this.currentTemporalContext();
    const { sessionDate } = temporal;
    const snapshots = this.repositories.stockSnapshots.listLatestIntraday(sessionDate);
    const predictions = snapshots.map((snapshot) =>
      this.createPrediction(snapshot.symbol, temporal),
    );
    const available = new Set(snapshots.map((snapshot) => snapshot.symbol));
    const unavailableSymbols = this.repositories.holdings
      .list()
      .map((holding) => holding.symbol)
      .filter((symbol) => !available.has(symbol))
      .sort();

    return formatPredictionBatchResponse({
      asOf: temporal.recordedAt,
      predictions: predictions.map(toPredictionViewModel),
      unavailableSymbols,
    });
  }

  private showBuyTable(): string {
    const temporal = this.currentTemporalContext();
    const { sessionDate } = temporal;
    const snapshots = this.repositories.stockSnapshots.listLatestIntraday(sessionDate);
    const holdings = new Map(
      this.repositories.holdings.list().map((holding) => [holding.symbol, holding] as const),
    );
    const candidates = snapshots.map((snapshot) => ({
      snapshot,
      prediction: this.evaluateSnapshot(snapshot, holdings.get(snapshot.symbol)),
    }));
    const cash = this.repositories.cashState.get();
    const table = generateBuyTable({ candidates, buyingPower: cash.buyingPower });

    return formatBuyingTable({ asOf: temporal.recordedAt, ...table });
  }

  private showSellTable(): string {
    const temporal = this.currentTemporalContext();
    const holdings = this.repositories.holdings.list();
    const { sessionDate } = temporal;
    const snapshots = this.repositories.stockSnapshots.listLatestIntraday(sessionDate);
    const table = generateSellTable({ holdings, snapshots });
    return formatSellingTable({ asOf: temporal.recordedAt, ...table });
  }

  private recordClose(symbol: string, price: number): string {
    const temporal = this.currentTemporalContext();
    const { sessionDate } = temporal;
    this.repositories.stockSnapshots.add({
      symbol,
      snapshotType: 'CLOSE',
      sessionDate,
      recordedAt: temporal.recordedAt,
      price,
    });
    return formatCloseSnapshotRecorded(symbol, price, sessionDate);
  }

  private reviewToday(): string {
    const temporal = this.currentTemporalContext();
    const { sessionDate } = temporal;
    const predictions = this.repositories.predictions.latestPerSymbolForSession(sessionDate);
    const rows: EndOfDayReviewRowViewModel[] = [];

    this.repositories.unitOfWork.transaction(() => {
      for (const prediction of predictions) {
        const close = this.repositories.stockSnapshots.latestClose(prediction.symbol, sessionDate);
        if (close === undefined || close.recordedAt < prediction.createdAt) {
          rows.push({
            symbol: prediction.symbol,
            predictedDirection: prediction.direction,
            referencePrice: prediction.referencePrice,
          });
          continue;
        }

        let review = this.repositories.predictionReviews.findByPredictionId(prediction.id);
        if (review === undefined || review.actualClose !== close.price) {
          const evaluated = evaluatePredictionReview(prediction, close.price);
          const reviewInput: NewPredictionReview = {
            predictionId: prediction.id,
            sessionDate,
            actualClose: close.price,
            actualDirection: evaluated.actualDirection,
            isCorrect: evaluated.isCorrect,
            changePercent: evaluated.changePercent,
            reviewedAt: temporal.recordedAt,
          };
          review = this.repositories.predictionReviews.add(reviewInput);
        }

        rows.push({
          symbol: prediction.symbol,
          predictedDirection: prediction.direction,
          referencePrice: prediction.referencePrice,
          actualDirection: review.actualDirection,
          closePrice: review.actualClose,
          changePercent: review.changePercent,
          isCorrect: review.isCorrect,
        });
      }
    });

    return formatEndOfDayReview({ sessionDate, rows });
  }
}
