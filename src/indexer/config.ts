import { ethers } from 'ethers';
import { EventEmitter } from 'events';

export interface EventConfig {
  contractAddress: string;
  abi: any[];
  eventName: string;
  fromBlock?: number;
  topics?: string[];
}

export interface ProcessedEvent {
  blockNumber: number;
  transactionHash: string;
  logIndex: number;
  contractAddress: string;
  eventName: string;
  args: any;
  timestamp: number;
}

export class BlockchainEventListener extends EventEmitter {
  private provider: any;
  private contracts: Map<string, any> = new Map();
  private isListening = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000; // 1 second, increases exponentially
  private providerUrl: string;

  constructor(providerUrl: string) {
    super();
    this.providerUrl = providerUrl;
    this.provider = new ethers.WebSocketProvider(providerUrl);
    this.setupProviderErrorHandling();
  }

  // Setup WebSocket connection error handling
  private setupProviderErrorHandling(): void {
    if (this.provider.websocket) {
      const websocket = this.provider.websocket;

      websocket.addEventListener('error', async (event: any) => {
        console.error('WebSocket error:', event);
        await this.handleDisconnection();
      });

      websocket.addEventListener('close', async () => {
        console.log('WebSocket connection closed');
        await this.handleDisconnection();
      });
    }
  }

  // Handle connection failures and reconnection logic
  private async handleDisconnection(): Promise<void> {
    if (!this.isListening) return;

    console.log(
      `Attempting to reconnect (${this.reconnectAttempts + 1}/${this.maxReconnectAttempts})`,
    );
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      await this.delay(
        this.reconnectDelay * Math.pow(2, this.reconnectAttempts),
      );
      this.reconnectAttempts++;
      try {
        // Recreate provider and restart listening
        this.provider = new ethers.WebSocketProvider(this.providerUrl);
        this.setupProviderErrorHandling();
        await this.startListening();
        this.reconnectAttempts = 0;
        console.log('Successfully reconnected');
      } catch (error) {
        console.error('Reconnection failed:', error);
        await this.handleDisconnection();
      }
    } else {
      console.error('Max reconnection attempts reached');
      this.emit('maxReconnectsReached');
    }
  }

  // Add contract to listen for events
  addContract(config: EventConfig): string {
    const contract = new ethers.Contract(
      config.contractAddress,
      config.abi,
      this.provider,
    );
    const key = `${config.contractAddress}-${config.eventName}`;
    this.contracts.set(key, contract);
    return key;
  }

  // Start listening for new events (real-time)
  async startListening(): Promise<void> {
    if (this.isListening) {
      console.log('Already listening for events');
      return;
    }

    this.isListening = true;
    console.log('Starting event listeners...');

    // Listen for new blocks
    this.provider.on('block', (blockNumber: number) => {
      this.emit('newBlock', blockNumber);
    });

    // Set up event listeners for each contract
    for (const [key, contract] of this.contracts) {
      const [contractAddress, eventName] = key.split('-');
      try {
        contract.on(eventName, (...args: any[]) => {
          void this.handleEvent(contractAddress, eventName, args);
        });
        console.log(`Listening for ${eventName} events on ${contractAddress}`);
      } catch (error) {
        console.error(`Failed to set up listener for ${key}:`, error);
      }
    }
  }

  // Stop all event listeners
  stopListening(): void {
    this.isListening = false;
    this.provider.removeAllListeners();

    for (const contract of this.contracts.values()) {
      contract.removeAllListeners();
    }

    console.log('Stopped all event listeners');
  }

  // Handle incoming events
  private async handleEvent(
    contractAddress: string,
    eventName: string,
    args: any[],
  ): Promise<void> {
    try {
      // Last argument is always the event object in ethers.js
      const event = args[args.length - 1];

      const processedEvent: ProcessedEvent = {
        blockNumber: event.blockNumber,
        transactionHash: event.transactionHash,
        logIndex: event.index,
        contractAddress: contractAddress.toLowerCase(),
        eventName,
        args: args.slice(0, -1), // Remove event object from args
        timestamp: await this.getBlockTimestamp(event.blockNumber),
      };

      this.emit('eventDetected', processedEvent);
    } catch (error) {
      console.error(`Error processing ${eventName} event:`, error);
      this.emit('eventError', { contractAddress, eventName, error });
    }
  }

  // Get historical events (for backfilling)
  async getHistoricalEvents(config: EventConfig): Promise<ProcessedEvent[]> {
    const contract = new ethers.Contract(
      config.contractAddress,
      config.abi,
      this.provider,
    );

    try {
      const filter = {
        address: config.contractAddress,
        topics: config.topics || [
          ethers.id(
            `${config.eventName}(${this.getEventSignature(config.abi, config.eventName)})`,
          ),
        ],
        fromBlock: config.fromBlock || 0,
        toBlock: 'latest' as const,
      };

      const logs = await this.provider.getLogs(filter);
      const events: ProcessedEvent[] = [];

      for (const log of logs) {
        try {
          const parsedLog = contract.interface.parseLog({
            topics: log.topics,
            data: log.data,
          });
          if (parsedLog && parsedLog.name === config.eventName) {
            events.push({
              blockNumber: log.blockNumber,
              transactionHash: log.transactionHash,
              logIndex: log.index,
              contractAddress: config.contractAddress.toLowerCase(),
              eventName: config.eventName,
              args: Object.values(parsedLog.args),
              timestamp: await this.getBlockTimestamp(log.blockNumber),
            });
          }
        } catch (parseError) {
          console.warn('Failed to parse log:', parseError);
        }
      }

      return events;
    } catch (error) {
      console.error('Error fetching historical events:', error);
      throw error;
    }
  }

  // Batch fetch historical events to avoid rate limits
  async getHistoricalEventsBatched(
    config: EventConfig,
    batchSize = 10000,
  ): Promise<ProcessedEvent[]> {
    const fromBlock = config.fromBlock || 0;
    const toBlock = await this.provider.getBlockNumber();
    const events: ProcessedEvent[] = [];

    console.log(`Fetching events from block ${fromBlock} to ${toBlock}`);

    for (let start = fromBlock; start <= toBlock; start += batchSize) {
      const end = Math.min(start + batchSize - 1, toBlock);

      const batchConfig = {
        ...config,
        fromBlock: start,
        toBlock: end,
      };

      try {
        const batchEvents = await this.getHistoricalEventsForRange(batchConfig);
        events.push(...batchEvents);

        console.log(
          `Processed blocks ${start}-${end}, found ${batchEvents.length} events`,
        );

        // Add delay to avoid rate limiting
        await this.delay(100);
      } catch (error) {
        console.error(`Error fetching batch ${start}-${end}:`, error);
        // Continue with next batch
      }
    }

    return events;
  }

  private async getHistoricalEventsForRange(
    config: EventConfig & { toBlock: number },
  ): Promise<ProcessedEvent[]> {
    const contract = new ethers.Contract(
      config.contractAddress,
      config.abi,
      this.provider,
    );

    const filter = {
      address: config.contractAddress,
      topics: config.topics || [
        ethers.id(
          `${config.eventName}(${this.getEventSignature(config.abi, config.eventName)})`,
        ),
      ],
      fromBlock: config.fromBlock,
      toBlock: config.toBlock,
    };

    const logs = await this.provider.getLogs(filter);
    const events: ProcessedEvent[] = [];

    for (const log of logs) {
      try {
        const parsedLog = contract.interface.parseLog({
          topics: log.topics,
          data: log.data,
        });
        if (parsedLog && parsedLog.name === config.eventName) {
          events.push({
            blockNumber: log.blockNumber,
            transactionHash: log.transactionHash,
            logIndex: log.index,
            contractAddress: config.contractAddress.toLowerCase(),
            eventName: config.eventName,
            args: Object.values(parsedLog.args),
            timestamp: await this.getBlockTimestamp(log.blockNumber),
          });
        }
      } catch (parseError) {
        console.warn('Failed to parse log:', parseError);
      }
    }

    return events;
  }

  // Listen for events with specific filters (e.g., only events from certain addresses)
  async listenWithFilter(filter: any, eventAbi: any[]): Promise<void> {
    const contract = new ethers.Contract(
      filter.address as string,
      eventAbi,
      this.provider,
    );

    this.provider.on(filter, (log: any) => {
      try {
        const parsedLog = contract.interface.parseLog({
          topics: log.topics,
          data: log.data,
        });
        if (parsedLog) {
          void this.handleEvent(filter.address as string, parsedLog.name, [
            ...Object.values(parsedLog.args),
            log,
          ]);
        }
      } catch (error) {
        console.error('Error parsing filtered log:', error);
      }
    });
  }

  // Utility methods
  private async getBlockTimestamp(blockNumber: number): Promise<number> {
    try {
      const block = await this.provider.getBlock(blockNumber);
      return block ? (block.timestamp as number) : 0;
    } catch (error) {
      console.warn(`Failed to get timestamp for block ${blockNumber}:`, error);
      return 0;
    }
  }

  private getEventSignature(abi: any[], eventName: string): string {
    const eventAbi = abi.find(
      (item) => item.type === 'event' && item.name === eventName,
    );
    if (!eventAbi) throw new Error(`Event ${eventName} not found in ABI`);

    const inputs = eventAbi.inputs.map((input: any) => input.type).join(',');
    return inputs as string;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // Health check method
  async isHealthy(): Promise<boolean> {
    try {
      await this.provider.getBlockNumber();
      return true;
    } catch {
      return false;
    }
  }
}

// Usage Example
export class EventIndexer {
  private listener: BlockchainEventListener;

  constructor(wsUrl: string) {
    this.listener = new BlockchainEventListener(wsUrl);
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    this.listener.on('eventDetected', (event: ProcessedEvent) => {
      console.log('New event:', event);
      // Process and store event in database
      void this.processEvent(event);
    });

    this.listener.on('newBlock', (blockNumber: number) => {
      console.log('New block:', blockNumber);
      // Update latest block tracking
    });

    this.listener.on('eventError', ({ contractAddress, eventName, error }) => {
      console.error(`Event error on ${contractAddress}:${eventName}:`, error);
      // Handle error (retry, alert, etc.)
    });

    this.listener.on('maxReconnectsReached', () => {
      console.error(
        'Max reconnection attempts reached, manual intervention needed',
      );
      // Send alerts, restart service, etc.
    });
  }

  async start(): Promise<void> {
    // Add contracts to monitor
    this.listener.addContract({
      contractAddress: '0x...', // Your contract address
      abi: [], // Your contract ABI
      eventName: 'Transfer', // Event to monitor
    });

    // Backfill historical events if needed
    await this.backfillHistoricalEvents();

    // Start real-time listening
    await this.listener.startListening();
  }

  private async backfillHistoricalEvents(): Promise<void> {
    const historicalEvents = await this.listener.getHistoricalEventsBatched({
      contractAddress: '0x...',
      abi: [],
      eventName: 'Transfer',
      fromBlock: 18000000, // Starting block
    });

    for (const event of historicalEvents) {
      await this.processEvent(event);
    }
  }

  private async processEvent(event: ProcessedEvent): Promise<void> {
    console.log(
      `Processing ${event.eventName} from block ${event.blockNumber}`,
    );
  }

  async stop(): Promise<void> {
    this.listener.stopListening();
  }
}
