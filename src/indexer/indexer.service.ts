import { BlockchainEventListener } from './config';

export class IndexerService extends BlockchainEventListener {
  constructor() {
    super(process.env.ETH_URL);
  }
  async onModuleInit() {
    await this.startListening();
    this.on('blockchain_event', (event) => {
      this.handleEvent(event);
    });
  }
}

// output should be txid, taken from currently active wallet invoice from database/repository, then take blockchain, scan blockchain for txid, if found, mark invoice as paid. then dispatch event
