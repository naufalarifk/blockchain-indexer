import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { BlockchainEventListener } from './config';

@Injectable()
export class IndexerService implements OnModuleInit {
  private readonly logger = new Logger(IndexerService.name);
  private blockchainListener: BlockchainEventListener;

  // output should be txid, taken from currently active wallet invoice from database/repository, then take blockchain, scan blockchain for txid, if found, mark invoice as paid. then dispatch event
  constructor() {
    // Use a default WebSocket URL if environment variable is not set
    const wsUrl =
      process.env.ETH_URL || 'wss://ethereum-sepolia.publicnode.com';
    this.blockchainListener = new BlockchainEventListener(wsUrl);
    this.setupEventHandlers();
  }

  async onModuleInit() {
    this.logger.log('Initializing IndexerService...');

    try {
      // Check if the blockchain connection is healthy
      const isHealthy = await this.blockchainListener.isHealthy();
      if (isHealthy) {
        this.logger.log('Blockchain connection is healthy');
      } else {
        this.logger.warn('Blockchain connection is not healthy');
      }
    } catch (error) {
      this.logger.error('Failed to check blockchain connection health', error);
    }
  }

  private setupEventHandlers(): void {
    this.blockchainListener.on('eventDetected', (event) => {
      this.logger.log(
        `Event detected: ${event.eventName} at block ${event.blockNumber}`,
      );
      // Process the event - check if it's related to a pending invoice
      void this.processBlockchainEvent(event);
    });

    this.blockchainListener.on('newBlock', (blockNumber) => {
      this.logger.debug(`New block detected: ${blockNumber}`);
    });

    this.blockchainListener.on(
      'eventError',
      ({ contractAddress, eventName, error }) => {
        this.logger.error(
          `Event error on ${contractAddress}:${eventName}`,
          error,
        );
      },
    );

    this.blockchainListener.on('maxReconnectsReached', () => {
      this.logger.error(
        'Max reconnection attempts reached, manual intervention needed',
      );
    });
  }

  private async processBlockchainEvent(event: any): Promise<void> {
    try {
      // TODO: Implement the logic described in the comment:
      // 1. Extract txid from the event
      // 2. Query database/repository for active wallet invoices
      // 3. Check if the txid matches any pending invoice
      // 4. If found, mark invoice as paid
      // 5. Dispatch event notification

      const txid = event.transactionHash;
      this.logger.log(`Processing transaction: ${txid}`);

      // Placeholder for database query
      // const activeInvoices = await this.invoiceRepository.findActiveInvoices();
      // const matchingInvoice = activeInvoices.find(invoice => invoice.txid === txid);

      // if (matchingInvoice) {
      //   await this.invoiceRepository.markAsPaid(matchingInvoice.id);
      //   this.eventEmitter.emit('invoice.paid', { invoice: matchingInvoice, txid });
      //   this.logger.log(`Invoice ${matchingInvoice.id} marked as paid for transaction ${txid}`);
      // }
    } catch (error) {
      this.logger.error('Error processing blockchain event', error);
    }
  }

  // Method to start listening to specific contract events
  async startListeningToContract(
    contractAddress: string,
    abi: any[],
    eventName: string,
  ): Promise<void> {
    try {
      this.blockchainListener.addContract({
        contractAddress,
        abi,
        eventName,
      });

      await this.blockchainListener.startListening();
      this.logger.log(
        `Started listening to ${eventName} events on contract ${contractAddress}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to start listening to contract ${contractAddress}`,
        error,
      );
      throw error;
    }
  }

  // Method to stop the service
  async stop(): Promise<void> {
    try {
      this.blockchainListener.stopListening();
      this.logger.log('IndexerService stopped');
    } catch (error) {
      this.logger.error('Error stopping IndexerService', error);
    }
  }

  // Method to get service health status
  async getHealthStatus(): Promise<boolean> {
    try {
      return await this.blockchainListener.isHealthy();
    } catch (error) {
      this.logger.error('Error checking health status', error);
      return false;
    }
  }
}
